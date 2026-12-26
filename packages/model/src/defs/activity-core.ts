import { ItemParamMap, ItemRewardList, dateToSeconds, safeJsonDecode } from '@nebula/shared';
import { BaseDef } from './base';
import type { DataTable } from './data-table';
import type { InstanceData, JointDrillLevelData } from './enums';

export interface ActivityCoreDefContext {
  activityShopDataTable: DataTable<ActivityShopDef>;
}

/** Ported from emu.nebula.data.resources.ActivityDef. */
export class ActivityDef extends BaseDef {
  Id = 0;
  ActivityType = 0;
  StartTime = '';
  EndTime = '';

  startTimeSec = 0;
  endTimeSec = 0;

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.startTimeSec = dateToSeconds(this.StartTime);
    this.endTimeSec = dateToSeconds(this.EndTime);
  }
}

/** Ported from emu.nebula.data.resources.LoginRewardGroupControlDef (LoginRewardGroup.json). */
export class LoginRewardGroupControlDef extends BaseDef {
  Id = 0;
  RewardId1 = 0;
  Qty1 = 0;
  RewardId2 = 0;
  Qty2 = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.RewardId1 > 0) this.rewards.add(this.RewardId1, this.Qty1);
    if (this.RewardId2 > 0) this.rewards.add(this.RewardId2, this.Qty2);
  }
}

/** Ported from emu.nebula.data.resources.TowerDefenseLevelDef. */
export class TowerDefenseLevelDef extends BaseDef {
  Id = 0;
  Condition2 = 0;
  Condition3 = 0;
  Item1 = 0;
  Qty1 = 0;
  Item2 = 0;
  Qty2 = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    this.rewards.add(this.Item1, this.Qty1);
    this.rewards.add(this.Item2, this.Qty2);
  }
}

/** Ported from emu.nebula.data.resources.TrialControlDef. */
export class TrialControlDef extends BaseDef {
  Id = 0;
  GroupIds: number[] = [];

  groupIdSet = new Set<number>();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.groupIdSet = new Set(this.GroupIds ?? []);
  }
}

/** Ported from emu.nebula.data.resources.TrialGroupDef. */
export class TrialGroupDef extends BaseDef {
  Id = 0;
  RewardId1 = 0;
  Qty1 = 0;
  RewardId2 = 0;
  Qty2 = 0;
  RewardId3 = 0;
  Qty3 = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.RewardId1 > 0) this.rewards.add(this.RewardId1, this.Qty1);
    if (this.RewardId2 > 0) this.rewards.add(this.RewardId2, this.Qty2);
    if (this.RewardId3 > 0) this.rewards.add(this.RewardId3, this.Qty3);
  }
}

/** Ported from emu.nebula.data.resources.JointDrillControlDef. */
export class JointDrillControlDef extends BaseDef {
  Id = 0;
  Type = 0;
  DrillStartTime = 0;
  DrillDurationTime = 0;
  DrillLevelGroupId = 0;
  DrillQuestGroupId = 0;

  override getId(): number {
    return this.Id;
  }

  isMode2(): boolean {
    return this.Type === 2;
  }
}

/** Ported from emu.nebula.data.resources.JointDrillLevelDef. */
export class JointDrillLevelDef extends BaseDef implements JointDrillLevelData {
  Id = 0;
  DrillLevelGroupId = 0;
  PreLevelId = 0;
  MaxBattleNum = 0;
  BattleTime = 0;
  TimeScore = 0;
  ScorePerSec = 0;
  LevelScore = 0;
  BaseHpScore = 0;
  RewardPreview = '';

  firstRewards = new ItemRewardList();
  rewards = new ItemRewardList();

  override getId(): number {
    return this.Id;
  }

  getDrillLevelGroupId(): number {
    return this.DrillLevelGroupId;
  }

  getPreLevelId(): number {
    return this.PreLevelId;
  }

  getMaxBattleNum(): number {
    return this.MaxBattleNum;
  }

  getBattleTime(): number {
    return this.BattleTime;
  }

  getTimeScore(): number {
    return this.TimeScore;
  }

