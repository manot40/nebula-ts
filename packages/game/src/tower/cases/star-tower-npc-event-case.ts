import { create } from '@bufbuild/protobuf';
import { ItemSubType, type StarTowerEventDef } from '@nebula/model';
import {
  InteractSelectRespSchema,
  InteractSelectResp_SuccessSchema,
  NPCAffinityChangeSchema,
  NPCAffinityInfoSchema,
  SelectOptionsEventCaseDataSchema,
  type StarTowerRoomCase,
} from '@nebula/proto/gen/PublicStarTower_pb';
import type { StarTowerInteractReq, StarTowerInteractResp } from '@nebula/proto/gen/StarTowerInteract_pb';
import {
  TOWER_COIN_ITEM_ID,
  VITA_ENERGY_COST,
  VITA_ENERGY_ITEM_ID,
  randomChance,
  randomRange,
  shuffle,
} from '@nebula/shared';
import { PlayerChangeInfo } from '../../player/player-change-info';
import { AchievementCondition } from '../../achievement/achievement-condition';
import { CaseType } from './case-type';
import { StarTowerBaseCase } from './star-tower-base-case';

/** Ported from emu.nebula.game.tower.cases.StarTowerNpcEventCase. */
export class StarTowerNpcEventCase extends StarTowerBaseCase {
  readonly npcId: number;
  readonly eventId: number;
  readonly options: number[] = [];
  completed = false;

  constructor(npcId: number, event: StarTowerEventDef) {
    super();
    this.npcId = npcId;
    this.eventId = event.Id;

    const pool = event.getClonedOptionIds();
    const maxOptions = Math.min(pool.length, 4);
    for (let i = 0; i < maxOptions; i++) {
      const idx = Math.floor(Math.random() * pool.length);
      const [id] = pool.splice(idx, 1);
      if (id !== undefined) this.options.push(id);
    }

    if (this.eventId >= 114 && this.eventId <= 116 && this.options.length > 0) {
      const answerId = this.eventId * 100 + 3;
      if (!this.options.includes(answerId)) {
        this.options[0] = answerId;
      }
    }

    shuffle(this.options);
  }

  override getType(): CaseType {
    return CaseType.NpcEvent;
  }

  override removeAfterInteract(): boolean {
    return this.completed;
  }

  getOption(index: number): number {
    if (index < 0 || index >= this.options.length) return 0;
    return this.options[index] ?? 0;
  }

  override interact(req: StarTowerInteractReq, rsp: StarTowerInteractResp): StarTowerInteractResp {
    if (this.completed) return rsp;
    const select = req.SelectReq;
    if (!select) return rsp;

    const option = this.getOption(select.Index);
    const success = create(InteractSelectResp_SuccessSchema);
    const change = new PlayerChangeInfo();
    let completed = true;

    switch (option) {
      case 10101:
        if (this.spendCoin(100, change)) this.addPotentialSelector(rsp);
        else completed = false;
        break;
      case 10102:
        if (this.spendCoin(120, change)) this.addPotentialSelector(rsp);
        else completed = false;
        break;
      case 10103:
        this.addCoin(30, change);
        break;
      case 10201:
        if (this.spendCoin(120, change)) this.addPotentialSelector(rsp, this.getRandomSupportCharId());
        else completed = false;
        break;
      case 10202:
        if (this.spendCoin(160, change)) this.addPotentialSelector(rsp, this.getMainCharId());
        else completed = false;
        break;
      case 10203:
      case 10402:
        if (this.spendCoin(200, change)) this.addRarePotentialSelector(rsp);
        else completed = false;
        break;
      case 10204:
      case 10302:
      case 10303:
      case 10403:
      case 10503:
      case 10603:
      case 10809:
      case 12802:
        this.addCoin(30, change);
        break;
      case 10301:
        if (this.spendRandomSubNotes(5, change)) this.addCoin(150, change);
        else completed = false;
        break;
      case 10401:
        if (this.spendRandomSubNotes(10, change)) this.addRarePotentialSelector(rsp);
        else completed = false;
        break;
      case 10501:
        this.addCoin(randomChance(0.5) ? 200 : -100, change);
        break;
      case 10502:
        this.addCoin(randomChance(0.3) ? 650 : -200, change);
        break;
      case 10601:
        if (randomChance(0.5)) this.addRarePotentialSelector(rsp);
        break;
      case 10602:
        this.addPotentialSelector(rsp);
        break;
      case 10701:
      case 10702:
      case 10703:
      case 10704:
      case 10705:
      case 10706:
      case 10707:
        this.game.addItem((option % 100) + 90010, 5, change);
        break;
      case 10708:
        this.game.addItem(this.game.getRandomSubNoteId(), 5, change);
        break;
      case 10801:
      case 10802:
      case 10803:
      case 10804:
      case 10805:
      case 10806:
      case 10807:
        if (this.spendCoin(140, change)) this.game.addItem((option % 100) + 90010, 10, change);
        else completed = false;
        break;
      case 10808:
        if (this.spendCoin(90, change)) this.game.addItem(this.game.getRandomSubNoteId(), 10, change);
        else completed = false;
        break;
      case 11401:
      case 11402:
      case 11403:
      case 11404:
      case 11405:
        if (option === 11403) this.game.addItem(this.game.getRandomSubNoteId(), 10, change);
        else success.OptionsParamId = 100140101;
        break;
      case 11501:
      case 11502:
      case 11503:
      case 11504:
      case 11505:
        if (option === 11503) this.addPotentialSelector(rsp);
        else success.OptionsParamId = 100140101;
        break;
      case 11601:
      case 11602:
      case 11603:
      case 11604:
      case 11605:
        if (option === 11603) this.addRarePotentialSelector(rsp);
        else success.OptionsParamId = 100140101;
        break;
      case 12601:
      case 12701:
        this.addPotentialSelector(rsp, this.getRandomSupportCharId());
        break;
      case 12702:
        this.game.addItem(this.game.getRandomSubNoteId(), 5, change);
        break;
      case 12801:
        this.addRarePotentialSelector(rsp, this.getRandomSupportCharId());
        break;
      default:
        break;
    }

    if (select.Auto) {
      this.game.manager.host.removeItem(VITA_ENERGY_ITEM_ID, VITA_ENERGY_COST, change);
    }

    rsp.Change = change.toProto();
    success.OptionsResult = completed;
    this.completed = completed;

    if (completed) {
      this.game.manager.host.triggerAchievement(AchievementCondition.TowerEventTimes, 1, 0, 0);
      const npc = this.game.getNpc(this.npcId);
      const affinityIncrease = npc.addAffinity(100);
      this.game.onNpcAffinityIncrease(this.npcId, affinityIncrease);
      success.AffinityChange.push(
        create(NPCAffinityChangeSchema, {
          NPCId: npc.id,
          Affinity: npc.affinity,
          Increase: affinityIncrease,
        })
      );
    }

    rsp.SelectResp = create(InteractSelectRespSchema, { Resp: success });
    return rsp;
  }

