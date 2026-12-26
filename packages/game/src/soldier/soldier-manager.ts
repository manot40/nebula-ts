import { create } from '@bufbuild/protobuf';
import type {
  GameData,
  GameDoc,
  SoldierEndingPlanDef,
  SoldierGradeChallengeDef,
  SoldierTotalRewardDef,
} from '@nebula/model';
import {
  SoldierBattleReportChessSchema,
  SoldierBattleReportSchema,
  SoldierStateSchema,
  NewbieInfoSchema,
  ItemTplSchema,
  type SoldierBattleReport,
  type SoldierState,
} from '@nebula/proto/gen/Public_pb';
import {
  SoldierSettleDataRespSchema,
  SoldierSeasonInfoSchema,
  type SoldierInfo,
  type SoldierSeasonInfo,
  type SoldierSettleDataResp,
} from '@nebula/proto/gen/PublicSoldier_pb';
import type { SoldierApplyResp } from '@nebula/proto/gen/SoldierApply_pb';
import {
  SoldierBattleReportFavoriteListSchema,
  type SoldierBattleReportFavoriteList,
} from '@nebula/proto/gen/SoldierBattleReportFavoriteListOuterClass_pb';
import {
  SoldierBattleReportRecentListSchema,
  type SoldierBattleReportRecentList,
} from '@nebula/proto/gen/SoldierBattleReportRecentListOuterClass_pb';
import type { SoldierInteractReq, SoldierInteractResp } from '@nebula/proto/gen/SoldierInteract_pb';
import {
  SoldierSeasonRewardReceiveRespSchema,
  type SoldierSeasonRewardReceiveResp,
} from '@nebula/proto/gen/SoldierSeasonRewardReceive_pb';
import { Bitset, ItemParamMap, getCurrentServerTime } from '@nebula/shared';
import { PlayerChangeInfo } from '../player/player-change-info';
import { SoldierGame } from './soldier-game';
import { docArray, docEntries, isDoc, mapToDoc, num, numArray, numEntries } from '../doc';

const MAX_RECENT_REPORTS = 10;
const MAX_FAVORITE_REPORTS = 10;
const SOLDIER_VERSION = 'v1.0.0';

export interface SoldierHost {
  readonly uid: number;
  readonly gameData: GameData;
  queueWrite(fn: () => Promise<void>): void;
  replaceOne(collection: string, id: number, doc: GameDoc): Promise<void>;
  hasItem(itemId: number, count: number): boolean;
  addItem(itemId: number, count: number, change?: PlayerChangeInfo): PlayerChangeInfo;
  addItems(items: ItemParamMap, change?: PlayerChangeInfo): PlayerChangeInfo;
  removeItem(itemId: number, count: number, change?: PlayerChangeInfo): PlayerChangeInfo;
}

export interface ReportChess {
  tid: number;
  star: number;
}

export interface BattleReportData {
  reportId: string;
  gradeChallengeId: number;
  bossAbilityId: number;
  nodeIndex: number;
  remainingHp: number;
  totalCoin: number;
  cardIds: number[];
  chess: ReportChess[];
  result: boolean;
  score: number;
  time: number;
}

export class SeasonState {
  seasonId = 1;
  rewardExp = 0;
  curRewardLv = 0;
  curGradeChallengeId = 0;
  curGradeExp = 0;
  score = 0;
  unlockedTechNodes = new Bitset();
  endingHandbook = new Bitset();
  equipHandbook = new Bitset();
  itemHandbook = new Bitset();
  newbies = new Map<number, number>();
  completedChallenges = new Set<number>();
  recentReports: BattleReportData[] = [];
  favoriteReports: BattleReportData[] = [];

  static fromDocument(doc: GameDoc): SeasonState {
    const s = new SeasonState();
    s.seasonId = num(doc.seasonId, 1);
    s.rewardExp = num(doc.rewardExp);
    s.curRewardLv = num(doc.curRewardLv);
    s.curGradeChallengeId = num(doc.curGradeChallengeId);
    s.curGradeExp = num(doc.curGradeExp);
    s.score = num(doc.score);
    s.unlockedTechNodes = toBitset(doc.unlockedTechNodes);
    s.endingHandbook = toBitset(doc.endingHandbook);
    s.equipHandbook = toBitset(doc.equipHandbook);
    s.itemHandbook = toBitset(doc.itemHandbook);
    s.newbies = new Map(numEntries(doc.newbies));
    s.completedChallenges = new Set(numArray(doc.completedChallenges));
    s.recentReports = parseReports(doc.recentReports);
    s.favoriteReports = parseReports(doc.favoriteReports);
    return s;
  }

