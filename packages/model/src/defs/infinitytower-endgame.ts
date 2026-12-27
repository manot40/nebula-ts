import {
  ItemParamMap,
  ItemRewardList,
  dateToMilliseconds,
  dateToSeconds,
  safeJsonDecode,
} from '@nebula/shared';
import { BaseDef } from './base';
import type { DataTable } from './data-table';
import { QuestType, computeQuestKey, type QuestData } from './enums';

export interface EndgameDefContext {
  infinityTowerDifficultyDataTable: DataTable<InfinityTowerDifficultyDef>;
}

/** Ported from emu.nebula.data.resources.InfinityTowerLevelDef. */
export class InfinityTowerLevelDef extends BaseDef {
  Id = 0;
  DifficultyId = 0;
  Floor = 0;
  BaseAwardPreview = '';

  rewards = new ItemRewardList();

  override getId(): number {
    return this.Id;
  }

  getTowerId(gameData: EndgameDefContext): number {
    return gameData.infinityTowerDifficultyDataTable.get(this.DifficultyId)?.TowerId ?? 0;
  }

  generateRewards(): ItemParamMap {
    return this.rewards.generate();
  }

  override onLoad(): void {
    const firstIgnored = new ItemRewardList();
    this.rewards = new ItemRewardList();
    this.parseRewards(this.BaseAwardPreview, firstIgnored, this.rewards);
  }
}

/** Ported from emu.nebula.data.resources.InfinityTowerDifficultyDef. */
export class InfinityTowerDifficultyDef extends BaseDef {
  Id = 0;
  TowerId = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.InfinityTowerSeasonControlDef. */
export class InfinityTowerSeasonControlDef extends BaseDef {
  Id = 0;
  Name = '';
  OpenTime = '';
  EndTime = '';
  StageGroupId = 0;

  openTimeSec = 0;
  endTimeSec = 0;

  override getId(): number {
    return this.Id;
  }

  isOpen(nowSec: number): boolean {
    return this.openTimeSec > 0 && nowSec >= this.openTimeSec;
  }

  isEnded(nowSec: number): boolean {
    return this.endTimeSec > 0 && nowSec >= this.endTimeSec;
  }

  isActive(nowSec: number): boolean {
    return this.isOpen(nowSec) && !this.isEnded(nowSec);
  }

  override onLoad(): void {
    this.openTimeSec = dateToSeconds(this.OpenTime);
    this.endTimeSec = dateToSeconds(this.EndTime);
  }
}

/** Ported from emu.nebula.data.resources.InfinityTowerSeasonStageDef. */
export class InfinityTowerSeasonStageDef extends BaseDef {
  Id = 0;
  GroupId = 0;
  StageOrder = 0;
  StageType = 0;
  SeasonFloorId = 0;
  Name = '';
  PrevStageId = 0;
  MaxStar = 0;
  RecommendLv = 0;
  RecommendBuildRank = 0;
  StarScore1 = 0;
  StarScore2 = 0;
  StarScore3 = 0;
  StarScore4 = 0;

  override getId(): number {
    return this.Id;
  }

  getStarScore(star: number): number {
    switch (star) {
      case 1:
        return this.StarScore1;
      case 2:
        return this.StarScore2;
      case 3:
        return this.StarScore3;
      case 4:
        return this.StarScore4;
      default:
        return 0;
    }
  }
}

/** Ported from emu.nebula.data.resources.InfinityTowerSeasonFloorDef. */
export class InfinityTowerSeasonFloorDef extends BaseDef {
  Id = 0;
  GroupId = 0;
  FloorOrder = 0;
  StageType = 0;
  FloorId = 0;
  NormalScore = 0;
  EliteScore = 0;
  ScorePhaseGroupId = 0;
  ScoreGetSwitchGroup = 0;
  StarScore1 = 0;
  StarScore2 = 0;
  StarScore3 = 0;
  StarScore4 = 0;

  override getId(): number {
    return this.Id;
  }

  getStarScore(star: number): number {
    switch (star) {
      case 1:
        return this.StarScore1;
      case 2:
        return this.StarScore2;
      case 3:
        return this.StarScore3;
      case 4:
        return this.StarScore4;
      default:
        return 0;
    }
  }
}

/** Ported from emu.nebula.data.resources.InfinityTowerSeasonControlStarRewardDef. */
export class InfinityTowerSeasonControlStarRewardDef extends BaseDef {
  Id = 0;
  Index = 0;
  ControlId = 0;
  StarNeed = 0;
  Reward1Tid = 0;
  Reward1Qty = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.Reward1Tid > 0 && this.Reward1Qty > 0) {
      this.rewards.add(this.Reward1Tid, this.Reward1Qty);
    }
  }
}

/** Ported from emu.nebula.data.resources.InfinityTowerSeasonStageStarRewardDef. */
export class InfinityTowerSeasonStageStarRewardDef extends BaseDef {
  Id = 0;
  Index = 0;
  StageId = 0;
  StarNeed = 0;
  Reward1Tid = 0;
  Reward1Qty = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.Reward1Tid > 0 && this.Reward1Qty > 0) {
      this.rewards.add(this.Reward1Tid, this.Reward1Qty);
    }
  }
}

