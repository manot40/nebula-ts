import type {
  GameData,
  GameDoc,
  InfinityTowerLevelDef,
  InfinityTowerSeasonControlDef,
  InfinityTowerSeasonFloorDef,
  InfinityTowerSeasonStageDef,
} from '@nebula/model';
import {
  INFINITY_TOWER_SEASON_BUILD_TYPE_TRIAL,
  INFINITY_TOWER_SEASON_PREV_LEVEL_ID,
  INFINITY_TOWER_SEASON_STAGE_TYPE_HARD,
  ItemParamMap,
} from '@nebula/shared';
import { AchievementCondition } from '../achievement/achievement-condition';
import { PlayerChangeInfo } from '../player/player-change-info';
import type { PlayerProgress } from '../player/player-progress';
import { InfinityTowerSeasonLevelLog } from './infinity-tower-season-level-log';
import { InfinityTowerSeasonLog } from './infinity-tower-season-log';

export interface InfinityTowerHost {
  readonly uid: number;
  readonly gameData: GameData;
  readonly progress: PlayerProgress;
  queueWrite(fn: () => Promise<void>): void;
  updateFields(collection: string, id: number, fields: GameDoc): Promise<void>;
  addItems(items: ItemParamMap, change?: PlayerChangeInfo): PlayerChangeInfo;
  trigger(cond: number, progress: number, param1?: number, param2?: number): void;
}

/** Ported from emu.nebula.game.infinitytower.InfinityTowerManager. */
export class InfinityTowerManager {
  levelData: InfinityTowerLevelDef | null = null;
  levelId = 0;
  buildId = 0n;

  seasonControl: InfinityTowerSeasonControlDef | null = null;
  seasonStage: InfinityTowerSeasonStageDef | null = null;
  seasonFloor: InfinityTowerSeasonFloorDef | null = null;
  seasonId = 0;
  seasonStageId = 0;
  seasonLevelId = 0;
  seasonBuildId = 0n;
  seasonBuildType = 0;

  private seasonLogsCache: Map<number, InfinityTowerSeasonLog> | null = null;

  constructor(private readonly host: InfinityTowerHost) {}

  get progress(): PlayerProgress {
    return this.host.progress;
  }

