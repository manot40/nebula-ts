import { create } from '@bufbuild/protobuf';
import {
  ElementType,
  ItemSubType,
  QuestCondition,
  RoomType,
  SecondarySkillDef,
  SubNoteSkillDropGroupDef,
  type StarTowerDef,
  type StarTowerStageDef,
} from '@nebula/model';
import {
  ActiveSecondaryChangeSchema,
  NPCAffinityChangeSchema,
  NPCAffinityLevelRewardSchema,
  PotentialInfoSchema,
  SettleDataRespSchema,
  StarTowerBagSchema,
  StarTowerCharGemSchema,
  StarTowerCharSchema,
  StarTowerDiscSchema,
  StarTowerInfoSchema,
  StarTowerMetaSchema,
  SubNoteSkillInfoSchema,
  TowerChangeDataSchema,
  TowerItemInfoSchema,
  TowerResInfoSchema,
  type NPCAffinityLevelReward,
  type StarTowerChar,
  type StarTowerDisc,
  type StarTowerInfo,
  type StarTowerRoomCase,
  type TowerChangeData,
} from '@nebula/proto/gen/PublicStarTower_pb';
import { ChangeInfoSchema, ItemTplSchema, NilSchema } from '@nebula/proto/gen/Public_pb';
import type { StarTowerApplyReq } from '@nebula/proto/gen/StarTowerApply_pb';
import {
  StarTowerInteractRespSchema,
  type StarTowerInteractReq,
  type StarTowerInteractResp,
} from '@nebula/proto/gen/StarTowerInteract_pb';
import { ItemParamMap, IntMap, newUid, randomChance, randomElement } from '@nebula/shared';
import type { GameCharacter } from '../character/game-character';
import type { GameDisc } from '../character/game-disc';
import type { Formation } from '../formation/formation';
import { PlayerChangeInfo } from '../player/player-change-info';
import { AchievementCondition } from '../player/player-manager';
import { StarTowerBuild } from './star-tower-build';
import type { StarTowerManager } from './star-tower-manager';
import { StarTowerModifiers } from './star-tower-modifiers';
import type { StarTowerNpcData } from './star-tower-npc-data';
import { StarTowerPotentialInfo } from './star-tower-potential-info';
import type { StarTowerBaseCase } from './cases/star-tower-base-case';
import { StarTowerDoorCase } from './cases/star-tower-door-case';
import { StarTowerHawkerCase } from './cases/star-tower-hawker-case';
import { StarTowerNpcRecoveryHPCase } from './cases/star-tower-npc-recovery-hp-case';
import { StarTowerPotentialCase } from './cases/star-tower-potential-case';
import { StarTowerSelectSpecialPotentialCase } from './cases/star-tower-select-special-potential-case';
import { StarTowerStrengthenMachineCase } from './cases/star-tower-strengthen-machine-case';
import { StarTowerBaseRoom } from './room/star-tower-base-room';
import { StarTowerBattleRoom } from './room/star-tower-battle-room';
import { StarTowerEventRoom } from './room/star-tower-event-room';
import { StarTowerHawkerRoom } from './room/star-tower-hawker-room';

const INT32_MAX = 2_147_483_647;

/** Ported from emu.nebula.game.tower.StarTowerGame. */
export class StarTowerGame {
  readonly id: number;
  floorCount = 0;
  stageNum = 0;
  stageFloor = 0;
  room!: StarTowerBaseRoom;

  formationId: number;
  buildId: bigint;
  teamLevel = 1;
  teamExp = 0;
  nextLevelExp: number;
  charHp = -1;
  npcInteractions = 0;
  battleTime = 0;
  charIds: number[];
  discIds: number[];

  pendingPotentialCases = 0;
  pendingRarePotentialCases = 0;
  completed = false;

  items = new ItemParamMap();
  res = new ItemParamMap();
  potentials = new ItemParamMap();
  secondarySkills = new Set<number>();
  npcAffinity = new ItemParamMap();

