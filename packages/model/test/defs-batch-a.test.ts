import { describe, expect, test } from 'bun:test';
import { ItemParamMap } from '@nebula/shared';
import { DataTable, ElementType } from '../src/defs';
import { CharGemAttrGroupDef } from '../src/defs/custom';
import {
  AffinityGiftDef,
  AffinityLevelDef,
  AffinityQuestDef,
  CharacterAdvanceDef,
  CharacterDef,
  CharacterDesDef,
  CharacterSkillUpgradeDef,
  CharGemAttrValueDef,
  CharGemSlotControlDef,
  ChatDef,
  DatingCharacterEventDef,
  DatingLandmarkDef,
  DatingLandmarkEventDef,
  HonorDef,
  TalentDef,
  TalentGroupDef,
  type CharactersDefContext,
} from '../src/defs/characters';
import { DiscDef, DiscPromoteDef, SecondarySkillDef, type DiscsDefContext } from '../src/defs/discs';
import { DropDef, DropPkgDef, ItemDef, TitleDef, type ItemsDefContext } from '../src/defs/items';

describe('Batch A: characters, discs, items defs', () => {
  test('CharacterDef links des, honor, chats, affinityQuests, and guards skillsUpgradeGroup', () => {
    const gd: CharactersDefContext & ItemsDefContext = {
      characterDataTable: new DataTable(),
      charGemDataTable: new DataTable(),
      charGemAttrGroupDataTable: new DataTable(),
      charGemAttrValueDataTable: new DataTable(),
      characterSkillUpgradeDataTable: new DataTable(),
      talentGroupDataTable: new DataTable(),
      datingLandmarkDataTable: new DataTable(),
      itemDataTable: new DataTable(),
      dropDataTable: new DataTable(),
      dropPackages: new Map(),
      maxAffinityLevel: 0,
    };

    const ch = Object.assign(new CharacterDef(), {
      Id: 101,
      Available: true,
      EET: 1,
      SkillsUpgradeGroup: [10, 20],
      GemSlots: [501],
    });
    ch.onLoad();
    gd.characterDataTable.add(ch);

    expect(ch.elementType).toBe(ElementType.AQUA);
    expect(ch.getSkillsUpgradeGroup(1)).toBe(20);
    expect(ch.getSkillsUpgradeGroup(-1)).toBe(-1);
    expect(ch.getSkillsUpgradeGroup(5)).toBe(-1);

    const des = Object.assign(new CharacterDesDef(), {
      Id: 101,
      Tag: [1, 2],
      PreferTags: [10],
      HateTags: [20],
    });
    des.onLoad(gd);
    const prefGift = Object.assign(new AffinityGiftDef(), { Id: 1, Tags: [9, 10] });
    const hateGift = Object.assign(new AffinityGiftDef(), { Id: 2, Tags: [20] });
    expect(ch.des).toBe(des);
    expect(des.isPreferGift(prefGift)).toBe(true);
    expect(des.isHateGift(prefGift)).toBe(false);
    expect(des.isHateGift(hateGift)).toBe(true);

    const honor = Object.assign(new HonorDef(), { Id: 9, Type: 2, Params: [101] });
    honor.onLoad(gd);
    expect(honor.valid).toBe(true);
    expect(honor.isCharacterHonor()).toBe(true);
    expect(ch.honor).toBe(honor);

    const chat = Object.assign(new ChatDef(), { Id: 1, AddressBookId: 101 });
    chat.onLoad(gd);
    expect(ch.chats).toEqual([chat]);

    const aq = Object.assign(new AffinityQuestDef(), {
      Id: 5,
      CharId: 101,
      CompleteCondParams: '[1,2]',
    });
    aq.onLoad(gd);
    expect(aq.params).toEqual([1, 2]);
    expect(ch.affinityQuests).toEqual([aq]);

    const affLv = Object.assign(new AffinityLevelDef(), { AffinityLevel: 12, NeedExp: 100 });
    affLv.onLoad(gd);
    expect(gd.maxAffinityLevel).toBe(12);
  });

  test('CharacterSkillUpgradeDef resolves duplicate upgradeId and builds materials', () => {
    const table = new DataTable<CharacterSkillUpgradeDef>();
    const gd = { characterSkillUpgradeDataTable: table } as unknown as CharactersDefContext;

    const u1 = Object.assign(new CharacterSkillUpgradeDef(), {
      Group: 5,
      AdvanceNum: 2,
      Tid1: 100,
      Qty1: 3,
      GoldQty: 500,
    });
    u1.onLoad(gd);
    table.add(u1);
    expect(u1.getId()).toBe(502);
    expect(u1.materials.get(100)).toBe(3);
    expect(u1.materials.get(1)).toBe(500);

    const u2 = Object.assign(new CharacterSkillUpgradeDef(), { Group: 5, AdvanceNum: 2 });
    u2.onLoad(gd);
    expect(u2.getId()).toBe(503);
  });

  test('CharacterAdvanceDef and DiscPromoteDef build materials with gold', () => {
    const adv = Object.assign(new CharacterAdvanceDef(), {
      Id: 1,
      Tid1: 11,
      Qty1: 2,
      GoldQty: 1000,
    });
    adv.onLoad();
    expect(adv.materials.get(11)).toBe(2);
    expect(adv.materials.get(1)).toBe(1000);

    const prom = Object.assign(new DiscPromoteDef(), {
      Id: 1,
      ItemId1: 22,
      Num1: 4,
      ExpenseGold: 2000,
    });
    prom.onLoad();
    expect(prom.materials.get(22)).toBe(4);
    expect(prom.materials.get(1)).toBe(2000);
  });

  test('TalentDef links mainTalent and sorted sub-talents into TalentGroupDef', () => {
    const tgTable = new DataTable<TalentGroupDef>();
    const gd = { talentGroupDataTable: tgTable } as unknown as CharactersDefContext;
    const tg = Object.assign(new TalentGroupDef(), { Id: 10 });
    tgTable.add(tg);

    const main = Object.assign(new TalentDef(), { Id: 100, Type: 1, GroupId: 10 });
    const subB = Object.assign(new TalentDef(), { Id: 102, Type: 2, GroupId: 10 });
    const subA = Object.assign(new TalentDef(), { Id: 101, Type: 2, GroupId: 10 });
    main.onLoad(gd);
    subB.onLoad(gd);
    subA.onLoad(gd);

    expect(tg.mainTalent).toBe(main);
    expect(tg.talents.map((t) => t.Id)).toEqual([101, 102]);
  });

  test('CharGemAttrValueDef feeds CharGemAttrGroupDef and CharGemSlotControlDef generates attributes', () => {
    const groupTable = new DataTable<CharGemAttrGroupDef>();
    const valTable = new DataTable<CharGemAttrValueDef>();
    const gd = {
      charGemAttrGroupDataTable: groupTable,
      charGemAttrValueDataTable: valTable,
    } as unknown as CharactersDefContext;

    const g1 = Object.assign(new CharGemAttrGroupDef(), { Id: 1, Weight: 100, AttrTypes: [7] });
    g1.onLoad();
    groupTable.add(g1);

    const v1 = Object.assign(new CharGemAttrValueDef(), {
      Id: 7001,
      TypeId: 7,
      AttrTypeFirstSubtype: 1,
      Rarity: 1,
    });
    v1.onLoad(gd);
    valTable.add(v1);

    const slot = Object.assign(new CharGemSlotControlDef(), { Id: 1, MaxAlterNum: 1 });
    slot.onLoad();
    const rolled = slot.generateAttributes(ElementType.AQUA, gd);
    expect(rolled.values).toEqual([7001]);
  });

  test('DatingLandmarkEventDef and DatingCharacterEventDef register on DatingLandmarkDef', () => {
    const landmarks = new DataTable<DatingLandmarkDef>();
    const gd = { datingLandmarkDataTable: landmarks } as unknown as CharactersDefContext;
    const lm = Object.assign(new DatingLandmarkDef(), { Id: 50 });
    lm.onLoad();
    landmarks.add(lm);

    const reg = Object.assign(new DatingLandmarkEventDef(), {
      Id: 1,
      DatingEventType: 4,
      DatingEventParams: [50],
      Response: 'ok',
    });
    reg.onLoad(gd);
    expect(lm.characterEvents.get('ok')).toEqual([reg]);

    const lim = Object.assign(new DatingCharacterEventDef(), {
      Id: 2,
      DatingEventType: 5,
      DatingEventParams: [101, 50],
      BranchTag: 7,
    });
    lim.onLoad(gd);
    expect(lm.getLimitedEvent(101, 7)).toBe(lim);
  });

  test('SecondarySkillDef calculates matching secondary skills from disc group in reverse order', () => {
    const discTable = new DataTable<DiscDef>();
    const gd: DiscsDefContext = {
      discDataTable: discTable,
      secondarySkillGroups: new Map(),
    };
    const disc = Object.assign(new DiscDef(), { Id: 300, EET: 2, SecondarySkillGroupId1: 9 });
    disc.onLoad();
    discTable.add(disc);

    const low = Object.assign(new SecondarySkillDef(), {
      Id: 1,
      GroupId: 9,
      NeedSubNoteSkills: '{"90019":1}',
    });
    const high = Object.assign(new SecondarySkillDef(), {
      Id: 2,
      GroupId: 9,
      NeedSubNoteSkills: '{"90019":3}',
    });
    low.onLoad(gd);
    high.onLoad(gd);

    const subNotes = ItemParamMap.of(90019, 3);
    expect([...SecondarySkillDef.calculateSecondarySkills([300, 0, 0], subNotes, gd)]).toEqual([2]);
  });

  test('DropPkgDef resolves random drop directly and through DropDef, and TitleDef links onto ItemDef', () => {
    const gd: ItemsDefContext = {
      itemDataTable: new DataTable(),
      dropDataTable: new DataTable(),
      dropPackages: new Map(),
    };
    const item = Object.assign(new ItemDef(), { Id: 400, Type: 12, Stype: 1, UseArgs: '{"1":5}' });
    item.onLoad();
    gd.itemDataTable.add(item);

    const title = Object.assign(new TitleDef(), { Id: 401, ItemId: 400 });
    title.onLoad(gd);
    expect(item.titleData).toBe(title);

    const drop = Object.assign(new DropDef(), { DropId: 1000, PkgId: 2000 });
    gd.dropDataTable.add(drop);
    const pkg = Object.assign(new DropPkgDef(), { PkgId: 2000, ItemId: 9999 });
    pkg.onLoad(gd);

    expect(DropPkgDef.getRandomDrop(2000, gd)).toBe(9999);
    expect(DropPkgDef.getRandomDrop(1000, gd)).toBe(9999);
    expect(DropPkgDef.getRandomDrop(999999, gd)).toBe(0);
  });
});