  getScorePerSec(): number {
    return this.ScorePerSec;
  }

  getLevelScore(): number {
    return this.LevelScore;
  }

  getBaseHpScore(): number {
    return this.BaseHpScore;
  }

  getFirstRewards(): ItemRewardList {
    return this.firstRewards;
  }

  getRewards(): ItemRewardList {
    return this.rewards;
  }

  override onLoad(): void {
    this.firstRewards = new ItemRewardList();
    this.rewards = new ItemRewardList();
    this.parseRewards(this.RewardPreview, this.firstRewards, this.rewards);
  }
}

/** Ported from emu.nebula.data.resources.JointDrill2LevelDef (JointDrill_2_Level.json). */
export class JointDrill2LevelDef extends JointDrillLevelDef {}

/** Ported from emu.nebula.data.resources.JointDrillQuestDef. */
export class JointDrillQuestDef extends BaseDef {
  Id = 0;
  GroupId = 0;
  Order = 0;
  CompleteCondParams = '';
  AwardItemTid1 = 0;
  AwardItemNum1 = 0;
  AwardItemTid2 = 0;
  AwardItemNum2 = 0;

  params: number[] = [];
  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  getGoal(): number {
    return this.params[0] ?? 0;
  }

  override onLoad(): void {
    this.params = safeJsonDecode<number[]>(this.CompleteCondParams) ?? [];
    this.rewards = new ItemParamMap();
    if (this.AwardItemTid1 > 0 && this.AwardItemNum1 > 0) {
      this.rewards.add(this.AwardItemTid1, this.AwardItemNum1);
    }
    if (this.AwardItemTid2 > 0 && this.AwardItemNum2 > 0) {
      this.rewards.add(this.AwardItemTid2, this.AwardItemNum2);
    }
  }
}

/** Ported from emu.nebula.data.resources.JointDrillRankDef. */
export class JointDrillRankDef extends BaseDef {
  Id = 0;
  RankLower = 0;
  AwardItemTid1 = 0;
  AwardItemNum1 = 0;
  AwardItemTid2 = 0;
  AwardItemNum2 = 0;
  AwardItemTid3 = 0;
  AwardItemNum3 = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.AwardItemTid1 > 0 && this.AwardItemNum1 > 0) {
      this.rewards.add(this.AwardItemTid1, this.AwardItemNum1);
    }
    if (this.AwardItemTid2 > 0 && this.AwardItemNum2 > 0) {
      this.rewards.add(this.AwardItemTid2, this.AwardItemNum2);
    }
    if (this.AwardItemTid3 > 0 && this.AwardItemNum3 > 0) {
      this.rewards.add(this.AwardItemTid3, this.AwardItemNum3);
    }
  }
}

/** Ported from emu.nebula.data.resources.ActivityLevelsLevelDef. */
export class ActivityLevelsLevelDef extends BaseDef implements InstanceData {
  Id = 0;
  ActivityId = 0;
  EnergyConsume = 0;
  CompleteRewardPreview = '';

  firstRewards = new ItemRewardList();
  rewards = new ItemRewardList();

  override getId(): number {
    return this.Id;
  }

  getNeedWorldClass(): number {
    return 0;
  }

  getEnergyConsume(): number {
    return this.EnergyConsume;
  }

  getMaxStar(): number {
    return 3;
  }

  getFirstRewards(): ItemRewardList {
    return this.firstRewards;
  }

  getRewards(): ItemRewardList {
    return this.rewards;
  }

  override onLoad(): void {
    this.firstRewards = new ItemRewardList();
    this.rewards = new ItemRewardList();
    this.parseRewards(this.CompleteRewardPreview, this.firstRewards, this.rewards);
  }
}

/** Ported from emu.nebula.data.resources.ActivityTaskDef. */
export class ActivityTaskDef extends BaseDef {
  Id = 0;
  ActivityTaskGroupId = 0;
  CompleteCond = 0;
  AimNumShow = 0;
  Tid1 = 0;
  Qty1 = 0;
  Tid2 = 0;
  Qty2 = 0;

  rewards = new ItemParamMap();
  param = 0;