  toDocument(): GameDoc {
    const newbies = mapToDoc(this.newbies);
    return {
      seasonId: this.seasonId,
      rewardExp: this.rewardExp,
      curRewardLv: this.curRewardLv,
      curGradeChallengeId: this.curGradeChallengeId,
      curGradeExp: this.curGradeExp,
      score: this.score,
      unlockedTechNodes: [...this.unlockedTechNodes.getData()],
      endingHandbook: [...this.endingHandbook.getData()],
      equipHandbook: [...this.equipHandbook.getData()],
      itemHandbook: [...this.itemHandbook.getData()],
      newbies,
      completedChallenges: [...this.completedChallenges],
      recentReports: this.recentReports.map(reportToDoc),
      favoriteReports: this.favoriteReports.map(reportToDoc),
    };
  }
}

function toBitset(raw: unknown): Bitset {
  if (!Array.isArray(raw)) return new Bitset();
  return new Bitset(raw.map((v) => (typeof v === 'bigint' ? v : typeof v === 'number' ? BigInt(v) : 0n)));
}

function parseReports(raw: unknown): BattleReportData[] {
  return docArray(raw).map((d) => ({
    reportId: typeof d.reportId === 'string' ? d.reportId : '',
    gradeChallengeId: num(d.gradeChallengeId),
    bossAbilityId: num(d.bossAbilityId),
    nodeIndex: num(d.nodeIndex),
    remainingHp: num(d.remainingHp),
    totalCoin: num(d.totalCoin),
    cardIds: numArray(d.cardIds),
    chess: docArray(d.chess).map((c) => ({
      tid: num(c.tid),
      star: num(c.star),
    })),
    result: Boolean(d.result),
    score: num(d.score),
    time: num(d.time),
  }));
}

function reportToDoc(r: BattleReportData): GameDoc {
  return {
    reportId: r.reportId,
    gradeChallengeId: r.gradeChallengeId,
    bossAbilityId: r.bossAbilityId,
    nodeIndex: r.nodeIndex,
    remainingHp: r.remainingHp,
    totalCoin: r.totalCoin,
    cardIds: [...r.cardIds],
    chess: r.chess.map((c) => ({ tid: c.tid, star: c.star })),
    result: r.result,
    score: r.score,
    time: r.time,
  };
}

function normalizeSeason(seasonId: number): number {
  return seasonId > 0 ? seasonId : 1;
}

/** Ported from emu.nebula.game.soldier.SoldierManager. */
export class SoldierManager {
  readonly uid: number;
  readonly seasons = new Map<number, SeasonState>();
  activeRun: SoldierGame | null = null;

  constructor(public readonly host: SoldierHost) {
    this.uid = host.uid;
  }

  get gameData(): GameData {
    return this.host.gameData;
  }

  loadFromDocument(doc: GameDoc | null): void {
    this.seasons.clear();
    this.activeRun = null;
    if (!doc) {
      this.save();
      return;
    }
    for (const [id, v] of docEntries(doc.seasons)) this.seasons.set(id, SeasonState.fromDocument(v));
    if (isDoc(doc.activeRun)) {
      const run = SoldierGame.fromDocument(this, doc.activeRun);
      if (run.inProgress()) this.activeRun = run;
    }
  }

  toDocument(): GameDoc {
    const seasons = mapToDoc(this.seasons, (v) => v.toDocument());
    return {
      _id: this.uid,
      seasons,
      ...(this.activeRun ? { activeRun: this.activeRun.toDocument() } : {}),
    };
  }

  save(): void {
    this.host.queueWrite(() => this.host.replaceOne('soldier', this.uid, this.toDocument()));
  }

  getOrCreateSeason(seasonId: number): SeasonState {
    const normalized = normalizeSeason(seasonId);
    let state = this.seasons.get(normalized);
    if (!state) {
      state = new SeasonState();
      state.seasonId = normalized;
      const first = this.findFirstChallenge(normalized);
      if (first) state.curGradeChallengeId = first.Id;
      this.seasons.set(normalized, state);
    }
    return state;
  }

