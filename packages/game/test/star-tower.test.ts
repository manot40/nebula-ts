import { describe, expect, test } from 'bun:test';
import { create } from '@bufbuild/protobuf';
import {
  AffinityQuestDef,
  CharPotentialDef,
  CharacterDef,
  DiscDef,
  GameData,
  ItemDef,
  ItemSubType,
  ItemType,
  NpcAffinityGroupDef,
  NpcAffinityPlotDef,
  PotentialDef,
  RoomType,
  StarTowerBookFateCardBundleDef,
  StarTowerBookFateCardDef,
  StarTowerBookFateCardQuestDef,
  StarTowerBuildRankDef,
  StarTowerDef,
  StarTowerEventDef,
  StarTowerFloorExpDef,
  StarTowerGrowthNodeDef,
  StarTowerNpcDef,
  StarTowerStageDef,
  StarTowerTeamExpDef,
  SubNoteSkillDropGroupDef,
  TowerVitaOptionDef,
  type GameDoc,
  type GameStore,
} from '@nebula/model';
import { StarTowerApplyReqSchema } from '@nebula/proto/gen/StarTowerApply_pb';
import { StarTowerBuildGeneratorReqSchema } from '@nebula/proto/gen/StarTowerBuildGenerator_pb';
import { StarTowerInteractReqSchema } from '@nebula/proto/gen/StarTowerInteract_pb';
import {
  StarTowerBookCharPotentialSchema,
  StarTowerBookPotentialSchema,
} from '@nebula/proto/gen/PublicStarTower_pb';
import {
  FormationInfoSchema,
  ItemTplSchema,
  ItemTplsSchema,
  TowerVitaOptionSchema,
  TowerVitaProjectSchema,
} from '@nebula/proto/gen/Public_pb';
import {
  BUILD_MODIFIER_MIN_SCORE,
  BUILD_POTENTIAL_MODIFIER_ITEM_ID,
  loadConfig,
  TOWER_COIN_ITEM_ID,
  TOWER_EXPRESS_PASS_ID,
  VITA_ENERGY_ITEM_ID,
} from '@nebula/shared';
import {
  CaseType,
  Player,
  StarTowerBuild,
  StarTowerDoorCase,
  StarTowerHawkerCase,
  StarTowerNpcEventCase,
  StarTowerPotentialCase,
  StarTowerVitaOption,
  type PlayerAccount,
} from '../src/index';

class InMemoryGameStore implements GameStore {
  private readonly collections = new Map<string, Map<string, GameDoc>>();
  private seq = 1;

  private col(name: string): Map<string, GameDoc> {
    let m = this.collections.get(name);
    if (!m) {
      m = new Map();
      this.collections.set(name, m);
    }
    return m;
  }

  private key(id: unknown): string {
    return String(id);
  }

  async findOne(collection: string, filter: GameDoc): Promise<GameDoc | null> {
    for (const doc of this.col(collection).values()) {
      if (Object.entries(filter).every(([k, v]) => String(doc[k]) === String(v))) return doc;
    }
    return null;
  }

  async findMany(collection: string, filter: GameDoc): Promise<GameDoc[]> {
    const out: GameDoc[] = [];
    for (const doc of this.col(collection).values()) {
      if (Object.entries(filter).every(([k, v]) => String(doc[k]) === String(v))) out.push(doc);
    }
    return out;
  }

  async replaceOne(collection: string, id: number | string | bigint, doc: GameDoc): Promise<void> {
    this.col(collection).set(this.key(id), { ...doc, _id: id });
  }

  async updateFields(collection: string, id: number | string | bigint, fields: GameDoc): Promise<void> {
    const existing = this.col(collection).get(this.key(id)) ?? { _id: id };
    this.col(collection).set(this.key(id), { ...existing, ...fields });
  }

  async unsetField(collection: string, id: number | string | bigint, field: string): Promise<void> {
    const existing = this.col(collection).get(this.key(id));
    if (existing) delete existing[field];
  }

  async addToSet(
    collection: string,
    id: number | string | bigint,
    field: string,
    value: unknown
  ): Promise<void> {
    const existing = this.col(collection).get(this.key(id)) ?? { _id: id };
    const arr = Array.isArray(existing[field]) ? [...(existing[field] as unknown[])] : [];
    if (!arr.includes(value)) arr.push(value);
    existing[field] = arr;
    this.col(collection).set(this.key(id), existing);
  }

  async deleteOne(collection: string, id: number | string | bigint): Promise<boolean> {
    return this.col(collection).delete(this.key(id));
  }