  override getId(): number {
    return this.Id;
  }

  setParam(param: number): void {
    this.param = param;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.Tid1 > 0) this.rewards.add(this.Tid1, this.Qty1);
    if (this.Tid2 > 0) this.rewards.add(this.Tid2, this.Qty2);
  }
}

/** Ported from emu.nebula.data.resources.ActivityTaskGroupDef. */
export class ActivityTaskGroupDef extends BaseDef {
  Id = 0;
  ActivityId = 0;
  TaskTabType = 0;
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
  Reward6 = 0;
  RewardQty6 = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.Reward1 > 0) this.rewards.add(this.Reward1, this.RewardQty1);
    if (this.Reward2 > 0) this.rewards.add(this.Reward2, this.RewardQty2);
    if (this.Reward3 > 0) this.rewards.add(this.Reward3, this.RewardQty3);
    if (this.Reward4 > 0) this.rewards.add(this.Reward4, this.RewardQty4);
    if (this.Reward5 > 0) this.rewards.add(this.Reward5, this.RewardQty5);
    if (this.Reward6 > 0) this.rewards.add(this.Reward6, this.RewardQty6);
  }
}

/** Ported from emu.nebula.data.resources.ActivityStoryDef. */
export class ActivityStoryDef extends BaseDef {
  Id = 0;
  ChapterId = 0;
  FirstCompleteReward = '';

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = ItemParamMap.fromJsonString(this.FirstCompleteReward);
  }
}

/** Ported from emu.nebula.data.resources.ActivityStoryChapterDef. */
export class ActivityStoryChapterDef extends BaseDef {
  Id = 0;
  ChapterId = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.ActivityShopDef. */
export class ActivityShopDef extends BaseDef {
  Id = 0;
  CurrencyItemId = 0;
  ExchangeItemId = 0;
  Rate = 0;

  goods = new Map<number, ActivityGoodsDef>();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.goods = new Map();
  }
}

/** Ported from emu.nebula.data.resources.ActivityShopControlDef. */
export class ActivityShopControlDef extends BaseDef {
  Id = 0;
  ShopIds: number[] = [];

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.ActivityGoodsDef (LOW). */
export class ActivityGoodsDef extends BaseDef {
  Id = 0;
  ShopId = 0;
  ItemId = 0;
  ItemQuantity = 0;
  MaximumLimit = 0;
  Price = 0;

  items = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(gameData: ActivityCoreDefContext): void {
    const shop = gameData.activityShopDataTable.get(this.ShopId);
    if (shop) {
      shop.goods.set(this.Id, this);
    }
    this.items = new ItemParamMap();
    this.items.add(this.ItemId, this.ItemQuantity);
  }
}

/** Ported from emu.nebula.data.resources.GingerbreadControlDef. */
export class GingerbreadControlDef extends BaseDef {
  Id = 0;
  TrayCount = 0;
  BakeTime = 0;
  ItemId = 0;
  CookieList: number[] = [];
  TargetScoreList: number[] = [];

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.GingerbreadQuestDef. */
export class GingerbreadQuestDef extends BaseDef {
  Id = 0;
  ActivityId = 0;
  CompleteCond = 0;
  CompleteCondParams = '';
  RewardId = 0;
  RewardQty = 0;

  targetScore = 0;

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    if (this.CompleteCondParams) {
      const params = safeJsonDecode<number[]>(this.CompleteCondParams);
      if (Array.isArray(params) && params.length > 1) {
        this.targetScore = params[1]!;
      }
    }
  }
}

export class TowerDefenseQuestGroupDef extends BaseDef {
  Id = 0;
  ActivityId = 0;

  override getId(): number {
    return this.Id;
  }
}

export class TowerDefenseQuestDef extends BaseDef {
  Id = 0;
  QuestGroupId = 0;
  QuestType = 0;
  QuestParam: number[] = [];
  Item1 = 0;
  Qty1 = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.Item1 > 0 && this.Qty1 > 0) this.rewards.add(this.Item1, this.Qty1);
  }
}

