import type { GameData, GameDoc, GameStore, JointDrillRankDef } from '@nebula/model';
import type { JointDrillRankData } from '@nebula/proto/gen/JointDrillRank_pb';
import {
  JOINT_DRILL_MIN_RANK_DENOMINATOR,
  JOINT_DRILL_RANK_LIST_LIMIT,
  JOINT_DRILL_SEASON_ID_PREFIX,
  getCurrentServerTime,
  type AppConfig,
  type ItemParamMap,
  type Logger,
} from '@nebula/shared';
import { GameMail } from '../mail/game-mail';
import { JointDrillRankEntry } from './joint-drill-rank-entry';

export interface RankPosition {
  readonly rank: number;
  readonly total: number;
}

export interface JointDrillPayoutPlayer {
  readonly uid: number;
  getCachedRankEntry?(): { entry: JointDrillRankEntry | null; activityId: number; forceOpen: boolean } | null;
  sendMail(mail: GameMail): void;
}

export interface JointDrillModuleDeps {
  readonly gameData: GameData;
  readonly gameStore: GameStore;
  readonly config: AppConfig;
  readonly log?: Logger;
}

interface ScoredDoc {
  readonly uid: unknown;
  readonly score: number;
  readonly doc: GameDoc;
}

function rankOf(score: number, scored: readonly ScoredDoc[]): number {
  return score > 0 ? scored.filter((e) => e.score > score).length + 1 : 0;
}

/** Ported from emu.nebula.game.jointdrill.JointDrillModule. */
export class JointDrillModule {
  private cachedActivityId = 0;
  private totalRanked = 0;
  private nextUpdate = -1;
  private ranking: JointDrillRankData[] = [];

  constructor(private readonly deps: JointDrillModuleDeps) {}

  resolveSeason(nowSec: number = getCurrentServerTime()): number {
    const configured = this.deps.config.raid.seasonId;
    if (configured > 0) {
      const seasonId = configured < 10000 ? JOINT_DRILL_SEASON_ID_PREFIX + configured : configured;
      if (
        this.deps.gameData.jointDrillControlDataTable.get(seasonId) &&
        this.deps.gameData.activityDataTable.get(seasonId)
      ) {
        return seasonId;
      }
      this.deps.log?.warn(
        `Configured finaleEchoingSeasonId ${configured} (resolved ${seasonId}) was not found in JointDrillControl/Activity tables; falling back to automatic selection.`
      );
    }

    let started = 0;
    let startedTime = -1;
    let any = 0;
    let anyTime = Number.MAX_SAFE_INTEGER;

    for (const control of this.deps.gameData.jointDrillControlDataTable) {
      const data = this.deps.gameData.activityDataTable.get(control.Id);
      if (!data) continue;
      const start = data.startTimeSec;
      if (start > 0 && start <= nowSec && start > startedTime) {
        started = control.Id;
        startedTime = start;
      }
      if (start > 0 && start < anyTime) {
        any = control.Id;
        anyTime = start;
      }
    }

    return started > 0 ? started : any;
  }

  getChallengeStart(seasonId: number): number {
    const data = this.deps.gameData.activityDataTable.get(seasonId);
    const control = this.deps.gameData.jointDrillControlDataTable.get(seasonId);
    if (!data || !control || data.startTimeSec <= 0) return 0;
    return data.startTimeSec + control.DrillStartTime;
  }

  getChallengeEnd(seasonId: number): number {
    const start = this.getChallengeStart(seasonId);
    const control = this.deps.gameData.jointDrillControlDataTable.get(seasonId);
    if (start <= 0 || !control) return 0;
    return start + control.DrillDurationTime;
  }

  isSeasonEnded(seasonId: number, nowSec: number = getCurrentServerTime()): boolean {
    const end = this.getChallengeEnd(seasonId);
    return end > 0 && nowSec > end;
  }

  getRankRewards(rank: number, totalRanked: number): ItemParamMap | null {
    if (rank <= 0 || totalRanked <= 0) return null;
    const sectionBps = (rank * 10000.0) / Math.max(totalRanked, JOINT_DRILL_MIN_RANK_DENOMINATOR);

    let best: JointDrillRankDef | null = null;
    for (const def of this.deps.gameData.jointDrillRankDataTable) {
      if (sectionBps <= def.RankLower && (!best || def.RankLower < best.RankLower)) {
        best = def;
      }
    }
    return best ? best.rewards : null;
  }