  readonly modifiers: StarTowerModifiers;
  private cachedBuild: StarTowerBuild | null = null;
  private readonly newInfos = new ItemParamMap();
  private readonly rarePotentialCount = new ItemParamMap();

  constructor(
    public readonly manager: StarTowerManager,
    public readonly data: StarTowerDef,
    formation: Formation,
    req: StarTowerApplyReq
  ) {
    this.id = req.Id;
    this.formationId = req.FormationId;
    this.buildId = newUid();
    this.nextLevelExp = manager.host.gameData.starTowerTeamExpDataTable.get(2)?.NeedExp ?? INT32_MAX;
    this.modifiers = new StarTowerModifiers(this);

    const charList: number[] = [];
    for (let i = 0; i < 3; i++) {
      const charId = formation.getCharIdAt(i);
      if (manager.host.getCharacterById(charId)) charList.push(charId);
    }

    const discList: number[] = [];
    for (let i = 0; i < 6; i++) {
      const discId = formation.getDiscIdAt(i);
      const disc = manager.host.getDiscById(discId);
      if (!disc) continue;
      if (i >= 3) {
        const subNoteDef = disc.getSubNoteSkillDef();
        if (subNoteDef) this.items.add(subNoteDef.items);
      }
      discList.push(discId);
    }

    this.charIds = charList;
    this.discIds = discList;

    this.enterNextRoom();
    this.room.setMapInfo(req);
    this.modifiers.addStartingItems();
  }

  getBuild(): StarTowerBuild {
    if (!this.cachedBuild) {
      this.cachedBuild = StarTowerBuild.fromGame(this);
    }
    return this.cachedBuild;
  }

  getDifficulty(): number {
    return this.data.Difficulty;
  }

  getRarePotentialCount(charId: number): number {
    return this.rarePotentialCount.get(charId);
  }

  getRemainingRarePotentialCount(): number {
    let needed = 0;
    for (const charId of this.charIds) {
      needed += Math.max(0, 2 - this.getRarePotentialCount(charId));
    }
    return Math.max(0, needed - this.pendingRarePotentialCases);
  }

  getRemainingBattleRoomCount(): number {
    let count = 0;
    let stage = this.stageNum;
    let floor = this.stageFloor;
    while (true) {
      if (floor >= this.data.getMaxFloor(stage)) {
        stage++;
        floor = 1;
      } else {
        floor++;
      }
      const nextStage = this.getStageData(stage, floor);
      if (!nextStage) break;
      const roomType = nextStage.roomType;
      if (roomType !== undefined && roomType <= RoomType.FinalBossRoom) {
        count++;
      }
    }
    return count;
  }

  getTotalPotentialCount(): number {
    let total = 0;
    for (const v of this.potentials.values()) total += v;
    return total;
  }

  isNewPotential(id: number): boolean {
    if (this.potentials.has(id)) return false;
    return this.manager.isNewPotential(id);
  }

  getTeamElement(): ElementType | null {
    let type: ElementType | null = null;
    for (const id of this.charIds) {
      const ch = this.manager.host.getCharacterById(id);
      if (!ch) return null;
      const et = ElementType.getByValue(ch.data.EET);
      if (!et) return null;
      if (type === null) type = et;
      else if (type !== et) return null;
    }
    return type;
  }

  getCharByIndex(index: number): GameCharacter | undefined {
    const id = this.charIds[index];
    return id !== undefined ? this.manager.host.getCharacterById(id) : undefined;
  }

  getDiscByIndex(index: number): GameDisc | undefined {
    const id = this.discIds[index];
    return id !== undefined ? this.manager.host.getDiscById(id) : undefined;
  }

  getRandomCharId(): number {
    return randomElement(this.charIds) ?? 0;
  }

  getNpc(npcId: number): StarTowerNpcData {
    return this.manager.getOrCreateNpc(npcId);
  }

  onNpcAffinityIncrease(npcId: number, increase: number): void {
    this.npcInteractions++;
    this.npcAffinity.add(npcId, increase);
  }

  setHp(hp: number): void {
    this.charHp = hp;
  }