  private findFirstChallenge(seasonId: number): SoldierGradeChallengeDef | undefined {
    let first: SoldierGradeChallengeDef | undefined;
    for (const def of this.gameData.soldierGradeChallengeDataTable) {
      if (def.Season === seasonId && (!first || def.GradeLevel < first.GradeLevel)) {
        first = def;
      }
    }
    return first;
  }

  hasTechNode(seasonId: number, nodeTableId: number): boolean {
    const node = this.gameData.soldierTechNodeDataTable.get(nodeTableId);
    if (!node || node.NodeId <= 0) return false;
    const state = this.seasons.get(seasonId);
    return state !== undefined && state.unlockedTechNodes.isSet(node.NodeId);
  }

  hasUnlockedEnding(seasonId: number, endingId: number): boolean {
    const def = this.gameData.soldierEndingPlanDataTable.get(endingId);
    const state = this.seasons.get(seasonId);
    return def !== undefined && def.Index > 0 && state !== undefined && state.endingHandbook.isSet(def.Index);
  }

  isGradeLevelUnlocked(seasonId: number, requiredGradeLevel: number): boolean {
    const state = this.seasons.get(seasonId);
    if (!state) return false;
    const cur = this.gameData.soldierGradeChallengeDataTable.get(state.curGradeChallengeId);
    if (cur && cur.GradeLevel >= requiredGradeLevel) return true;
    for (const cid of state.completedChallenges) {
      const def = this.gameData.soldierGradeChallengeDataTable.get(cid);
      if (def && def.GradeLevel >= requiredGradeLevel) return true;
    }
    return false;
  }

  getSeasonInfoProto(seasonId: number): SoldierSeasonInfo {
    const targetSeason = normalizeSeason(seasonId);
    const state = this.getOrCreateSeason(targetSeason);
    const rewardLv = this.computeRewardLevel(targetSeason, state.rewardExp);

    return create(SoldierSeasonInfoSchema, {
      SeasonId: targetSeason,
      RewardLv: rewardLv,
      RewardExp: state.rewardExp,
      CurGradeChallengeId: state.curGradeChallengeId,
      CurGradeExp: state.curGradeExp,
      CurRewardLv: state.curRewardLv,
      TechTree: state.unlockedTechNodes.toByteArray(),
      EndingPlanHandbook: state.endingHandbook.toByteArray(),
      EquipmentHandbook: state.equipHandbook.toByteArray(),
      SpecialItemHandbook: state.itemHandbook.toByteArray(),
      Newbies: [...state.newbies.entries()].map(([GroupId, StepId]) =>
        create(NewbieInfoSchema, { GroupId, StepId })
      ),
    });
  }

  private computeRewardLevel(seasonId: number, totalExp: number): number {
    let level = 0;
    let remaining = totalExp;
    for (const def of this.getSeasonRewardLevels(seasonId)) {
      if (def.NeedExp <= 0 || remaining < def.NeedExp) break;
      remaining -= def.NeedExp;
      level = def.Level;
    }
    return level;
  }

  private getSeasonRewardLevels(seasonId: number): SoldierTotalRewardDef[] {
    const list: SoldierTotalRewardDef[] = [];
    for (const def of this.gameData.soldierTotalRewardDataTable) {
      if (def.SeasonId === seasonId) list.push(def);
    }
    list.sort((a, b) => a.Level - b.Level);
    return list;
  }

  receiveSeasonReward(seasonId: number): SoldierSeasonRewardReceiveResp | null {
    const targetSeason = normalizeSeason(seasonId);
    const state = this.getOrCreateSeason(targetSeason);
    const rewardLv = this.computeRewardLevel(targetSeason, state.rewardExp);
    if (rewardLv <= state.curRewardLv) return null;

    const rewards = new ItemParamMap();
    for (const def of this.getSeasonRewardLevels(targetSeason)) {
      if (def.Level > state.curRewardLv && def.Level <= rewardLv && def.RewardId > 0 && def.RewardQty > 0) {
        rewards.add(def.RewardId, def.RewardQty);
      }
    }
    if (rewards.size === 0) return null;

    state.curRewardLv = rewardLv;
    const change = this.host.addItems(rewards);
    this.save();

    return create(SoldierSeasonRewardReceiveRespSchema, {
      CurRewardLv: state.curRewardLv,
      Change: change.toProto(),
      Rewards: [...rewards.entries()].map(([Tid, Qty]) => create(ItemTplSchema, { Tid, Qty })),
    });
  }

