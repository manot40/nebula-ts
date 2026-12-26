import { describe, expect, test } from 'bun:test';
import {
  AffinityLevelDef,
  AffinityQuestDef,
  CharGemAttrValueDef,
  CharGemDef,
  CharGemSlotControlDef,
  CharGradeDef,
  CharItemExpDef,
  CharRaritySequenceDef,
  CharacterAdvanceDef,
  CharacterArchiveDef,
  CharacterDef,
  CharacterSkillUpgradeDef,
  CharacterUpgradeDef,
  DatingCharacterEventDef,
  DatingEventType,
  DiscDef,
  DiscItemExpDef,
  DiscPromoteDef,
  DiscPromoteLimitDef,
  DiscStrengthenDef,
  ElementType,
  GameData,
  ItemDef,
  ItemType,
  PlotDef,
  StarTowerBookPotentialRewardDef,
  TalentDef,
  TalentGroupDef,
  type GameDoc,
  type GameDocId,
  type GameStore,
} from '@nebula/model';
import { GOLD_ITEM_ID, ItemParamMap } from '@nebula/shared';
import {
  CharacterStorage,
  GameCharacter,
  GameDisc,
  Inventory,
  type CharacterHost,
  type InventoryHost,
} from '../src/index';

function makeTestEnv() {
  const gd = new GameData();

  const addItem = (id: number, itemType: ItemType, rarity = 1) => {
    const d = new ItemDef();
    d.Id = id;
    d.Type = itemType;
    d.Rarity = rarity;
    d.itemType = itemType;
    gd.itemDataTable.add(d);
  };
  addItem(GOLD_ITEM_ID, ItemType.Res);
  addItem(5001, ItemType.Item); // char exp item
  addItem(5002, ItemType.Item); // adv mat
  addItem(5003, ItemType.Item); // skill mat
  addItem(5004, ItemType.Item); // char fragment
  addItem(5005, ItemType.Item); // disc exp item
  addItem(5006, ItemType.Item); // disc transform
  addItem(5007, ItemType.Item); // disc promote mat
  addItem(5008, ItemType.Item); // gem cost
  addItem(2, ItemType.Res); // reward dust
  addItem(211001, ItemType.Disc, 1);

  const grade = new CharGradeDef();
  grade.Grade = 1;
  grade.FragmentsQty = 6;
  gd.charGradeDataTable.add(grade);

  const charDef = new CharacterDef();
  charDef.Id = 103;
  charDef.Available = true;
  charDef.Grade = 1;
  charDef.DefaultSkinId = 10301;
  charDef.AdvanceSkinId = 10302;
  charDef.AdvanceSkinUnlockLevel = 1;
  charDef.AdvanceGroup = 1;
  charDef.SkillsUpgradeGroup = [10, 11, 12, 13, 14];
  charDef.FragmentsId = 5004;
  charDef.GemSlots = [1, 2, 3];
  charDef.elementType = ElementType.FIRE;
  gd.characterDataTable.add(charDef);

  for (let lv = 2; lv <= 20; lv++) {
    const u = new CharacterUpgradeDef();
    u.Level = lv;
    u.Exp = 100;
    gd.characterUpgradeDataTable.add(u);
  }
  const expItem = new CharItemExpDef();
  expItem.ItemId = 5001;
  expItem.ExpValue = 100;
  gd.charItemExpDataTable.add(expItem);

  const seq1 = new CharRaritySequenceDef();
  seq1.Id = 1;
  seq1.Grade = 1;
  seq1.AdvanceLvl = 1;
  seq1.WorldClassLimit = 1;
  gd.charRaritySequenceDataTable.add(seq1);

  const adv1 = new CharacterAdvanceDef();
  adv1.Id = 101;
  adv1.Group = 1;
  adv1.AdvanceLvl = 1;
  adv1.materials = ItemParamMap.of(5002, 1);
  gd.characterAdvanceDataTable.add(adv1);

  const sk = new CharacterSkillUpgradeDef();
  sk.upgradeId = 1001;
  sk.Group = 10;
  sk.AdvanceNum = 1;
  sk.materials = ItemParamMap.of(5003, 1);
  gd.characterSkillUpgradeDataTable.add(sk);

  const tg = new TalentGroupDef();
  tg.Id = 10301;
  tg.CharId = 103;
  const t1 = new TalentDef();
  t1.Id = 103011;
  t1.Index = 1;
  t1.Sort = 1;
  const t2 = new TalentDef();
  t2.Id = 103012;
  t2.Index = 2;
  t2.Sort = 10;
  const mainT = new TalentDef();
  mainT.Id = 103010;
  mainT.Index = 3;
  tg.talents = [t1, t2];
  tg.mainTalent = mainT;
  gd.talentGroupDataTable.add(tg);

  const aff1 = new AffinityLevelDef();
  aff1.AffinityLevel = 1;
  aff1.NeedExp = 100;
  gd.affinityLevelDataTable.add(aff1);

  const aq = new AffinityQuestDef();
  aq.Id = 10303;
  aq.CharId = 103;
  aq.CompleteCond = 13;
  aq.params = [103, 1];
  aq.AffinityExp = 100;
  charDef.affinityQuests.push(aq);
  gd.affinityQuestDataTable.add(aq);

  const archive = new CharacterArchiveDef();
  archive.Id = 1;
  archive.CharacterId = 103;
  archive.UnlockAffinityLevel = 1;
  archive.ArchReward = 2;
  archive.ArchRewardQuantity = 50;
  gd.characterArchiveDataTable.add(archive);

  const plot = new PlotDef();
  plot.Id = 10;
  plot.Char = 103;
  plot.UnlockAffinityLevel = 1;
  plot.rewards = ItemParamMap.of(2, 25);
  gd.plotDataTable.add(plot);

  const eventDef = new DatingCharacterEventDef();
  eventDef.Id = 103301;
  eventDef.DatingEventType = DatingEventType.LimitedLandmark;
  eventDef.DatingEventParams = [103, 8];
  eventDef.Reward = [2, 30];
  gd.datingCharacterEventDataTable.add(eventDef);

  const discDef = new DiscDef();
  discDef.Id = 211001;
  discDef.Available = true;
  discDef.StrengthenGroupId = 1;
  discDef.PromoteGroupId = 1;
  discDef.TransformItemId = 5006;
  discDef.ReadReward = [2, 10];
  gd.discDataTable.add(discDef);

  for (let lv = 2; lv <= 20; lv++) {
    const s = new DiscStrengthenDef();
    s.Id = 1000 + lv;
    s.Exp = 100;
    gd.discStrengthenDataTable.add(s);
  }
  const discExp = new DiscItemExpDef();
  discExp.ItemId = 5005;
  discExp.Exp = 100;
  gd.discItemExpDataTable.add(discExp);

  const pl = new DiscPromoteLimitDef();
  pl.Id = 1;
  pl.Rarity = 1;
  pl.Phase = 1;
  pl.WorldClassLimit = 1;
  gd.discPromoteLimitDataTable.add(pl);

  const pd = new DiscPromoteDef();
  pd.Id = 1001;
  pd.materials = ItemParamMap.of(5007, 1);
  gd.discPromoteDataTable.add(pd);

  const gemDef = new CharGemDef();
  gemDef.Id = 1;
  gemDef.GenerateCostTid = 5008;
  gemDef.RefreshCostTid = 5008;
  gemDef.OverlockCostTid = 5008;
  gd.charGemDataTable.add(gemDef);

  const attrVal = new CharGemAttrValueDef();
  attrVal.Id = 101;
  attrVal.OverlockCount = 1;
  gd.charGemAttrValueDataTable.add(attrVal);

  const gemCtrl = new CharGemSlotControlDef();
  gemCtrl.Id = 1;
  gemCtrl.UnlockLevel = 1;
  gemCtrl.GeneratenCostQty = 1;
  gemCtrl.RefreshCostQty = 1;
  gemCtrl.OverlockCostQty = 1;
  gemCtrl.OverlockDoraCostQty = 10;
  gemCtrl.LockableNum = 1;
  gemCtrl.LockItemTid = 5008;
  gemCtrl.LockItemQty = 1;
  gemCtrl.generateAttributes = () => ({ values: [101, 101, 101, 101] }) as never;
  gd.charGemSlotControlDataTable.add(gemCtrl);

  const docs = new Map<string, Map<string, GameDoc>>();
  const col = (name: string) => {
    let m = docs.get(name);
    if (!m) {
      m = new Map();
      docs.set(name, m);
    }
    return m;
  };
  const gameStore: GameStore = {
    async findOne(name, filter) {
      for (const d of col(name).values()) {
        if (Object.entries(filter).every(([k, v]) => d[k] === v)) return structuredClone(d);
      }
      return null;
    },
    async findMany(name, filter) {
      const out: GameDoc[] = [];
      for (const d of col(name).values()) {
        if (Object.entries(filter).every(([k, v]) => d[k] === v)) out.push(structuredClone(d));
      }
      return out;
    },
    async replaceOne(name, id: GameDocId, doc) {
      col(name).set(String(id), { ...structuredClone(doc), _id: id });
    },
    async updateFields() {},
    async unsetField() {},
    async addToSet() {},
    async deleteOne() {
      return false;
    },
    async deleteMany() {
      return 0;
    },
    async getNextObjectId() {
      return 1;
    },
    async deletePlayer() {},
    async searchPlayersByName() {
      return [];
    },
  };

  const pendingWrites: Array<() => Promise<void>> = [];
  const nextPackages: number[] = [];
  const triggered: Array<{ cond: number; progress: number; p1: number; p2: number }> = [];
  const toInvChar = (c: GameCharacter) => ({
    charId: c.charId,
    advance: c.advanceLevel,
    affinityLevel: c.affinityLevel,
    data: c.data,
    hasTalentBit: (idx: number) => c.hasTalentBit(idx),
  });
  const holder: { storage?: CharacterStorage } = {};

  const invHost: InventoryHost = {
    uid: 1,
    gameData: gd,
    titlePrefix: 1,
    titleSuffix: 2,
    queueWrite: (fn) => pendingWrites.push(fn),
    replaceOne: (c, id, d) => gameStore.replaceOne(c, id, d),
    updateFields: (c, id, f) => gameStore.updateFields(c, id, f),
    unsetField: (c, id, f) => gameStore.unsetField(c, id, f),
    addToSet: (c, id, f, v) => gameStore.addToSet(c, id, f, v),
    addNextPackage: (msgId) => nextPackages.push(msgId),
    trigger: (cond, progress, p1 = 0, p2 = 0) => triggered.push({ cond, progress, p1, p2 }),
    addEnergy: (_a, c) => c,
    addExp: (_a, c) => c,
    getEnergyBuyCount: () => 0,
    setEnergyBuyCount: () => {},
    getCharacters: () => [...holder.storage!.getCharacterCollection()].map(toInvChar),
    hasCharacter: (id) => holder.storage!.hasCharacter(id),
    getCharacterById: (id) => {
      const c = holder.storage!.getCharacterById(id);
      return c ? toInvChar(c) : undefined;
    },
    addCharacter: (def) => {
      const c = holder.storage!.addCharacter(def);
      return c ? toInvChar(c) : null;
    },
    hasDisc: (id) => holder.storage!.hasDisc(id),
    addDisc: (def) => holder.storage!.addDisc(def),
    setUpdateCharHandbook: (v) => {
      holder.storage!.updateCharHandbook = v;
    },
  };
  const inv = Inventory.createNew(invHost);

  const charHost: Omit<CharacterHost, 'level'> & { level: number } = {
    uid: 1,
    level: 5,
    gameData: gd,
    gameStore,
    inventory: inv,
    queueWrite: (fn) => pendingWrites.push(fn),
    addNextPackage: (msgId) => nextPackages.push(msgId),
    trigger: (cond, progress, p1 = 0, p2 = 0) => triggered.push({ cond, progress, p1, p2 }),
    getBuilds: () => [],
  };
  const storage = new CharacterStorage(charHost);
  holder.storage = storage;

  return { gd, inv, storage, charHost, gameStore, pendingWrites, nextPackages, triggered };
}

