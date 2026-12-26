import { describe, expect, test } from 'bun:test';
import { fromBinary } from '@bufbuild/protobuf';
import {
  CharGradeDef,
  CharacterDef,
  DiscDef,
  DropPkgDef,
  EnergyBuyDef,
  GameData,
  ItemDef,
  ItemSubType,
  ItemType,
  PlayerHeadDef,
  PlayerHeadFrameDef,
  ProductionDef,
  TalentDef,
  TalentGroupDef,
  TitleDef,
  type GameDoc,
} from '@nebula/model';
import { ItemSchema } from '@nebula/proto/gen/Public_pb';
import {
  FREE_STELLANITE_LUMINA_ITEM_ID,
  ItemParamMap,
  PAID_STELLANITE_LUMINA_ITEM_ID,
  STELLANITE_DUST_ITEM_ID,
  VITA_ENERGY_ITEM_ID,
  VITA_ENERGY_MAX,
} from '@nebula/shared';
import { Inventory, type InventoryHost } from '../src/index';

function makeItemDef(id: number, itemType: ItemType, opts: Partial<ItemDef> = {}): ItemDef {
  const def = new ItemDef();
  def.Id = id;
  def.Type = itemType;
  def.itemType = itemType;
  def.itemSubType = opts.itemSubType ?? ItemSubType.Item;
  if (opts.useParams) def.useParams = opts.useParams;
  if (opts.UseAction !== undefined) def.UseAction = opts.UseAction;
  if (opts.titleData) def.titleData = opts.titleData;
  return def;
}

function makeHost(gameData: GameData) {
  let energy = 100;
  let energyBuyCount = 0;
  let exp = 0;
  const writes: Array<{ op: string; fields: unknown }> = [];
  const nextPackages: number[] = [];
  const ownedChars = new Map<number, { advance: number; talentBits: Set<number> }>();
  const ownedDiscs = new Set<number>();

  const host: InventoryHost = {
    uid: 10001,
    gameData,
    titlePrefix: 1,
    titleSuffix: 2,
    queueWrite(fn) {
      void fn();
    },
    async replaceOne(_col, _id, doc) {
      writes.push({ op: 'replaceOne', fields: doc });
    },
    async updateFields(_col, _id, fields: GameDoc) {
      writes.push({ op: 'updateFields', fields });
    },
    async unsetField(_col, _id, field) {
      writes.push({ op: 'unsetField', fields: field });
    },
    async addToSet(_col, _id, field, value) {
      writes.push({ op: 'addToSet', fields: { field, value } });
    },
    addNextPackage(msgId) {
      nextPackages.push(msgId);
    },
    trigger() {},
    addEnergy(amount, change) {
      energy += amount;
      return change;
    },
    addExp(amount, change) {
      exp += amount;
      return change;
    },
    getEnergyBuyCount: () => energyBuyCount,
    setEnergyBuyCount(count) {
      energyBuyCount = count;
    },
    getCharacters: () => [],
    hasCharacter: (id) => ownedChars.has(id),
    getCharacterById: (id) => {
      const c = ownedChars.get(id);
      if (!c) return undefined;
      return {
        charId: id,
        advance: c.advance,
        hasTalentBit: (idx: number) => c.talentBits.has(idx),
        data: gameData.characterDataTable.get(id)!,
      };
    },
    addCharacter: (def) => {
      ownedChars.set(def.Id, { advance: 0, talentBits: new Set() });
      return null;
    },
    hasDisc: (id) => ownedDiscs.has(id),
    addDisc: (def) => {
      ownedDiscs.add(def.Id);
      return null;
    },
    setUpdateCharHandbook() {},
  };

  return {
    host,
    writes,
    nextPackages,
    ownedChars,
    ownedDiscs,
    getEnergy: () => energy,
    getExp: () => exp,
    getEnergyBuyCount: () => energyBuyCount,
  };
}

