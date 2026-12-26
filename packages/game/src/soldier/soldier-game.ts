import { create } from '@bufbuild/protobuf';
import type {
  GameData,
  GameDoc,
  SoldierEventBattlePoolDef,
  SoldierEventPersonalityStoryDef,
  SoldierNodePlanDef,
  SoldierShopPoolDef,
  SoldierStoryPersonalityOptionDef,
  SoldierStrategyCardDef,
} from '@nebula/model';
import { BattleCaseDataSchema as _unusedBattleCaseDataSchema } from '@nebula/proto/gen/PublicStarTower_pb';
import {
  ClientSyncCaseDataSchema,
  DeploySyncCaseDataSchema,
  EquipSyncCaseDataSchema,
  EventSettlementOfDisputeBattleCaseDataSchema,
  EventSettlementOfDisputeCaseDataSchema,
  InteractCheckStageSettleRespSchema,
  InteractDeploySyncRespSchema,
  InteractEquipSyncRespSchema,
  InteractEventSettlementOfDisputeBattleRespSchema,
  InteractShopRespSchema,
  InteractShopResp_UpgradeResultSchema,
  InteractSoldierBattleRespSchema,
  InteractSoldierSelectRespSchema,
  InteractSoldierSelectResp_SuccessSchema,
  InteractStoryEventOfCostlySelectRespSchema,
  InteractStoryEventOfPersonalitySelectRespSchema,
  InteractStoryEventOfPersonalitySelectResp_OptionRewardSchema,
  SelectCardDataSchema,
  ShopCaseDataSchema,
  SoldierBagSchema,
  SoldierBuffAction,
  SoldierBuffSchema,
  SoldierBuffType,
  SoldierCaseSchema,
  SoldierChessChangeSchema,
  SoldierChessSchema,
  SoldierDeploySchema,
  SoldierEffectAddChessSchema,
  SoldierEffectInfoSchema,
  SoldierEffectRollDiceGreatSuccessExtraRewardSchema,
  SoldierEffectSchema,
  SoldierEffectStatus,
  SoldierEffectUnlockEquipmentSystemSchema,
  SoldierEquipSchema,
  SoldierEventChessRewardSchema,
  SoldierEventEffectRewardType,
  SoldierGoodsSchema,
  SoldierInfoSchema,
  SoldierItemSchema,
  SoldierItemSelectSchema,
  SoldierMetaSchema,
  SoldierNodeDataSchema,
  SoldierNodeSchema,
  SoldierResSchema,
  SoldierStoryEventEffectRewardSchema,
  SoldierStoryEventOptionSchema,
  SoldierStoryEventOptionsSchema,
  SoldierStoryEventRewardShowSchema,
  SoldierSyncDataSchema,
  SoldierTransformSchema,
  type SoldierBuff,
  type SoldierCase,
  type SoldierChess,
  type SoldierDeploy,
  type SoldierEquip,
  type SoldierInfo,
  type SoldierNodeData,
  type SoldierStoryEventEffectReward,
  type SoldierStoryEventOption,
  type SoldierStoryEventRewardShow,
  type SoldierSyncData,
  type SoldierTransform,
} from '@nebula/proto/gen/PublicSoldier_pb';
import { NilSchema, UI32SSchema } from '@nebula/proto/gen/Public_pb';
import { SoldierApplyRespSchema, type SoldierApplyResp } from '@nebula/proto/gen/SoldierApply_pb';
import {
  SoldierInteractRespSchema,
  type SoldierInteractReq,
  type SoldierInteractResp,
} from '@nebula/proto/gen/SoldierInteract_pb';
import { WeightedList, randomElement, randomRange } from '@nebula/shared';
import { PlayerChangeInfo } from '../player/player-change-info';
import type { SoldierManager } from './soldier-manager';

void _unusedBattleCaseDataSchema;

export interface ChessEntry {
  uid: number;
  tid: number;
  star: number;
  slot: number;
}

export interface EquipEntry {
  uid: number;
  tid: number;
  chessUid: number;
  slot: number;
}

const INT32_MAX = 2_147_483_647;
const AFTER_CARD_ENTER_NODE = 2;

function toNumArray(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((v): v is number => typeof v === 'number');
}

function toNumSet(raw: unknown): Set<number> {
  return new Set(toNumArray(raw));
}

function toStrIntMap(raw: unknown): Map<string, number> {
  const out = new Map<string, number>();
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as GameDoc)) {
      if (typeof v === 'number') out.set(k, v);
    }
  }
  return out;
}

function toStrIntListMap(raw: unknown): Map<string, number[]> {
  const out = new Map<string, number[]>();
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as GameDoc)) {
      if (Array.isArray(v)) out.set(k, toNumArray(v));
    }
  }
  return out;
}

function strIntMapToDoc(map: Map<string, number>): GameDoc {
  const doc: GameDoc = {};
  for (const [k, v] of map.entries()) doc[k] = v;
  return doc;
}

function strIntListMapToDoc(map: Map<string, number[]>): GameDoc {
  const doc: GameDoc = {};
  for (const [k, v] of map.entries()) doc[k] = [...v];
  return doc;
}

function shuffle<T>(arr: T[]): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
}

function paramAt(param: readonly number[] | undefined, index: number, fallback: number): number {
  return param && index >= 0 && index < param.length ? param[index]! : fallback;
}

function starterWeightForCost(cost: number): number {
  if (cost === 1 || cost === 2) return 180;
  if (cost === 3) return 90;
  return 0;
}

function streakReward(streak: number): number {
  if (streak >= 5) return 3;
  if (streak >= 2) return 2;
  return 1;
}

function mergeKeepPriority(candidate: ChessEntry, triggerEntry: ChessEntry): number {
  if (candidate.slot === 0) return INT32_MAX;
  if (candidate === triggerEntry) return 1000 + candidate.slot;
  return candidate.slot;
}

/** Ported line-for-line from emu.nebula.game.soldier.SoldierGame. */
export class SoldierGame {
  static readonly INITIAL_COIN = 4;
  static readonly INITIAL_CHESS_COUNT = 3;
  static readonly DEFAULT_INITIAL_HP = 100;
  static readonly MAX_HP = 100;
  static readonly COIN_TID = 40;
  static readonly MAX_SKILL_COIN = 300;
  static readonly MAX_CLIENT_DATA = 64 * 1024;
  static readonly SHOP_SIZE = 5;
  static readonly BOARD_SLOT_MAX = 9;
  static readonly BENCH_SLOT_START = 10;
  static readonly BENCH_SLOT_COUNT = 9;
  static readonly POOL_COPIES_PER_UNIT = 9;
  static readonly SHOP_REFRESH_COST = 2;
  static readonly SHOP_EXP_COST = 4;
  static readonly SHOP_EXP_GAIN = 4;
  static readonly INITIAL_SHOP_LEVEL = 3;
  static readonly MAX_SHOP_LEVEL = 10;
  static readonly BASE_MAX_INTEREST = 2;

  static readonly PHASE_BOSS_ABILITY = 1;
  static readonly PHASE_FIGHT = 2;
  static readonly PHASE_BATTLE = 3;
  static readonly PHASE_EVENT_DISPUTE = 4;
  static readonly PHASE_EVENT_DISPUTE_BATTLE = 5;
  static readonly PHASE_STORY_PERSONALITY = 6;
  static readonly PHASE_STORY_COSTLY = 7;
  static readonly PHASE_CHECK_STAGE = 8;
  static readonly PHASE_SELECT_CARD = 9;

  seasonId: number;
  gradeChallengeId: number;
  bossAbilityId = 0;
  stage = 0;
  nodeIndex = 0;
  passedNodes = 0;
  hp = 100;
  coin = 0;
  totalCoinEarned = 0;
  shopLevel = SoldierGame.INITIAL_SHOP_LEVEL;
  shopExp = 0;
  shopLocked = false;
  freeRefreshes = 0;
  tempFreeRefreshes = 0;
  interestCapBonus = 0;
  winningStreak = 0;
  losingStreak = 0;
  deployVersion = 1;
  nextChessUid = 1;
  nextEquipUid = 1;
  dataVersion = 1;
  clientData = '';
  usedLastStand = false;

  lastCaseId = 0;
  phase = SoldierGame.PHASE_BOSS_ABILITY;
  returnPhaseAfterSelectCard = 0;
  mainCaseId = 0;
  shopCaseId = 0;
  deployOptCaseId = 0;
  clientEventCaseId = 0;
  equipSyncCaseId = 0;

  currentFloorId = 0;
  eventBattleId = 0;
  storyId = 0;
  storySelectedIndex = 0;
  storyDicePoint = 0;
  pendingCardPicks = 0;
  cardRerolls = 0;
  checkStageDps = 0;
  checkStageTime = 0;
  checkStageDpsScore = 0;
  checkStageTimeScore = 0;

  chessList: ChessEntry[] = [];
  equipList: EquipEntry[] = [];
  items = new Map<string, number>();
  itemUseOptions = new Map<string, number[]>();
  unlockedEquipTids = new Set<number>();
  unlockedItemTids = new Set<number>();
  shopGoods: number[] = [];
  eventChoices: number[] = [];
  storyOptionIds: number[] = [];
  storyPreviewCards = new Map<string, number[]>();
  storyPreviewChess = new Map<string, number[]>();
  storyPreviewEquips = new Map<string, number[]>();
  cardChoices: number[] = [];
  strategyCards: number[] = [];
  tracePartnerTypes = new Set<number>();

  constructor(
    public readonly manager: SoldierManager,
    seasonId: number,
    gradeChallengeId: number
  ) {
    this.seasonId = seasonId;
    this.gradeChallengeId = gradeChallengeId;
  }

  private get gd(): GameData {
    return this.manager.gameData;
  }

  static getNodes(gd: GameData, groupId: number): SoldierNodePlanDef[] {
    const result: SoldierNodePlanDef[] = [];
    for (const node of gd.soldierNodePlanDataTable) {
      if (node.NodeGroupId === groupId) result.push(node);
    }
    result.sort((a, b) => a.Index - b.Index);
    return result;
  }

  static fromDocument(manager: SoldierManager, doc: GameDoc): SoldierGame {
    const seasonId = typeof doc.seasonId === 'number' ? doc.seasonId : 1;
    const challengeId = typeof doc.gradeChallengeId === 'number' ? doc.gradeChallengeId : 0;
    const g = new SoldierGame(manager, seasonId, challengeId);
    const num = (k: string, d = 0): number => (typeof doc[k] === 'number' ? (doc[k] as number) : d);

    g.bossAbilityId = num('bossAbilityId');
    g.stage = num('stage');
    g.nodeIndex = num('nodeIndex');
    g.passedNodes = num('passedNodes');
    g.hp = num('hp', SoldierGame.DEFAULT_INITIAL_HP);
    g.coin = num('coin');
    g.totalCoinEarned = num('totalCoinEarned');
    g.shopLevel = num('shopLevel', SoldierGame.INITIAL_SHOP_LEVEL);
    g.shopExp = num('shopExp');
    g.shopLocked = Boolean(doc.shopLocked);
    g.freeRefreshes = num('freeRefreshes');
    g.tempFreeRefreshes = num('tempFreeRefreshes');
    g.interestCapBonus = num('interestCapBonus');
    g.winningStreak = num('winningStreak');
    g.losingStreak = num('losingStreak');
    g.deployVersion = num('deployVersion', 1);
    g.nextChessUid = num('nextChessUid', 1);
    g.nextEquipUid = num('nextEquipUid', 1);
    g.dataVersion = num('dataVersion', 1);
    g.clientData = typeof doc.clientData === 'string' ? doc.clientData : '';
    g.usedLastStand = Boolean(doc.usedLastStand);
    g.lastCaseId = num('lastCaseId');
    g.phase = num('phase', SoldierGame.PHASE_BOSS_ABILITY);
    g.returnPhaseAfterSelectCard = num('returnPhaseAfterSelectCard');
    g.mainCaseId = num('mainCaseId');
    g.shopCaseId = num('shopCaseId');
    g.deployOptCaseId = num('deployOptCaseId');
    g.clientEventCaseId = num('clientEventCaseId');
    g.equipSyncCaseId = num('equipSyncCaseId');
    g.currentFloorId = num('currentFloorId');
    g.eventBattleId = num('eventBattleId');
    g.storyId = num('storyId');
    g.storySelectedIndex = num('storySelectedIndex');
    g.storyDicePoint = num('storyDicePoint');
    g.pendingCardPicks = num('pendingCardPicks');
    g.cardRerolls = num('cardRerolls');
    g.checkStageDps = num('checkStageDps');
    g.checkStageTime = num('checkStageTime');
    g.checkStageDpsScore = num('checkStageDpsScore');
    g.checkStageTimeScore = num('checkStageTimeScore');

    if (Array.isArray(doc.chessList)) {
      g.chessList = doc.chessList
        .filter((x): x is GameDoc => typeof x === 'object' && x !== null && !Array.isArray(x))
        .map((d) => ({
          uid: typeof d.uid === 'number' ? d.uid : 0,
          tid: typeof d.tid === 'number' ? d.tid : 0,
          star: typeof d.star === 'number' ? d.star : 1,
          slot: typeof d.slot === 'number' ? d.slot : 0,
        }));
    }
    if (Array.isArray(doc.equipList)) {
      g.equipList = doc.equipList
        .filter((x): x is GameDoc => typeof x === 'object' && x !== null && !Array.isArray(x))
        .map((d) => ({
          uid: typeof d.uid === 'number' ? d.uid : 0,
          tid: typeof d.tid === 'number' ? d.tid : 0,
          chessUid: typeof d.chessUid === 'number' ? d.chessUid : 0,
          slot: typeof d.slot === 'number' ? d.slot : 0,
        }));
    }
    g.items = toStrIntMap(doc.items);
    g.itemUseOptions = toStrIntListMap(doc.itemUseOptions);
    g.unlockedEquipTids = toNumSet(doc.unlockedEquipTids);
    g.unlockedItemTids = toNumSet(doc.unlockedItemTids);
    g.shopGoods = toNumArray(doc.shopGoods);
    g.eventChoices = toNumArray(doc.eventChoices);
    g.storyOptionIds = toNumArray(doc.storyOptionIds);
    g.storyPreviewCards = toStrIntListMap(doc.storyPreviewCards);
    g.storyPreviewChess = toStrIntListMap(doc.storyPreviewChess);
    g.storyPreviewEquips = toStrIntListMap(doc.storyPreviewEquips);
    g.cardChoices = toNumArray(doc.cardChoices);
    g.strategyCards = toNumArray(doc.strategyCards);
    g.tracePartnerTypes = toNumSet(doc.tracePartnerTypes);

    if (g.nextEquipUid <= 0) {
      g.nextEquipUid = g.equipList.reduce((m, e) => Math.max(m, e.uid), 0) + 1;
    }
    if (g.equipSyncCaseId <= 0) {
      g.equipSyncCaseId = g.nextCaseId();
    }
    return g;
  }

