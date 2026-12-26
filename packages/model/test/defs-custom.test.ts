import { describe, expect, test } from 'bun:test';
import path from 'node:path';
import { DataTable, ElementType } from '../src/defs';
import {
  AchievementParamDef,
  AchievementParamSchema,
  ActivityTaskParamDef,
  ActivityTaskParamSchema,
  CharGemAttrGroupDef,
  CharGemAttrGroupsSchema,
  CharGemAttrTypeData,
  DormQuestParamDef,
  DormQuestParamSchema,
  StarTowerQuestParamDef,
  StarTowerQuestParamSchema,
  type CustomDefTargetContext,
} from '../src/defs/custom';

const defsDir = path.resolve(import.meta.dir, '../../../defs');

describe('Custom def zod/v4 schemas', () => {
  test('accept all 5 real JSON files in defs/', async () => {
    const ach = (await Bun.file(path.join(defsDir, 'AchievementParam.json')).json()) as unknown[];
    const act = (await Bun.file(path.join(defsDir, 'ActivityTaskParam.json')).json()) as unknown[];
    const gem = (await Bun.file(path.join(defsDir, 'CharGemAttrGroups.json')).json()) as unknown[];
    const dorm = (await Bun.file(path.join(defsDir, 'DormQuestParam.json')).json()) as unknown[];
    const tower = (await Bun.file(path.join(defsDir, 'StarTowerQuestParam.json')).json()) as unknown[];

    expect(ach.length).toBeGreaterThan(0);
    expect(act.length).toBeGreaterThan(0);
    expect(gem.length).toBeGreaterThan(0);
    expect(dorm.length).toBeGreaterThan(0);
    expect(tower.length).toBeGreaterThan(0);

    for (const row of ach) AchievementParamSchema.parse(row);
    for (const row of act) ActivityTaskParamSchema.parse(row);
    for (const row of gem) CharGemAttrGroupsSchema.parse(row);
    for (const row of dorm) DormQuestParamSchema.parse(row);
    for (const row of tower) StarTowerQuestParamSchema.parse(row);
  });

  test('reject malformed custom def rows', () => {
    expect(() => AchievementParamSchema.parse({ Param1: 1 })).toThrow();
    expect(() => ActivityTaskParamSchema.parse({ Id: 'bad', Param: 1 })).toThrow();
    expect(() => CharGemAttrGroupsSchema.parse({ Id: 1, AttrTypes: 'nope' })).toThrow();
    expect(() => DormQuestParamSchema.parse({ Id: 1, CompleteCond: 'bad' })).toThrow();
    expect(() => StarTowerQuestParamSchema.parse({ Id: 1, Aim: 'bad' })).toThrow();
  });
});

