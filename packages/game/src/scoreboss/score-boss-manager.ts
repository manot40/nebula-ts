import type { GameData, GameStore, ScoreBossControlDef, ScoreBossRewardDef } from '@nebula/model';
import { ItemParamMap, PlayerErrorCode } from '@nebula/shared';
import type { StarTowerBuildSnapshot } from '../jointdrill/joint-drill-build';
import type { RankPlayerView } from '../jointdrill/joint-drill-rank-entry';
import { PlayerChangeInfo } from '../player/player-change-info';
import { ScoreBossRankEntry } from './score-boss-rank-entry';

export interface ScoreBossHost {
  readonly uid: number;
  readonly gameData: GameData;
  readonly gameStore: GameStore;
  getControlId(): number;
  getRankPlayerView(): RankPlayerView;
  getBuildById(buildId: bigint): StarTowerBuildSnapshot | null;
  queueWrite(fn: () => Promise<void>): void;
  addItems(items: ItemParamMap): PlayerChangeInfo;
}

/** Ported from emu.nebula.game.scoreboss.ScoreBossManager. */
export class ScoreBossManager {
  levelId = 0;
  buildId = 0n;
  private checkedDatabase = false;
  private ranking: ScoreBossRankEntry | null = null;

  constructor(private readonly host: ScoreBossHost) {}

  getControlId(): number {
    return this.host.getControlId();
  }

  getControlData(): ScoreBossControlDef | undefined {
    return this.host.gameData.scoreBossControlDataTable.get(this.getControlId());
  }

  async loadRankEntry(): Promise<ScoreBossRankEntry | null> {
    if (!this.ranking && !this.checkedDatabase) {
      const doc = await this.host.gameStore.findOne('score_boss_rank', { _id: this.host.uid });
      this.ranking = doc ? ScoreBossRankEntry.fromDocument(doc) : null;
      this.checkedDatabase = true;
    }
    return this.ranking;
  }

  getRankEntry(): ScoreBossRankEntry | null {
    return this.ranking;
  }

  apply(levelId: number, buildId: bigint): { ok: true } | { ok: false; errorCode: number } {
    const control = this.getControlData();
    if (!control || !control.LevelGroup.includes(levelId)) {
      return { ok: false, errorCode: PlayerErrorCode.ErrScoreBossNotOpen };
    }
    const build = this.host.getBuildById(buildId);
    if (!build) {
      return { ok: false, errorCode: PlayerErrorCode.ErrRglBuildNotFound };
    }
    this.levelId = levelId;
    this.buildId = buildId;
    return { ok: true };
  }

  async settle(stars: number, score: number, skillScore: number): Promise<boolean> {
    const control = this.getControlData();
    if (!control || !control.LevelGroup.includes(this.levelId)) return false;
    const build = this.host.getBuildById(this.buildId);
    if (!build) return false;

    await this.loadRankEntry();
    if (!this.ranking) {
      this.ranking = new ScoreBossRankEntry(this.host.uid, this.getControlId());
    }

    this.ranking.settle(
      this.host.getRankPlayerView(),
      this.host.gameData,
      build,
      this.getControlId(),
      this.levelId,
      stars,
      score,
      skillScore
    );
    const doc = this.ranking.toDocument();
    this.host.queueWrite(() => this.host.gameStore.replaceOne('score_boss_rank', this.host.uid, doc));

    this.levelId = 0;
    this.buildId = 0n;
    return true;
  }

  async claimRewards(star: number): Promise<PlayerChangeInfo> {
    await this.loadRankEntry();
    if (!this.ranking) return new PlayerChangeInfo();

    let claims: ScoreBossRewardDef[] = [];
    if (star > 0) {
      const data = this.host.gameData.scoreBossRewardDataTable.get(star);
      if (data) claims = [data];
    } else {
      claims = [...this.host.gameData.scoreBossRewardDataTable];
    }

    const rewards = new ItemParamMap();
    const starCount = this.ranking.getStars();
    let shouldSave = false;

    for (const data of claims) {
      if (starCount >= data.StarNeed && !this.ranking.claimedRewards.has(data.getId())) {
        if (data.RewardItemId1 > 0 && data.RewardNum1 > 0) {
          rewards.add(data.RewardItemId1, data.RewardNum1);
        }
        this.ranking.claimedRewards.add(data.getId());
        shouldSave = true;
      }
    }

    if (shouldSave) {
      const doc = this.ranking.toDocument();
      this.host.queueWrite(() => this.host.gameStore.replaceOne('score_boss_rank', this.host.uid, doc));
    }

    return this.host.addItems(rewards);
  }
}