  toDocument(): GameDoc {
    return {
      seasonId: this.seasonId,
      gradeChallengeId: this.gradeChallengeId,
      bossAbilityId: this.bossAbilityId,
      stage: this.stage,
      nodeIndex: this.nodeIndex,
      passedNodes: this.passedNodes,
      hp: this.hp,
      coin: this.coin,
      totalCoinEarned: this.totalCoinEarned,
      shopLevel: this.shopLevel,
      shopExp: this.shopExp,
      shopLocked: this.shopLocked,
      freeRefreshes: this.freeRefreshes,
      tempFreeRefreshes: this.tempFreeRefreshes,
      interestCapBonus: this.interestCapBonus,
      winningStreak: this.winningStreak,
      losingStreak: this.losingStreak,
      deployVersion: this.deployVersion,
      nextChessUid: this.nextChessUid,
      nextEquipUid: this.nextEquipUid,
      dataVersion: this.dataVersion,
      clientData: this.clientData,
      usedLastStand: this.usedLastStand,
      lastCaseId: this.lastCaseId,
      phase: this.phase,
      returnPhaseAfterSelectCard: this.returnPhaseAfterSelectCard,
      mainCaseId: this.mainCaseId,
      shopCaseId: this.shopCaseId,
      deployOptCaseId: this.deployOptCaseId,
      clientEventCaseId: this.clientEventCaseId,
      equipSyncCaseId: this.equipSyncCaseId,
      currentFloorId: this.currentFloorId,
      eventBattleId: this.eventBattleId,
      storyId: this.storyId,
      storySelectedIndex: this.storySelectedIndex,
      storyDicePoint: this.storyDicePoint,
      pendingCardPicks: this.pendingCardPicks,
      cardRerolls: this.cardRerolls,
      checkStageDps: this.checkStageDps,
      checkStageTime: this.checkStageTime,
      checkStageDpsScore: this.checkStageDpsScore,
      checkStageTimeScore: this.checkStageTimeScore,
      chessList: this.chessList.map((c) => ({ ...c })),
      equipList: this.equipList.map((e) => ({ ...e })),
      items: strIntMapToDoc(this.items),
      itemUseOptions: strIntListMapToDoc(this.itemUseOptions),
      unlockedEquipTids: [...this.unlockedEquipTids],
      unlockedItemTids: [...this.unlockedItemTids],
      shopGoods: [...this.shopGoods],
      eventChoices: [...this.eventChoices],
      storyOptionIds: [...this.storyOptionIds],
      storyPreviewCards: strIntListMapToDoc(this.storyPreviewCards),
      storyPreviewChess: strIntListMapToDoc(this.storyPreviewChess),
      storyPreviewEquips: strIntListMapToDoc(this.storyPreviewEquips),
      cardChoices: [...this.cardChoices],
      strategyCards: [...this.strategyCards],
      tracePartnerTypes: [...this.tracePartnerTypes],
    };
  }

  initRun(): void {
    const season = this.gd.soldierSeasonDataTable.get(this.seasonId)!;
    const challenge = this.gd.soldierGradeChallengeDataTable.get(this.gradeChallengeId)!;
    const nodes = SoldierGame.getNodes(this.gd, challenge.NodeGroupId);

    this.stage = nodes[0]!.Stage;
    this.nodeIndex = 1;
    this.passedNodes = 0;
    this.hp = challenge.InitialHp > 0 ? challenge.InitialHp : SoldierGame.DEFAULT_INITIAL_HP;
    this.coin = SoldierGame.INITIAL_COIN + (this.hasTechNode(10001) ? 4 : 0);
    this.totalCoinEarned = this.coin;
    this.shopLevel = SoldierGame.INITIAL_SHOP_LEVEL;
    this.shopExp = 0;
    this.shopLocked = false;
    this.freeRefreshes = 0;
    this.tempFreeRefreshes = this.hasTechNode(10027) ? 1 : 0;
    this.interestCapBonus = 0;
    this.winningStreak = 0;
    this.losingStreak = 0;
    this.deployVersion = 1;
    this.nextChessUid = 1;
    this.nextEquipUid = 1;
    this.dataVersion = 1;
    this.clientData = '';
    this.usedLastStand = false;

    const starterCandidates: number[] = [];
    for (const ch of this.gd.soldierCharacterDataTable) {
      if (ch.GroupId === season.ChessGroupId && ch.BoardChess && starterWeightForCost(ch.Cost) > 0) {
        starterCandidates.push(ch.Id);
      }
    }
    for (let i = 0; i < SoldierGame.INITIAL_CHESS_COUNT && starterCandidates.length > 0; i++) {
      const weighted = new WeightedList<number>();
      for (const tid of starterCandidates) {
        const c = this.gd.soldierCharacterDataTable.get(tid);
        weighted.add(Math.max(1, c ? starterWeightForCost(c.Cost) : 1), tid);
      }
      const pickedTid = weighted.next();
      const idx = starterCandidates.indexOf(pickedTid);
      if (idx >= 0) starterCandidates.splice(idx, 1);
      this.chessList.push({
        uid: this.nextChessUid++,
        tid: pickedTid,
        star: 1,
        slot: SoldierGame.BENCH_SLOT_START + i,
      });
    }

    if (this.isEquipmentUnlocked()) {
      this.grantRandomEquipmentByType(1, null);
    }

    this.phase = SoldierGame.PHASE_BOSS_ABILITY;
    this.mainCaseId = this.nextCaseId();
    this.clientEventCaseId = this.nextCaseId();
    this.equipSyncCaseId = this.nextCaseId();
  }

  inProgress(): boolean {
    return this.gradeChallengeId !== 0;
  }

  hasEquipTid(tid: number): boolean {
    return this.equipList.some((eq) => eq.tid === tid);
  }

  getItemCount(tid: number): number {
    return this.items.get(String(tid)) ?? 0;
  }

  nodesForCurrentChallenge(): SoldierNodePlanDef[] {
    const challenge = this.gd.soldierGradeChallengeDataTable.get(this.gradeChallengeId);
    return challenge ? SoldierGame.getNodes(this.gd, challenge.NodeGroupId) : [];
  }

  currentNode(): SoldierNodePlanDef | null {
    if (!this.inProgress()) return null;
    const nodes = this.nodesForCurrentChallenge();
    return this.nodeIndex > 0 && this.nodeIndex <= nodes.length ? (nodes[this.nodeIndex - 1] ?? null) : null;
  }

  toApplyResp(): SoldierApplyResp {
    return create(SoldierApplyRespSchema, {
      CoinQty: this.coin,
      Info: this.toInfoProto(),
      Chess: this.chessList.map(toChessProto),
    });
  }

  interact(req: SoldierInteractReq): SoldierInteractResp | null {
    if (!this.inProgress()) return null;
    const reqId = req.Id;

    if (this.phase === SoldierGame.PHASE_FIGHT && reqId === this.shopCaseId && req.ShopReq) {
      return this.interactShop(req);
    }
    if (this.deployOptCaseId > 0 && reqId === this.deployOptCaseId && req.DeploySyncReq) {
      return this.interactDeploySync(req);
    }
    if (reqId === this.clientEventCaseId && req.ClientSyncReq) {
      return this.interactClientEvent(req);
    }
    if (this.equipSyncCaseId > 0 && reqId === this.equipSyncCaseId && req.EquipSyncReq) {
      return this.interactEquipSync(req);
    }
    if (reqId !== this.mainCaseId) return null;

    switch (this.phase) {
      case SoldierGame.PHASE_BOSS_ABILITY:
        return this.interactSelectBossAbility(req);
      case SoldierGame.PHASE_FIGHT:
        return this.interactFight(req);
      case SoldierGame.PHASE_BATTLE:
        return this.interactBattle(req);
      case SoldierGame.PHASE_EVENT_DISPUTE:
        return this.interactEventDispute(req);
      case SoldierGame.PHASE_EVENT_DISPUTE_BATTLE:
        return this.interactEventDisputeBattle(req);
      case SoldierGame.PHASE_STORY_PERSONALITY:
        return this.interactStoryPersonality(req);
      case SoldierGame.PHASE_STORY_COSTLY:
        return this.interactStoryCostly(req);
      case SoldierGame.PHASE_CHECK_STAGE:
        return this.interactCheckStage(req);
      case SoldierGame.PHASE_SELECT_CARD:
        return this.interactSelectCard(req);
      default:
        return null;
    }
  }

  private interactSelectBossAbility(req: SoldierInteractReq): SoldierInteractResp | null {
    if (!req.SelectBossAbilityReq) return null;
    const abilityId = req.SelectBossAbilityReq.AbilityId;
    const boss = this.gd.soldierBossTemplateDataTable.get(abilityId);
    if (!boss || (!boss.IsUnlock && (boss.TechNodeId <= 0 || !this.hasTechNode(boss.TechNodeId)))) {
      return null;
    }

    this.bossAbilityId = abilityId;
    const change = new PlayerChangeInfo();
    this.addBuffToChange(change, SoldierBuffType.AbilityBuff, abilityId, 4000 + abilityId);

    const rsp = create(SoldierInteractRespSchema, { Id: req.Id, NilResp: create(NilSchema) });
    if (abilityId === 101) {
      this.coin += 6;
      this.totalCoinEarned += 6;
      change.add(SoldierResSchema, create(SoldierResSchema, { Tid: SoldierGame.COIN_TID, Qty: 6 }));
      const granted = this.grantRandomCharacters(1, 3, 1, change);
      if (granted.length > 0) {
        rsp.Effects.push(
          create(SoldierEffectSchema, {
            ShowChess: create(SoldierEffectAddChessSchema, {
              Chess: granted.map(toChessProto),
            }),
          })
        );
      }
    }

    this.enterCurrentNode(rsp, change);
    rsp.Node = this.nodeData();
    rsp.SyncData = this.syncData();
    if (!change.isEmpty()) rsp.Change = change.toProto();
    this.manager.save();
    return rsp;
  }

  private interactDeploySync(req: SoldierInteractReq): SoldierInteractResp {
    const sync = req.DeploySyncReq!;
    if (sync.DeployVersion !== 0 && sync.DeployVersion !== this.deployVersion) {
      return this.deployRollbackResp(req.Id);
    }
    const change = new PlayerChangeInfo();
    if (sync.ChessMove) {
      const move = sync.ChessMove;
      const entry = this.findChessByUid(move.UID);
      const targetSlot = move.Slot;
      if (
        !entry ||
        targetSlot < 1 ||
        targetSlot >= SoldierGame.BENCH_SLOT_START + SoldierGame.BENCH_SLOT_COUNT
      ) {
        return this.deployRollbackResp(req.Id);
      }
      const existing = this.findChessBySlot(targetSlot);
      const movingBenchToBoard =
        entry.slot > SoldierGame.BOARD_SLOT_MAX && targetSlot <= SoldierGame.BOARD_SLOT_MAX;
      const swappingBoardToBench =
        entry.slot <= SoldierGame.BOARD_SLOT_MAX &&
        targetSlot > SoldierGame.BOARD_SLOT_MAX &&
        existing !== null;
      if (movingBenchToBoard && !existing && this.countBoardDeployed() >= this.maxBoardDeployCount()) {
        return this.deployRollbackResp(req.Id);
      }
      if (movingBenchToBoard && this.hasOtherBoardTid(entry.tid, existing)) {
        return this.deployRollbackResp(req.Id);
      }
      if (swappingBoardToBench && existing && this.hasOtherBoardTid(existing.tid, entry)) {
        return this.deployRollbackResp(req.Id);
      }
      const transform = create(SoldierTransformSchema);
      if (existing && existing !== entry) {
        existing.slot = entry.slot;
        transform.ChessUpdate.push(toChessProto(existing));
      }
      entry.slot = targetSlot;
      transform.ChessUpdate.push(toChessProto(entry));
      this.addChessChange(change, [transform]);
    }
    this.deployOptCaseId = this.nextCaseId();
    this.manager.save();

    const rsp = create(SoldierInteractRespSchema, {
      Id: req.Id,
      DeploySyncResp: create(InteractDeploySyncRespSchema, { Succeed: create(NilSchema) }),
    });
    this.addActiveCases(rsp);
    if (!change.isEmpty()) rsp.Change = change.toProto();
    return rsp;
  }

  private deployRollbackResp(requestId: number): SoldierInteractResp {
    this.deployOptCaseId = this.nextCaseId();
    this.manager.save();
    const rsp = create(SoldierInteractRespSchema, {
      Id: requestId,
      DeploySyncResp: create(InteractDeploySyncRespSchema, { Deploy: this.buildDeployProto() }),
    });
    this.addActiveCases(rsp);
    return rsp;
  }

  private interactClientEvent(req: SoldierInteractReq): SoldierInteractResp | null {
    const ev = req.ClientSyncReq!;
    if (!this.validClientData(ev.ClientData, ev.DataVersion)) return null;
    this.clientData = ev.ClientData;
    this.dataVersion = ev.DataVersion;
    this.clientEventCaseId = this.nextCaseId();
    this.manager.save();
    const rsp = create(SoldierInteractRespSchema, { Id: req.Id, NilResp: create(NilSchema) });
    this.addActiveCases(rsp);
    return rsp;
  }

