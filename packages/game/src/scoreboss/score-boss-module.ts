import type { GameData, GameStore } from '@nebula/model';
import type { ScoreBossRankData } from '@nebula/proto/gen/ScoreBossRank_pb';
import { getCurrentServerTime, type AppConfig } from '@nebula/shared';
import { ScoreBossRankEntry } from './score-boss-rank-entry';

export interface ScoreBossModuleDeps {
  readonly gameData: GameData;
  readonly gameStore: GameStore;
  readonly config: AppConfig;
}

/** Ported from emu.nebula.game.scoreboss.ScoreBossModule. */
export class ScoreBossModule {
  seasonId = 1;
  lastUpdate = 0;
  private nextUpdate = -1;
  private ranking: ScoreBossRankData[] = [];

  constructor(private readonly deps: ScoreBossModuleDeps) {
    this.updateSeason();
  }

  getControlId(): number {
    return this.seasonId;
  }

  updateSeason(nowSec: number = getCurrentServerTime()): void {
    let season = 1;
    for (const data of this.deps.gameData.scoreBossControlDataTable) {
      if (data.Id <= season) continue;
      if (nowSec >= data.startDate) {
        season = data.Id;
      }
    }
    this.seasonId = season;
  }

  private getRefreshTimeMs(): number {
    return this.deps.config.serverOptions.leaderboardRefreshTime * 1000;
  }

  async getRanking(): Promise<ScoreBossRankData[]> {
    if (Date.now() > this.nextUpdate) {
      await this.updateRanking();
    }
    return this.ranking;
  }

  private async updateRanking(): Promise<void> {
    this.ranking = [];
    const docs = await this.deps.gameStore.findMany('score_boss_rank', { controlId: this.getControlId() });
    const list = docs
      .map((d) => ScoreBossRankEntry.fromDocument(d))
      .sort((a, b) => b.score - a.score)
      .slice(0, 50);

    for (let i = 0; i < list.length; i++) {
      const entry = list[i]!;
      entry.rank = i + 1;
      this.ranking.push(entry.toProto());
    }

    this.nextUpdate = Date.now() + this.getRefreshTimeMs();
    this.lastUpdate = getCurrentServerTime();
  }
}
