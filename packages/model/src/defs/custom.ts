import { z } from 'zod/v4';
import { WeightedList } from '@nebula/shared';
import { BaseDef } from './base';
import type { DataTable } from './data-table';
import type { ElementType } from './enums';

export const AchievementParamSchema = z.object({
  Id: z.number().int(),
  Param1: z.number().int().optional(),
  ParamCond1: z.number().int().optional(),
  Param2: z.number().int().optional(),
  ParamCond2: z.number().int().optional(),
});

export const ActivityTaskParamSchema = z.object({
  Id: z.number().int(),
  Param: z.number().int(),
});

export const CharGemAttrGroupsSchema = z.object({
  Id: z.number().int(),
  Weight: z.number().int().optional(),
  AttrTypes: z.array(z.number().int()).optional(),
  UniqueAttrNumWeights: z.record(z.string(), z.number().int()).optional(),
});

export const DormQuestParamSchema = z.object({
  Id: z.number().int(),
  CompleteCond: z.number().int(),
  CondParams: z.array(z.number().int()).optional(),
});

export const StarTowerQuestParamSchema = z.object({
  Id: z.number().int(),
  CompleteCond: z.number().int(),
  Aim: z.number().int(),
  Param1: z.number().int().optional(),
  ParamCond1: z.number().int().optional(),
  Param2: z.number().int().optional(),
  ParamCond2: z.number().int().optional(),
});

export interface CharGemAttrValueEntry {
  getId(): number;
  AttrTypeFirstSubtype: number;
  Rarity: number;
}

export interface CustomDefTargetContext {
  achievementDataTable: DataTable<BaseDef & { setParams(params: AchievementParamDef): void }>;
  activityTaskDataTable: DataTable<BaseDef & { setParam(param: number): void }>;
  dormQuestDataTable: DataTable<BaseDef & { setParams(params: DormQuestParamDef): void }>;
  starTowerQuestDataTable: DataTable<BaseDef & { setParams(params: StarTowerQuestParamDef): void }>;
  charGemAttrValueDataTable: DataTable<BaseDef & CharGemAttrValueEntry & { getTypeId(): number }>;
}

/** Ported from emu.nebula.data.custom.AchievementParamDef. */
export class AchievementParamDef extends BaseDef {
  Id = 0;
  Param1 = 0;
  ParamCond1 = 0;
  Param2 = 0;
  ParamCond2 = 0;

  override getId(): number {
    return this.Id;
  }

  override onLoad(gameData: CustomDefTargetContext): void {
    const achievement = gameData.achievementDataTable.get(this.Id);
    achievement?.setParams(this);
  }
}

/** Ported from emu.nebula.data.custom.ActivityTaskParamDef. */
export class ActivityTaskParamDef extends BaseDef {
  Id = 0;
  Param = 0;

  override getId(): number {
    return this.Id;
  }

  override onLoad(gameData: CustomDefTargetContext): void {
    const task = gameData.activityTaskDataTable.get(this.Id);
    task?.setParam(this.Param);
  }
}

/** Ported from emu.nebula.data.custom.DormQuestParamDef. */
export class DormQuestParamDef extends BaseDef {
  Id = 0;
  CompleteCond = 0;
  CondParams: number[] = [];

  override getId(): number {
    return this.Id;
  }

  override onLoad(gameData: CustomDefTargetContext): void {
    const quest = gameData.dormQuestDataTable.get(this.Id);
    quest?.setParams(this);
  }
}

/** Ported from emu.nebula.data.custom.StarTowerQuestParamDef. */
export class StarTowerQuestParamDef extends BaseDef {
  Id = 0;
  CompleteCond = 0;
  Aim = 0;
  Param1 = 0;
  ParamCond1 = 0;
  Param2 = 0;
  ParamCond2 = 0;

  override getId(): number {
    return this.Id;
  }

  override onLoad(gameData: CustomDefTargetContext): void {
    const quest = gameData.starTowerQuestDataTable.get(this.Id);
    quest?.setParams(this);
  }
}

export class CharGemAttrTypeData {
  readonly id: number;
  firstSubType = 0;
  readonly values = new WeightedList<CharGemAttrValueEntry>();

  constructor(id: number) {
    this.id = id;
  }

  isElementalAttr(): boolean {
    return this.firstSubType >= 17 && this.firstSubType <= 28;
  }

  addValue(value: CharGemAttrValueEntry): void {
    this.firstSubType = value.AttrTypeFirstSubtype;
    this.values.add(value.Rarity, value);
  }

  getRandomValueData(): CharGemAttrValueEntry {
    return this.values.next();
  }

  getRandomValue(): number {
    return this.getRandomValueData().getId();
  }
}

/** Ported from emu.nebula.data.custom.CharGemAttrGroupDef. */
export class CharGemAttrGroupDef extends BaseDef {
  Id = 0;
  Weight = 0;
  AttrTypes: number[] = [];
  UniqueAttrNumWeights?: Record<string, number>;

  uniqueAttrNum = new WeightedList<number>();
  attributeTypes: CharGemAttrTypeData[] = [];

  override getId(): number {
    return this.Id;
  }

  getRandomUniqueAttrNum(): number {
    if (this.uniqueAttrNum.size() === 0) {
      return 0;
    }
    return this.uniqueAttrNum.next();
  }

  getRandomAttributeType(
    elementType: ElementType,
    existingIds: readonly number[],
    gameData: CustomDefTargetContext
  ): CharGemAttrTypeData | undefined {
    const blacklist = new Set<number>();
    for (const id of existingIds) {
      const value = gameData.charGemAttrValueDataTable.get(id);
      if (value) {
        blacklist.add(value.getTypeId());
      }
    }

    const random = new WeightedList<CharGemAttrTypeData>();
    for (const type of this.attributeTypes) {
      if (blacklist.has(type.id)) {
        continue;
      }
      if (type.isElementalAttr() && !elementType.gemAttrTypes.has(type.firstSubType)) {
        continue;
      }
      random.add(100, type);
    }

    return random.size() === 0 ? undefined : random.next();
  }

  override onLoad(): void {
    this.uniqueAttrNum = new WeightedList<number>();
    if (this.UniqueAttrNumWeights) {
      for (const [key, weight] of Object.entries(this.UniqueAttrNumWeights)) {
        this.uniqueAttrNum.add(weight, Number.parseInt(key, 10));
      }
    }

    this.attributeTypes = [];
    for (const id of this.AttrTypes ?? []) {
      this.attributeTypes.push(new CharGemAttrTypeData(id));
    }
  }
}