  private interactEquipSync(req: SoldierInteractReq): SoldierInteractResp {
    const sync = req.EquipSyncReq!;
    if (sync.DeployVersion !== 0 && sync.DeployVersion !== this.deployVersion) {
      return this.equipRollbackResp(req.Id);
    }
    const change = new PlayerChangeInfo();
    const equipResp = create(InteractEquipSyncRespSchema);

    if (sync.EquipInstall) {
      const act = sync.EquipInstall;
      const eq = this.findEquipByUid(act.EquipUID);
      const chess = this.findChessByUid(act.ChessUID);
      if (!eq || eq.chessUid !== 0 || !chess) return this.equipRollbackResp(req.Id);
      const slot = act.Slot >= 1 && act.Slot <= 3 ? act.Slot : this.firstEmptyEquipSlot(chess.uid);
      if (
        slot === 0 ||
        this.findEquipAtSlot(chess.uid, slot) ||
        this.hasExclusiveEquipConflict(chess.uid, eq.tid, eq)
      ) {
        return this.equipRollbackResp(req.Id);
      }
      eq.chessUid = chess.uid;
      eq.slot = slot;
      this.addChessChange(change, [create(SoldierTransformSchema, { EquipUpdate: [toEquipProto(eq)] })]);
      equipResp.Succeed = create(NilSchema);
    } else if (sync.EquipUninstall) {
      const eq = this.findEquipByUid(sync.EquipUninstall.EquipUID);
      if (!eq || eq.chessUid === 0) return this.equipRollbackResp(req.Id);
      const eqDef = this.gd.soldierEquipmentDataTable.get(eq.tid);
      if (eqDef && !eqDef.IsRemovable) return this.equipRollbackResp(req.Id);
      eq.chessUid = 0;
      eq.slot = 0;
      this.addChessChange(change, [create(SoldierTransformSchema, { EquipUpdate: [toEquipProto(eq)] })]);
      equipResp.Succeed = create(NilSchema);
    } else if (sync.EquipMove) {
      const act = sync.EquipMove;
      const eq = this.findEquipByUid(act.EquipUID);
      const targetChess = this.findChessByUid(act.ChessUID);
      if (!eq || !targetChess) return this.equipRollbackResp(req.Id);
      const targetSlot =
        act.Slot >= 1 && act.Slot <= 3 ? act.Slot : this.firstEmptyEquipSlot(targetChess.uid);
      if (targetSlot === 0) return this.equipRollbackResp(req.Id);
      const existing = this.findEquipAtSlot(targetChess.uid, targetSlot);
      if (existing === eq) {
        equipResp.Succeed = create(NilSchema);
      } else {
        const oldChessUid = eq.chessUid;
        const oldSlot = eq.slot;
        if (this.hasExclusiveEquipConflict(targetChess.uid, eq.tid, existing ?? eq)) {
          return this.equipRollbackResp(req.Id);
        }
        if (existing && oldChessUid > 0 && this.hasExclusiveEquipConflict(oldChessUid, existing.tid, eq)) {
          return this.equipRollbackResp(req.Id);
        }
        const transform = create(SoldierTransformSchema);
        if (existing) {
          existing.chessUid = oldChessUid;
          existing.slot = oldSlot;
          transform.EquipUpdate.push(toEquipProto(existing));
        }
        eq.chessUid = targetChess.uid;
        eq.slot = targetSlot;
        transform.EquipUpdate.push(toEquipProto(eq));
        this.addChessChange(change, [transform]);
        equipResp.Succeed = create(NilSchema);
      }
    } else if (sync.EquipForge) {
      const act = sync.EquipForge;
      const eq = this.findEquipByUid(act.EquipUID);
      const targetDef = this.gd.soldierEquipmentDataTable.get(act.TargetTid);
      if (!eq || !targetDef || targetDef.BaseEquipId !== eq.tid) {
        return this.equipRollbackResp(req.Id);
      }
      if (targetDef.HoldLimit > 0 && this.countEquipTid(targetDef.Id) >= targetDef.HoldLimit) {
        return this.equipRollbackResp(req.Id);
      }
      if (eq.chessUid > 0 && this.hasExclusiveEquipConflict(eq.chessUid, targetDef.Id, eq)) {
        return this.equipRollbackResp(req.Id);
      }
      const forged: EquipEntry = {
        uid: this.nextEquipUid++,
        tid: targetDef.Id,
        chessUid: eq.chessUid,
        slot: eq.slot,
      };
      const eqIdx = this.equipList.indexOf(eq);
      if (eqIdx >= 0) this.equipList.splice(eqIdx, 1);
      this.equipList.push(forged);
      this.unlockedEquipTids.add(forged.tid);
      this.addChessChange(change, [
        create(SoldierTransformSchema, { EquipConsume: [toEquipProto(eq)] }),
        create(SoldierTransformSchema, { EquipObtain: [toEquipProto(forged)] }),
      ]);
      equipResp.Succeed = create(NilSchema);
    } else if (sync.ItemUse) {
      const tid = sync.ItemUse.Tid;
      const itemDef = this.gd.soldierSpecialItemDataTable.get(tid);
      if (this.getItemCount(tid) <= 0 || !itemDef || itemDef.ItemType !== 1 || itemDef.ItemSType !== 2) {
        return this.equipRollbackResp(req.Id);
      }
      const key = String(tid);
      let options = this.itemUseOptions.get(key);
      if (!options || options.length === 0) {
        const count = paramAt(itemDef.UseParams, 1, 4);
        options = this.pickEquipmentTidsByType(1, Math.max(1, count), true);
        if (options.length === 0) return this.equipRollbackResp(req.Id);
        this.itemUseOptions.set(key, options);
      }
      equipResp.ItemSelect = create(SoldierItemSelectSchema, { Tid: tid, List: [...options] });
    } else if (sync.ItemSelect) {
      const tid = sync.ItemSelect.Tid;
      const selectTid = sync.ItemSelect.SelectTid;
      const key = String(tid);
      const options = this.itemUseOptions.get(key);
      const targetDef = this.gd.soldierEquipmentDataTable.get(selectTid);
      if (this.getItemCount(tid) <= 0 || !options || !options.includes(selectTid) || !targetDef) {
        return this.equipRollbackResp(req.Id);
      }
      if (targetDef.HoldLimit > 0 && this.countEquipTid(selectTid) >= targetDef.HoldLimit) {
        return this.equipRollbackResp(req.Id);
      }
      const remaining = this.getItemCount(tid) - 1;
      if (remaining <= 0) this.items.delete(key);
      else this.items.set(key, remaining);
      this.itemUseOptions.delete(key);
      change.add(SoldierItemSchema, create(SoldierItemSchema, { Tid: tid, Qty: -1 }));
      this.grantEquipmentByTid(selectTid, change);
      equipResp.Succeed = create(NilSchema);
    } else {
      return this.equipRollbackResp(req.Id);
    }

    this.equipSyncCaseId = this.nextCaseId();
    this.manager.save();

    const rsp = create(SoldierInteractRespSchema, { Id: req.Id, EquipSyncResp: equipResp });
    this.addActiveCases(rsp);
    if (!change.isEmpty()) rsp.Change = change.toProto();
    return rsp;
  }

  private equipRollbackResp(requestId: number): SoldierInteractResp {
    this.equipSyncCaseId = this.nextCaseId();
    this.manager.save();
    const rsp = create(SoldierInteractRespSchema, {
      Id: requestId,
      EquipSyncResp: create(InteractEquipSyncRespSchema, { Deploy: this.buildDeployProto() }),
    });
    this.addActiveCases(rsp);
    return rsp;
  }

  private interactShop(req: SoldierInteractReq): SoldierInteractResp | null {
    const shop = req.ShopReq!;
    const rsp = create(SoldierInteractRespSchema, { Id: req.Id });
    const shopResp = create(InteractShopRespSchema);
    const change = new PlayerChangeInfo();

    if (shop.Purchase > 0) {
      const index = shop.Purchase - 1;
      if (index < 0 || index >= this.shopGoods.length) return null;
      const characterId = this.shopGoods[index]!;
      const goods = this.shopPool(characterId);
      if (characterId === 0 || !goods || this.coin < goods.Cost) return null;
      const benchSlot = this.allocateBenchSlot();
      if (benchSlot === 0 && !this.canMergeWith(characterId)) return null;

      this.coin -= goods.Cost;
      this.shopGoods[index] = 0;

      const obtained: ChessEntry = {
        uid: this.nextChessUid++,
        tid: characterId,
        star: 1,
        slot: benchSlot,
      };
      const transforms = this.appendAndMergeChess(obtained);
      change.add(SoldierResSchema, create(SoldierResSchema, { Tid: SoldierGame.COIN_TID, Qty: -goods.Cost }));
      this.addChessChange(change, transforms);
      shopResp.Goods = toChessProto(obtained);
    } else if (shop.Sell) {
      const entry = this.findChessByUid(shop.Sell.UID);
      if (!entry) return null;
      const character = this.gd.soldierCharacterDataTable.get(entry.tid);
      if (!character || !character.BoardChess) return null;
      const value = Math.max(1, character.Cost * entry.star);
      this.coin += value;
      this.totalCoinEarned += value;
      const transforms: SoldierTransform[] = [];
      const detach = create(SoldierTransformSchema);
      for (const eq of this.equipList) {
        if (eq.chessUid === entry.uid) {
          eq.chessUid = 0;
          eq.slot = 0;
          detach.EquipUpdate.push(toEquipProto(eq));
        }
      }
      if (detach.EquipUpdate.length > 0) transforms.push(detach);
      const idx = this.chessList.indexOf(entry);
      if (idx >= 0) this.chessList.splice(idx, 1);
      transforms.push(create(SoldierTransformSchema, { ChessConsume: [toChessProto(entry)] }));

      change.add(SoldierResSchema, create(SoldierResSchema, { Tid: SoldierGame.COIN_TID, Qty: value }));
      this.addChessChange(change, transforms);
      shopResp.Res = create(SoldierResSchema, { Tid: SoldierGame.COIN_TID, Qty: value });
    } else if (shop.Refresh) {
      const refreshCost =
        this.tempFreeRefreshes > 0 || this.freeRefreshes > 0 ? 0 : SoldierGame.SHOP_REFRESH_COST;
      if (this.coin < refreshCost) return null;
      if (this.tempFreeRefreshes > 0) this.tempFreeRefreshes--;
      else if (this.freeRefreshes > 0) this.freeRefreshes--;
      else {
        this.coin -= refreshCost;
        change.add(
          SoldierResSchema,
          create(SoldierResSchema, { Tid: SoldierGame.COIN_TID, Qty: -refreshCost })
        );
      }
      this.shopLocked = false;
      this.rollShop();
      shopResp.ShopData = this.shopData();
    } else if (shop.Upgrade) {
      if (this.coin < SoldierGame.SHOP_EXP_COST || this.shopLevel >= SoldierGame.MAX_SHOP_LEVEL) {
        return null;
      }
      this.coin -= SoldierGame.SHOP_EXP_COST;
      this.shopExp += SoldierGame.SHOP_EXP_GAIN;
      this.updateShopLevel();
      change.add(
        SoldierResSchema,
        create(SoldierResSchema, { Tid: SoldierGame.COIN_TID, Qty: -SoldierGame.SHOP_EXP_COST })
      );
      shopResp.Upgrade = create(InteractShopResp_UpgradeResultSchema, {
        Level: this.shopLevel,
        Exp: this.shopExp,
        RarityUp: [0, 0, 0, 0, 0],
      });
    } else {
      this.shopLocked = shop.Lock;
      shopResp.Succeed = this.shopLocked;
    }

    this.shopCaseId = this.nextCaseId();
    rsp.ShopResp = shopResp;
    rsp.SyncData = this.syncData();
    this.addActiveCases(rsp);
    if (!change.isEmpty()) rsp.Change = change.toProto();
    this.manager.save();
    return rsp;
  }

  private interactFight(req: SoldierInteractReq): SoldierInteractResp | null {
    if (!req.FightReq) return null;
    const floorId = this.rollFloorId();
    if (floorId === 0) return null;
    this.phase = SoldierGame.PHASE_BATTLE;
    this.currentFloorId = floorId;
    this.mainCaseId = this.nextCaseId();
    this.manager.save();
    const rsp = create(SoldierInteractRespSchema, { Id: req.Id, NilResp: create(NilSchema) });
    this.addActiveCases(rsp);
    return rsp;
  }

  private interactBattle(req: SoldierInteractReq): SoldierInteractResp | null {
    const battle = req.BattleReq;
    if (!battle) return null;
    const victory = battle.Victory !== undefined;
    const defeat = battle.Defeat;
    const node = this.currentNode();
    if (
      !node ||
      victory === defeat ||
      battle.ChessSkillAddGold > SoldierGame.MAX_SKILL_COIN ||
      !this.validClientData(battle.ClientData, battle.DataVersion)
    ) {
      return null;
    }

    const floor = this.gd.soldierFloorDataTable.get(this.currentFloorId);
    const battleTime = floor && floor.BattleTime > 0 ? floor.BattleTime : 90;
    if (victory && battle.Victory && battle.Victory.Time > battleTime + 120) return null;

    this.clientData = battle.ClientData;
    this.dataVersion = battle.DataVersion;

    const baseReward = node.Coin;
    const interest = Math.min(Math.trunc(this.coin / 10), this.maxInterest());
    let streakCoin: number;
    if (victory) {
      this.winningStreak++;
      this.losingStreak = 0;
      streakCoin = streakReward(this.winningStreak);
      this.passedNodes++;
    } else {
      this.losingStreak++;
      this.winningStreak = 0;
      streakCoin = streakReward(this.losingStreak);
    }
    this.applyBattleHpResult(node, victory);

    let extraGold = battle.ChessSkillAddGold;
    if (victory && this.hasStrategyCard(2010113)) extraGold += 1;
    const coinDelta = baseReward + interest + streakCoin + extraGold;
    this.coin += coinDelta;
    this.totalCoinEarned += Math.max(0, coinDelta);

    let expGain = node.Experience;
    if (!victory && this.hasStrategyCard(2010112)) expGain += 2;
    this.shopExp += expGain;
    this.updateShopLevel();

    const change = this.soldierResChange(coinDelta);
    const rsp = create(SoldierInteractRespSchema, {
      Id: req.Id,
      BattleResp: create(InteractSoldierBattleRespSchema, {
        BaseReward: baseReward,
        Interest: interest,
        WinningStreak: victory ? streakCoin : 0,
        LosingStreak: victory ? 0 : streakCoin,
      }),
    });
    return this.advanceOrFinish(rsp, victory, change);
  }