describe('Inventory', () => {
  test('adds, caps vita energy, removes, unsets zero entries, and tracks ChangeInfo', () => {
    const gd = new GameData();
    gd.itemDataTable.add(makeItemDef(1, ItemType.Res));
    gd.itemDataTable.add(makeItemDef(VITA_ENERGY_ITEM_ID, ItemType.Res));
    gd.itemDataTable.add(makeItemDef(500, ItemType.Item));

    const { host, writes } = makeHost(gd);
    const inv = Inventory.createNew(host);

    const c1 = inv.addItem(1, 500);
    expect(inv.getResourceCount(1)).toBe(500);
    expect(c1.list.length).toBe(1);
    expect(c1.list[0]!.typeUrl).toBe('type.googleapis.com/proto.Res');

    inv.addItem(VITA_ENERGY_ITEM_ID, VITA_ENERGY_MAX + 123);
    expect(inv.getResourceCount(VITA_ENERGY_ITEM_ID)).toBe(VITA_ENERGY_MAX);

    inv.addItem(500, 10);
    expect(inv.hasItem(500, 10)).toBe(true);
    expect(inv.hasItem(500, 11)).toBe(false);
    inv.removeItem(500, 10);
    expect(inv.getItemCount(500)).toBe(0);
    expect(writes.some((w) => w.op === 'unsetField' && w.fields === 'items.500')).toBe(true);
  });

  test('buyEnergy validates tiered pricing, affordability, and daily limit', () => {
    const gd = new GameData();
    gd.itemDataTable.add(makeItemDef(STELLANITE_DUST_ITEM_ID, ItemType.Res));
    const t1 = new EnergyBuyDef();
    t1.Id = 1;
    t1.CurrencyItemId = STELLANITE_DUST_ITEM_ID;
    t1.CurrencyItemQty = 50;
    t1.EnergyValue = 60;
    gd.energyBuyDataTable.add(t1);
    const t2 = new EnergyBuyDef();
    t2.Id = 2;
    t2.CurrencyItemId = STELLANITE_DUST_ITEM_ID;
    t2.CurrencyItemQty = 80;
    t2.EnergyValue = 60;
    gd.energyBuyDataTable.add(t2);

    const h = makeHost(gd);
    const inv = Inventory.createNew(h.host);
    inv.addItem(STELLANITE_DUST_ITEM_ID, 129);

    expect(inv.buyEnergy(0)).toBeNull();
    expect(inv.buyEnergy(2)).toBeNull(); // needs 130
    expect(inv.buyEnergy(3)).toBeNull(); // tier 3 missing

    inv.addItem(STELLANITE_DUST_ITEM_ID, 1);
    const change = inv.buyEnergy(2);
    expect(change).not.toBeNull();
    expect(inv.getResourceCount(STELLANITE_DUST_ITEM_ID)).toBe(0);
    expect(h.getEnergy()).toBe(220);
    expect(h.getEnergyBuyCount()).toBe(2);
  });

  test('convertOverFragments handles owned and unowned characters and unlocked talents', () => {
    const gd = new GameData();
    const grade = new CharGradeDef();
    grade.Grade = 4;
    grade.FragmentsQty = 10;
    grade.SubstituteItemId = 900;
    grade.SubstituteItemQty = 5;
    gd.charGradeDataTable.add(grade);

    const ownedDef = new CharacterDef();
    ownedDef.Id = 103;
    ownedDef.Grade = 4;
    ownedDef.FragmentsId = 1031;
    ownedDef.RecruitmentQty = 30;
    gd.characterDataTable.add(ownedDef);

    const unownedDef = new CharacterDef();
    unownedDef.Id = 104;
    unownedDef.Grade = 4;
    unownedDef.FragmentsId = 1041;
    unownedDef.RecruitmentQty = 30;
    gd.characterDataTable.add(unownedDef);

    for (const charId of [103, 104]) {
      const grp = new TalentGroupDef();
      grp.Id = charId * 100 + 1;
      grp.CharId = charId;
      grp.NodeLimit = 2;
      const t1 = new TalentDef();
      t1.Id = 1;
      t1.Index = 1;
      const t2 = new TalentDef();
      t2.Id = 2;
      t2.Index = 2;
      grp.talents = [t1, t2];
      gd.talentGroupDataTable.add(grp);
    }

    gd.itemDataTable.add(makeItemDef(1031, ItemType.Item));
    gd.itemDataTable.add(makeItemDef(1041, ItemType.Item));
    gd.itemDataTable.add(makeItemDef(900, ItemType.Res));

    const h = makeHost(gd);
    h.ownedChars.set(103, { advance: 0, talentBits: new Set([1]) }); // 1 node remaining = 10 frags
    const inv = Inventory.createNew(h.host);
    inv.addItem(1031, 13); // 3 overflow
    inv.addItem(1041, 52); // needs 2*10 + 30 = 50 -> 2 overflow

    const change = inv.convertOverFragments();
    expect(change).not.toBeNull();
    expect(inv.getItemCount(1031)).toBe(10);
    expect(inv.getItemCount(1041)).toBe(50);
    expect(inv.getResourceCount(900)).toBe(25); // (3 + 2) * 5
    expect(inv.convertOverFragments()).toBeNull();
  });

  test('useItem (fixed & pick), produce, lumina conversion, titles, heads, frames', () => {
    const gd = new GameData();
    gd.itemDataTable.add(makeItemDef(1, ItemType.Res));
    gd.itemDataTable.add(makeItemDef(STELLANITE_DUST_ITEM_ID, ItemType.Res));
    gd.itemDataTable.add(makeItemDef(FREE_STELLANITE_LUMINA_ITEM_ID, ItemType.Res));
    gd.itemDataTable.add(makeItemDef(PAID_STELLANITE_LUMINA_ITEM_ID, ItemType.Res));
    gd.itemDataTable.add(makeItemDef(700, ItemType.Item));
    gd.itemDataTable.add(makeItemDef(701, ItemType.Item));

    const box = makeItemDef(800, ItemType.Item, {
      UseAction: 2,
      useParams: ItemParamMap.of(700, 2),
    });
    gd.itemDataTable.add(box);

    const pick = makeItemDef(801, ItemType.Item, {
      UseAction: 3,
      useParams: ItemParamMap.of(700, 1, 701, 3),
    });
    gd.itemDataTable.add(pick);

    const prod = new ProductionDef();
    prod.Id = 1;
    prod.ProductionId = 701;
    prod.ProductionPerBatch = 1;
    prod.materials = ItemParamMap.of(700, 2);
    gd.productionDataTable.add(prod);

    const titleDef = new TitleDef();
    titleDef.Id = 99;
    gd.itemDataTable.add(makeItemDef(9900, ItemType.Title, { titleData: titleDef }));

    const head = new PlayerHeadDef();
    head.Id = 105;
    head.HeadType = 1;
    gd.playerHeadDataTable.add(head);
    gd.itemDataTable.add(makeItemDef(105, ItemType.HeadItem));

    const frame = new PlayerHeadFrameDef();
    frame.Id = 205;
    gd.playerHeadFrameDataTable.add(frame);
    gd.itemDataTable.add(makeItemDef(205, ItemType.AvatarFrame));

    const disc = new DiscDef();
    disc.Id = 211001;
    disc.TransformItemId = 700;
    gd.discDataTable.add(disc);
    gd.itemDataTable.add(makeItemDef(211001, ItemType.Disc));

    const h = makeHost(gd);
    const inv = Inventory.createNew(h.host);

    inv.addItem(800, 2);
    expect(inv.useItem(800, 2, 0).success).toBe(true);
    expect(inv.getItemCount(700)).toBe(4);
    expect(inv.getItemCount(800)).toBe(0);

    inv.addItem(801, 1);
    expect(inv.useItem(801, 1, 701).success).toBe(true);
    expect(inv.getItemCount(701)).toBe(3);

    expect(inv.produce(1, 2).success).toBe(true);
    expect(inv.getItemCount(700)).toBe(0);
    expect(inv.getItemCount(701)).toBe(5);

    // Free lumina consumed first, then paid
    inv.addItem(FREE_STELLANITE_LUMINA_ITEM_ID, 30);
    inv.addItem(PAID_STELLANITE_LUMINA_ITEM_ID, 50);
    expect(inv.convertStellaniteLuminaToDust(45)?.success).toBe(true);
    expect(inv.getResourceCount(FREE_STELLANITE_LUMINA_ITEM_ID)).toBe(0);
    expect(inv.getResourceCount(PAID_STELLANITE_LUMINA_ITEM_ID)).toBe(35);
    expect(inv.getResourceCount(STELLANITE_DUST_ITEM_ID)).toBe(45);

    inv.addItem(9900, 1);
    expect(inv.titles.has(99)).toBe(true);
    inv.addItem(105, 1);
    expect(inv.hasHeadIcon(105)).toBe(true);
    inv.addItem(205, 1);
    expect(inv.hasAvatarFrame(205)).toBe(true);
  });

  test('aggregates RandomPackage drops before adding items and writing to DB', () => {
    const gd = new GameData();
    gd.itemDataTable.add(makeItemDef(700, ItemType.Item));
    const pkgItem = makeItemDef(850, ItemType.Item, {
      itemSubType: ItemSubType.RandomPackage,
      useParams: ItemParamMap.of(2000, 2),
    });
    gd.itemDataTable.add(pkgItem);

    const dropPkg = new DropPkgDef();
    dropPkg.PkgId = 2000;
    dropPkg.ItemId = 700;
    dropPkg.onLoad(gd);

    const h = makeHost(gd);
    const inv = Inventory.createNew(h.host);

    const change = inv.addItem(850, 5);
    expect(inv.getItemCount(700)).toBe(10);

    const itemWrites = h.writes.filter(
      (w) =>
        w.op === 'updateFields' &&
        typeof w.fields === 'object' &&
        w.fields !== null &&
        'items.700' in w.fields
    );
    expect(itemWrites.length).toBe(1);

    expect(change.list.length).toBe(1);
    expect(change.list[0]!.typeUrl).toBe('type.googleapis.com/proto.Item');
    const proto = fromBinary(ItemSchema, change.list[0]!.value);
    expect(proto.Tid).toBe(700);
    expect(proto.Qty).toBe(10);
  });
});