describe('GameCharacter & GameDisc & CharacterStorage', () => {
  test('character upgrade, advance, skill, talent, affinity quest, archive, plot, dating event', () => {
    const { gd, inv, storage } = makeTestEnv();
    const ch = storage.addCharacter(103);
    expect(ch).toBeInstanceOf(GameCharacter);

    inv.addItem(5001, 2);
    inv.addItem(GOLD_ITEM_ID, 100);
    expect(ch!.upgrade(ItemParamMap.of(5001, 2))?.success).toBe(true);
    expect(ch!.level).toBe(3);

    inv.addItem(5002, 1);
    expect(ch!.advance()?.success).toBe(true);
    expect(ch!.advanceLevel).toBe(1);
    expect(ch!.skin).toBe(10302);

    inv.addItem(5003, 1);
    expect(ch!.upgradeSkill(0)?.success).toBe(true);
    expect(ch!.skills[0]).toBe(2);

    // Talent unlock consumes fragments and unlocks main talent when sort == 10
    inv.addItem(5004, 12);
    const talentChange = ch!.unlockTalent(gd.talentGroupDataTable.get(10301)!);
    expect(talentChange?.success).toBe(true);
    expect(talentChange?.extraData).toEqual([103011, 103012, 103010]);
    expect(ch!.talents.isSet(3)).toBe(true);
    expect(inv.getItemCount(5004)).toBe(0);

    // Affinity quest (cond 13: advance >= 1) completes, claims once, raises affinity to lv 1
    expect(ch!.receiveAffinityQuestReward(0)?.success).toBe(true);
    expect(ch!.affinityLevel).toBe(1);
    expect(ch!.receiveAffinityQuestReward(0)).toBeNull();

    expect(ch!.recvArchiveReward(gd.characterArchiveDataTable.get(1)!)).not.toBeNull();
    expect(ch!.recvArchiveReward(gd.characterArchiveDataTable.get(1)!)).toBeNull();
    expect(ch!.recvPlotReward(10).list.length).toBe(1);
    expect(inv.getResourceCount(2)).toBe(75);

    // Dating event reward claim once
    const ev = gd.datingCharacterEventDataTable.get(103301)!;
    expect(ch!.claimDatingEventReward(ev)).toBeNull();
    expect(ch!.addDatingEvent(103301)).toBe(true);
    expect(ch!.claimDatingEventReward(ev)).not.toBeNull();
    expect(ch!.claimDatingEventReward(ev)).toBeNull();
    expect(inv.getResourceCount(2)).toBe(105);
  });

  test('character gem generate, equip, lock, refresh, replace, overlock, revert', () => {
    const { inv, storage } = makeTestEnv();
    const ch = storage.addCharacter(103)!;
    inv.addItem(5008, 10);
    inv.addItem(GOLD_ITEM_ID, 100);

    const gen = ch.generateGem(1);
    expect(gen.extraData).toBeDefined();
    expect(ch.equipGem(0, 1, 0)).toBe(true);
    expect(ch.lockGem(1, 0, true)).toBe(true);
    expect(ch.getGemFromSlot(1, 0)?.locked).toBe(true);

    expect(ch.refreshGem(1, 0, [101])).not.toBeNull();
    expect(ch.replaceGemAttributes(1, 0)).toBe(true);
    expect(ch.overlockGem(1, 0, 0)).not.toBeNull();
    expect(ch.getGemFromSlot(1, 0)?.overlock[0]).toBe(1);
    expect(ch.revertOverlockGem(1, 0, 0)).not.toBeNull();
    expect(ch.getGemFromSlot(1, 0)?.overlock[0]).toBe(0);
  });

  test('disc upgrade, promote, limitBreak, limitBreakAllDiscs, and read reward', () => {
    const { inv, storage } = makeTestEnv();
    const disc = storage.addDisc(211001);
    expect(disc).toBeInstanceOf(GameDisc);

    inv.addItem(5005, 1);
    inv.addItem(GOLD_ITEM_ID, 100);
    expect(disc!.upgrade(ItemParamMap.of(5005, 1))?.success).toBe(true);
    expect(disc!.level).toBe(2);

    inv.addItem(5007, 1);
    expect(disc!.promote()?.success).toBe(true);
    expect(disc!.phase).toBe(1);

    inv.addItem(5006, 2);
    const lbChange = storage.limitBreakAllDiscs();
    expect((lbChange.extraData as GameDisc[]).length).toBe(1);
    expect(disc!.star).toBe(2);

    expect(disc!.receiveReadReward(1)).not.toBeNull();
    expect(disc!.receiveReadReward(1)).toBeNull();
    expect(inv.getResourceCount(2)).toBe(10);
  });

  test('checkPlayerState triggers disc achievements on hasAddedDisc and round-trips through store', async () => {
    const { storage, pendingWrites, triggered } = makeTestEnv();
    storage.addDisc(211001);
    expect(storage.hasAddedDisc).toBe(true);
    expect(storage.hasAddedChar).toBe(false);

    storage.checkPlayerState();
    expect(storage.hasAddedDisc).toBe(false);
    expect(triggered.some((t) => t.progress === 1)).toBe(true);

    for (const fn of pendingWrites) await fn();
  });

  test('character advance and disc promote read live host.level after level-up', () => {
    const { gd, inv, storage, charHost } = makeTestEnv();
    gd.charRaritySequenceDataTable.get(1)!.WorldClassLimit = 2;
    gd.discPromoteLimitDataTable.get(1)!.WorldClassLimit = 2;

    charHost.level = 1;
    const ch = storage.addCharacter(103)!;
    const disc = storage.addDisc(211001)!;

    inv.addItem(5001, 20);
    inv.addItem(5002, 1);
    inv.addItem(5005, 20);
    inv.addItem(5007, 1);
    inv.addItem(GOLD_ITEM_ID, 10000);
    ch.level = 10;
    disc.level = 10;

    expect(ch.advance()).toBeNull();
    expect(disc.promote()).toBeNull();

    charHost.level = 2;
    expect(ch.advance()?.success).toBe(true);
    expect(disc.promote()?.success).toBe(true);
  });

  test('potential book rewards use getRequiredPotentials() from StarTowerBookPotentialRewardDef', () => {
    const { gd, storage } = makeTestEnv();
    const ch = storage.addCharacter(103)!;
    const reward = new StarTowerBookPotentialRewardDef();
    reward.Id = 9001;
    reward.CharId = 103;
    reward.Sort = 1;
    reward.Params = '[1, 2]';
    reward.ItemId = 2;
    reward.ItemQty = 50;
    reward.onLoad(gd);

    expect(ch.hasPendingPotentialBookRewards()).toBe(false);
    expect(ch.setSeenPotential(10301, 1)).toBe(true);
    expect(ch.hasPendingPotentialBookRewards()).toBe(false);

    expect(ch.setSeenPotential(10302, 1)).toBe(true);
    expect(ch.hasPendingPotentialBookRewards()).toBe(true);

    const receivedIds: number[] = [];
    const rewards = ch.collectPotentialBookRewards(receivedIds);
    expect(receivedIds).toEqual([9001]);
    expect(rewards.get(2)).toBe(50);
    expect(ch.hasPendingPotentialBookRewards()).toBe(false);
  });

  test('fromDocument preserves opaque BSON _id on GameCharacter and GameDisc', () => {
    const { gd, inv, storage, gameStore } = makeTestEnv();
    const oid = { _bsontype: 'ObjectId', toString: () => '507f1f77bcf86cd799439011' };
    const charParent = {
      uid: 1,
      level: 5,
      gameData: gd,
      inventory: inv,
      queueWrite: () => {},
      replaceOne: (col: string, id: GameDocId, doc: GameDoc) => gameStore.replaceOne(col, id, doc),
      addNextPackage: () => {},
      trigger: () => {},
      triggerCharacterAchievements: () => {},
      setUpdateCharHandbook: () => {},
      getBuilds: () => [],
    };
    const discParent = {
      uid: 1,
      level: 5,
      gameData: gd,
      inventory: inv,
      queueWrite: () => {},
      replaceOne: (col: string, id: GameDocId, doc: GameDoc) => gameStore.replaceOne(col, id, doc),
      trigger: () => {},
    };
    expect(storage).toBeDefined();
    const ch = GameCharacter.fromDocument(
      { _id: oid, playerUid: 1, charId: 103 },
      charParent,
      gd.characterDataTable.get(103)!
    );
    const disc = GameDisc.fromDocument(
      { _id: oid, playerUid: 1, discId: 211001 },
      discParent,
      gd.discDataTable.get(211001)!
    );
    expect(ch.toDocument()._id).toBe(oid);
    expect(disc.toDocument()._id).toBe(oid);
  });
});