  private interactEventDispute(req: SoldierInteractReq): SoldierInteractResp | null {
    const dispute = req.EventSettlementOfDisputeReq;
    if (!dispute) return null;
    const index = dispute.Index;
    if (index < 1 || index > this.eventChoices.length) return null;
    const event = this.gd.soldierEventBattlePoolDataTable.get(this.eventChoices[index - 1]!);
    if (!event) return null;
    const floorId = this.rollFloorForGroup(event.FloorGroup);
    if (floorId === 0) return null;

    this.eventBattleId = event.Id;
    this.currentFloorId = floorId;
    this.phase = SoldierGame.PHASE_EVENT_DISPUTE_BATTLE;
    this.mainCaseId = this.nextCaseId();
    this.manager.save();
    const rsp = create(SoldierInteractRespSchema, { Id: req.Id, NilResp: create(NilSchema) });
    this.addActiveCases(rsp);
    return rsp;
  }

  private interactEventDisputeBattle(req: SoldierInteractReq): SoldierInteractResp | null {
    const battle = req.EventSettlementOfDisputeBattleReq;
    if (!battle) return null;
    const victory = battle.Victory !== undefined;
    const defeat = battle.Defeat;
    const event = this.gd.soldierEventBattlePoolDataTable.get(this.eventBattleId);
    const node = this.currentNode();
    if (
      !event ||
      !node ||
      victory === defeat ||
      battle.ChessSkillAddGold > SoldierGame.MAX_SKILL_COIN ||
      !this.validClientData(battle.ClientData, battle.DataVersion)
    ) {
      return null;
    }
    const floor = this.gd.soldierFloorDataTable.get(this.currentFloorId);
    if (
      victory &&
      battle.Victory &&
      floor &&
      floor.BattleTime > 0 &&
      battle.Victory.Time > floor.BattleTime + 120
    ) {
      return null;
    }

    this.clientData = battle.ClientData;
    this.dataVersion = battle.DataVersion;
    const interest = Math.min(Math.trunc(this.coin / 10), this.maxInterest());
    const baseReward = victory ? event.coin : 0;
    const coinDelta = baseReward + interest + battle.ChessSkillAddGold;
    this.coin += coinDelta;
    this.totalCoinEarned += Math.max(0, coinDelta);

    const change = this.soldierResChange(coinDelta);
    const battleResp = create(InteractEventSettlementOfDisputeBattleRespSchema, {
      Coin: baseReward,
      BaseReward: baseReward,
      Interest: interest,
    });
    if (victory) {
      for (const entry of this.grantRandomCharacters(event.CharacterCount, 0, 1, change)) {
        battleResp.Chess.push(toChessProto(entry));
      }
      this.pendingCardPicks += Math.max(0, event.StrategyCardCount);
      this.passedNodes++;
    }
    this.applyBattleHpResult(node, victory);
    this.shopExp += node.Experience;
    this.updateShopLevel();

    const rsp = create(SoldierInteractRespSchema, {
      Id: req.Id,
      EventSettlementOfDisputeBattleResp: battleResp,
    });
    return this.advanceOrFinish(rsp, victory, change);
  }

  private applyBattleHpResult(node: SoldierNodePlanDef, victory: boolean): void {
    if (victory) {
      const healBonus = this.hasTechNode(10006) ? 2 : 0;
      this.hp = Math.min(SoldierGame.MAX_HP, this.hp + node.AddHp + healBonus);
      return;
    }
    this.hp = Math.max(0, this.hp - node.LoseHp);
    if (this.hp === 0 && this.hasTechNode(10023) && !this.usedLastStand) {
      this.usedLastStand = true;
      this.hp = 1;
    }
    if (this.hp > 0 && this.hasTechNode(10006)) {
      this.hp = Math.min(SoldierGame.MAX_HP, this.hp + 2);
    }
  }

  private interactStoryPersonality(req: SoldierInteractReq): SoldierInteractResp | null {
    const storyReq = req.StoryEventOfPersonalitySelectReq;
    if (!storyReq) return null;
    const selectResp = create(InteractStoryEventOfPersonalitySelectRespSchema);
    const change = new PlayerChangeInfo();

    if (!storyReq.ThrowDice) {
      const idx = storyReq.Index;
      if (idx < 1 || idx > this.storyOptionIds.length) return null;
      const optionId = this.storyOptionIds[idx - 1]!;
      const optionDef = this.gd.soldierStoryPersonalityOptionDataTable.get(optionId);
      if (!optionDef || !this.isOptionSelectable(optionDef)) return null;

      if (optionDef.CheckDifficulty > 0) {
        this.storySelectedIndex = idx;
        this.mainCaseId = this.nextCaseId();
        this.manager.save();
        selectResp.Success = create(NilSchema);
        const rsp = create(SoldierInteractRespSchema, {
          Id: req.Id,
          StoryEventOfPersonalitySelectResp: selectResp,
        });
        this.addActiveCases(rsp);
        return rsp;
      }

      const rsp = create(SoldierInteractRespSchema, { Id: req.Id });
      const rewards: SoldierStoryEventEffectReward[] = [];
      this.applyStoryResult(optionId, optionDef.ResultId, (r) => rewards.push(r), change, rsp);
      selectResp.Reward = create(InteractStoryEventOfPersonalitySelectResp_OptionRewardSchema, {
        Point: 0,
        Result: true,
        Rewards: rewards,
      });
      return this.completeStoryNode(rsp, selectResp, change);
    }

    const idx =
      storyReq.Index > 0 && storyReq.Index <= this.storyOptionIds.length
        ? storyReq.Index
        : this.storySelectedIndex >= 1 && this.storySelectedIndex <= this.storyOptionIds.length
          ? this.storySelectedIndex
          : 1;
    const optionId = this.storyOptionIds[idx - 1]!;
    const optionDef = this.gd.soldierStoryPersonalityOptionDataTable.get(optionId);

    const rawRoll = randomRange(1, 20);
    const diceBonus = this.hasTechNode(10018) ? 2 : 0;
    const point = Math.min(20, rawRoll + diceBonus);
    const stat = optionDef ? this.bossStatForDimension(optionDef.CheckDimension) : 0;
    const success = !optionDef || optionDef.CheckDifficulty <= 0 || point + stat >= optionDef.CheckDifficulty;

    this.storyDicePoint = point;
    const rsp = create(SoldierInteractRespSchema, { Id: req.Id });
    const rewards: SoldierStoryEventEffectReward[] = [];
    if (optionDef) {
      this.applyStoryResult(
        optionId,
        success ? optionDef.ResultId : optionDef.FailResultId,
        (r) => rewards.push(r),
        change,
        rsp
      );
    }
    const greatSuccessRewards: SoldierStoryEventEffectReward[] = [];
    if (point + stat >= 20 && this.hasTechNode(10031) && this.isEquipmentUnlocked()) {
      const bonusEquip = this.grantRandomEquipmentByType(1, change);
      if (bonusEquip) {
        greatSuccessRewards.push(
          create(SoldierStoryEventEffectRewardSchema, {
            RewardType: SoldierEventEffectRewardType.EventEquipmentReward,
            Equipments: { EquipmentRewards: [toEquipProto(bonusEquip)] },
          })
        );
      }
    }
    selectResp.Reward = create(InteractStoryEventOfPersonalitySelectResp_OptionRewardSchema, {
      Point: point,
      Result: success,
      Rewards: rewards,
      GreatSuccessRewards: greatSuccessRewards,
    });
    return this.completeStoryNode(rsp, selectResp, change);
  }

  private completeStoryNode(
    rsp: SoldierInteractResp,
    selectResp: SoldierInteractResp['StoryEventOfPersonalitySelectResp'],
    change: PlayerChangeInfo
  ): SoldierInteractResp | null {
    const node = this.currentNode();
    if (node) {
      this.shopExp += node.Experience;
      this.updateShopLevel();
    }
    this.passedNodes++;
    rsp.StoryEventOfPersonalitySelectResp = selectResp;
    return this.advanceOrFinish(rsp, this.hp > 0, change);
  }

  private interactStoryCostly(req: SoldierInteractReq): SoldierInteractResp | null {
    const idx = req.SelectReq?.Index ?? 0;
    if (idx < 1 || idx > this.storyOptionIds.length) return null;
    const optionId = this.storyOptionIds[idx - 1]!;
    const optionDef = this.gd.soldierStoryPersonalityOptionDataTable.get(optionId);
    if (!optionDef || !this.isOptionSelectable(optionDef)) return null;

    const change = new PlayerChangeInfo();
    const rsp = create(SoldierInteractRespSchema, { Id: req.Id });
    const rewards: SoldierStoryEventEffectReward[] = [];
    this.applyStoryResult(optionId, optionDef.ResultId, (r) => rewards.push(r), change, rsp);

    const node = this.currentNode();
    if (node) {
      this.shopExp += node.Experience;
      this.updateShopLevel();
    }
    this.passedNodes++;
    rsp.StoryEventOfCostlySelectResp = create(InteractStoryEventOfCostlySelectRespSchema, {
      Rewards: rewards,
    });
    return this.advanceOrFinish(rsp, this.hp > 0, change);
  }

  private interactSelectCard(req: SoldierInteractReq): SoldierInteractResp | null {
    const select = req.SelectReq;
    if (!select) return null;
    const rsp = create(SoldierInteractRespSchema, { Id: req.Id });
    const selectResp = create(InteractSoldierSelectRespSchema);

    if (select.ReRoll) {
      if (this.cardRerolls <= 0) return null;
      this.cardRerolls--;
      this.rollStrategyCardChoices();
      this.mainCaseId = this.nextCaseId();
      this.manager.save();
      selectResp.SelectCard = this.selectCardData();
      rsp.SelectResp = selectResp;
      this.addActiveCases(rsp);
      return rsp;
    }

    const idx = select.Index;
    if (idx < 1 || idx > this.cardChoices.length) return null;
    const cardId = this.cardChoices[idx - 1]!;
    const cardDef = this.gd.soldierStrategyCardDataTable.get(cardId);
    if (!cardDef) return null;

    const change = new PlayerChangeInfo();
    this.strategyCards.push(cardId);
    this.addBuffToChange(change, SoldierBuffType.CardBuff, cardId, cardDef.CardEffectId);
    this.applyStrategyCardImmediate(cardDef, change, rsp);
    selectResp.Resp = create(InteractSoldierSelectResp_SuccessSchema, { Id: cardId });
    rsp.SelectResp = selectResp;

    this.pendingCardPicks = Math.max(0, this.pendingCardPicks - 1);
    if (this.pendingCardPicks > 0) {
      this.rollStrategyCardChoices();
      if (this.cardChoices.length > 0) {
        this.mainCaseId = this.nextCaseId();
        this.addActiveCases(rsp);
        rsp.SyncData = this.syncData();
        if (!change.isEmpty()) rsp.Change = change.toProto();
        this.manager.save();
        return rsp;
      }
      this.pendingCardPicks = 0;
    }

    if (this.returnPhaseAfterSelectCard === AFTER_CARD_ENTER_NODE) {
      this.returnPhaseAfterSelectCard = 0;
      this.cardChoices = [];
      this.enterCurrentNode(rsp, change);
      rsp.Node = this.nodeData();
      rsp.SyncData = this.syncData();
      if (!change.isEmpty()) rsp.Change = change.toProto();
      this.manager.save();
      return rsp;
    }

    this.addActiveCases(rsp);
    rsp.SyncData = this.syncData();
    if (!change.isEmpty()) rsp.Change = change.toProto();
    this.manager.save();
    return rsp;
  }

  private interactCheckStage(req: SoldierInteractReq): SoldierInteractResp | null {
    const checkReq = req.CheckStageSettleReq;
    if (!checkReq) return null;
    const challenge = this.gd.soldierGradeChallengeDataTable.get(this.gradeChallengeId);
    const groupId = challenge && challenge.CheckStageGroupId > 0 ? challenge.CheckStageGroupId : 101;
    const dpsDef = this.gd.soldierCheckStageAddScoreDataTable.get(checkReq.DpsId);
    const timeDef = this.gd.soldierCheckStageAddScoreDataTable.get(checkReq.TimeId);
    const dpsScore = dpsDef && dpsDef.Group === groupId ? dpsDef.DPSAddScore : 0;
    const timeScore = timeDef && timeDef.Group === groupId ? timeDef.TankingAddScore : 0;

    this.checkStageDps = dpsDef ? dpsDef.DPS : 0;
    this.checkStageTime = timeDef ? timeDef.Duration : 0;
    this.checkStageDpsScore = dpsScore;
    this.checkStageTimeScore = timeScore;
    this.passedNodes++;

    const rsp = create(SoldierInteractRespSchema, {
      Id: req.Id,
      CheckStageSettleResp: create(InteractCheckStageSettleRespSchema, {
        DpsScore: dpsScore,
        TimeScore: timeScore,
      }),
    });
    return this.finishRun(rsp, true, new PlayerChangeInfo());
  }

