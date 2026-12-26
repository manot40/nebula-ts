import { ItemParamMap, dateToSeconds, safeJsonDecode } from '@nebula/shared';
import { BaseDef } from './base';

/** Ported from emu.nebula.data.resources.TravelerDuelChallengeControlDef. */
export class TravelerDuelChallengeControlDef extends BaseDef {
  Id = 0;
  BossLevelId = 0;
  AffixGroupIds = '';
  QuestGroupId = 0;
  HotValueRewardsGroupId = 0;
  TargetGroupId = 0;
  FansLevelGroupId = 0;
  HonorId = 0;
  OpenTime = '';
  EndTime = '';

  showDays = 0;

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    const duration = dateToSeconds(this.EndTime) - dateToSeconds(this.OpenTime);
    this.showDays = Math.ceil(duration / 86_400);
  }
}

/** Ported from emu.nebula.data.resources.TravelerDuelChallengeAffixDef. */
export class TravelerDuelChallengeAffixDef extends BaseDef {
  Id = 0;
  GroupId = 0;
  Difficulty = 0;
  UnlockDifficulty = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.TravelerDuelChallengeQuestDef. */
export class TravelerDuelChallengeQuestDef extends BaseDef {
  Id = 0;
  GroupId = 0;
  CompleteCond = 0;
  CompleteCondParams = '';
  AwardItemTid1 = 0;
  AwardItemNum1 = 0;
  AwardItemTid2 = 0;
  AwardItemNum2 = 0;

  condParams: number[] = [];
  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.condParams = this.CompleteCondParams
      ? (safeJsonDecode<number[]>(this.CompleteCondParams) ?? [])
      : [];
    this.rewards = new ItemParamMap();
    if (this.AwardItemTid1 > 0 && this.AwardItemNum1 > 0) {
      this.rewards.add(this.AwardItemTid1, this.AwardItemNum1);
    }
    if (this.AwardItemTid2 > 0 && this.AwardItemNum2 > 0) {
      this.rewards.add(this.AwardItemTid2, this.AwardItemNum2);
    }
  }
}

/** Ported from emu.nebula.data.resources.TravelerDuelFansLevelDef. */
export class TravelerDuelFansLevelDef extends BaseDef {
  Id = 0;
  GroupId = 0;
  Level = 0;
  NeedExp = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.TravelerDuelHotValueItemDef. */
export class TravelerDuelHotValueItemDef extends BaseDef {
  Id = 0;
  HotValueItemType = 0;
  AddExp = 0;
  AddHotValue = 0;
  CumulativeValue = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.TravelerDuelHotValueRewardsDef. */
export class TravelerDuelHotValueRewardsDef extends BaseDef {
  Id = 0;
  GroupId = 0;
  TargetValue = 0;
  ItemId1 = 0;
  ItemQty1 = 0;
  ItemId2 = 0;
  ItemQty2 = 0;
  ItemId3 = 0;
  ItemQty3 = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.ItemId1 > 0 && this.ItemQty1 > 0) this.rewards.add(this.ItemId1, this.ItemQty1);
    if (this.ItemId2 > 0 && this.ItemQty2 > 0) this.rewards.add(this.ItemId2, this.ItemQty2);
    if (this.ItemId3 > 0 && this.ItemQty3 > 0) this.rewards.add(this.ItemId3, this.ItemQty3);
  }
}

/** Ported from emu.nebula.data.resources.TravelerDuelIdleRewardsDef. */
export class TravelerDuelIdleRewardsDef extends BaseDef {
  Difficulty = 0;
  TypeAValue = 0;
  TypeBValue = 0;
  TypeCValue = 0;

  override getId(): number {
    return this.Difficulty;
  }
}

/** Ported from emu.nebula.data.resources.TravelerDuelTargetDef. */
export class TravelerDuelTargetDef extends BaseDef {
  Id = 0;
  GroupId = 0;
  DayNum = 0;
  ItemId1 = 0;
  ItemQty1 = 0;
  ItemId2 = 0;
  ItemQty2 = 0;
  ItemId3 = 0;
  ItemQty3 = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.ItemId1 > 0 && this.ItemQty1 > 0) this.rewards.add(this.ItemId1, this.ItemQty1);
    if (this.ItemId2 > 0 && this.ItemQty2 > 0) this.rewards.add(this.ItemId2, this.ItemQty2);
    if (this.ItemId3 > 0 && this.ItemQty3 > 0) this.rewards.add(this.ItemId3, this.ItemQty3);
  }
}