  getStageData(stageNum: number, stageFloor: number): StarTowerStageDef | undefined {
    return this.manager.host.gameData.starTowerStageDataTable.get(
      this.id * 10000 + stageNum * 100 + stageFloor
    );
  }

  getNextStageData(): StarTowerStageDef | undefined {
    let stage = this.stageNum;
    let floor = this.stageFloor + 1;
    if (floor >= this.data.getMaxFloor(this.stageNum)) {
      floor = 1;
      stage++;
    }
    return this.getStageData(stage, floor);
  }

  isOnFinalFloor(): boolean {
    return this.floorCount + 1 > this.data.maxFloors;
  }

  enterNextRoom(): void {
    this.floorCount++;
    const nextStageFloor = this.stageFloor + 1;
    if (this.stageFloor >= this.data.getMaxFloor(this.stageNum)) {
      this.stageNum++;
      this.stageFloor = 1;
    } else {
      this.stageFloor = nextStageFloor;
    }

    const stage = this.getStageData(this.stageNum, this.stageFloor);
    if (!stage) {
      throw new Error(`No stage data for stage ${this.stageNum}-${this.stageFloor} found`);
    }

    const roomType = stage.roomType ?? RoomType.BattleRoom;
    if (roomType <= RoomType.FinalBossRoom) {
      this.room = new StarTowerBattleRoom(this, stage);
    } else if (roomType === RoomType.EventRoom) {
      this.room = new StarTowerEventRoom(this, stage);
    } else if (roomType === RoomType.ShopRoom) {
      this.room = new StarTowerHawkerRoom(this, stage);
    } else {
      this.room = new StarTowerBaseRoom(this, stage);
    }

    this.manager.host.triggerAchievement(AchievementCondition.TowerEnterRoom, 1, roomType + 1, 0);
    this.room.onEnter();
  }

  addExp(amount: number): void {
    this.teamExp += amount;
  }

  levelUp(picks = 0): number {
    while (this.teamExp >= this.nextLevelExp && this.nextLevelExp !== INT32_MAX) {
      this.teamLevel++;
      picks++;
      this.teamExp -= this.nextLevelExp;
      const next = this.manager.host.gameData.starTowerTeamExpDataTable.get(this.teamLevel + 1);
      this.nextLevelExp = next ? next.NeedExp : INT32_MAX;
    }
    return picks;
  }

  addBattleTime(amount: number): void {
    this.battleTime += amount;
  }

  addCase(towerCase: StarTowerBaseCase | null, outCases?: StarTowerRoomCase[]): StarTowerBaseCase | null {
    return this.room.addCase(towerCase, outCases);
  }

  getItemCount(id: number): number {
    return this.items.get(id);
  }

  getResCount(id: number): number {
    return this.res.get(id);
  }

  addItem(id: number, count: number, change = new PlayerChangeInfo()): PlayerChangeInfo {
    if (count === 0) return change;
    const itemData = this.manager.host.gameData.itemDataTable.get(id);
    if (!itemData) return change;

    switch (itemData.Stype) {
      case ItemSubType.Potential:
      case ItemSubType.SpecificPotential: {
        const potentialData = this.manager.host.gameData.potentialDataTable.get(id);
        if (!potentialData) return change;
        const curLevel = this.potentials.get(id);
        const maxLevel = potentialData.getMaxLevel(this.modifiers.extraMaxPotentialLevel);
        const nextLevel = Math.min(curLevel + count, maxLevel);
        const delta = nextLevel - curLevel;
        if (delta <= 0) return change;
        this.potentials.set(id, nextLevel);
        if (potentialData.isSpecial()) {
          this.rarePotentialCount.add(potentialData.CharId, 1);
        }
        change.add(PotentialInfoSchema, create(PotentialInfoSchema, { Tid: id, Level: delta }));
        break;
      }
      case ItemSubType.SubNoteSkill: {
        const delta = count < 0 ? Math.max(count, -this.items.get(id)) : count;
        this.items.add(id, delta);
        change.add(TowerItemInfoSchema, create(TowerItemInfoSchema, { Tid: id, Qty: delta }));
        this.newInfos.add(id, delta);
        if (delta > 0) {
          this.manager.host.trigger(QuestCondition.TowerItemsGet, delta, id, 0);
        }
        break;
      }
      case ItemSubType.Res: {
        const delta = count < 0 ? Math.max(count, -this.res.get(id)) : count;
        this.res.add(id, delta);
        change.add(TowerResInfoSchema, create(TowerResInfoSchema, { Tid: id, Qty: delta }));
        if (delta > 0) {
          this.manager.host.triggerAchievement(AchievementCondition.TowerItemsGet, delta, id, 0);
        }
        break;
      }
      default:
        break;
    }

    return change;
  }