  private advanceOrFinish(
    rsp: SoldierInteractResp,
    victory: boolean,
    change: PlayerChangeInfo
  ): SoldierInteractResp | null {
    if (this.hp <= 0) return this.finishRun(rsp, false, change);
    if (victory && this.pendingCardPicks > 0) {
      this.rollStrategyCardChoices();
      if (this.cardChoices.length > 0) {
        if (!this.stepToNextNode(change)) {
          this.pendingCardPicks = 0;
          return this.finishRun(rsp, true, change);
        }
        this.phase = SoldierGame.PHASE_SELECT_CARD;
        this.returnPhaseAfterSelectCard = AFTER_CARD_ENTER_NODE;
        this.cardRerolls = 1;
        this.mainCaseId = this.nextCaseId();
        this.shopCaseId = 0;
        this.addActiveCases(rsp);
        rsp.Node = this.nodeData();
        rsp.SyncData = this.syncData();
        if (!change.isEmpty()) rsp.Change = change.toProto();
        this.manager.save();
        return rsp;
      }
      this.pendingCardPicks = 0;
    }
    return this.advanceToNextNodeOrFinish(rsp, victory, change);
  }

  private advanceToNextNodeOrFinish(
    rsp: SoldierInteractResp,
    victory: boolean,
    change: PlayerChangeInfo
  ): SoldierInteractResp | null {
    if (!this.stepToNextNode(change)) {
      return this.finishRun(rsp, this.hp > 0 && victory, change);
    }
    this.cardChoices = [];
    this.enterCurrentNode(rsp, change);
    rsp.Node = this.nodeData();
    rsp.SyncData = this.syncData();
    if (!change.isEmpty()) rsp.Change = change.toProto();
    this.manager.save();
    return rsp;
  }

  private stepToNextNode(change: PlayerChangeInfo): boolean {
    const nodes = this.nodesForCurrentChallenge();
    if (this.hp <= 0 || this.nodeIndex >= nodes.length) return false;
    const prevStage = this.stage;
    this.nodeIndex++;
    const next = this.currentNode();
    if (!next) return false;

    this.stage = next.Stage;
    this.currentFloorId = 0;
    this.eventBattleId = 0;
    this.storyId = 0;
    this.storySelectedIndex = 0;
    this.storyDicePoint = 0;
    this.eventChoices = [];
    this.storyOptionIds = [];
    this.storyPreviewCards.clear();
    this.storyPreviewChess.clear();
    this.storyPreviewEquips.clear();
    this.onEnterNewNode(prevStage, this.stage, change);
    return true;
  }

  private onEnterNewNode(prevStage: number, newStage: number, change: PlayerChangeInfo): void {
    this.tempFreeRefreshes = this.hasTechNode(10027) ? 1 : 0;
    if (this.bossAbilityId === 101 && this.nodeIndex === 4) {
      this.coin += 6;
      this.totalCoinEarned += 6;
      change.add(SoldierResSchema, create(SoldierResSchema, { Tid: SoldierGame.COIN_TID, Qty: 6 }));
    }
    if (this.bossAbilityId === 102) {
      this.freeRefreshes += 1 + (newStage > prevStage ? 2 : 0);
    }
    if (this.bossAbilityId === 103) {
      this.shopExp += 2;
      this.updateShopLevel();
    }
    if (newStage > prevStage) {
      const stageGold = (this.bossAbilityId === 104 ? 15 : 0) + (this.hasTechNode(10009) ? 5 : 0);
      if (stageGold > 0) {
        this.coin += stageGold;
        this.totalCoinEarned += stageGold;
        change.add(SoldierResSchema, create(SoldierResSchema, { Tid: SoldierGame.COIN_TID, Qty: stageGold }));
      }
      if (this.hasTechNode(10034) && this.isEquipmentUnlocked()) {
        this.grantRandomEquipmentByType(1, change);
      }
      if (prevStage === 1 && newStage === 2 && this.hasTechNode(10037)) {
        this.grantRandomGoldStrategyCard(change);
      }
    }
  }

  private enterCurrentNode(rsp: SoldierInteractResp, _change: PlayerChangeInfo): void {
    this.prepareCurrentNodeCase();
    this.mainCaseId = this.nextCaseId();
    if (this.phase === SoldierGame.PHASE_FIGHT) {
      this.shopCaseId = this.nextCaseId();
      this.deployOptCaseId = this.nextCaseId();
    } else {
      this.shopCaseId = 0;
      if (this.deployOptCaseId === 0) this.deployOptCaseId = this.nextCaseId();
    }
    this.addActiveCases(rsp);
  }

  private addActiveCases(rsp: SoldierInteractResp): void {
    if (this.mainCaseId > 0) rsp.Cases.push(this.buildMainCaseProto());
    if (this.phase === SoldierGame.PHASE_FIGHT && this.shopCaseId > 0) {
      rsp.Cases.push(create(SoldierCaseSchema, { Id: this.shopCaseId, ShopCase: this.shopData() }));
    }
    if (this.deployOptCaseId > 0) {
      rsp.Cases.push(
        create(SoldierCaseSchema, {
          Id: this.deployOptCaseId,
          DeployOptCase: create(DeploySyncCaseDataSchema),
        })
      );
    }
    if (this.clientEventCaseId > 0) {
      rsp.Cases.push(
        create(SoldierCaseSchema, {
          Id: this.clientEventCaseId,
          ClientSyncCase: create(ClientSyncCaseDataSchema),
        })
      );
    }
    if (this.equipSyncCaseId > 0) rsp.Cases.push(this.buildEquipSyncCaseProto());
  }

  private finishRun(
    rsp: SoldierInteractResp,
    victory: boolean,
    change: PlayerChangeInfo
  ): SoldierInteractResp | null {
    rsp.Node = this.nodeData();
    rsp.SyncData = this.syncData();
    if (!change.isEmpty()) rsp.Change = change.toProto();
    const settle = this.manager.settleRun(this, victory);
    if (!settle) return null;
    rsp.Settle = settle;
    return rsp;
  }

  private prepareCurrentNodeCase(): void {
    const node = this.currentNode();
    if (!node) return;
    if (node.NodeType === 5) {
      this.phase = SoldierGame.PHASE_CHECK_STAGE;
      this.currentFloorId = 99;
      return;
    }
    const eventType = this.pickEventTypeForNode(node);
    if (eventType === 4) {
      this.phase = SoldierGame.PHASE_EVENT_DISPUTE;
      this.eventBattleId = 0;
      this.rollEventChoices();
      return;
    }
    if (eventType === 5 || eventType === 6) {
      this.phase = eventType === 5 ? SoldierGame.PHASE_STORY_PERSONALITY : SoldierGame.PHASE_STORY_COSTLY;
      this.rollStoryEvent(node.Stage, eventType);
      return;
    }
    this.phase = SoldierGame.PHASE_FIGHT;
    if (!this.shopLocked) this.rollShop();
  }

  private pickEventTypeForNode(node: SoldierNodePlanDef): number {
    if (node.NodeType === 4) return 1;
    const types: number[] = [];
    for (const ep of this.gd.soldierEventPlanDataTable) {
      if (ep.EventGroupId === node.EventGroupId) types.push(ep.EventType);
    }
    if (types.length === 0) {
      return node.NodeType === 1 ? 5 : node.NodeType === 5 ? 7 : 3;
    }
    return randomElement(types) ?? 3;
  }

  private rollStoryEvent(currentStage: number, storyType: number): void {
    this.storyId = 0;
    this.storySelectedIndex = 0;
    this.storyDicePoint = 0;
    this.storyOptionIds = [];
    this.storyPreviewCards.clear();
    this.storyPreviewChess.clear();
    this.storyPreviewEquips.clear();

    const prefix = storyType === 6 ? 2 : 1;
    const minGroup = prefix * 1000 + currentStage * 100;
    const maxGroup = minGroup + 99;

    const validStories: SoldierEventPersonalityStoryDef[] = [];
    const validOptionsMap = new Map<number, SoldierStoryPersonalityOptionDef[]>();
    for (const s of this.gd.soldierEventPersonalityStoryDataTable) {
      if (s.GroupId < minGroup || s.GroupId > maxGroup) continue;
      const options = this.findMatchingOptions(s.OptionRule);
      if (options.length > 0) {
        validStories.push(s);
        validOptionsMap.set(s.Id, options);
      }
    }
    if (validStories.length === 0) {
      this.phase = SoldierGame.PHASE_FIGHT;
      if (!this.shopLocked) this.rollShop();
      return;
    }

    const chosen = randomElement(validStories)!;
    this.storyId = chosen.Id;
    const bySubgroup = new Map<number, SoldierStoryPersonalityOptionDef[]>();
    for (const opt of validOptionsMap.get(chosen.Id)!) {
      let arr = bySubgroup.get(opt.getSubgroup());
      if (!arr) {
        arr = [];
        bySubgroup.set(opt.getSubgroup(), arr);
      }
      arr.push(opt);
    }
    const keys = [...bySubgroup.keys()].sort((a, b) => a - b);
    const selectedSubgroups = selectStorySubgroups(keys, 3);
    for (const sg of selectedSubgroups) {
      const list = bySubgroup.get(sg)!;
      const unlocked = list.filter((opt) => this.isOptionUnlocked(opt));
      const pool = unlocked.length > 0 ? unlocked : list;
      this.storyOptionIds.push(randomElement(pool)!.Id);
    }
  }

  private findMatchingOptions(optionRule: number): SoldierStoryPersonalityOptionDef[] {
    const rulePrefix = optionRule >= 100000 ? Math.trunc(optionRule / 10) : optionRule;
    const options: SoldierStoryPersonalityOptionDef[] = [];
    for (const opt of this.gd.soldierStoryPersonalityOptionDataTable) {
      if (opt.getRulePrefix() === rulePrefix) options.push(opt);
    }
    options.sort((a, b) => a.Id - b.Id);
    return options;
  }

  private isOptionUnlocked(opt: SoldierStoryPersonalityOptionDef): boolean {
    if (opt.UnlockCond1 === 0 || !opt.UnlockParam1 || opt.UnlockParam1.length === 0) return true;
    switch (opt.UnlockCond1) {
      case 2:
        return true;
      case 3:
        return this.manager.hasUnlockedEnding(this.seasonId, opt.UnlockParam1[0]!);
      case 4:
        return this.manager.isGradeLevelUnlocked(this.seasonId, opt.UnlockParam1[0]!);
      case 7:
        return this.hasTechNode(opt.UnlockParam1[0]!);
      default:
        return true;
    }
  }

  private isOptionSelectable(opt: SoldierStoryPersonalityOptionDef | undefined): boolean {
    if (!opt || opt.OptionalCond === 0 || !opt.OptionalParam || opt.OptionalParam.length === 0) return true;
    const p = opt.OptionalParam;
    switch (opt.OptionalCond) {
      case 1:
        return p.length >= 2 && this.bossStatForDimension(p[0]!) >= p[1]!;
      case 5:
        return this.coin >= p[0]!;
      case 6:
        return this.hp > p[0]!;
      case 8:
        return this.hasEquipTid(p[0]!);
      case 9:
        return this.getItemCount(p[0]!) > 0;
      case 10:
        return !this.hasEquipTid(p[0]!);
      case 11:
        return this.getItemCount(p[0]!) === 0;
      default:
        return true;
    }
  }

  private applyStoryResult(
    optionId: number,
    resultId: number,
    out: (r: SoldierStoryEventEffectReward) => void,
    change: PlayerChangeInfo,
    rsp: SoldierInteractResp
  ): void {
    const resultDef = this.gd.soldierStoryResultDataTable.get(resultId);
    if (!resultDef || resultDef.RewardId <= 0) return;
    const rewardDef = this.gd.soldierStoryRewardDataTable.get(resultDef.RewardId);
    if (!rewardDef) return;
    if (rewardDef.Type1 > 0)
      out(this.applyStoryRewardEffect(optionId, rewardDef.Type1, rewardDef.Param1, change, rsp));
    if (rewardDef.Type2 > 0)
      out(this.applyStoryRewardEffect(optionId, rewardDef.Type2, rewardDef.Param2, change, rsp));
  }