export class ActivityPenguinCardLevelDef extends BaseDef {
  Id = 0;
  ActivityId = 0;
  Type = 0;
  FloorId = 0;

  override getId(): number {
    return this.Id;
  }
}

export class ActivityPenguinCardQuestGroupDef extends BaseDef {
  Id = 0;
  ActivityId = 0;

  override getId(): number {
    return this.Id;
  }
}

export class ActivityPenguinCardQuestDef extends BaseDef {
  Id = 0;
  Group = 0;
  FinishType = 0;
  FinishParams = '';
  AimNumShow = 0;
  Item1 = 0;
  Qty1 = 0;

  finishParams: number[] = [];
  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.Item1 > 0 && this.Qty1 > 0) this.rewards.add(this.Item1, this.Qty1);
    const parsed = this.FinishParams ? safeJsonDecode<number[]>(this.FinishParams) : null;
    this.finishParams = Array.isArray(parsed) ? parsed : [];
  }
}

export class FollowSocialMediaControlDef extends BaseDef {
  Id = 0;
  LinkList: number[] = [];

  linkSet = new Set<number>();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.linkSet = new Set(this.LinkList ?? []);
  }
}

export class FollowSocialMediaLinkConfigDef extends BaseDef {
  Id = 0;
  RewardId = 0;
  RewardCount = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.RewardId > 0 && this.RewardCount > 0) this.rewards.add(this.RewardId, this.RewardCount);
  }
}

export class PeriodicQuestDef extends BaseDef {
  Id = 0;
  Belong = 0;
  Groupid = 0;
  Reward = 0;
  RewardQty = 0;
  Reward2 = 0;
  RewardQty2 = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.Reward > 0 && this.RewardQty > 0) this.rewards.add(this.Reward, this.RewardQty);
    if (this.Reward2 > 0 && this.RewardQty2 > 0) this.rewards.add(this.Reward2, this.RewardQty2);
  }
}

export class PeriodicQuestControlDef extends BaseDef {
  Id = 0;
  FinalReward1 = 0;
  FinalRewardQty1 = 0;
  FinalReward2 = 0;
  FinalRewardQty2 = 0;
  FinalReward3 = 0;
  FinalRewardQty3 = 0;

  finalRewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.finalRewards = new ItemParamMap();
    if (this.FinalReward1 > 0 && this.FinalRewardQty1 > 0)
      this.finalRewards.add(this.FinalReward1, this.FinalRewardQty1);
    if (this.FinalReward2 > 0 && this.FinalRewardQty2 > 0)
      this.finalRewards.add(this.FinalReward2, this.FinalRewardQty2);
    if (this.FinalReward3 > 0 && this.FinalRewardQty3 > 0)
      this.finalRewards.add(this.FinalReward3, this.FinalRewardQty3);
  }
}

export class ActivityAvgLevelDef extends BaseDef {
  Id = 0;
  ActivityId = 0;
  PreLevelId = 0;
  FirstCompleteRewardPreview = '';

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    const parsed = this.FirstCompleteRewardPreview
      ? safeJsonDecode<number[][]>(this.FirstCompleteRewardPreview)
      : null;
    if (Array.isArray(parsed)) {
      for (const entry of parsed) {
        if (Array.isArray(entry) && entry.length >= 2 && entry[0]! > 0 && entry[1]! > 0) {
          this.rewards.add(entry[0]!, entry[1]!);
        }
      }
    }
  }
}

export class ActivityDoubleDef extends BaseDef {
  Id = 0;
  InstanceType: number[] = [];
  DailyTimes = 0;
  RewardType = 0;

  override getId(): number {
    return this.Id;
  }
}

export class ActivityDoubleQuestDef extends BaseDef {
  Id = 0;
  ActivityId = 0;
  QuestType = 0;
  QuestParams = '';
  ItemId = 0;
  ItemQty = 0;

  target = 0;
  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.ItemId > 0 && this.ItemQty > 0) this.rewards.add(this.ItemId, this.ItemQty);
    const parsed = this.QuestParams ? safeJsonDecode<number[]>(this.QuestParams) : null;
    this.target = Array.isArray(parsed) && parsed.length > 0 ? (parsed[parsed.length - 1] ?? 0) : 0;
  }
}