describe('Custom def onLoad wiring', () => {
  test('attaches AchievementParam, ActivityTaskParam, DormQuestParam, and StarTowerQuestParam', () => {
    let achAttached: AchievementParamDef | undefined;
    let actParam: number | undefined;
    let dormAttached: DormQuestParamDef | undefined;
    let towerAttached: StarTowerQuestParamDef | undefined;

    const ctx: CustomDefTargetContext = {
      achievementDataTable: new DataTable(),
      activityTaskDataTable: new DataTable(),
      dormQuestDataTable: new DataTable(),
      starTowerQuestDataTable: new DataTable(),
      charGemAttrValueDataTable: new DataTable(),
    };

    ctx.achievementDataTable.add({
      getId: () => 22,
      getSecondaryId: () => 0,
      hasSecondaryKey: () => false,
      onLoad: () => {},
      compareTo: () => 0,
      parseRewards: () => {},
      setParams: (p: AchievementParamDef) => {
        achAttached = p;
      },
    });
    ctx.activityTaskDataTable.add({
      getId: () => 100,
      getSecondaryId: () => 0,
      hasSecondaryKey: () => false,
      onLoad: () => {},
      compareTo: () => 0,
      parseRewards: () => {},
      setParam: (p: number) => {
        actParam = p;
      },
    });
    ctx.dormQuestDataTable.add({
      getId: () => 500010,
      getSecondaryId: () => 0,
      hasSecondaryKey: () => false,
      onLoad: () => {},
      compareTo: () => 0,
      parseRewards: () => {},
      setParams: (p: DormQuestParamDef) => {
        dormAttached = p;
      },
    });
    ctx.starTowerQuestDataTable.add({
      getId: () => 100,
      getSecondaryId: () => 0,
      hasSecondaryKey: () => false,
      onLoad: () => {},
      compareTo: () => 0,
      parseRewards: () => {},
      setParams: (p: StarTowerQuestParamDef) => {
        towerAttached = p;
      },
    });

    const ach = Object.assign(new AchievementParamDef(), { Id: 22, Param1: 112, ParamCond1: 0 });
    ach.onLoad(ctx);
    expect(achAttached).toBe(ach);

    const act = Object.assign(new ActivityTaskParamDef(), { Id: 100, Param: 777 });
    act.onLoad(ctx);
    expect(actParam).toBe(777);

    const dorm = Object.assign(new DormQuestParamDef(), {
      Id: 500010,
      CompleteCond: 163,
      CondParams: [1, 701001],
    });
    dorm.onLoad(ctx);
    expect(dormAttached).toBe(dorm);

    const tower = Object.assign(new StarTowerQuestParamDef(), {
      Id: 100,
      CompleteCond: 515,
      Aim: 1,
      Param1: 10101,
      ParamCond1: 0,
      Param2: 0,
      ParamCond2: 1,
    });
    tower.onLoad(ctx);
    expect(towerAttached).toBe(tower);
  });

  test('CharGemAttrGroupDef filters blacklisted and mismatched elemental attribute types', () => {
    const group = Object.assign(new CharGemAttrGroupDef(), {
      Id: 11,
      Weight: 100,
      AttrTypes: [1, 2, 3],
      UniqueAttrNumWeights: { '1': 100 },
    });
    const ctx: CustomDefTargetContext = {
      achievementDataTable: new DataTable(),
      activityTaskDataTable: new DataTable(),
      dormQuestDataTable: new DataTable(),
      starTowerQuestDataTable: new DataTable(),
      charGemAttrValueDataTable: new DataTable(),
    };
    ctx.charGemAttrValueDataTable.add({
      getId: () => 9001,
      getSecondaryId: () => 0,
      hasSecondaryKey: () => false,
      onLoad: () => {},
      compareTo: () => 0,
      parseRewards: () => {},
      getTypeId: () => 1,
      AttrTypeFirstSubtype: 1,
      Rarity: 1,
    });

    group.onLoad();
    expect(group.getRandomUniqueAttrNum()).toBe(1);

    const [t1, t2, t3] = group.attributeTypes as [
      CharGemAttrTypeData,
      CharGemAttrTypeData,
      CharGemAttrTypeData,
    ];
    t1.addValue({ getId: () => 9001, AttrTypeFirstSubtype: 1, Rarity: 1 });
    t2.addValue({ getId: () => 9002, AttrTypeFirstSubtype: 18, Rarity: 1 }); // FIRE only
    t3.addValue({ getId: () => 9003, AttrTypeFirstSubtype: 17, Rarity: 1 }); // AQUA only

    expect(t1.isElementalAttr()).toBe(false);
    expect(t2.isElementalAttr()).toBe(true);
    expect(t3.isElementalAttr()).toBe(true);

    // Existing id 9001 blacklists type 1; AQUA filters out FIRE (18); only type 3 (AQUA 17) remains.
    const picked = group.getRandomAttributeType(ElementType.AQUA, [9001], ctx);
    expect(picked?.id).toBe(3);
    expect(picked?.getRandomValue()).toBe(9003);

    // If all matching types are exhausted, returns undefined.
    expect(group.getRandomAttributeType(ElementType.LIGHT, [9001], ctx)).toBeUndefined();
  });
});