  private applyStoryRewardEffect(
    optionId: number,
    type: number,
    param: readonly number[] | undefined,
    change: PlayerChangeInfo,
    rsp: SoldierInteractResp
  ): SoldierStoryEventEffectReward {
    switch (type) {
      case 1: {
        const qty = paramAt(param, 1, 2);
        this.coin += qty;
        this.totalCoinEarned += qty;
        const res = create(SoldierResSchema, { Tid: SoldierGame.COIN_TID, Qty: qty });
        change.add(SoldierResSchema, res);
        return create(SoldierStoryEventEffectRewardSchema, {
          RewardType: SoldierEventEffectRewardType.GainCoin,
          Res: { ResRewards: [res] },
        });
      }
      case 10: {
        const loss = Math.min(this.coin, paramAt(param, 1, 5));
        this.coin -= loss;
        const res = create(SoldierResSchema, { Tid: SoldierGame.COIN_TID, Qty: -loss });
        change.add(SoldierResSchema, res);
        return create(SoldierStoryEventEffectRewardSchema, {
          RewardType: SoldierEventEffectRewardType.LossCoin,
          Res: { ResRewards: [res] },
        });
      }
      case 11: {
        const loss = this.coin;
        this.coin = 0;
        const resList = [];
        if (loss > 0) {
          const res = create(SoldierResSchema, { Tid: SoldierGame.COIN_TID, Qty: -loss });
          resList.push(res);
          change.add(SoldierResSchema, res);
        }
        return create(SoldierStoryEventEffectRewardSchema, {
          RewardType: SoldierEventEffectRewardType.LoseAllCoin,
          Res: { ResRewards: resList },
        });
      }
      case 7:
      case 9: {
        let hpDelta = paramAt(param, 0, 10);
        if (type === 9) hpDelta = -hpDelta;
        this.hp = Math.max(1, Math.min(SoldierGame.MAX_HP, this.hp + hpDelta));
        return create(SoldierStoryEventEffectRewardSchema, {
          RewardType: SoldierEventEffectRewardType.Hp,
          Hp: hpDelta,
        });
      }
      case 2: {
        const count = paramAt(param, 0, 1);
        const star = paramAt(param, 1, 1);
        const costFilter = paramAt(param, 2, 0);
        const tids = this.getOrRollStoryChessTids(optionId, Math.min(count, 3), costFilter);
        const granted = this.grantCharactersByTids(tids, star, change);
        return create(SoldierStoryEventEffectRewardSchema, {
          RewardType: SoldierEventEffectRewardType.Chess,
          ChessList: { ChessList: granted.map(toChessProto) },
        });
      }
      case 6: {
        const count = paramAt(param, 0, 1);
        const tier = paramAt(param, 1, 1);
        const cardIds: number[] = [];
        const effectIds: number[] = [];
        for (const cardId of this.getOrRollStoryCardIds(optionId, Math.max(1, count), tier)) {
          const cardDef = this.gd.soldierStrategyCardDataTable.get(cardId);
          if (!cardDef) continue;
          this.strategyCards.push(cardId);
          this.addBuffToChange(change, SoldierBuffType.CardBuff, cardId, cardDef.CardEffectId);
          this.applyStrategyCardImmediate(cardDef, change, rsp);
          cardIds.push(cardId);
          effectIds.push(cardDef.CardEffectId);
        }
        return create(SoldierStoryEventEffectRewardSchema, {
          RewardType: SoldierEventEffectRewardType.Card,
          CardIds: create(UI32SSchema, { Values: cardIds }),
          CardEffectIds: create(UI32SSchema, { Values: effectIds }),
        });
      }
      case 16: {
        const exp = paramAt(param, 0, 5);
        this.shopExp += exp;
        this.updateShopLevel();
        return create(SoldierStoryEventEffectRewardSchema, {
          RewardType: SoldierEventEffectRewardType.EventExpReward,
          Exp: exp,
        });
      }
      case 17: {
        const qty = paramAt(param, 0, 1);
        this.freeRefreshes += qty;
        return create(SoldierStoryEventEffectRewardSchema, {
          RewardType: SoldierEventEffectRewardType.EventFreeRefreshCountReward,
          FreeRefreshCnt: qty,
        });
      }
      case 18: {
        const count = paramAt(param, 0, 1);
        const equipType = paramAt(param, 1, 1);
        const eqs: SoldierEquip[] = [];
        for (const eqTid of this.getOrRollStoryEquipTids(optionId, Math.max(1, count), equipType)) {
          const granted = this.grantEquipmentByTid(eqTid, change);
          if (granted) eqs.push(toEquipProto(granted));
        }
        return create(SoldierStoryEventEffectRewardSchema, {
          RewardType: SoldierEventEffectRewardType.EventEquipmentReward,
          Equipments: { EquipmentRewards: eqs },
        });
      }
      case 20: {
        const tid = paramAt(param, 0, 0);
        const itemRewards = this.grantSpecialItem(tid, 1, change)
          ? [create(SoldierItemSchema, { Tid: tid, Qty: 1 })]
          : [];
        return create(SoldierStoryEventEffectRewardSchema, {
          RewardType: SoldierEventEffectRewardType.EventItemReward,
          Items: { ItemRewards: itemRewards },
        });
      }
      default:
        return create(SoldierStoryEventEffectRewardSchema, {
          RewardType: SoldierEventEffectRewardType.Next,
        });
    }
  }

  private populateRewardShows(
    optProto: SoldierStoryEventOption,
    optDef: SoldierStoryPersonalityOptionDef
  ): void {
    const resultDef = this.gd.soldierStoryResultDataTable.get(optDef.ResultId);
    if (!resultDef || resultDef.RewardId <= 0) return;
    const rewardDef = this.gd.soldierStoryRewardDataTable.get(resultDef.RewardId);
    if (!rewardDef) return;
    if (rewardDef.Type1 > 0)
      optProto.Rewards.push(this.buildRewardShow(optDef.Id, rewardDef.Type1, rewardDef.Param1));
    if (rewardDef.Type2 > 0)
      optProto.Rewards.push(this.buildRewardShow(optDef.Id, rewardDef.Type2, rewardDef.Param2));
  }

  private buildRewardShow(
    optionId: number,
    type: number,
    param: readonly number[] | undefined
  ): SoldierStoryEventRewardShow {
    switch (type) {
      case 1:
        return create(SoldierStoryEventRewardShowSchema, {
          RewardType: SoldierEventEffectRewardType.GainCoin,
          Resource: {
            ResRewards: [create(SoldierResSchema, { Tid: SoldierGame.COIN_TID, Qty: paramAt(param, 1, 2) })],
          },
        });
      case 10:
        return create(SoldierStoryEventRewardShowSchema, {
          RewardType: SoldierEventEffectRewardType.LossCoin,
          Resource: {
            ResRewards: [create(SoldierResSchema, { Tid: SoldierGame.COIN_TID, Qty: -paramAt(param, 1, 5) })],
          },
        });
      case 11:
        return create(SoldierStoryEventRewardShowSchema, {
          RewardType: SoldierEventEffectRewardType.LoseAllCoin,
          Nil: create(NilSchema),
        });
      case 7:
      case 9: {
        let hpDelta = paramAt(param, 0, 10);
        if (type === 9) hpDelta = -hpDelta;
        return create(SoldierStoryEventRewardShowSchema, {
          RewardType: SoldierEventEffectRewardType.Hp,
          Hp: hpDelta,
        });
      }
      case 2: {
        const tids = this.getOrRollStoryChessTids(
          optionId,
          Math.min(paramAt(param, 0, 1), 3),
          paramAt(param, 2, 0)
        );
        const star = paramAt(param, 1, 1);
        return create(SoldierStoryEventRewardShowSchema, {
          RewardType: SoldierEventEffectRewardType.Chess,
          Chess: {
            ChessRewards: tids.map((tid) =>
              create(SoldierEventChessRewardSchema, { Tid: tid, Star: star, Qty: 1 })
            ),
          },
        });
      }
      case 6: {
        const ids = this.getOrRollStoryCardIds(
          optionId,
          Math.max(1, paramAt(param, 0, 1)),
          paramAt(param, 1, 1)
        );
        return create(SoldierStoryEventRewardShowSchema, {
          RewardType: SoldierEventEffectRewardType.Card,
          Ids: create(UI32SSchema, { Values: ids }),
        });
      }
      case 16:
        return create(SoldierStoryEventRewardShowSchema, {
          RewardType: SoldierEventEffectRewardType.EventExpReward,
          Exp: paramAt(param, 0, 5),
        });
      case 17:
        return create(SoldierStoryEventRewardShowSchema, {
          RewardType: SoldierEventEffectRewardType.EventFreeRefreshCountReward,
          FreeRefreshCnt: paramAt(param, 0, 1),
        });
      case 18: {
        const eqTids = this.getOrRollStoryEquipTids(
          optionId,
          Math.max(1, paramAt(param, 0, 1)),
          paramAt(param, 1, 1)
        );
        return create(SoldierStoryEventRewardShowSchema, {
          RewardType: SoldierEventEffectRewardType.EventEquipmentReward,
          Equipments: { EquipmentRewards: eqTids.map((tid) => create(SoldierEquipSchema, { Tid: tid })) },
        });
      }
      case 20:
        return create(SoldierStoryEventRewardShowSchema, {
          RewardType: SoldierEventEffectRewardType.EventItemReward,
          Items: { ItemRewards: [create(SoldierItemSchema, { Tid: paramAt(param, 0, 0), Qty: 1 })] },
        });
      default:
        return create(SoldierStoryEventRewardShowSchema, {
          RewardType: SoldierEventEffectRewardType.Next,
          Nil: create(NilSchema),
        });
    }
  }

  private getOrRollStoryCardIds(optionId: number, count: number, tier: number): number[] {
    const key = String(optionId);
    const existing = this.storyPreviewCards.get(key);
    if (existing && existing.length > 0) return existing;

    const season = this.gd.soldierSeasonDataTable.get(this.seasonId);
    const groupId = season ? season.StrategyGroupId : 101;
    const targetRarity = tier === 3 ? 3 : tier === 2 ? 4 : 5;
    const preferred: number[] = [];
    const unowned: number[] = [];
    const all: number[] = [];
    for (const card of this.gd.soldierStrategyCardDataTable) {
      if (card.GroupId !== groupId) continue;
      if (card.GradeLevelCond !== 0 && this.gradeChallengeId < card.GradeLevelCond) continue;
      all.push(card.Id);
      if (!this.strategyCards.includes(card.Id)) {
        unowned.push(card.Id);
        if (card.Rarity === targetRarity) preferred.push(card.Id);
      }
    }
    const source = preferred.length > 0 ? preferred : unowned.length > 0 ? unowned : all;
    shuffle(source);
    const picked = source.slice(0, Math.min(count, source.length));
    this.storyPreviewCards.set(key, picked);
    return picked;
  }

  private getOrRollStoryChessTids(optionId: number, count: number, costFilter: number): number[] {
    const key = String(optionId);
    const existing = this.storyPreviewChess.get(key);
    if (existing && existing.length > 0) return existing;
    const picked = this.pickRandomChessTids(count, costFilter);
    this.storyPreviewChess.set(key, picked);
    return picked;
  }

  private pickRandomChessTids(count: number, costFilter: number): number[] {
    const season = this.gd.soldierSeasonDataTable.get(this.seasonId);
    if (!season || count <= 0) return [];
    const groupId = season.ChessGroupId;
    const pool: number[] = [];
    for (const c of this.gd.soldierCharacterDataTable) {
      if (c.GroupId === groupId && c.BoardChess && (costFilter <= 0 || c.Cost === costFilter)) {
        pool.push(c.Id);
      }
    }
    if (pool.length === 0 && costFilter > 0) {
      for (const c of this.gd.soldierCharacterDataTable) {
        if (c.GroupId === groupId && c.BoardChess) pool.push(c.Id);
      }
    }
    const picked: number[] = [];
    if (pool.length > 0) {
      for (let i = 0; i < count; i++) picked.push(randomElement(pool)!);
    }
    return picked;
  }

  private grantCharactersByTids(
    tids: readonly number[],
    star: number,
    change: PlayerChangeInfo
  ): ChessEntry[] {
    if (tids.length === 0) return [];
    const granted: ChessEntry[] = [];
    const transforms: SoldierTransform[] = [];
    const targetStar = Math.max(1, Math.min(3, star));
    for (const tid of tids) {
      const slot = this.allocateBenchSlot();
      if (slot === 0 && (targetStar !== 1 || !this.canMergeWith(tid))) break;
      const entry: ChessEntry = { uid: this.nextChessUid++, tid, star: targetStar, slot };
      transforms.push(...this.appendAndMergeChess(entry));
      granted.push(entry);
    }
    if (transforms.length > 0) this.addChessChange(change, transforms);
    return granted;
  }

  private rollEventChoices(): void {
    this.eventChoices = [];
    const node = this.currentNode();
    if (!node) return;
    const candidates: SoldierEventBattlePoolDef[] = [];
    const groupPrefix = node.NodeGroupId === 103 ? 102 : node.NodeGroupId;
    for (let stagePool = node.Stage; stagePool >= 1 && candidates.length === 0; stagePool--) {
      const poolId = groupPrefix * 100000 + 40100 + stagePool;
      for (const ev of this.gd.soldierEventBattlePoolDataTable) {
        if (ev.PoolId === poolId) candidates.push(ev);
      }
    }
    while (this.eventChoices.length < 3 && candidates.length > 0) {
      const weighted = new WeightedList<SoldierEventBattlePoolDef>();
      for (const ev of candidates) weighted.add(Math.max(1, ev.weight), ev);
      const selected = weighted.next();
      this.eventChoices.push(selected.Id);
      const idx = candidates.indexOf(selected);
      if (idx >= 0) candidates.splice(idx, 1);
    }
    this.eventChoices.sort((a, b) => {
      const left = this.gd.soldierEventBattlePoolDataTable.get(a)?.LevelName ?? 0;
      const right = this.gd.soldierEventBattlePoolDataTable.get(b)?.LevelName ?? 0;
      return left - right;
    });
  }

  private rollStrategyCardChoices(): void {
    this.cardChoices = [];
    const season = this.gd.soldierSeasonDataTable.get(this.seasonId);
    if (!season) return;
    const pool: number[] = [];
    for (const card of this.gd.soldierStrategyCardDataTable) {
      if (
        card.GroupId === season.StrategyGroupId &&
        !this.strategyCards.includes(card.Id) &&
        (card.GradeLevelCond === 0 || this.gradeChallengeId >= card.GradeLevelCond)
      ) {
        pool.push(card.Id);
      }
    }
    shuffle(pool);
    this.cardChoices = pool.slice(0, Math.min(3, pool.length));
  }

  private applyStrategyCardImmediate(
    card: SoldierStrategyCardDef,
    change: PlayerChangeInfo,
    rsp: SoldierInteractResp | null
  ): void {
    switch (card.Id) {
      case 2010101:
        this.addCoin(8, change);
        break;
      case 2010102:
        this.shopExp += 8;
        this.updateShopLevel();
        break;
      case 2010103:
        this.freeRefreshes += 5;
        break;
      case 2010104:
        this.hp = Math.min(SoldierGame.MAX_HP, this.hp + 10);
        this.addCoin(5, change);
        break;
      case 2010206:
        this.addCoin(20, change);
        break;
      case 2010208:
        this.hp = 20;
        this.addCoin(30, change);
        break;
      case 2010303:
        this.hp = 1;
        this.addCoin(50, change);
        break;
      case 2010305: {
        const delta = 20 - this.coin;
        this.interestCapBonus += 1;
        if (delta !== 0) this.addCoin(delta, change);
        break;
      }
      case 2010306:
        this.hp = 1;
        if (this.coin > 0) this.addCoin(this.coin, change);
        break;
      case 2010307: {
        this.addCoin(5, change);
        const prevCoin = this.coin;
        const newCoin = this.hp;
        this.hp = Math.max(1, Math.min(SoldierGame.MAX_HP, prevCoin));
        if (newCoin !== prevCoin) this.addCoin(newCoin - prevCoin, change);
        break;
      }
      case 2010311:
        this.freeRefreshes += 3;
        break;
      default:
        if (card.CharacterShow && card.CharacterShow.length > 0) {
          this.grantSpecificCharacter(card.CharacterShow[0]!, 1, change, rsp);
        }
        break;
    }
  }