export class ActivityMailBindControlDef extends BaseDef {
  Id = 0;
  Reward1Tid = 0;
  Reward1Qty = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.Reward1Tid > 0 && this.Reward1Qty > 0) this.rewards.add(this.Reward1Tid, this.Reward1Qty);
  }
}

function parseRewardRecord(raw: string): ItemParamMap {
  const map = new ItemParamMap();
  const parsed = raw ? safeJsonDecode<Record<string, number>>(raw) : null;
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    for (const [k, v] of Object.entries(parsed)) {
      const id = Number(k);
      if (Number.isInteger(id) && id > 0 && typeof v === 'number' && v > 0) map.add(id, v);
    }
  }
  return map;
}

export class CookieLevelDef extends BaseDef {
  Id = 0;
  ActivityId = 0;
  FirstCompletionScore = 0;
  FirstCompletionReward1Tid = 0;
  FirstCompletionReward1Qty = 0;
  FirstCompletionReward2Tid = 0;
  FirstCompletionReward2Qty = 0;

  firstRewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.firstRewards = new ItemParamMap();
    if (this.FirstCompletionReward1Tid > 0 && this.FirstCompletionReward1Qty > 0)
      this.firstRewards.add(this.FirstCompletionReward1Tid, this.FirstCompletionReward1Qty);
    if (this.FirstCompletionReward2Tid > 0 && this.FirstCompletionReward2Qty > 0)
      this.firstRewards.add(this.FirstCompletionReward2Tid, this.FirstCompletionReward2Qty);
  }
}

export class BdConvertDef extends BaseDef {
  Id = 0;
  OptionList: number[] = [];
  RewardGroup = 0;
  ScoreItemId = 0;
  ScoreItemLimit = 0;

  optionSet = new Set<number>();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.optionSet = new Set(this.OptionList ?? []);
  }
}

export class BdConvertContentDef extends BaseDef {
  Id = 0;
  MaxSub = 0;
  BasicReward = '';

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = parseRewardRecord(this.BasicReward);
  }
}

export class BdConvertRewardGroupDef extends BaseDef {
  Id = 0;
  GroupId = 0;
  CompleteCond = 0;
  CompleteCondParams: number[] = [];
  Rewards = '';

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = parseRewardRecord(this.Rewards);
  }
}

export class MiningControlDef extends BaseDef {
  Id = 0;
  UseType = 0;
  DigConsumeItemId = 0;
  ConfigMaxLayer = 20;

  override getId(): number {
    return this.Id;
  }
}

export class MiningDemoConfigDef extends BaseDef {
  Id = 0;
  GridList: number[] = [];
  RewardList: number[] = [];
  RewardAIndex: number[] = [];
  RewardBIndex: number[] = [];
  RewardCIndex: number[] = [];
  RewardDir: number[] = [];

  override getId(): number {
    return this.Id;
  }
}

export class MiningTreasureDef extends BaseDef {
  Id = 0;
  ActivityId = 0;
  MiningItemType = 0;
  MiningItemRarity = 0;
  Score = 0;

  override getId(): number {
    return this.Id;
  }
}

export class MiningQuestDef extends BaseDef {
  Id = 0;
  GroupId = 0;
  ActivityId = 0;
  CompleteCond = 0;
  CompleteCondParams = '';
  RewardId = 0;
  RewardQty = 0;

  condParams: number[] = [];

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    const parsed = this.CompleteCondParams ? safeJsonDecode<number[]>(this.CompleteCondParams) : null;
    this.condParams = Array.isArray(parsed) ? parsed : [];
  }
}

export class MiningStoryDef extends BaseDef {
  Id = 0;
  ActivityId = 0;
  UnlockLayer = 0;
  Reward = 0;
  RewardQty = 0;

  override getId(): number {
    return this.Id;
  }
}

export class MiningSupportDef extends BaseDef {
  Id = 0;
  SupportEffect = 0;
  SupportParams = '';

  override getId(): number {
    return this.Id;
  }
}