  async deleteMany(collection: string, filter: GameDoc): Promise<number> {
    let count = 0;
    for (const [k, doc] of this.col(collection).entries()) {
      if (Object.entries(filter).every(([fk, fv]) => String(doc[fk]) === String(fv))) {
        this.col(collection).delete(k);
        count++;
      }
    }
    return count;
  }

  async getNextObjectId(): Promise<number> {
    return this.seq++;
  }

  async deletePlayer(uid: number): Promise<void> {
    await this.deleteMany('builds', { playerUid: uid });
    await this.deleteMany('presets', { playerUid: uid });
  }

  async searchPlayersByName(): Promise<GameDoc[]> {
    return [];
  }
}

function buildGameData(): GameData {
  const gd = new GameData();

  const itemDefs: Array<[number, number, number]> = [
    [1, ItemType.Res, 0],
    [2, ItemType.Res, 0],
    [11, ItemType.Res, ItemSubType.Res],
    [12, ItemType.Res, 0],
    [29, ItemType.Item, 0],
    [30, ItemType.Item, 0],
    [42, ItemType.Res, 0],
    [1001, ItemType.Item, 0],
    [1002, ItemType.Item, 0],
    [90011, ItemType.RogueItem, ItemSubType.SubNoteSkill],
    [90012, ItemType.RogueItem, ItemSubType.SubNoteSkill],
    [90013, ItemType.RogueItem, ItemSubType.SubNoteSkill],
    [5001, ItemType.RogueItem, ItemSubType.Potential],
    [5002, ItemType.RogueItem, ItemSubType.Potential],
    [5003, ItemType.RogueItem, ItemSubType.SpecificPotential],
  ];
  for (const [id, type, subType] of itemDefs) {
    const def = new ItemDef();
    def.Id = id;
    def.Type = type;
    def.Stype = subType;
    def.onLoad();
    gd.itemDataTable.add(def);
  }

  for (const charId of [101, 102, 103]) {
    const ch = new CharacterDef();
    ch.Id = charId;
    ch.EET = 1;
    ch.Available = true;
    gd.characterDataTable.add(ch);

    const cp = new CharPotentialDef();
    cp.Id = charId;
    cp.MasterNormalPotentialIds = [5001, 5002];
    cp.AssistNormalPotentialIds = [5001, 5002];
    cp.MasterSpecificPotentialIds = [5003];
    cp.AssistSpecificPotentialIds = [5003];
    gd.charPotentialDataTable.add(cp);
  }

  for (const discId of [201, 202, 203, 204, 205, 206]) {
    const d = new DiscDef();
    d.Id = discId;
    d.Available = true;
    gd.discDataTable.add(d);
  }

  const p1 = new PotentialDef();
  p1.Id = 5001;
  p1.CharId = 101;
  p1.BranchType = 3;
  p1.MaxLevel = 3;
  p1.BuildScore = [100, 200, 300];
  gd.potentialDataTable.add(p1);

  const p2 = new PotentialDef();
  p2.Id = 5002;
  p2.CharId = 101;
  p2.BranchType = 3;
  p2.MaxLevel = 3;
  p2.BuildScore = [50, 100, 150];
  gd.potentialDataTable.add(p2);

  const p3 = new PotentialDef();
  p3.Id = 5003;
  p3.CharId = 101;
  p3.BranchType = 1;
  p3.MaxLevel = 1;
  p3.BuildScore = [250];
  gd.potentialDataTable.add(p3);

  const tower = new StarTowerDef();
  tower.Id = 101;
  tower.GroupId = 1;
  tower.Difficulty = 1;
  tower.SubNoteSkillDropGroupId = 1;
  tower.FloorNum = [3, 1];
  tower.onLoad();
  gd.starTowerDataTable.add(tower);

  const stages: Array<[number, number, RoomType]> = [
    [1, 1, RoomType.BattleRoom],
    [1, 2, RoomType.EventRoom],
    [1, 3, RoomType.ShopRoom],
    [2, 1, RoomType.FinalBossRoom],
  ];
  for (const [stage, floor, roomType] of stages) {
    const st = new StarTowerStageDef();
    st.Id = 101 * 10000 + stage * 100 + floor;
    st.Stage = stage;
    st.Floor = floor;
    st.InteriorCurrencyQuantity = 100;
    st.RoomTypeValue = roomType;
    st.onLoad();
    gd.starTowerStageDataTable.add(st);
  }

  const floorExp = new StarTowerFloorExpDef();
  floorExp.Id = 1;
  floorExp.StarTowerId = 101;
  floorExp.Stage = 1;
  floorExp.NormalExp = 100;
  floorExp.EliteExp = 150;
  floorExp.BossExp = 200;
  floorExp.FinalBossExp = 250;
  gd.starTowerFloorExpDataTable.add(floorExp);

  for (let lv = 2; lv <= 5; lv++) {
    const exp = new StarTowerTeamExpDef();
    exp.Id = lv;
    exp.Level = lv;
    exp.NeedExp = 100;
    gd.starTowerTeamExpDataTable.add(exp);
  }

  const rank = new StarTowerBuildRankDef();
  rank.Id = 1;
  rank.MinGrade = 0;
  rank.Level = 1;
  rank.Rarity = 1;
  gd.starTowerBuildRankDataTable.add(rank);

  const gn = new StarTowerGrowthNodeDef();
  gn.Id = 10103;
  gn.Group = 1;
  gn.NodeId = 3;
  gn.ItemId1 = 1;
  gn.ItemQty1 = 10;
  gd.starTowerGrowthNodeDataTable.add(gn);

  const gn2 = new StarTowerGrowthNodeDef();
  gn2.Id = 10301;
  gn2.Group = 1;
  gn2.NodeId = 1;
  gn2.ItemId1 = 1;
  gn2.ItemQty1 = 5;
  gd.starTowerGrowthNodeDataTable.add(gn2);

  for (const sid of [90011, 90012, 90013]) {
    const drop = new SubNoteSkillDropGroupDef();
    drop.Id = sid;
    drop.GroupId = 1;
    drop.SubNoteSkillId = sid;
    drop.onLoad(gd);
  }

  const evt = new StarTowerEventDef();
  evt.Id = 101;
  evt.RelatedNPCs = [9101];
  evt.optionIds = [10103];
  gd.starTowerEventDataTable.add(evt);

  const npc = new StarTowerNpcDef();
  npc.Id = 9101;
  npc.AffinityGroupId = 1;
  gd.starTowerNpcDataTable.add(npc);

  const aff1 = new NpcAffinityGroupDef();
  aff1.Id = 101;
  aff1.Level = 1;
  aff1.AffinityValue = 100;
  aff1.AffinityGroupId = 1;
  gd.npcAffinityGroupDataTable.add(aff1);

  const plot = new NpcAffinityPlotDef();
  plot.Id = 7001;
  plot.NPCId = 9101;
  plot.AffinityLevel = 1;
  plot.ItemId = 2;
  plot.ItemQty = 50;
  gd.npcAffinityPlotDataTable.add(plot);

  const opt = new TowerVitaOptionDef();
  opt.Id = 1;
  opt.OptionType = 1;
  gd.towerVitaOptionDataTable.add(opt);

  const bundle = new StarTowerBookFateCardBundleDef();
  bundle.Id = 101;
  bundle.BundleId = 101;
  gd.starTowerBookFateCardBundleDataTable.add(bundle);

  const fc = new StarTowerBookFateCardDef();
  fc.Id = 98001;
  fc.BundleId = 101;
  gd.starTowerBookFateCardDataTable.add(fc);

  const fcq = new StarTowerBookFateCardQuestDef();
  fcq.Id = 10101;
  fcq.BundleId = 101;
  fcq.FinishType = 2;
  fcq.FinishParams = '[98001]';
  fcq.Tid1 = 2;
  fcq.Qty1 = 10;
  fcq.onLoad();
  gd.starTowerBookFateCardQuestDataTable.add(fcq);

  return gd;
}