  private addCoin(delta: number, change: PlayerChangeInfo): void {
    this.coin = Math.max(0, this.coin + delta);
    if (delta > 0) this.totalCoinEarned += delta;
    change.add(SoldierResSchema, create(SoldierResSchema, { Tid: SoldierGame.COIN_TID, Qty: delta }));
  }

  private grantRandomCharacters(
    count: number,
    costFilter: number,
    star: number,
    change: PlayerChangeInfo
  ): ChessEntry[] {
    return this.grantCharactersByTids(this.pickRandomChessTids(count, costFilter), star, change);
  }

  private grantSpecificCharacter(
    tid: number,
    star: number,
    change: PlayerChangeInfo,
    rsp: SoldierInteractResp | null
  ): void {
    const ch = this.gd.soldierCharacterDataTable.get(tid);
    if (!ch || !ch.BoardChess) return;
    const slot = this.allocateBenchSlot();
    if (slot === 0 && (star !== 1 || !this.canMergeWith(tid))) return;
    const entry: ChessEntry = {
      uid: this.nextChessUid++,
      tid,
      star: Math.max(1, Math.min(3, star)),
      slot,
    };
    const transforms = this.appendAndMergeChess(entry);
    this.addChessChange(change, transforms);
    if (rsp) {
      rsp.Effects.push(
        create(SoldierEffectSchema, {
          ShowChess: create(SoldierEffectAddChessSchema, { Chess: [toChessProto(entry)] }),
        })
      );
    }
  }

  private appendAndMergeChess(entry: ChessEntry): SoldierTransform[] {
    const transforms: SoldierTransform[] = [];
    if (entry.slot === 0) {
      const existing = this.findMatches(entry.tid, entry.star);
      existing.sort((a, b) => mergeKeepPriority(a, entry) - mergeKeepPriority(b, entry));
      if (existing.length < 2) return transforms;
      entry.slot = existing[1]!.slot;
    }
    this.chessList.push(entry);
    transforms.push(create(SoldierTransformSchema, { ChessObtain: [toChessProto(entry)] }));
    this.mergeTriples(entry, transforms);
    return transforms;
  }

  private findMatches(tid: number, star: number): ChessEntry[] {
    return this.chessList.filter((e) => e.tid === tid && e.star === star);
  }

  private mergeTriples(triggerEntry: ChessEntry, transforms: SoldierTransform[]): void {
    const charDef = this.gd.soldierCharacterDataTable.get(triggerEntry.tid);
    const maxStar = charDef && charDef.MaxStar > 0 ? charDef.MaxStar : 3;

    let merged = true;
    while (merged) {
      merged = false;
      for (let star = 1; star < maxStar; star++) {
        const matches = this.findMatches(triggerEntry.tid, star);
        if (matches.length >= 3) {
          matches.sort((a, b) => mergeKeepPriority(a, triggerEntry) - mergeKeepPriority(b, triggerEntry));
          const kept = matches[0]!;
          const c1 = matches[1]!;
          const c2 = matches[2]!;
          const transfer = create(SoldierTransformSchema);
          for (const eq of this.equipList) {
            if (eq.chessUid === c1.uid || eq.chessUid === c2.uid) {
              const targetSlot = this.hasExclusiveEquipConflict(kept.uid, eq.tid, eq)
                ? 0
                : this.firstEmptyEquipSlot(kept.uid);
              eq.chessUid = targetSlot > 0 ? kept.uid : 0;
              eq.slot = targetSlot;
              transfer.EquipUpdate.push(toEquipProto(eq));
            }
          }
          if (transfer.EquipUpdate.length > 0) transforms.push(transfer);
          const i1 = this.chessList.indexOf(c1);
          if (i1 >= 0) this.chessList.splice(i1, 1);
          const i2 = this.chessList.indexOf(c2);
          if (i2 >= 0) this.chessList.splice(i2, 1);
          kept.star++;
          transforms.push(
            create(SoldierTransformSchema, {
              ChessConsume: [toChessProto(c1), toChessProto(c2)],
              ChessUpdate: [toChessProto(kept)],
            })
          );
          merged = true;
          break;
        }
      }
    }
  }

  private addChessChange(change: PlayerChangeInfo, transforms: readonly SoldierTransform[]): void {
    if (transforms.length === 0) return;
    const baseVersion = this.deployVersion;
    const nextVersion = ++this.deployVersion;
    change.add(
      SoldierChessChangeSchema,
      create(SoldierChessChangeSchema, {
        BaseVersion: baseVersion,
        NextVersion: nextVersion,
        Transforms: [...transforms],
      })
    );
  }

  private rollShop(): void {
    const season = this.gd.soldierSeasonDataTable.get(this.seasonId);
    const level = this.gd.soldierShopLevelDataTable.get(this.shopLevel);
    this.shopGoods = [];
    if (!season || !level) return;

    const rolledCounts = new Map<number, number>();
    for (let i = 0; i < SoldierGame.SHOP_SIZE; i++) {
      const byRarity = new Map<number, WeightedList<SoldierShopPoolDef>>();
      for (const goods of this.gd.soldierShopPoolDataTable) {
        const ch = this.gd.soldierCharacterDataTable.get(goods.ChessCharacterId);
        if (goods.GroupId !== season.ShopPoolGroupId || !ch || !ch.BoardChess) continue;
        if (
          this.copiesUsedForCharacter(goods.ChessCharacterId, rolledCounts) >=
          SoldierGame.POOL_COPIES_PER_UNIT
        ) {
          continue;
        }
        let wl = byRarity.get(goods.Rarity);
        if (!wl) {
          wl = new WeightedList<SoldierShopPoolDef>();
          byRarity.set(goods.Rarity, wl);
        }
        wl.add(Math.max(1, goods.Weight), goods);
      }
      if (byRarity.size === 0) break;

      const rarityChoices = new WeightedList<number>();
      for (const r of byRarity.keys()) {
        const w = level.rarityWeight(r);
        if (w > 0) rarityChoices.add(w, r);
      }
      if (rarityChoices.size() === 0) {
        for (const r of byRarity.keys()) rarityChoices.add(1, r);
      }
      const pickedRarity = rarityChoices.next();
      const selected = byRarity.get(pickedRarity)!.next();
      this.shopGoods.push(selected.ChessCharacterId);
      rolledCounts.set(selected.ChessCharacterId, (rolledCounts.get(selected.ChessCharacterId) ?? 0) + 1);
    }
  }

  private shopPool(characterId: number): SoldierShopPoolDef | undefined {
    const season = this.gd.soldierSeasonDataTable.get(this.seasonId);
    if (!season) return undefined;
    for (const goods of this.gd.soldierShopPoolDataTable) {
      if (goods.GroupId === season.ShopPoolGroupId && goods.ChessCharacterId === characterId) {
        return goods;
      }
    }
    return undefined;
  }

  private updateShopLevel(): void {
    while (this.shopLevel < SoldierGame.MAX_SHOP_LEVEL) {
      const def = this.gd.soldierShopLevelDataTable.get(this.shopLevel);
      if (!def || def.Exp <= 0 || this.shopExp < def.Exp) break;
      this.shopExp -= def.Exp;
      this.shopLevel++;
      if (this.hasTechNode(10013)) this.freeRefreshes += 3;
      if (this.hasStrategyCard(2010311)) this.freeRefreshes += 3;
    }
  }

  private rollFloorId(): number {
    const node = this.currentNode();
    if (!node) return 0;
    const targetGroup =
      node.NodeType === 4
        ? 303
        : node.NodeType === 3
          ? node.Stage * 100 + 3
          : node.Stage * 100 + (node.Index % 7 >= 4 ? 2 : 1);
    const exact = this.rollFloorForGroup(targetGroup);
    if (exact !== 0) return exact;
    const fallback: number[] = [];
    for (const floor of this.gd.soldierFloorDataTable) {
      if (!floor.IsDpsCheckStage) fallback.push(floor.Id);
    }
    return fallback.length === 0 ? 0 : randomElement(fallback)!;
  }

  private rollFloorForGroup(groupId: number): number {
    const candidates: number[] = [];
    for (const floor of this.gd.soldierFloorDataTable) {
      if (floor.Default === groupId) candidates.push(floor.Id);
    }
    return candidates.length === 0 ? 0 : randomElement(candidates)!;
  }

  private countBoardDeployed(): number {
    return this.chessList.filter((c) => c.slot >= 1 && c.slot <= SoldierGame.BOARD_SLOT_MAX).length;
  }

  private hasOtherBoardTid(tid: number, replacedEntry: ChessEntry | null): boolean {
    return this.chessList.some(
      (c) => c.slot >= 1 && c.slot <= SoldierGame.BOARD_SLOT_MAX && c !== replacedEntry && c.tid === tid
    );
  }

  private maxBoardDeployCount(): number {
    const level = this.gd.soldierShopLevelDataTable.get(this.shopLevel);
    return level && level.Count > 0 ? level.Count : this.shopLevel;
  }

  private maxInterest(): number {
    return (
      SoldierGame.BASE_MAX_INTEREST +
      this.interestCapBonus +
      (this.bossAbilityId === 104 ? 2 : 0) +
      (this.hasTechNode(10002) ? 3 : 0)
    );
  }

  private hasTechNode(nodeTableId: number): boolean {
    return this.manager.hasTechNode(this.seasonId, nodeTableId);
  }

  private hasStrategyCard(cardId: number): boolean {
    return this.strategyCards.includes(cardId);
  }

  private bossStatForDimension(dimension: number): number {
    const boss = this.gd.soldierBossTemplateDataTable.get(this.bossAbilityId);
    if (!boss) return 4;
    if (dimension === 1) return boss.Personality_Intuition;
    if (dimension === 2) return boss.Personality_Analysis;
    return boss.Personality_Chaos;
  }

  private allocateBenchSlot(): number {
    for (
      let slot = SoldierGame.BENCH_SLOT_START;
      slot < SoldierGame.BENCH_SLOT_START + SoldierGame.BENCH_SLOT_COUNT;
      slot++
    ) {
      if (!this.findChessBySlot(slot)) return slot;
    }
    return 0;
  }

  private canMergeWith(tid: number): boolean {
    let count = 0;
    for (const e of this.chessList) {
      if (e.tid === tid && e.star === 1) {
        count++;
        if (count >= 2) return true;
      }
    }
    return false;
  }

  private copiesUsedForCharacter(tid: number, rolledCounts: Map<number, number>): number {
    let used = rolledCounts.get(tid) ?? 0;
    for (const e of this.chessList) {
      if (e.tid === tid) used += e.star === 1 ? 1 : e.star === 2 ? 3 : 9;
    }
    return used;
  }

  private findChessByUid(uid: number): ChessEntry | null {
    return this.chessList.find((c) => c.uid === uid) ?? null;
  }

  private findChessBySlot(slot: number): ChessEntry | null {
    return this.chessList.find((c) => c.slot === slot) ?? null;
  }

  private nextCaseId(): number {
    this.lastCaseId = this.lastCaseId === INT32_MAX ? 1 : this.lastCaseId + 1;
    if (this.lastCaseId === 0) this.lastCaseId = 1;
    return this.lastCaseId;
  }

  private validClientData(value: string, version: number): boolean {
    return value.length <= SoldierGame.MAX_CLIENT_DATA && version >= 0;
  }

  private soldierResChange(delta: number): PlayerChangeInfo {
    const change = new PlayerChangeInfo();
    change.add(SoldierResSchema, create(SoldierResSchema, { Tid: SoldierGame.COIN_TID, Qty: delta }));
    return change;
  }

  setPartnerTrace(partnerType: number, trace: boolean): boolean {
    if (!this.inProgress() || partnerType <= 0 || partnerType > 50) return false;
    if (trace) this.tracePartnerTypes.add(partnerType);
    else this.tracePartnerTypes.delete(partnerType);
    return true;
  }

  private addBuffToChange(
    change: PlayerChangeInfo,
    type: SoldierBuffType,
    bindId: number,
    effectGroupId: number
  ): void {
    const buff = this.buildBuffProto(type, SoldierBuffAction.Add, bindId, effectGroupId);
    if (buff) change.add(SoldierBuffSchema, buff);
  }

  private buildBuffProto(
    type: SoldierBuffType,
    action: SoldierBuffAction,
    bindId: number,
    effectGroupId: number
  ): SoldierBuff | null {
    const effectDef = this.gd.soldierCardEffectDataTable.get(effectGroupId);
    if (!effectDef || !effectDef.BuffIds || effectDef.BuffIds.length === 0) return null;
    return create(SoldierBuffSchema, {
      BindId: bindId,
      EffectGroup: effectGroupId,
      Type: type,
      Action: action,
      BuffIds: [...effectDef.BuffIds],
    });
  }