  private spendCoin(amount: number, change: PlayerChangeInfo): boolean {
    if (this.game.getResCount(TOWER_COIN_ITEM_ID) < amount) return false;
    this.addCoin(-amount, change);
    return true;
  }

  private spendRandomSubNotes(amount: number, change: PlayerChangeInfo): boolean {
    const owned: Array<[number, number]> = [];
    let total = 0;
    for (const [tid, qty] of this.game.items.entries()) {
      if (qty <= 0) continue;
      if (this.game.manager.host.gameData.itemDataTable.get(tid)?.Stype !== ItemSubType.SubNoteSkill) {
        continue;
      }
      owned.push([tid, qty]);
      total += qty;
    }
    if (total < amount) return false;

    const singles = owned.filter(([, qty]) => qty >= amount);
    if (singles.length > 0) {
      const pick = singles[Math.floor(Math.random() * singles.length)]!;
      this.game.addItem(pick[0], -amount, change);
      return true;
    }

    shuffle(owned);
    let remaining = amount;
    for (const [tid, qty] of owned) {
      if (remaining <= 0) break;
      const take = Math.min(qty, remaining);
      this.game.addItem(tid, -take, change);
      remaining -= take;
    }
    return true;
  }

  private addCoin(amount: number, change: PlayerChangeInfo): void {
    this.game.addItem(TOWER_COIN_ITEM_ID, amount, change);
  }

  private addPotentialSelector(rsp: StarTowerInteractResp, charId = 0): void {
    this.room.addCase(this.game.createPotentialSelector(charId), rsp.Cases);
  }

  private addRarePotentialSelector(rsp: StarTowerInteractResp, charId?: number): void {
    const resolved = charId ?? this.game.getRandomCharIdForRarePotential();
    let selector = this.game.createPotentialSelector(resolved, true);
    if (!selector) selector = this.game.createPotentialSelector(resolved, false);
    this.room.addCase(selector, rsp.Cases);
  }

  private getMainCharId(): number {
    return this.game.charIds[0] ?? 0;
  }

  private getRandomSupportCharId(): number {
    const idx = randomRange(1, 2);
    return this.game.charIds[idx] ?? this.game.charIds[0] ?? 0;
  }

  override encodeProto(proto: StarTowerRoomCase): void {
    const npc = this.game.getNpc(this.npcId);
    proto.SelectOptionsEventCase = create(SelectOptionsEventCaseDataSchema, {
      EvtId: this.eventId,
      NPCId: this.npcId,
      Infos: [create(NPCAffinityInfoSchema, { NPCId: this.npcId, Affinity: npc.affinity })],
      Options: [...this.options],
    });
  }
}