function createPlayer(gameStore = new InMemoryGameStore(), gameData = buildGameData()): Player {
  const config = loadConfig({
    NEBULA_DB_ACCOUNT_URL: 'mongodb://localhost:27017/nebula_acc',
    NEBULA_DB_GAME_URL: 'mongodb://localhost:27017/nebula_game',
  });
  const account: PlayerAccount = {
    uid: 'acc-1',
    reservedPlayerUid: 1001,
  };
  const player = Player.createNew({ gameStore, gameData, config }, 1001, account, 'Tester', true);
  player.inventory.addItem(1, 1000);
  player.inventory.addItem(2, 100);
  for (const cid of [101, 102, 103]) player.characters.addCharacter(cid);
  for (const did of [201, 202, 203, 204, 205, 206]) player.characters.addDisc(did);
  player.formations.updateFormation(
    create(FormationInfoSchema, {
      Number: 1,
      CharIds: [101, 102, 103],
      DiscIds: [201, 202, 203, 204, 205, 206],
    })
  );
  return player;
}

describe('StarTowerManager & StarTowerGame', () => {
  test('room/case transitions battle -> potential -> event -> hawker -> door -> finish', async () => {
    const store = new InMemoryGameStore();
    const player = createPlayer(store);
    await player.starTowerManager.loadFromDatabase();

    // Unlock growth node 10103 (+50 starting coin)
    expect(player.starTowerManager.unlockGrowthNode(10103)).not.toBeNull();
    expect(player.starTowerManager.hasGrowthNode(10103)).toBe(true);

    const applyReq = create(StarTowerApplyReqSchema, { Id: 101, FormationId: 1 });
    const applyChange = player.starTowerManager.apply(applyReq);
    expect(applyChange).not.toBeNull();
    const game = player.starTowerManager.game!;
    expect(game.getResCount(TOWER_COIN_ITEM_ID)).toBe(50);
    expect(game.room.getType()).toBe(RoomType.BattleRoom);

    // Win battle 1 -> generates potential selector (or rare selector)
    const battleCase = [...game.room.cases.values()].find((c) => c.getType() === CaseType.Battle)!;
    const bRsp = game.handleInteract(
      create(StarTowerInteractReqSchema, {
        Id: battleCase.id,
        BattleEndReq: { Victory: { Time: 12 } },
      })
    );
    expect(bRsp.BattleEndResp?.Victory?.Lv).toBeGreaterThanOrEqual(2);
    expect(game.getResCount(TOWER_COIN_ITEM_ID)).toBe(150);

    // Pick potentials until door case appears
    let guard = 0;
    while (!game.room.hasDoor && guard++ < 10) {
      const potCase = [...game.room.cases.values()].find((c) => c instanceof StarTowerPotentialCase) as
        StarTowerPotentialCase | undefined;
      expect(potCase).toBeDefined();
      game.handleInteract(
        create(StarTowerInteractReqSchema, {
          Id: potCase!.id,
          SelectReq: { Index: 0 },
        })
      );
    }
    expect(game.room.hasDoor).toBe(true);

    // Door -> Event room
    const door1 = [...game.room.cases.values()].find((c) => c instanceof StarTowerDoorCase)!;
    game.handleInteract(create(StarTowerInteractReqSchema, { Id: door1.id, EnterReq: {} }));
    expect(game.room.getType()).toBe(RoomType.EventRoom);

    const evtCase = [...game.room.cases.values()].find(
      (c) => c instanceof StarTowerNpcEventCase
    ) as StarTowerNpcEventCase;
    const evtRsp = game.handleInteract(
      create(StarTowerInteractReqSchema, { Id: evtCase.id, SelectReq: { Index: 0 } })
    );
    expect(evtRsp.SelectResp?.Resp?.OptionsResult).toBe(true);
    expect(player.starTowerManager.receiveNpcAffinityPlotReward(7001)).not.toBeNull();
    expect(player.starTowerManager.receiveNpcAffinityPlotReward(7001)).toBeNull();

    // Door -> Hawker room
    const door2 = [...game.room.cases.values()].find((c) => c instanceof StarTowerDoorCase)!;
    game.handleInteract(create(StarTowerInteractReqSchema, { Id: door2.id, EnterReq: {} }));
    expect(game.room.getType()).toBe(RoomType.ShopRoom);
    const hawker = [...game.room.cases.values()].find(
      (c) => c instanceof StarTowerHawkerCase
    ) as StarTowerHawkerCase;
    expect(hawker.goods.size).toBeGreaterThanOrEqual(1);

    // Door -> FinalBossRoom -> settle victory
    const door3 = [...game.room.cases.values()].find((c) => c instanceof StarTowerDoorCase)!;
    game.handleInteract(create(StarTowerInteractReqSchema, { Id: door3.id, EnterReq: {} }));
    expect(game.room.getType()).toBe(RoomType.FinalBossRoom);

    const bossCase = [...game.room.cases.values()].find((c) => c.getType() === CaseType.Battle)!;
    game.handleInteract(
      create(StarTowerInteractReqSchema, {
        Id: bossCase.id,
        BattleEndReq: { Victory: { Time: 25 } },
      })
    );
    guard = 0;
    while (!game.room.hasDoor && guard++ < 15) {
      const potCase = [...game.room.cases.values()].find((c) => c instanceof StarTowerPotentialCase) as
        StarTowerPotentialCase | undefined;
      if (!potCase) break;
      game.handleInteract(create(StarTowerInteractReqSchema, { Id: potCase.id, SelectReq: { Index: 0 } }));
    }
    expect(game.room.hasDoor).toBe(true);

    const finalDoor = [...game.room.cases.values()].find((c) => c instanceof StarTowerDoorCase)!;
    const settleRsp = game.handleInteract(
      create(StarTowerInteractReqSchema, { Id: finalDoor.id, EnterReq: {} })
    );
    expect(settleRsp.Settle?.Build?.Brief?.Id).toBeGreaterThan(0n);
    expect(player.starTowerManager.game).toBeNull();
    expect(player.starTowerManager.lastBuild).not.toBeNull();

    // Save build and verify CharacterHost.getBuilds() sees it
    const saveChange = player.starTowerManager.saveBuild(false, 'First Build', false);
    expect(saveChange).not.toBeNull();
    expect(player.starTowerManager.getBuilds().size).toBe(1);
    const saved = [...player.starTowerManager.getBuilds().values()][0]!;
    expect(player.starTowerManager.hasBuild(saved.uid)).toBe(true);
    const qDef = new AffinityQuestDef();
    qDef.CompleteCond = 526;
    qDef.params = [0, 1, 0];
    expect(player.characters.getCharacterById(101)!.getAffinityQuestProgress(qDef)).toEqual([1, 1]);
  });

  test('giveUp, discard, lock, preset CRUD, vita projects persist without corrupting active runs', async () => {
    const store = new InMemoryGameStore();
    const player = createPlayer(store);
    await player.starTowerManager.loadFromDatabase();

    // Give up produces lastBuild and clears active run
    expect(
      player.starTowerManager.apply(create(StarTowerApplyReqSchema, { Id: 101, FormationId: 1 }))
    ).not.toBeNull();
    const givenUp = player.starTowerManager.settleGame(false);
    expect(givenUp).not.toBeNull();
    expect(player.starTowerManager.game).toBeNull();
    expect(player.starTowerManager.saveBuild(false, 'Keep', false)).not.toBeNull();

    const build = [...player.starTowerManager.getBuilds().values()][0] as StarTowerBuild;
    build.setDiscard(true);
    expect(build.discard).toBe(true);
    build.setLock(true);
    expect(build.lock).toBe(true);
    expect(build.discard).toBe(false);

    // Preset CRUD
    const preset = player.starTowerManager.importPreset('My Preset', true, [
      create(StarTowerBookCharPotentialSchema, {
        CharId: 101,
        Potentials: [create(StarTowerBookPotentialSchema, { Id: 5001, Level: 2 })],
      }),
    ]);
    expect(preset).not.toBeNull();
    expect(player.starTowerManager.getPresets().size).toBe(1);
    preset!.setName('Renamed');
    expect(preset!.name).toBe('Renamed');
    expect(player.starTowerManager.deletePreset(preset!)).toBe(true);
    expect(player.starTowerManager.getPresets().size).toBe(0);

    // Vita projects & energy
    const proj = player.starTowerManager.updateVitaProject(
      create(TowerVitaProjectSchema, {
        Id: 2,
        Name: 'Auto Plan',
        Options: [create(TowerVitaOptionSchema, { Id: 1, Boolean: true })],
      })
    );
    expect(proj).not.toBeNull();
    expect(player.starTowerManager.selectVitaProject(2)).toBe(true);
    expect(player.starTowerManager.getVitaData().getSelectedProjectId()).toBe(2);
    expect(player.starTowerManager.renameVitaProject(2, 'Renamed Plan')?.name).toBe('Renamed Plan');
    expect(player.starTowerManager.getVitaData().getEnergy()).toBe(0);
    player.inventory.addItem(VITA_ENERGY_ITEM_ID, 50);
    expect(player.starTowerManager.getVitaData().getEnergy()).toBe(50);

    await player.flushWrites();
    const buildsInStore = await store.findMany('builds', { playerUid: 1001 });
    expect(buildsInStore.length).toBe(1);
  });

  test('regular potentials allow level 6 in generateBuild, modifyBuildPotentials, and presets', async () => {
    const store = new InMemoryGameStore();
    const gd = buildGameData();
    const modItem = new ItemDef();
    modItem.Id = BUILD_POTENTIAL_MODIFIER_ITEM_ID;
    modItem.Type = ItemType.Item;
    modItem.onLoad();
    gd.itemDataTable.add(modItem);

    const player = createPlayer(store, gd);
    await player.starTowerManager.loadFromDatabase();
    player.inventory.addItem(TOWER_EXPRESS_PASS_ID, 2);
    player.inventory.addItem(BUILD_POTENTIAL_MODIFIER_ITEM_ID, 1);

    const genChange = player.starTowerManager.generateBuild(
      create(StarTowerBuildGeneratorReqSchema, {
        Name: 'Lv6',
        DiscIds: [201, 202, 203],
        CharPotentials: [
          create(StarTowerBookCharPotentialSchema, {
            CharId: 101,
            Potentials: [
              create(StarTowerBookPotentialSchema, { Id: 5001, Level: 5 }),
              create(StarTowerBookPotentialSchema, { Id: 5002, Level: 2 }),
            ],
          }),
          create(StarTowerBookCharPotentialSchema, { CharId: 102 }),
          create(StarTowerBookCharPotentialSchema, { CharId: 103 }),
        ],
      })
    );
    expect(genChange).not.toBeNull();
    const build = [...player.starTowerManager.getBuilds().values()][0]!;
    expect(build.potentials.get(5001)).toBe(5);

    build.score = BUILD_MODIFIER_MIN_SCORE;
    const modChange = player.starTowerManager.modifyBuildPotentials(
      build.uid,
      create(ItemTplsSchema, {
        Items: [create(ItemTplSchema, { Tid: 5001, Qty: 1 }), create(ItemTplSchema, { Tid: 5002, Qty: -1 })],
      })
    );
    expect(modChange).not.toBeNull();
    expect(build.potentials.get(5001)).toBe(6);

    const preset = player.starTowerManager.importPreset('Lv6 Preset', false, [
      create(StarTowerBookCharPotentialSchema, {
        CharId: 101,
        Potentials: [create(StarTowerBookPotentialSchema, { Id: 5001, Level: 6 })],
      }),
    ]);
    expect(preset?.charPotentials.get(101)?.get(5001)).toBe(6);
  });

  test('CharHp preserves -1 sentinel before sync, VitaOption checks proto2 presence, isNewPotential handles unowned', async () => {
    const store = new InMemoryGameStore();
    const gd = buildGameData();
    const intOpt = new TowerVitaOptionDef();
    intOpt.Id = 2;
    intOpt.OptionType = 2;
    gd.towerVitaOptionDataTable.add(intOpt);

    const unownedPot = new PotentialDef();
    unownedPot.Id = 9999;
    unownedPot.CharId = 999;
    unownedPot.BranchType = 3;
    unownedPot.MaxLevel = 3;
    gd.potentialDataTable.add(unownedPot);

    const player = createPlayer(store, gd);
    await player.starTowerManager.loadFromDatabase();

    // Unowned character potential counts as new (matches Java PlayerProgress.isNewPotential)
    expect(player.starTowerManager.isNewPotential(9999)).toBe(true);

    // VitaOption requires explicit proto2 scalar presence
    expect(StarTowerVitaOption.fromProto(create(TowerVitaOptionSchema, { Id: 1 }), gd)).toBeNull();
    expect(
      StarTowerVitaOption.fromProto(create(TowerVitaOptionSchema, { Id: 1, Boolean: false }), gd)
        ?.booleanValue
    ).toBe(false);
    expect(StarTowerVitaOption.fromProto(create(TowerVitaOptionSchema, { Id: 2 }), gd)).toBeNull();
    expect(
      StarTowerVitaOption.fromProto(create(TowerVitaOptionSchema, { Id: 2, Integer: 0 }), gd)?.integerValue
    ).toBe(0);

    // Uninitialized CharHp serializes as -1 (0xffffffff) until synced
    expect(
      player.starTowerManager.apply(create(StarTowerApplyReqSchema, { Id: 101, FormationId: 1 }))
    ).not.toBeNull();
    const game = player.starTowerManager.game!;
    expect(game.toProto().Meta?.CharHp).toBe(0xffffffff);
    game.charHp = 1234;
    expect(game.toProto().Meta?.CharHp).toBe(1234);

    // Missing stage data returns null instead of throwing
    const badTower = new StarTowerDef();
    badTower.Id = 999;
    badTower.GroupId = 1;
    badTower.Difficulty = 1;
    badTower.FloorNum = [1];
    badTower.onLoad();
    gd.starTowerDataTable.add(badTower);
    expect(
      player.starTowerManager.apply(create(StarTowerApplyReqSchema, { Id: 999, FormationId: 1 }))
    ).toBeNull();
  });
});