  toInfoProto(): SoldierInfo {
    const cases: SoldierCase[] = [this.buildMainCaseProto()];
    if (this.phase === SoldierGame.PHASE_FIGHT && this.shopCaseId > 0) {
      cases.push(create(SoldierCaseSchema, { Id: this.shopCaseId, ShopCase: this.shopData() }));
    }
    if (this.deployOptCaseId > 0) {
      cases.push(
        create(SoldierCaseSchema, {
          Id: this.deployOptCaseId,
          DeployOptCase: create(DeploySyncCaseDataSchema),
        })
      );
    }
    if (this.clientEventCaseId > 0) {
      cases.push(
        create(SoldierCaseSchema, {
          Id: this.clientEventCaseId,
          ClientSyncCase: create(ClientSyncCaseDataSchema),
        })
      );
    }
    if (this.equipSyncCaseId > 0) cases.push(this.buildEquipSyncCaseProto());

    const effects = [];
    if (this.isEquipmentUnlocked()) {
      effects.push(
        create(SoldierEffectInfoSchema, {
          UnlockEquipmentSystem: create(SoldierEffectUnlockEquipmentSystemSchema, {
            UnlockEquipmentSystem: true,
          }),
        })
      );
    }
    if (this.hasTechNode(10031)) {
      effects.push(
        create(SoldierEffectInfoSchema, {
          RollDiceGreatSuccessExtraReward: create(SoldierEffectRollDiceGreatSuccessExtraRewardSchema, {
            Status: SoldierEffectStatus.Active,
          }),
        })
      );
    }

    const buffs: SoldierBuff[] = [];
    if (this.bossAbilityId > 0) {
      const b = this.buildBuffProto(
        SoldierBuffType.AbilityBuff,
        SoldierBuffAction.Sync,
        this.bossAbilityId,
        4000 + this.bossAbilityId
      );
      if (b) buffs.push(b);
    }
    for (const nodeDef of this.gd.soldierTechNodeDataTable) {
      if (nodeDef.Season === this.seasonId && this.hasTechNode(nodeDef.Id)) {
        const b = this.buildBuffProto(
          SoldierBuffType.TechNodeBuff,
          SoldierBuffAction.Sync,
          nodeDef.Id,
          100000 + nodeDef.Id
        );
        if (b) buffs.push(b);
      }
    }
    for (const cardId of this.strategyCards) {
      const cardDef = this.gd.soldierStrategyCardDataTable.get(cardId);
      if (cardDef) {
        const b = this.buildBuffProto(
          SoldierBuffType.CardBuff,
          SoldierBuffAction.Sync,
          cardId,
          cardDef.CardEffectId
        );
        if (b) buffs.push(b);
      }
    }

    const itemList = [];
    for (const [k, qty] of this.items.entries()) {
      if (qty > 0) itemList.push(create(SoldierItemSchema, { Tid: Number(k), Qty: qty }));
    }

    return create(SoldierInfoSchema, {
      Meta: create(SoldierMetaSchema, {
        Id: this.seasonId,
        Hp: this.hp,
        WinningStreak: this.winningStreak,
        LosingStreak: this.losingStreak,
        ShopLevel: this.shopLevel,
        ShopExp: this.shopExp,
        DataLen: this.clientData.length,
        DataVersion: this.dataVersion,
        ClientData: this.clientData,
        TracePartnerTypes: [...this.tracePartnerTypes],
      }),
      Node: create(SoldierNodeSchema, { Data: this.nodeData() }),
      Cases: cases,
      Effects: effects,
      Bag: create(SoldierBagSchema, {
        Deploy: this.buildDeployProto(),
        Res: [create(SoldierResSchema, { Tid: SoldierGame.COIN_TID, Qty: this.coin })],
        Items: itemList,
        Buffs: buffs,
      }),
    });
  }

  private buildDeployProto(): SoldierDeploy {
    return create(SoldierDeploySchema, {
      Version: this.deployVersion,
      Chess: this.chessList.map(toChessProto),
      Equips: this.equipList.map(toEquipProto),
    });
  }

  private buildEquipSyncCaseProto(): SoldierCase {
    const itemSelects = [];
    for (const [k, list] of this.itemUseOptions.entries()) {
      if (list.length > 0) {
        itemSelects.push(create(SoldierItemSelectSchema, { Tid: Number(k), List: [...list] }));
      }
    }
    return create(SoldierCaseSchema, {
      Id: this.equipSyncCaseId,
      EquipSyncCase: create(EquipSyncCaseDataSchema, { ItemSelects: itemSelects }),
    });
  }

  private nodeData(): SoldierNodeData {
    const node = this.currentNode();
    if (!node) return create(SoldierNodeDataSchema);
    return create(SoldierNodeDataSchema, {
      StageId: node.Stage,
      NodeId: node.Id,
      Type: node.NodeType,
    });
  }

  private syncData(): SoldierSyncData {
    return create(SoldierSyncDataSchema, {
      Hp: this.hp,
      Level: this.shopLevel,
      Exp: this.shopExp,
      WinningStreak: this.winningStreak,
      LosingStreak: this.losingStreak,
    });
  }

  private shopData() {
    const goods = this.shopGoods.map((id) => {
      const pool = id === 0 ? undefined : this.shopPool(id);
      return create(SoldierGoodsSchema, {
        Id: id,
        Star: id === 0 ? 0 : 1,
        Price: pool ? pool.Cost : 0,
      });
    });
    while (goods.length < SoldierGame.SHOP_SIZE) {
      goods.push(create(SoldierGoodsSchema, { Id: 0, Star: 0, Price: 0 }));
    }
    return create(ShopCaseDataSchema, {
      Level: this.shopLevel,
      Exp: this.shopExp,
      Lock: this.shopLocked,
      Free: this.freeRefreshes,
      TempFree: this.tempFreeRefreshes,
      ReRollPrice: SoldierGame.SHOP_REFRESH_COST,
      PurchaseExpPrice: SoldierGame.SHOP_EXP_COST,
      RarityUp: [0, 0, 0, 0, 0],
      Goods: goods,
    });
  }

  private selectCardData() {
    return create(SelectCardDataSchema, {
      ReRoll: this.cardRerolls,
      Ids: [...this.cardChoices],
    });
  }

  private buildMainCaseProto(): SoldierCase {
    switch (this.phase) {
      case SoldierGame.PHASE_BOSS_ABILITY:
        return create(SoldierCaseSchema, { Id: this.mainCaseId, SelectBossAbilityCase: {} });
      case SoldierGame.PHASE_FIGHT:
        return create(SoldierCaseSchema, { Id: this.mainCaseId, FightCase: {} });
      case SoldierGame.PHASE_BATTLE:
        return create(SoldierCaseSchema, {
          Id: this.mainCaseId,
          BattleCase: { FloorId: this.currentFloorId },
        });
      case SoldierGame.PHASE_EVENT_DISPUTE:
        return create(SoldierCaseSchema, {
          Id: this.mainCaseId,
          EventSettlementOfDispute: create(EventSettlementOfDisputeCaseDataSchema, {
            Ids: [...this.eventChoices],
          }),
        });
      case SoldierGame.PHASE_EVENT_DISPUTE_BATTLE:
        return create(SoldierCaseSchema, {
          Id: this.mainCaseId,
          EventSettlementOfDisputeBattle: create(EventSettlementOfDisputeBattleCaseDataSchema, {
            BattleId: this.eventBattleId,
            FloorId: this.currentFloorId,
          }),
        });
      case SoldierGame.PHASE_STORY_PERSONALITY:
        return create(SoldierCaseSchema, {
          Id: this.mainCaseId,
          StoryEventOfPersonalityCase: {
            PersonalityStoryId: this.storyId,
            Index: this.storySelectedIndex,
            DicePoint: this.storyDicePoint,
            Options: this.buildStoryOptions(),
          },
        });
      case SoldierGame.PHASE_STORY_COSTLY:
        return create(SoldierCaseSchema, {
          Id: this.mainCaseId,
          StoryEventOfCostlyCase: {
            PersonalityStoryId: this.storyId,
            Options: this.buildStoryOptions(),
          },
        });
      case SoldierGame.PHASE_CHECK_STAGE:
        return create(SoldierCaseSchema, {
          Id: this.mainCaseId,
          CheckStageCase: { FloorId: this.currentFloorId },
        });
      case SoldierGame.PHASE_SELECT_CARD:
        return create(SoldierCaseSchema, {
          Id: this.mainCaseId,
          SelectCard: this.selectCardData(),
        });
      default:
        return create(SoldierCaseSchema, { Id: this.mainCaseId, FightCase: {} });
    }
  }

  private buildStoryOptions() {
    while (this.storyOptionIds.length > 3) this.storyOptionIds.pop();
    const options: SoldierStoryEventOption[] = [];
    for (const oid of this.storyOptionIds) {
      const optDef = this.gd.soldierStoryPersonalityOptionDataTable.get(oid);
      const optProto = create(SoldierStoryEventOptionSchema, {
        PersonalityOptionId: oid,
        Select: this.isOptionSelectable(optDef),
      });
      if (optDef) this.populateRewardShows(optProto, optDef);
      options.push(optProto);
    }
    return create(SoldierStoryEventOptionsSchema, { Options: options });
  }

  private isEquipmentUnlocked(): boolean {
    const season = this.gd.soldierSeasonDataTable.get(this.seasonId);
    return season !== undefined && season.EquipTechId > 0 && this.hasTechNode(season.EquipTechId);
  }

  private countEquipTid(tid: number): number {
    return this.equipList.filter((e) => e.tid === tid).length;
  }

  private findEquipByUid(uid: number): EquipEntry | null {
    return this.equipList.find((e) => e.uid === uid) ?? null;
  }

  private findEquipAtSlot(chessUid: number, slot: number): EquipEntry | null {
    return this.equipList.find((e) => e.chessUid === chessUid && e.slot === slot) ?? null;
  }

  private firstEmptyEquipSlot(chessUid: number): number {
    for (let slot = 1; slot <= 3; slot++) {
      if (!this.findEquipAtSlot(chessUid, slot)) return slot;
    }
    return 0;
  }

  private hasExclusiveEquipConflict(chessUid: number, equipTid: number, ignored: EquipEntry): boolean {
    const def = this.gd.soldierEquipmentDataTable.get(equipTid);
    if (!def || !def.IsWearExclusive) return false;
    return this.equipList.some((e) => e.chessUid === chessUid && e !== ignored && e.tid === equipTid);
  }

  private getOrRollStoryEquipTids(optionId: number, count: number, equipType: number): number[] {
    const key = String(optionId);
    const existing = this.storyPreviewEquips.get(key);
    if (existing && existing.length > 0) return existing;
    const picked = this.pickEquipmentTidsByType(equipType, count, false);
    this.storyPreviewEquips.set(key, picked);
    return picked;
  }

  private pickEquipmentTidsByType(equipType: number, count: number, distinct: boolean): number[] {
    const season = this.gd.soldierSeasonDataTable.get(this.seasonId);
    const groupId = season && season.EquipGroupId > 0 ? season.EquipGroupId : 1;
    const pool: number[] = [];
    for (const eqDef of this.gd.soldierEquipmentDataTable) {
      if (eqDef.GroupId === groupId && eqDef.EquipType === equipType) pool.push(eqDef.Id);
    }
    if (pool.length === 0 || count <= 0) return [];
    if (distinct) {
      shuffle(pool);
      return pool.slice(0, Math.min(count, pool.length));
    }
    const picked: number[] = [];
    for (let i = 0; i < count; i++) picked.push(randomElement(pool)!);
    return picked;
  }

  private grantRandomEquipmentByType(equipType: number, change: PlayerChangeInfo | null): EquipEntry | null {
    const tids = this.pickEquipmentTidsByType(equipType, 1, false);
    return tids.length === 0 ? null : this.grantEquipmentByTid(tids[0]!, change);
  }

  private grantEquipmentByTid(tid: number, change: PlayerChangeInfo | null): EquipEntry | null {
    const def = this.gd.soldierEquipmentDataTable.get(tid);
    if (!def) return null;
    if (def.HoldLimit > 0 && this.countEquipTid(tid) >= def.HoldLimit) return null;
    const eq: EquipEntry = { uid: this.nextEquipUid++, tid, chessUid: 0, slot: 0 };
    this.equipList.push(eq);
    this.unlockedEquipTids.add(tid);
    if (change) {
      this.addChessChange(change, [create(SoldierTransformSchema, { EquipObtain: [toEquipProto(eq)] })]);
    }
    return eq;
  }

  private grantSpecialItem(tid: number, qty: number, change: PlayerChangeInfo | null): boolean {
    const def = this.gd.soldierSpecialItemDataTable.get(tid);
    if (!def || qty <= 0) return false;
    const cur = this.getItemCount(tid);
    if (def.HoldLimit > 0 && cur >= def.HoldLimit) return false;
    const added = def.HoldLimit > 0 ? Math.min(qty, def.HoldLimit - cur) : qty;
    this.items.set(String(tid), cur + added);
    this.unlockedItemTids.add(tid);
    if (change) {
      change.add(SoldierItemSchema, create(SoldierItemSchema, { Tid: tid, Qty: added }));
    }
    return true;
  }

  private grantRandomGoldStrategyCard(change: PlayerChangeInfo): void {
    const season = this.gd.soldierSeasonDataTable.get(this.seasonId);
    const groupId = season ? season.StrategyGroupId : 101;
    const pool: SoldierStrategyCardDef[] = [];
    for (const card of this.gd.soldierStrategyCardDataTable) {
      if (
        card.GroupId === groupId &&
        card.Rarity === 3 &&
        !this.strategyCards.includes(card.Id) &&
        (card.GradeLevelCond === 0 || this.gradeChallengeId >= card.GradeLevelCond)
      ) {
        pool.push(card);
      }
    }
    if (pool.length === 0) return;
    const cardDef = randomElement(pool)!;
    this.strategyCards.push(cardDef.Id);
    this.addBuffToChange(change, SoldierBuffType.CardBuff, cardDef.Id, cardDef.CardEffectId);
    this.applyStrategyCardImmediate(cardDef, change, null);
  }
}

function selectStorySubgroups(available: readonly number[], maxOptions: number): number[] {
  if (available.length <= maxOptions) return [...available];
  const chosen = new Set<number>();
  const extra: number[] = [];
  for (const sg of available) {
    if (sg === 0 && chosen.size === 0) chosen.add(sg);
    else extra.push(sg);
  }
  shuffle(extra);
  for (const sg of extra) {
    if (chosen.size >= maxOptions) break;
    chosen.add(sg);
  }
  return [...chosen].sort((a, b) => a - b);
}

export function toEquipProto(entry: EquipEntry): SoldierEquip {
  return create(SoldierEquipSchema, {
    UID: entry.uid,
    Tid: entry.tid,
    ChessUID: entry.chessUid,
    Slot: entry.slot,
  });
}

export function toChessProto(entry: ChessEntry): SoldierChess {
  return create(SoldierChessSchema, {
    UID: entry.uid,
    Tid: entry.tid,
    Star: entry.star,
    Slot: entry.slot,
  });
}