/** Ported from emu.nebula.data.resources.VampireSurvivorDef. */
export class VampireSurvivorDef extends BaseDef {
  Id = 0;
  Mode = 0;
  Type = 0;
  NeedWorldClass = 0;
  FateCardBundle: number[] = [];
  NormalScore1 = 0;
  EliteScore1 = 0;
  BossScore1 = 0;
  TimeScore1 = 0;
  TimeLimit1 = 0;
  NormalScore2 = 0;
  EliteScore2 = 0;
  BossScore2 = 0;
  TimeScore2 = 0;
  TimeLimit2 = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.VampireSurvivorQuestDef. */
export class VampireSurvivorQuestDef extends BaseDef implements QuestData {
  Id = 0;
  GroupId = 0;
  Type = 0;
  CompleteCond = 0;
  CompleteCondParams = '';
  AwardItemTid1 = 0;
  AwardItemNum1 = 0;
  AwardItemTid2 = 0;
  AwardItemNum2 = 0;

  completeCondParams: number[] = [0];

  override getId(): number {
    return this.Id;
  }

  getQuestKey(): bigint {
    return computeQuestKey(this.getQuestType(), this.Id);
  }

  getQuestType(): number {
    return this.Type === 3 ? QuestType.VampireSurvivorSeason : QuestType.VampireSurvivorNormal;
  }

  getCompleteCond(): number {
    return this.CompleteCond;
  }

  getCompleteCondParams(): readonly number[] {
    return this.completeCondParams;
  }

  addRewards(map: ItemParamMap): void {
    if (this.AwardItemTid1 > 0 && this.AwardItemNum1 > 0) {
      map.add(this.AwardItemTid1, this.AwardItemNum1);
    }
    if (this.AwardItemTid2 > 0 && this.AwardItemNum2 > 0) {
      map.add(this.AwardItemTid2, this.AwardItemNum2);
    }
  }

  override onLoad(): void {
    const raw = safeJsonDecode<number[]>(this.CompleteCondParams);
    if (!Array.isArray(raw) || raw.length === 0) {
      this.completeCondParams = [0];
      return;
    }
    switch (this.CompleteCond) {
      case 75:
        this.completeCondParams = [raw[0]!];
        break;
      case 76:
        this.completeCondParams = raw.length >= 2 ? [raw[1]!, raw[0]!] : [raw[0]!];
        break;
      case 77:
        this.completeCondParams = [1, raw[0]!];
        break;
      default:
        this.completeCondParams = raw;
        break;
    }
  }
}

/** Ported from emu.nebula.data.resources.VampireTalentDef. */
export class VampireTalentDef extends BaseDef {
  Id = 0;
  Prev: number[] = [];
  Point = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.ScoreBossControlDef. */
export class ScoreBossControlDef extends BaseDef {
  Id = 0;
  StartTime = '';
  EndTime = '';
  LevelGroup: number[] = [];

  levelGroupSet = new Set<number>();
  startDate = 0;
  endDate = 0;

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.levelGroupSet = new Set(this.LevelGroup ?? []);
    this.startDate = Math.trunc(dateToMilliseconds(this.StartTime) / 1000);
    this.endDate = Math.trunc(dateToMilliseconds(this.EndTime) / 1000);
  }
}

/** Ported from emu.nebula.data.resources.ScoreBossRewardDef. */
export class ScoreBossRewardDef extends BaseDef {
  StarNeed = 0;
  RewardItemId1 = 0;
  RewardNum1 = 0;

  override getId(): number {
    return this.StarNeed;
  }
}

/** Ported from emu.nebula.data.resources.TraceHuntControlDef. */
export class TraceHuntControlDef extends BaseDef {
  Id = 0;
  BossList: number[] = [];
  OtherHuntCost1Tid = 0;
  OtherHuntCost1Qty = 0;
  StarDropCount: number[] = [];
  StartTime = '';
  EndTime = '';

  startDate = 0;
  endDate = 0;

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.startDate = Math.trunc(dateToMilliseconds(this.StartTime) / 1000);
    this.endDate = Math.trunc(dateToMilliseconds(this.EndTime) / 1000);
  }
}

/** Ported from emu.nebula.data.resources.TraceHuntLevelDef. */
export class TraceHuntLevelDef extends BaseDef {
  Level = 0;
  Exp = 0;
  WorldClass = 0;
  MaxStar = 0;
  TokenRate = 0;

  override getId(): number {
    return this.Level;
  }
}

/** Ported from emu.nebula.data.resources.TraceHuntNpcBossDef. */
export class TraceHuntNpcBossDef extends BaseDef {
  Id = 0;
  ControlId = 0;
  BossId = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.TraceHuntSelfHuntExtraCostDef. */
export class TraceHuntSelfHuntExtraCostDef extends BaseDef {
  Times = 0;
  ExtraCost1Tid = 0;
  ExtraCost1Qty = 0;

  override getId(): number {
    return this.Times;
  }
}

export class TraceHuntStarDef extends BaseDef {
  Id = 0;
  Star = 0;
  Difficulty = 0;
  ScoreNeed = 0;

  override getId(): number {
    return this.Id;
  }
}