  async checkSeasonPayout(player: JointDrillPayoutPlayer): Promise<void> {
    if (this.deps.gameData.jointDrillControlDataTable.size() === 0) return;

    const cached = player.getCachedRankEntry?.() ?? null;
    let entry: JointDrillRankEntry | null = cached?.entry ?? null;
    if (!entry && !cached) {
      const doc = await this.deps.gameStore.findOne('joint_drill_rank', { _id: player.uid });
      entry = doc ? JointDrillRankEntry.fromDocument(doc) : null;
    }

    if (!entry || entry.activityId <= 0 || entry.score <= 0) return;
    const seasonId = entry.activityId;
    if (entry.claimedRewards.has(seasonId)) return;
    if (cached && cached.activityId === seasonId && cached.forceOpen) return;
    if (!this.isSeasonEnded(seasonId)) return;

    const pos = await this.getRankPosition(player.uid, seasonId);
    const rewards = this.getRankRewards(pos.rank, pos.total);
    if (!rewards || rewards.size === 0) return;

    const mail = new GameMail(
      'Trekker Association',
      'A Finale Echoing Ranking Rewards',
      `Your Rank: #${pos.rank}.\nPlease check your rewards!`
    );
    for (const [tid, qty] of rewards.entries()) mail.addAttachment(tid, qty);
    player.sendMail(mail);

    entry.claimedRewards.add(seasonId);
    await this.deps.gameStore.replaceOne('joint_drill_rank', entry.playerUid, entry.toDocument());
  }

  private getRefreshTimeMs(): number {
    return this.deps.config.serverOptions.leaderboardRefreshTime * 1000;
  }

  invalidateRanking(): void {
    this.nextUpdate = -1;
  }

  async getRanking(activityId: number): Promise<JointDrillRankData[]> {
    await this.ensureRankingFresh(activityId);
    return this.ranking;
  }

  async getTotalRanked(activityId: number): Promise<number> {
    await this.ensureRankingFresh(activityId);
    return this.totalRanked;
  }

  private async ensureRankingFresh(activityId: number): Promise<void> {
    if (this.cachedActivityId !== activityId || Date.now() > this.nextUpdate) {
      await this.updateRanking(activityId);
    }
  }

  async getRankPosition(playerUid: number, activityId: number): Promise<RankPosition> {
    const scored = await this.findScored(activityId);
    const myScore = scored.find((e) => e.uid === playerUid)?.score ?? 0;
    return { rank: rankOf(myScore, scored), total: scored.length };
  }

  /** Ranks before and after `playerUid` improves to `newScore`, from a single leaderboard read. */
  async getRankChange(
    playerUid: number,
    activityId: number,
    newScore: number
  ): Promise<{ oldRank: number; newRank: number }> {
    const scored = await this.findScored(activityId);
    const oldScore = scored.find((e) => e.uid === playerUid)?.score ?? 0;
    const others = scored.filter((e) => e.uid !== playerUid);
    return { oldRank: rankOf(oldScore, others), newRank: rankOf(newScore, others) };
  }

  private async findScored(activityId: number): Promise<ScoredDoc[]> {
    const docs = await this.deps.gameStore.findMany('joint_drill_rank', { activityId });
    return docs
      .map((doc) => ({ uid: doc._id, score: typeof doc.score === 'number' ? doc.score : 0, doc }))
      .filter((e) => e.score > 0);
  }

  private async updateRanking(activityId: number): Promise<void> {
    const ranked = (await this.findScored(activityId)).sort((a, b) => b.score - a.score);

    this.totalRanked = ranked.length;
    this.ranking = ranked.slice(0, JOINT_DRILL_RANK_LIST_LIMIT).map(({ doc }, i) => {
      const entry = JointDrillRankEntry.fromDocument(doc);
      entry.rank = i + 1;
      return entry.toProto();
    });

    this.cachedActivityId = activityId;
    this.nextUpdate = Date.now() + this.getRefreshTimeMs();
  }
}
