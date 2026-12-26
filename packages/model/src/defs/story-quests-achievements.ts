import { ItemParamMap, safeJsonDecode } from '@nebula/shared';
import { BaseDef } from './base';
import type { AchievementParamDef } from './custom';
import { AchievementParamCond, QuestType, computeQuestKey, type QuestData } from './enums';

export interface StoryQuestsDefContext {
  storySetChapterIds: Set<number>;
  achievementsByCondition: Map<number, AchievementDef[]>;
}

/** Ported from emu.nebula.data.resources.StoryDef. */
export class StoryDef extends BaseDef {
  Id = 0;
  Chapter = 0;
  RewardDisplay = '';

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    const list = safeJsonDecode<{ Tid?: number; Qty?: number }[]>(this.RewardDisplay);
    if (!Array.isArray(list)) {
      return;
    }
    for (const item of list) {
      if (item && typeof item.Tid === 'number' && typeof item.Qty === 'number') {
        this.rewards.add(item.Tid, item.Qty);
      }
    }
  }
}

/** Ported from emu.nebula.data.resources.StorySetSectionDef. */
export class StorySetSectionDef extends BaseDef {
  Id = 0;
  ChapterId = 0;
  RewardItem1Tid = 0;
  RewardItem1Qty = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(gameData: StoryQuestsDefContext): void {
    gameData.storySetChapterIds.add(this.ChapterId);
    this.rewards = new ItemParamMap();
    if (this.RewardItem1Tid > 0) {
      this.rewards.add(this.RewardItem1Tid, this.RewardItem1Qty);
    }
  }
}

/** Ported from emu.nebula.data.resources.StoryEvidenceDef. */
export class StoryEvidenceDef extends BaseDef {
  Id = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.MainScreenCGDef (LOW). */
export class MainScreenCGDef extends BaseDef {
  Id = 0;
  IsShown = false;

  override getId(): number {
    return this.Id;
  }
}

function parseIntListString(value: string | null): number[] {
  if (!value) {
    return [];
  }
  return value
    .split(/[[,\s\]]+/)
    .filter((s) => s.length > 0)
    .map((s) => Number.parseInt(s, 10));
}

/** Ported from emu.nebula.data.resources.DailyQuestDef. */
export class DailyQuestDef extends BaseDef implements QuestData {
  Id = 0;
  Apear = false;
  Active = 0;
  ItemTid = 0;
  ItemQty = 0;
  CompleteCond = 0;
  CompleteCondClient = 0;
  CompleteCondParams: string | null = null;

  condParams: number[] = [];

  override getId(): number {
    return this.Id;
  }

  getQuestKey(): bigint {
    return computeQuestKey(this.getQuestType(), this.Id);
  }

  getQuestType(): number {
    return QuestType.Daily;
  }

  getCompleteCond(): number {
    return this.CompleteCond;
  }

  getCompleteCondParams(): readonly number[] {
    return this.condParams;
  }

  override onLoad(): void {
    this.condParams = parseIntListString(this.CompleteCondParams);
    this.CompleteCondParams = null;
  }
}

/** Ported from emu.nebula.data.resources.DailyQuestActiveDef. */
export class DailyQuestActiveDef extends BaseDef {
  Id = 0;
  Active = 0;
  ItemTid1 = 0;
  Number1 = 0;
  ItemTid2 = 0;
  Number2 = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.ItemTid1 > 0 && this.Number1 > 0) this.rewards.add(this.ItemTid1, this.Number1);
    if (this.ItemTid2 > 0 && this.Number2 > 0) this.rewards.add(this.ItemTid2, this.Number2);
  }
}

/** Ported from emu.nebula.data.resources.WeeklyQuestDef. */
export class WeeklyQuestDef extends BaseDef implements QuestData {
  Id = 0;
  Apear = false;
  Active = 0;
  ItemTid = 0;
  ItemQty = 0;
  CompleteCond = 0;
  CompleteCondClient = 0;
  CompleteCondParams: string | null = null;

  condParams: number[] = [];

  override getId(): number {
    return this.Id;
  }

  getQuestKey(): bigint {
    return computeQuestKey(this.getQuestType(), this.Id);
  }

  getQuestType(): number {
    return QuestType.Weekly;
  }

  getCompleteCond(): number {
    return this.CompleteCond;
  }

  getCompleteCondParams(): readonly number[] {
    return this.condParams;
  }

  override onLoad(): void {
    this.condParams = parseIntListString(this.CompleteCondParams);
    this.CompleteCondParams = null;
  }
}

/** Ported from emu.nebula.data.resources.WeeklyQuestActiveDef. */
export class WeeklyQuestActiveDef extends BaseDef {
  Id = 0;
  Active = 0;
  ItemTid1 = 0;
  Number1 = 0;
  ItemTid2 = 0;
  Number2 = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.ItemTid1 > 0 && this.Number1 > 0) this.rewards.add(this.ItemTid1, this.Number1);
    if (this.ItemTid2 > 0 && this.Number2 > 0) this.rewards.add(this.ItemTid2, this.Number2);
  }
}

/** Ported from emu.nebula.data.resources.AchievementDef. */
export class AchievementDef extends BaseDef {
  Id = 0;
  Type = 0;
  CompleteCond = 0;
  AimNumShow = 0;
  Prerequisites: number[] = [];
  Tid1 = 0;
  Qty1 = 0;

  param1 = 0;
  paramCond1: AchievementParamCond = AchievementParamCond.EQUALS;
  param2 = 0;
  paramCond2: AchievementParamCond = AchievementParamCond.EQUALS;

  override getId(): number {
    return this.Id;
  }

  setParams(params: AchievementParamDef): void {
    this.param1 = params.Param1;
    this.param2 = params.Param2;
    this.paramCond1 = AchievementParamCond.getByValue(params.ParamCond1);
    this.paramCond2 = AchievementParamCond.getByValue(params.ParamCond2);
  }

  matchParam1(value: number): boolean {
    return this.paramCond1.test(this.param1, value);
  }

  matchParam2(value: number): boolean {
    return this.paramCond2.test(this.param2, value);
  }

  override onLoad(gameData: StoryQuestsDefContext): void {
    let list = gameData.achievementsByCondition.get(this.CompleteCond);
    if (!list) {
      list = [];
      gameData.achievementsByCondition.set(this.CompleteCond, list);
    }
    list.push(this);
  }
}

/** Ported from emu.nebula.data.resources.TutorialLevelDef. */
export class TutorialLevelDef extends BaseDef {
  Id = 0;
  WorldClass = 0;
  Item1 = 0;
  Qty1 = 0;

  override getId(): number {
    return this.Id;
  }
}