  learn(seasonId: number, groupId: number, stepId: number): boolean {
    const state = this.getOrCreateSeason(seasonId);
    state.newbies.set(groupId, stepId);
    this.save();
    return true;
  }

  getTechInfoBytes(seasonId: number): Uint8Array {
    return this.getOrCreateSeason(seasonId).unlockedTechNodes.toByteArray();
  }

  unlockTechNode(nodeTableId: number): PlayerChangeInfo | null {
    const node = this.gameData.soldierTechNodeDataTable.get(nodeTableId);
    if (!node || node.NodeId <= 0) return null;

    const state = this.getOrCreateSeason(node.Season);
    if (state.unlockedTechNodes.isSet(node.NodeId)) return null;

    if (node.PreNodes && node.PreNodes.length > 0) {
      const allRequired = node.PreNodesLogic;
      let ok = allRequired;
      for (const preId of node.PreNodes) {
        const preDef = this.gameData.soldierTechNodeDataTable.get(preId);
        const set = preDef !== undefined && state.unlockedTechNodes.isSet(preDef.NodeId);
        if (allRequired && !set) {
          ok = false;
          break;
        }
        if (!allRequired && set) {
          ok = true;
          break;
        }
      }
      if (!ok) return null;
    }

    const change = new PlayerChangeInfo();
    if (node.ItemId1 > 0 && node.ItemQty1 > 0) {
      if (!this.host.hasItem(node.ItemId1, node.ItemQty1)) return null;
      this.host.removeItem(node.ItemId1, node.ItemQty1, change);
    }

    state.unlockedTechNodes.setBit(node.NodeId);
    this.save();
    return change;
  }

  inProgress(): boolean {
    return this.activeRun !== null && this.activeRun.inProgress();
  }

  getStateProto(): SoldierState {
    if (!this.inProgress() || !this.activeRun) return create(SoldierStateSchema);
    return create(SoldierStateSchema, {
      CurGradeChallengeId: this.activeRun.gradeChallengeId,
      Stage: this.activeRun.stage,
      NodeIndex: this.activeRun.nodeIndex,
      CurSeasonId: this.activeRun.seasonId,
    });
  }

  getInfoProto(): SoldierInfo | null {
    if (!this.inProgress() || !this.activeRun || !this.activeRun.currentNode()) return null;
    return this.activeRun.toInfoProto();
  }

  apply(seasonId: number, challengeId: number): SoldierApplyResp | null {
    if (this.inProgress()) return null;
    const season = this.gameData.soldierSeasonDataTable.get(seasonId);
    const challenge = this.gameData.soldierGradeChallengeDataTable.get(challengeId);
    if (!season || !challenge || SoldierGame.getNodes(this.gameData, challenge.NodeGroupId).length === 0) {
      return null;
    }
    this.getOrCreateSeason(seasonId);
    const run = new SoldierGame(this, seasonId, challengeId);
    run.initRun();
    this.activeRun = run;
    this.save();
    return run.toApplyResp();
  }

  interact(req: SoldierInteractReq): SoldierInteractResp | null {
    if (!this.inProgress() || !this.activeRun) return null;
    return this.activeRun.interact(req);
  }

  giveUp(): SoldierSettleDataResp | null {
    if (!this.inProgress() || !this.activeRun) return null;
    return this.settleRun(this.activeRun, false);
  }