  addPotentialSelectors(amount: number): void {
    if (amount > 0) this.pendingPotentialCases += amount;
  }

  addRarePotentialSelectors(amount: number): void {
    const toAdd = Math.min(amount, this.getRemainingRarePotentialCount());
    if (toAdd > 0) this.pendingRarePotentialCases += toAdd;
  }

  handlePendingPotentialSelectors(): StarTowerBaseCase[] {
    if (this.pendingRarePotentialCases > 0) {
      this.pendingRarePotentialCases--;
      const selector = this.createRarePotentialSelector();
      if (selector) return [selector];
      this.pendingPotentialCases += 1;
    }

    if (this.pendingPotentialCases > 0) {
      this.pendingPotentialCases--;
      const selector = this.createPotentialSelector();
      if (selector) return [selector];
    }

    if (this.room.hasDoor) return [];

    const cases: StarTowerBaseCase[] = [];
    const door = this.createExit();
    if (door) cases.push(door);

    if (this.room.getType() === RoomType.FinalBossRoom) {
      cases.push(new StarTowerHawkerCase());
      if (this.modifiers.enableEndStrengthen) {
        cases.push(new StarTowerStrengthenMachineCase());
      }
    } else if (this.room instanceof StarTowerBattleRoom) {
      if (
        this.room.getType() === RoomType.BattleRoom &&
        randomChance(this.modifiers.battleNpcEventChance)
      ) {
        const evt = this.room.createNpcEvent();
        if (evt) cases.push(evt);
      } else {
        cases.push(new StarTowerNpcRecoveryHPCase());
      }
    }

    return cases;
  }

  createPotentialSelector(charId = 0, special = false): StarTowerPotentialCase | null {
    const resolvedChar = charId <= 0 ? this.getRandomCharId() : charId;
    if (special && this.getRarePotentialCount(resolvedChar) >= 2) return null;

    const data = this.manager.host.gameData.charPotentialDataTable.get(resolvedChar);
    if (!data) return null;

    const list = data.getPotentialList(this.charIds[0] === resolvedChar, special);
    const pool: number[] = [];
    for (const id of list) {
      const pot = this.manager.host.gameData.potentialDataTable.get(id);
      if (!pot) continue;
      if (this.potentials.get(id) >= pot.getMaxLevel(this.modifiers.extraMaxPotentialLevel)) continue;
      pool.push(id);
    }

    const selector: StarTowerPotentialInfo[] = [];
    for (let i = 0; i < 3; i++) {
      if (pool.length === 0) break;
      const idx = Math.floor(Math.random() * pool.length);
      const [id] = pool.splice(idx, 1);
      if (id === undefined) break;
      let level = 1;
      if (this.getItemCount(id) === 0) {
        if (randomChance(this.modifiers.bonusPotentialChance)) {
          level += this.modifiers.bonusPotentialLevel;
        }
      } else if (randomChance(this.modifiers.bonusStrengthenChance)) {
        level += 1;
      }
      selector.push(new StarTowerPotentialInfo(id, level));
    }

    if (selector.length === 0) return null;
    return special
      ? new StarTowerSelectSpecialPotentialCase(this, resolvedChar, selector)
      : new StarTowerPotentialCase(this, resolvedChar, selector);
  }