  getSeasonLogs(): Map<number, InfinityTowerSeasonLog> {
    if (this.seasonLogsCache) return this.seasonLogsCache;
    const map = new Map<number, InfinityTowerSeasonLog>();
    const raw = this.progress.getExtraField('infinityTowerSeasonLog');
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const [k, v] of Object.entries(raw as GameDoc)) {
        const id = Number(k);
        if (Number.isInteger(id) && v && typeof v === 'object' && !Array.isArray(v)) {
          map.set(id, InfinityTowerSeasonLog.fromDocument(v as GameDoc));
        }
      }
    }
    this.seasonLogsCache = map;
    return map;
  }

  invalidateSeasonLogsCache(): void {
    this.seasonLogsCache = null;
  }

  getBountyLevel(): number {
    return 0;
  }

  apply(levelId: number, buildId: bigint | number): boolean {
    const data = this.host.gameData.infinityTowerLevelDataTable.get(levelId);
    if (!data) return false;
    this.levelData = data;
    this.levelId = levelId;
    const b = typeof buildId === 'bigint' ? buildId : BigInt(buildId);
    if (b >= 0n) this.buildId = b;
    return true;
  }

  settle(value: number): PlayerChangeInfo | null {
    if (!this.levelData) return null;
    const change = new PlayerChangeInfo();
    if (value !== 1) return change;

    const towerId = this.levelData.getTowerId(this.host.gameData);
    const highestLevel = this.progress.infinityTowerLog.get(towerId);
    if (highestLevel >= this.levelId) return change;

    const rewards = this.levelData.generateRewards();
    this.host.addItems(rewards, change);
    change.extraData = rewards;
    this.progress.addInfinityTowerLog(this.levelData);
    this.host.trigger(AchievementCondition.InfinityTowerClearSpecificFloor, 10, this.levelId, 0);

    this.levelId = 0;
    this.buildId = 0n;
    change.success = true;
    return change;
  }

  private isSeasonUnlocked(): boolean {
    const required = this.host.gameData.infinityTowerLevelDataTable.get(INFINITY_TOWER_SEASON_PREV_LEVEL_ID);
    if (!required) return true;
    const towerId = required.getTowerId(this.host.gameData);
    if (towerId <= 0) return true;

    const lastLevelId = this.progress.infinityTowerLog.get(towerId);
    if (lastLevelId === 0) return false;
    const last = this.host.gameData.infinityTowerLevelDataTable.get(lastLevelId);
    if (!last) return false;

    if (required.DifficultyId < last.DifficultyId) return true;
    if (required.DifficultyId === last.DifficultyId) return required.Floor <= last.Floor;
    return false;
  }

  applySeason(
    seasonId: number,
    stageId: number,
    levelId: number,
    buildId: bigint | number,
    buildType: number
  ): boolean {
    const control = this.host.gameData.infinityTowerSeasonControlDataTable.get(seasonId);
    if (!control || !this.isSeasonUnlocked()) return false;

    const stage = this.host.gameData.infinityTowerSeasonStageDataTable.get(stageId);
    if (!stage || stage.GroupId !== control.StageGroupId) return false;

    const floor = this.host.gameData.infinityTowerSeasonFloorDataTable.get(levelId);
    if (!floor || floor.GroupId !== stageId) return false;

    const seasonLog = this.getSeasonLogs().get(seasonId);
    if (!this.isStageUnlocked(seasonLog, stage)) return false;

    this.seasonControl = control;
    this.seasonStage = stage;
    this.seasonFloor = floor;
    this.seasonId = seasonId;
    this.seasonStageId = stageId;
    this.seasonLevelId = levelId;
    this.seasonBuildId = typeof buildId === 'bigint' ? buildId : BigInt(buildId);
    this.seasonBuildType =
      buildType === INFINITY_TOWER_SEASON_BUILD_TYPE_TRIAL ? INFINITY_TOWER_SEASON_BUILD_TYPE_TRIAL : 1;
    return true;
  }

  settleSeason(seasonId: number, score: number, costSeconds: number): PlayerChangeInfo | null {
    if (!this.seasonFloor || !this.seasonStage || this.seasonId === 0 || seasonId !== this.seasonId) {
      return null;
    }

    const change = new PlayerChangeInfo();
    change.extraData = new ItemParamMap();

    const minScore = this.seasonFloor.getStarScore(1);
    if (minScore > 0 && score < minScore) return change;

    const logs = this.getSeasonLogs();
    let seasonLog = logs.get(this.seasonId);
    if (!seasonLog) {
      seasonLog = new InfinityTowerSeasonLog(this.seasonId);
      logs.set(this.seasonId, seasonLog);
    }
    const stageLog = seasonLog.getOrCreateStage(this.seasonStageId);
    let record = stageLog.levels.get(this.seasonLevelId);
    if (!record) {
      record = new InfinityTowerSeasonLevelLog(this.seasonLevelId);
      stageLog.levels.set(this.seasonLevelId, record);
    }

    if (score > record.score) {
      record.buildId = this.seasonBuildId;
      record.buildType = this.seasonBuildType;
      record.score = score;
      record.costSeconds = costSeconds;
    } else if (score === record.score && costSeconds < record.costSeconds) {
      record.costSeconds = costSeconds;
    }

    this.saveSeasonLog(seasonLog);
    this.clearSeasonRun();
    change.success = true;
    return change;
  }

  claimSeasonStarRewards(seasonId: number): PlayerChangeInfo | null {
    const control = this.host.gameData.infinityTowerSeasonControlDataTable.get(seasonId);
    if (!control) return null;
    const seasonLog = this.getSeasonLogs().get(seasonId);
    if (!seasonLog) return null;

    const stars = this.getSeasonStars(seasonLog);
    const rewards = new ItemParamMap();
    let claimed = false;

    for (const data of this.host.gameData.infinityTowerSeasonControlStarRewardDataTable) {
      if (data.ControlId !== seasonId || data.StarNeed <= 0 || data.StarNeed > stars) continue;
      const bit = 1 << (data.Index - 1);
      if ((seasonLog.starRewards & bit) !== 0) continue;

      seasonLog.starRewards |= bit;
      if (data.Reward1Tid > 0 && data.Reward1Qty > 0) rewards.add(data.Reward1Tid, data.Reward1Qty);
      claimed = true;
    }

    return this.finishClaim(seasonLog, rewards, claimed);
  }

  claimStageStarRewards(seasonId: number, stageId: number): PlayerChangeInfo | null {
    const control = this.host.gameData.infinityTowerSeasonControlDataTable.get(seasonId);
    if (!control) return null;
    const stage = this.host.gameData.infinityTowerSeasonStageDataTable.get(stageId);
    if (!stage || stage.GroupId !== control.StageGroupId) return null;
    const seasonLog = this.getSeasonLogs().get(seasonId);
    if (!seasonLog) return null;
    const stageLog = seasonLog.stages.get(stageId);
    if (!stageLog) return null;

    const score = this.getStageScore(seasonLog, stage);
    const rewards = new ItemParamMap();
    let claimed = false;

    for (const data of this.host.gameData.infinityTowerSeasonStageStarRewardDataTable) {
      if (data.StageId !== stageId) continue;
      const threshold = stage.getStarScore(data.Index);
      if (threshold <= 0 || score < threshold) continue;
      const bit = 1 << (data.Index - 1);
      if ((stageLog.starRewards & bit) !== 0) continue;

      stageLog.starRewards |= bit;
      if (data.Reward1Tid > 0 && data.Reward1Qty > 0) rewards.add(data.Reward1Tid, data.Reward1Qty);
      claimed = true;
    }

    return this.finishClaim(seasonLog, rewards, claimed);
  }

  private finishClaim(
    seasonLog: InfinityTowerSeasonLog,
    rewards: ItemParamMap,
    claimed: boolean
  ): PlayerChangeInfo | null {
    if (!claimed) return null;
    this.saveSeasonLog(seasonLog);
    const change = this.host.addItems(rewards);
    change.extraData = rewards;
    change.success = true;
    return change;
  }

  private isStageUnlocked(
    seasonLog: InfinityTowerSeasonLog | undefined,
    stage: InfinityTowerSeasonStageDef
  ): boolean {
    if (stage.PrevStageId === 0) return true;
    const prevStage = this.host.gameData.infinityTowerSeasonStageDataTable.get(stage.PrevStageId);
    if (!prevStage) return false;
    const floors = this.getStageFloors(prevStage.Id);
    if (floors.length === 0) return false;
    const stageLog = seasonLog?.stages.get(prevStage.Id);
    if (!stageLog) return false;
    return floors.every((floor) => stageLog.levels.has(floor.Id));
  }

  private getStageFloors(stageId: number): InfinityTowerSeasonFloorDef[] {
    const out: InfinityTowerSeasonFloorDef[] = [];
    for (const floor of this.host.gameData.infinityTowerSeasonFloorDataTable) {
      if (floor.GroupId === stageId) out.push(floor);
    }
    out.sort((a, b) => a.FloorOrder - b.FloorOrder);
    return out;
  }

  private getStageScore(seasonLog: InfinityTowerSeasonLog, stage: InfinityTowerSeasonStageDef): number {
    const stageLog = seasonLog.stages.get(stage.Id);
    if (!stageLog) return 0;
    let score = 0;
    for (const floor of this.getStageFloors(stage.Id)) {
      const record = stageLog.levels.get(floor.Id);
      if (record) score += record.score;
    }
    return score;
  }

  private getSeasonStars(seasonLog: InfinityTowerSeasonLog): number {
    let stars = 0;
    for (const stage of this.host.gameData.infinityTowerSeasonStageDataTable) {
      if (stage.GroupId === seasonLog.seasonId) stars += this.getStageStars(seasonLog, stage);
    }
    return stars;
  }

  private getStageStars(seasonLog: InfinityTowerSeasonLog, stage: InfinityTowerSeasonStageDef): number {
    const stageLog = seasonLog.stages.get(stage.Id);
    if (!stageLog) return 0;
    const floors = this.getStageFloors(stage.Id);
    if (floors.length === 0) return 0;

    if (stage.StageType !== INFINITY_TOWER_SEASON_STAGE_TYPE_HARD) {
      const floor = floors[0]!;
      return this.getFloorStars(floor, stageLog.levels.get(floor.Id));
    }

    const score = this.getStageScore(seasonLog, stage);
    let stars = 0;
    for (let star = 1; star <= 4; star++) {
      const threshold = stage.getStarScore(star);
      if (threshold > 0 && score >= threshold) stars++;
    }
    return stars;
  }

  private getFloorStars(
    floor: InfinityTowerSeasonFloorDef,
    record: InfinityTowerSeasonLevelLog | undefined
  ): number {
    if (!record) return 0;
    let stars = 0;
    for (let star = 1; star <= 4; star++) {
      const threshold = floor.getStarScore(star);
      if (threshold > 0 && record.score >= threshold) stars++;
    }
    return stars;
  }

  private clearSeasonRun(): void {
    this.seasonControl = null;
    this.seasonStage = null;
    this.seasonFloor = null;
    this.seasonId = 0;
    this.seasonStageId = 0;
    this.seasonLevelId = 0;
    this.seasonBuildId = 0n;
    this.seasonBuildType = 0;
  }

  private saveSeasonLog(seasonLog: InfinityTowerSeasonLog): void {
    const doc = seasonLog.toDocument();
    const existing = this.progress.getExtraField('infinityTowerSeasonLog');
    const container: GameDoc =
      existing && typeof existing === 'object' && !Array.isArray(existing) ? (existing as GameDoc) : {};
    container[String(seasonLog.seasonId)] = doc;
    this.progress.setExtraField('infinityTowerSeasonLog', container);
    this.host.queueWrite(() =>
      this.host.updateFields('progress', this.host.uid, {
        [`infinityTowerSeasonLog.${seasonLog.seasonId}`]: doc,
      })
    );
  }
}