  settleRun(run: SoldierGame | null, victory: boolean): SoldierSettleDataResp | null {
    if (!run || !run.inProgress()) return null;

    const seasonState = this.getOrCreateSeason(run.seasonId);
    const seasonDef = this.gameData.soldierSeasonDataTable.get(run.seasonId);
    const challenge = this.gameData.soldierGradeChallengeDataTable.get(run.gradeChallengeId);

    const totalNodes = challenge ? SoldierGame.getNodes(this.gameData, challenge.NodeGroupId).length : 0;
    const passed = run.passedNodes;
    const baseScore =
      challenge && totalNodes > 0 && passed > 0
        ? Math.trunc((challenge.Score * Math.min(passed, totalNodes)) / totalNodes)
        : 0;
    const totalScore = baseScore + run.checkStageDpsScore + run.checkStageTimeScore;
    const rewardExpGain = totalScore;
    const techPointGain =
      challenge && totalNodes > 0 && passed > 0
        ? Math.trunc((challenge.TechPoint * Math.min(passed, totalNodes)) / totalNodes)
        : 0;
    const gradeExpGain = victory && challenge ? challenge.GradeScore : 0;

    seasonState.score += totalScore;
    seasonState.rewardExp += rewardExpGain;
    if (victory && challenge) {
      seasonState.completedChallenges.add(challenge.Id);
      seasonState.curGradeExp += gradeExpGain;
      const nextChallenge = this.gameData.soldierGradeChallengeDataTable.get(challenge.Id + 1);
      if (nextChallenge && seasonState.curGradeExp >= challenge.GradeScore) {
        seasonState.curGradeChallengeId = nextChallenge.Id;
        seasonState.curGradeExp = 0;
      }
    }

    const change = new PlayerChangeInfo();
    if (seasonDef && seasonDef.TechPointTid > 0 && techPointGain > 0) {
      this.host.addItem(seasonDef.TechPointTid, techPointGain, change);
    }

    let chessTotalCost = 0;
    const chess: ReportChess[] = [];
    for (const c of run.chessList) {
      const charDef = this.gameData.soldierCharacterDataTable.get(c.tid);
      if (charDef) chessTotalCost += charDef.Cost;
      chess.push({ tid: c.tid, star: c.star });
    }
    const report: BattleReportData = {
      reportId: `${run.seasonId}_${run.gradeChallengeId}_${Date.now()}`,
      gradeChallengeId: run.gradeChallengeId,
      bossAbilityId: run.bossAbilityId,
      nodeIndex: run.nodeIndex,
      remainingHp: run.hp,
      totalCoin: run.totalCoinEarned,
      cardIds: [...run.strategyCards],
      chess,
      result: victory,
      score: totalScore,
      time: getCurrentServerTime(),
    };
    seasonState.recentReports.unshift(report);
    while (seasonState.recentReports.length > MAX_RECENT_REPORTS) {
      seasonState.recentReports.pop();
    }

    const endingId = this.resolveEndingId(run, victory);
    const endingDef = this.gameData.soldierEndingPlanDataTable.get(endingId);
    if (endingDef && endingDef.Index > 0) seasonState.endingHandbook.setBit(endingDef.Index);

    const newEquipIds: number[] = [];
    for (const equipTid of run.unlockedEquipTids) {
      const eqDef = this.gameData.soldierEquipmentDataTable.get(equipTid);
      if (eqDef && eqDef.Index > 0 && !seasonState.equipHandbook.isSet(eqDef.Index)) {
        seasonState.equipHandbook.setBit(eqDef.Index);
        newEquipIds.push(equipTid);
      }
    }

    const newItemIds: number[] = [];
    for (const itemTid of run.unlockedItemTids) {
      const itemDef = this.gameData.soldierSpecialItemDataTable.get(itemTid);
      if (itemDef && itemDef.Index > 0 && !seasonState.itemHandbook.isSet(itemDef.Index)) {
        seasonState.itemHandbook.setBit(itemDef.Index);
        newItemIds.push(itemTid);
      }
    }

    const settle = create(SoldierSettleDataRespSchema, {
      Result: victory ? 1 : 0,
      PassedNode: passed,
      RemainingHp: run.hp,
      CheckStageDps: run.checkStageDps,
      CheckStageTime: run.checkStageTime,
      ChessTotalCost: chessTotalCost,
      GetSchedule: rewardExpGain,
      GetTechPoint: techPointGain,
      GetGradeExp: gradeExpGain,
      CurGradeChallengeId: seasonState.curGradeChallengeId,
      CurGradeExp: seasonState.curGradeExp,
      EndingId: endingId,
      TotalCoinQty: run.totalCoinEarned,
      EquipmentHandbookIds: newEquipIds,
      SpecialItemHandbookIds: newItemIds,
      ...(!change.isEmpty() ? { Change: change.toProto() } : {}),
    });

    this.activeRun = null;
    this.save();
    return settle;
  }

