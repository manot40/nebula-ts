import { ItemParamMap, dateToSeconds } from '@nebula/shared';
import { BaseDef } from './base';
import { QuestCondition, QuestType, computeQuestKey, type QuestData } from './enums';

const DEFAULT_ONE_PARAM: readonly number[] = [1];

/** Ported from emu.nebula.data.resources.GuideMissionChapterDef. */
export class GuideMissionChapterDef extends BaseDef {
  Id = 0;
  UnlockTime = '';
  PreChapterId = 0;
  StoryIdx = 0;

  unlockTimestamp = 0;

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.unlockTimestamp = dateToSeconds(this.UnlockTime);
  }
}

/** Ported from emu.nebula.data.resources.GuideMissionQuestGroupDef. */
export class GuideMissionQuestGroupDef extends BaseDef {
  Id = 0;
  ChapterId = 0;
  DayOpen = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.GuideMissionQuestDef. */
export class GuideMissionQuestDef extends BaseDef implements QuestData {
  Id = 0;
  GroupId = 0;
  CompleteCond = 0;
  CompleteParams: string | null = null;
  Reward1Tid = 0;
  Reward1Qty = 0;
  Reward2Tid = 0;
  Reward2Qqty = 0; // Exact spelling in GuideMissionQuest.json
  ClientCompleteCount = 0;

  condParams: number[] = [];
  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  getQuestKey(): bigint {
    return computeQuestKey(this.getQuestType(), this.Id);
  }

  getQuestType(): number {
    return QuestType.GuideMission;
  }

  getCompleteCond(): number {
    return this.CompleteCond;
  }

  getCompleteCondParams(): readonly number[] {
    return this.condParams;
  }

  override onLoad(): void {
    let parsed: number[] = [];
    if (this.CompleteParams) {
      parsed = this.CompleteParams.split(/[[,\s\]]+/)
        .filter((s) => s.length > 0)
        .map((s) => Number.parseInt(s, 10));
    }

    if (this.CompleteCond === QuestCondition.StoryClear) {
      this.condParams = [Math.max(1, this.ClientCompleteCount), parsed[0] ?? 0];
    } else if (parsed.length > 0) {
      this.condParams = parsed;
    } else {
      this.condParams = [Math.max(1, this.ClientCompleteCount)];
    }
    this.CompleteParams = null;

    this.rewards = new ItemParamMap();
    if (this.Reward1Tid > 0 && this.Reward1Qty > 0) {
      this.rewards.add(this.Reward1Tid, this.Reward1Qty);
    }
    if (this.Reward2Tid > 0 && this.Reward2Qqty > 0) {
      this.rewards.add(this.Reward2Tid, this.Reward2Qqty);
    }
  }
}

/** Ported from emu.nebula.data.resources.TourGuideQuestDef. */
export class TourGuideQuestDef extends BaseDef implements QuestData {
  Id = 0;
  Order = 0;
  Reward1 = 0;
  RewardQty1 = 0;
  Reward2 = 0;
  RewardQty2 = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  getQuestKey(): bigint {
    return computeQuestKey(this.getQuestType(), this.Id);
  }

  getQuestType(): number {
    return QuestType.TourGuide;
  }

  getCompleteCond(): number {
    return 0;
  }

  getCompleteCondParams(): readonly number[] {
    return DEFAULT_ONE_PARAM;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.Reward1 > 0 && this.RewardQty1 > 0) this.rewards.add(this.Reward1, this.RewardQty1);
    if (this.Reward2 > 0 && this.RewardQty2 > 0) this.rewards.add(this.Reward2, this.RewardQty2);
  }
}

/** Ported from emu.nebula.data.resources.TourGuideQuestGroupDef. */
export class TourGuideQuestGroupDef extends BaseDef {
  Id = 0;
  Order = 0;
  Reward1 = 0;
  RewardQty1 = 0;
  Reward2 = 0;
  RewardQty2 = 0;
  Reward3 = 0;
  RewardQty3 = 0;
  Reward4 = 0;
  RewardQty4 = 0;
  Reward5 = 0;
  RewardQty5 = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.Reward1 > 0 && this.RewardQty1 > 0) this.rewards.add(this.Reward1, this.RewardQty1);
    if (this.Reward2 > 0 && this.RewardQty2 > 0) this.rewards.add(this.Reward2, this.RewardQty2);
    if (this.Reward3 > 0 && this.RewardQty3 > 0) this.rewards.add(this.Reward3, this.RewardQty3);
    if (this.Reward4 > 0 && this.RewardQty4 > 0) this.rewards.add(this.Reward4, this.RewardQty4);
    if (this.Reward5 > 0 && this.RewardQty5 > 0) this.rewards.add(this.Reward5, this.RewardQty5);
  }
}

/** Ported from emu.nebula.data.resources.AssistQuestDef. */
export class AssistQuestDef extends BaseDef implements QuestData {
  Id = 0;
  QuestGroup = 0;
  Item1 = 0;
  Qty1 = 0;
  Item2 = 0;
  Qty2 = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  getQuestKey(): bigint {
    return computeQuestKey(this.getQuestType(), this.Id);
  }

  getQuestType(): number {
    return QuestType.Assist;
  }

  getCompleteCond(): number {
    return 0;
  }

  getCompleteCondParams(): readonly number[] {
    return DEFAULT_ONE_PARAM;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.Item1 > 0 && this.Qty1 > 0) this.rewards.add(this.Item1, this.Qty1);
    if (this.Item2 > 0 && this.Qty2 > 0) this.rewards.add(this.Item2, this.Qty2);
  }
}

/** Ported from emu.nebula.data.resources.AssistQuestGroupDef. */
export class AssistQuestGroupDef extends BaseDef {
  Id = 0;
  AttributeId = 0;
  PreGroup = 0;
  ShowBuildId = 0;
  Item1 = 0;
  Qty1 = 0;
  Item2 = 0;
  Qty2 = 0;
  Item3 = 0;
  Qty3 = 0;
  Item4 = 0;
  Qty4 = 0;
  Item5 = 0;
  Qty5 = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.Item1 > 0 && this.Qty1 > 0) this.rewards.add(this.Item1, this.Qty1);
    if (this.Item2 > 0 && this.Qty2 > 0) this.rewards.add(this.Item2, this.Qty2);
    if (this.Item3 > 0 && this.Qty3 > 0) this.rewards.add(this.Item3, this.Qty3);
    if (this.Item4 > 0 && this.Qty4 > 0) this.rewards.add(this.Item4, this.Qty4);
    if (this.Item5 > 0 && this.Qty5 > 0) this.rewards.add(this.Item5, this.Qty5);
  }
}