  getRandomCharIdForRarePotential(): number {
    const list: number[] = [];
    for (const id of this.charIds) {
      if (this.rarePotentialCount.get(id) < 2) list.push(id);
    }
    return list.length === 0 ? 0 : (randomElement(list) ?? 0);
  }

  createRarePotentialSelector(): StarTowerPotentialCase | null {
    const charId = this.getRandomCharIdForRarePotential();
    return charId === 0 ? null : this.createPotentialSelector(charId, true);
  }

  createStrengthenSelector(): StarTowerPotentialCase | null {
    const pool: number[] = [];
    for (const [id, level] of this.potentials.entries()) {
      const pot = this.manager.host.gameData.potentialDataTable.get(id);
      if (!pot) continue;
      if (level >= pot.getMaxLevel(this.modifiers.extraMaxPotentialLevel)) continue;
      pool.push(id);
    }

    const selector: StarTowerPotentialInfo[] = [];
    for (let i = 0; i < 3; i++) {
      if (pool.length === 0) break;
      const idx = Math.floor(Math.random() * pool.length);
      const [id] = pool.splice(idx, 1);
      if (id === undefined) break;
      let level = 1;
      if (randomChance(this.modifiers.bonusStrengthenChance)) level += 1;
      selector.push(new StarTowerPotentialInfo(id, level));
    }
    if (selector.length === 0) return null;
    return new StarTowerPotentialCase(this, true, selector);
  }

  getRandomSubNoteId(excludeIds?: ReadonlySet<number>): number {
    const groupId = this.data.SubNoteSkillDropGroupId;
    const weights = new IntMap();
    for (let i = 0; i < this.charIds.length; i++) {
      const ch = this.getCharByIndex(i);
      if (!ch) continue;
      const subNoteId = ElementType.getByValue(ch.data.EET)?.subNoteSkillItemId ?? 0;
      if (subNoteId <= 0) continue;
      weights.set(subNoteId, weights.get(subNoteId) + (i === 0 ? 2 : 1));
    }
    return SubNoteSkillDropGroupDef.getRandomDrop(groupId, weights, excludeIds, this.manager.host.gameData);
  }

  createExit(outCases?: StarTowerRoomCase[]): StarTowerBaseCase | null {
    return this.room.addCase(
      new StarTowerDoorCase(this.floorCount + 1, this.getNextStageData()),
      outCases
    );
  }

  handleInteract(req: StarTowerInteractReq): StarTowerInteractResp {
    let rsp = create(StarTowerInteractRespSchema, { Id: req.Id });
    const originRoom = this.room;
    const towerCase = originRoom.getCase(req.Id);

    if (towerCase) {
      rsp = towerCase.interact(req, rsp);
      if (towerCase.removeAfterInteract()) {
        originRoom.cases.delete(req.Id);
      }
    } else {
      rsp.NilResp = create(NilSchema);
    }

    const data = create(TowerChangeDataSchema);
    if (this.newInfos.size > 0) {
      for (const [Tid, Qty] of this.newInfos.entries()) {
        data.Infos.push(create(SubNoteSkillInfoSchema, { Tid, Qty }));
      }
      this.refreshSecondarySkills(data);
      this.newInfos.clear();
    }
    rsp.Data = data;
    if (!rsp.Change) rsp.Change = create(ChangeInfoSchema);
    return rsp;
  }

  settle(rsp: StarTowerInteractResp, victory: boolean): StarTowerInteractResp {
    this.completed = true;
    this.manager.settleGame(victory);

    const settle = create(SettleDataRespSchema, {
      TotalTime: this.battleTime,
      Build: this.getBuild().toProto(),
      Reward: this.getNpcAffinityRewards(),
      Change: create(ChangeInfoSchema),
    });

    if (victory) {
      const tickets = this.modifiers.calculateTickets();
      settle.TowerRewards.push(create(ItemTplSchema, { Tid: 12, Qty: tickets }));
      this.manager.host.addWeeklyTowerTicketLog(tickets);
    }

    rsp.Settle = settle;
    return rsp;
  }