  private resolveEndingId(run: SoldierGame, victory: boolean): number {
    const candidates: SoldierEndingPlanDef[] = [];
    for (const def of this.gameData.soldierEndingPlanDataTable) {
      if (def.SeasonId === run.seasonId) candidates.push(def);
    }
    candidates.sort((a, b) => b.PriorityOrder - a.PriorityOrder);
    for (const def of candidates) {
      if (
        this.matchesEndingCond(run, victory, def.EndingCondition1, def.EndingParam1) &&
        this.matchesEndingCond(run, victory, def.EndingCondition2, def.EndingParam2) &&
        this.matchesEndingCond(run, victory, def.EndingCondition3, def.EndingParam3)
      ) {
        return def.Id;
      }
    }
    return victory ? 10101 : 10102;
  }

  private matchesEndingCond(
    run: SoldierGame,
    victory: boolean,
    cond: number,
    param: readonly number[] | undefined
  ): boolean {
    if (cond === 0) return true;
    switch (cond) {
      case 1:
        return victory;
      case 2:
        return !victory;
      case 3:
        return param !== undefined && param.length > 0 && run.totalCoinEarned >= param[0]!;
      case 4:
        return param !== undefined && param.length > 0 && run.getItemCount(param[0]!) > 0;
      case 5:
        return param !== undefined && param.length > 0 && run.hasEquipTid(param[0]!);
      case 6:
        return param !== undefined && param.length > 0 && this.hasUnlockedEnding(run.seasonId, param[0]!);
      default:
        return false;
    }
  }

  stepOut(): boolean {
    if (!this.inProgress()) return false;
    this.save();
    return true;
  }

  setPartnerTrace(partnerType: number, trace: boolean): boolean {
    if (!this.inProgress() || !this.activeRun || !this.activeRun.setPartnerTrace(partnerType, trace)) {
      return false;
    }
    this.save();
    return true;
  }

  getRecentReportsProto(seasonId: number): SoldierBattleReportRecentList {
    const state = this.getOrCreateSeason(seasonId);
    return create(SoldierBattleReportRecentListSchema, {
      Reports: state.recentReports.map(toReportProto),
    });
  }

  getFavoriteReportsProto(seasonId: number): SoldierBattleReportFavoriteList {
    const state = this.getOrCreateSeason(seasonId);
    return create(SoldierBattleReportFavoriteListSchema, {
      Reports: state.favoriteReports.map(toReportProto),
    });
  }

  favoriteReport(reportId: string): boolean {
    if (!reportId) return false;
    for (const state of this.seasons.values()) {
      const found = state.recentReports.find((r) => r.reportId === reportId);
      if (!found) continue;
      if (state.favoriteReports.length >= MAX_FAVORITE_REPORTS) return false;
      if (!state.favoriteReports.some((f) => f.reportId === reportId)) {
        state.favoriteReports.unshift(found);
        this.save();
      }
      return true;
    }
    return false;
  }

  unfavoriteReport(reportId: string): boolean {
    if (!reportId) return false;
    let removed = false;
    for (const state of this.seasons.values()) {
      const idx = state.favoriteReports.findIndex((r) => r.reportId === reportId);
      if (idx >= 0) {
        state.favoriteReports.splice(idx, 1);
        removed = true;
      }
    }
    if (removed) this.save();
    return removed;
  }
}

function toReportProto(r: BattleReportData): SoldierBattleReport {
  return create(SoldierBattleReportSchema, {
    ReportId: r.reportId,
    GradeChallengeId: r.gradeChallengeId,
    BossAbilityId: r.bossAbilityId,
    NodeIndex: r.nodeIndex,
    RemainingHP: r.remainingHp,
    TotalCoin: r.totalCoin,
    Result: r.result,
    Score: r.score,
    Version: SOLDIER_VERSION,
    Time: BigInt(r.time),
    CardIds: [...r.cardIds],
    Chess: r.chess.map((c) => create(SoldierBattleReportChessSchema, { Id: c.tid, Star: c.star })),
  });
}