  private refreshSecondarySkills(data: TowerChangeData): void {
    const next = SecondarySkillDef.calculateSecondarySkills(
      this.discIds,
      this.items,
      this.manager.host.gameData
    );
    let newCount = 0;

    for (const id of next) {
      if (!this.secondarySkills.has(id)) {
        data.Secondaries.push(create(ActiveSecondaryChangeSchema, { SecondaryId: id, Active: true }));
        newCount++;
      }
    }
    for (const id of this.secondarySkills) {
      if (!next.has(id)) {
        data.Secondaries.push(create(ActiveSecondaryChangeSchema, { SecondaryId: id, Active: false }));
      }
    }

    this.secondarySkills = next;
    if (newCount > 0) {
      this.manager.host.trigger(QuestCondition.TowerSpecificSecondarySkillActivateTotal, newCount, 0, 0);
    }
  }

  private charToStarTowerProto(ch: GameCharacter): StarTowerChar {
    const gems = [];
    const preset = ch.getCurrentGemPreset();
    for (let i = 1; i <= preset.getLength(); i++) {
      const gemIdx = preset.getGemIndex(i);
      const gem = gemIdx >= 0 ? ch.getGemSlot(i)?.gems[gemIdx] : undefined;
      gems.push(
        create(StarTowerCharGemSchema, {
          SlotId: i,
          Attributes: gem ? [...gem.attributes] : [0, 0, 0, 0],
          OverlockCount: gem ? [...gem.overlock] : [0, 0, 0, 0],
        })
      );
    }
    return create(StarTowerCharSchema, {
      Id: ch.charId,
      Advance: ch.advanceLevel,
      Level: ch.level,
      AffinityLevel: ch.affinityLevel,
      TalentNodes: ch.talents.toByteArray(),
      SkillLvs: [...ch.skills],
      Gems: gems,
    });
  }

  private discToStarTowerProto(d: GameDisc): StarTowerDisc {
    return create(StarTowerDiscSchema, {
      Id: d.discId,
      Level: d.level,
      Phase: d.phase,
      Star: d.star,
    });
  }

  toProto(): StarTowerInfo {
    const chars: StarTowerChar[] = [];
    for (let i = 0; i < 3; i++) {
      const ch = this.getCharByIndex(i);
      chars.push(ch ? this.charToStarTowerProto(ch) : create(StarTowerCharSchema));
    }
    const discs: StarTowerDisc[] = [];
    for (let i = 0; i < 6; i++) {
      const d = this.getDiscByIndex(i);
      discs.push(d ? this.discToStarTowerProto(d) : create(StarTowerDiscSchema));
    }

    return create(StarTowerInfoSchema, {
      Meta: create(StarTowerMetaSchema, {
        Id: this.id,
        CharHp: this.charHp >= 0 ? this.charHp : 0,
        TeamLevel: this.teamLevel,
        NPCInteractions: this.npcInteractions,
        TotalTime: this.battleTime,
        BuildId: this.buildId,
        Chars: chars,
        Discs: discs,
        ActiveSecondaryIds: [...this.secondarySkills],
      }),
      Room: this.room.toProto(),
      Bag: create(StarTowerBagSchema, {
        Items: [...this.items.entries()].map(([Tid, Qty]) => create(TowerItemInfoSchema, { Tid, Qty })),
        Potentials: [...this.potentials.entries()].map(([Tid, Level]) =>
          create(PotentialInfoSchema, { Tid, Level })
        ),
        Res: [...this.res.entries()].map(([Tid, Qty]) => create(TowerResInfoSchema, { Tid, Qty })),
      }),
    });
  }

  getNpcAffinityRewards(): NPCAffinityLevelReward[] {
    const list: NPCAffinityLevelReward[] = [];
    for (const [npcId, increase] of this.npcAffinity.entries()) {
      const npc = this.getNpc(npcId);
      list.push(
        create(NPCAffinityLevelRewardSchema, {
          Change: create(NPCAffinityChangeSchema, {
            NPCId: npcId,
            Affinity: npc.affinity,
            Increase: increase,
          }),
        })
      );
    }
    return list;
  }
}
