import { create, type DescMessage, type MessageShape } from '@bufbuild/protobuf';
import {
  QuestCondition,
  QuestType,
  computeQuestKey,
  type GameData,
  type GameDoc,
  type StarTowerBookEventRewardDef,
  type TourGuideQuestGroupDef,
  type WorldClassDef,
} from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import {
  GuideMissionChapterSchema,
  GuideMissionInfoSchema,
  type GuideMissionChapter,
  type GuideMissionInfo,
} from '@nebula/proto/gen/GuideMissionInfoOuterClass_pb';
import { AssistInfoSchema, type PlayerInfo } from '@nebula/proto/gen/PlayerData_pb';
import { ItemTplSchema, QuestSchema, QuestStateSchema, QuestsSchema } from '@nebula/proto/gen/Public_pb';
import {
  AssistGroupRewardRespSchema,
  type AssistGroupRewardResp,
} from '@nebula/proto/gen/QuestAssistGroupRewardReceive_pb';
import {
  TourGuideQuestRewardRespSchema,
  type TourGuideQuestRewardResp,
} from '@nebula/proto/gen/QuestTourGuideRewardReceive_pb';
import {
  TourGuideQuestGroupRewardRespSchema,
  type TourGuideQuestGroupRewardResp,
} from '@nebula/proto/gen/QuestTowerGuideGroupRewardReceive_pb';
import { Bitset, GOLD_ITEM_ID, ItemParamMap, STELLANITE_DUST_ITEM_ID, WeightedList } from '@nebula/shared';
import { PlayerChangeInfo } from '../player/player-change-info';
import { GameQuest } from './game-quest';
import { StarTowerQuestHelper } from './star-tower-quest-helper';

const DAILY_SHOP_GIFTS = new WeightedList<{ readonly id: number; readonly count: number }>();
DAILY_SHOP_GIFTS.add(1000, { id: GOLD_ITEM_ID, count: 8888 });
DAILY_SHOP_GIFTS.add(250, { id: GOLD_ITEM_ID, count: 18888 });
DAILY_SHOP_GIFTS.add(100, { id: GOLD_ITEM_ID, count: 28888 });
DAILY_SHOP_GIFTS.add(250, { id: 33001, count: 10 });
DAILY_SHOP_GIFTS.add(10, { id: STELLANITE_DUST_ITEM_ID, count: 50 });

const DAILY_MALL_GIFTS = new WeightedList<ItemParamMap>();
DAILY_MALL_GIFTS.add(
  100,
  new ItemParamMap([
    [GOLD_ITEM_ID, 25_000],
    [82007, 5],
  ])
);

export interface QuestManagerHost {
  readonly uid: number;
  readonly gameData: GameData;
  readonly dailyResetHour: number;
  hasSession(): boolean;
  queueWrite(fn: () => Promise<void>): void;
  replaceOne(collection: string, id: number, doc: GameDoc): Promise<void>;
  updateFields(collection: string, id: number, fields: GameDoc): Promise<void>;
  addNextPackage<Desc extends DescMessage>(msgId: number, schema: Desc, message: MessageShape<Desc>): void;
  addItem(itemId: number, count: number, changes?: PlayerChangeInfo): PlayerChangeInfo;
  addItems(items: ItemParamMap, changes?: PlayerChangeInfo): PlayerChangeInfo;
  trigger(condition: number, progress: number, param1?: number, param2?: number): void;
  getTowerNpcLevel(npcId: number): number | undefined;
  hasGrowthNode?(nodeId: number): boolean;
  hasCompletedStory?(storyId: number): boolean;
}

function toIntSet(raw: unknown): Set<number> {
  const out = new Set<number>();
  if (Array.isArray(raw)) {
    for (const v of raw) if (typeof v === 'number') out.add(v);
  }
  return out;
}

function toIntMap(raw: unknown): Map<number, number> {
  const map = new Map<number, number>();
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as GameDoc)) {
      const id = Number(k);
      if (Number.isInteger(id) && typeof v === 'number') map.set(id, v);
    }
  }
  return map;
}

function toBitset(raw: unknown): Bitset {
  if (!Array.isArray(raw)) return new Bitset();
  return new Bitset(raw.map((v) => (typeof v === 'bigint' ? v : typeof v === 'number' ? BigInt(v) : 0n)));
}

/** Ported from emu.nebula.game.quest.QuestManager. */
export class QuestManager {
  readonly claimedActiveIds = new Set<number>();
  readonly claimedWeeklyIds = new Set<number>();
  readonly list = new Map<bigint, GameQuest>();
  levelRewards = new Bitset();
  dailyShopReward = false;
  dailyMallReward = false;
  tourGuideQuestGroup = 0;
  readonly assistQuestGroups = new Map<number, number>();

  constructor(private readonly host: QuestManagerHost) {}

  getQuest(type: number, questId: number): GameQuest | undefined {
    return this.list.get(computeQuestKey(type, questId));
  }

  getQuests(): IterableIterator<GameQuest> {
    return this.list.values();
  }

  hasDailyShopReward(): boolean {
    return !this.dailyShopReward;
  }

  hasDailyMallReward(): boolean {
    return !this.dailyMallReward;
  }

  addQuest(quest: GameQuest): GameQuest {
    this.list.set(quest.getKey(), quest);

    if (quest.type === QuestType.Tower) {
      const data = this.host.gameData.starTowerQuestDataTable.get(quest.id);
      const cond = data?.completeCond ?? 0;
      if (
        data &&
        (cond === QuestCondition.TowerGrowthSpecificNote ||
          cond === QuestCondition.TowerGrowthWithSpecificNote)
      ) {
        let progress = 0;
        if (data.param1 !== 0 && this.host.hasGrowthNode?.(data.param1)) progress++;
        if (data.param2 !== 0 && this.host.hasGrowthNode?.(data.param2)) progress++;
        if (progress > 0) quest.setProgress(progress);
      } else if (cond === QuestCondition.TowerBookWithSpecificEvent) {
        this.syncStarTowerBookEventCountQuest(quest);
      }
    }

    return quest;
  }

  initAllNewPlayer(): void {
    this.initStarTowerQuests();
    this.initStarTowerBookEventQuests();
    this.initGuideMissionQuests();
    this.initTourGuideQuests();
    this.initAssistQuests();
    this.initVampireQuests();
    this.resetDailyQuests(true);
  }

  saveLevelRewards(): void {
    this.host.queueWrite(() =>
      this.host.updateFields('quests', this.host.uid, { levelRewards: this.levelRewards })
    );
  }

  resetDailyQuests(resetWeekly: boolean): void {
    for (const data of this.host.gameData.dailyQuestDataTable) {
      let quest = this.list.get(data.getQuestKey());
      if (!quest) quest = this.addQuest(new GameQuest(data));
      quest.resetProgress();
      this.syncQuest(quest);
    }

    if (resetWeekly) {
      for (const data of this.host.gameData.weeklyQuestDataTable) {
        let quest = this.list.get(data.getQuestKey());
        if (!quest) quest = this.addQuest(new GameQuest(data));
        quest.resetProgress();
        this.syncQuest(quest);
      }
      this.claimedWeeklyIds.clear();
    }

    this.claimedActiveIds.clear();
    this.dailyShopReward = false;
    this.dailyMallReward = false;
    this.save();
  }

  trigger(condition: number, progress: number, param1 = 0, param2 = 0): void {
    let guideMissionClaimable = false;

    for (const quest of this.list.values()) {
      if (quest.isComplete()) continue;

      if (quest.type === QuestType.Tower) {
        const data = this.host.gameData.starTowerQuestDataTable.get(quest.id);
        if (!data || data.completeCond !== condition) continue;
        if (!StarTowerQuestHelper.matches(data, param1, param2)) continue;
        if (!quest.addProgress(progress)) continue;
      } else if (
        quest.type === QuestType.GuideMission &&
        quest.cond === 71 &&
        condition === QuestCondition.LoginTotal
      ) {
        if (!quest.addProgress(progress)) continue;
      } else {
        if (!quest.trigger(condition, progress, param1, param2)) continue;
      }

      this.syncQuest(quest);
      if (quest.type === QuestType.GuideMission && quest.canClaim()) {
        guideMissionClaimable = true;
      }
      this.saveQuest(quest);
    }

    if (guideMissionClaimable) {
      this.syncGuideMissionState(true);
    }
  }

  syncQuest(quest: GameQuest): void {
    if (!this.host.hasSession()) return;
    this.host.addNextPackage(
      NetMsgId.quest_change_notify,
      QuestSchema,
      quest.toProto(this.host.dailyResetHour)
    );
  }

  // Star Tower quests

  initStarTowerQuests(): boolean {
    let changed = false;
    for (const data of this.host.gameData.starTowerQuestDataTable) {
      if (!StarTowerQuestHelper.isUnlocked((t, id) => this.getQuest(t, id), data.PreTowerQuestIds)) {
        continue;
      }
      let quest = this.list.get(data.getQuestKey());
      if (!quest) {
        quest = this.addQuest(new GameQuest(data));
        changed = true;
      } else if (quest.refreshData(data)) {
        changed = true;
      }
      if (this.syncStarTowerBookEventCountQuest(quest)) changed = true;
    }
    return changed;
  }

  unlockStarTowerQuests(): void {
    let changed = false;
    for (const data of this.host.gameData.starTowerQuestDataTable) {
      if (this.list.has(data.getQuestKey())) continue;
      if (!StarTowerQuestHelper.isUnlocked((t, id) => this.getQuest(t, id), data.PreTowerQuestIds)) {
        continue;
      }
      const quest = this.addQuest(new GameQuest(data));
      this.syncQuest(quest);
      changed = true;
    }
    if (changed) this.save();
  }

  getClaimedStarTowerBookEventCount(): number {
    let count = 0;
    for (const quest of this.list.values()) {
      if (quest.type === QuestType.TowerEvent && quest.claimed) count++;
    }
    return count;
  }

  private syncStarTowerBookEventCountQuest(quest: GameQuest): boolean {
    if (quest.cond !== QuestCondition.TowerBookWithSpecificEvent) return false;
    const progress = Math.min(this.getClaimedStarTowerBookEventCount(), quest.maxProgress);
    if (progress <= quest.curProgress) return false;
    return quest.setProgress(progress);
  }

  initStarTowerBookEventQuests(): boolean {
    let changed = false;
    for (const data of this.host.gameData.starTowerBookEventRewardDataTable) {
      let quest = this.list.get(data.getQuestKey());
      if (!quest) {
        quest = this.addQuest(new GameQuest(data));
        changed = true;
      } else if (quest.refreshData(data)) {
        changed = true;
      }
      if (this.syncStarTowerBookEventQuest(quest, data)) changed = true;
    }
    return changed;
  }

  private syncStarTowerBookEventQuest(quest: GameQuest, data: StarTowerBookEventRewardDef): boolean {
    if (data.CompleteCond !== QuestCondition.NpcAffinityWithSpecificLevel) return false;
    const level = this.host.getTowerNpcLevel(quest.param);
    if (level === undefined) return false;
    const progress = Math.min(level, quest.maxProgress);
    if (progress <= quest.curProgress) return false;
    return quest.setProgress(progress);
  }

  receiveStarTowerBookEventReward(questId: number): PlayerChangeInfo | null {
    const claimList: GameQuest[] = [];
    if (questId > 0) {
      const q = this.getQuest(QuestType.TowerEvent, questId);
      if (q && q.canClaim()) claimList.push(q);
    } else {
      for (const q of this.list.values()) {
        if (q.type === QuestType.TowerEvent && q.canClaim()) claimList.push(q);
      }
    }
    if (claimList.length === 0) return null;

    const change = new PlayerChangeInfo();
    const received: number[] = [];
    for (const q of claimList) {
      const data = this.host.gameData.starTowerBookEventRewardDataTable.get(q.id);
      if (data) this.host.addItem(data.ItemId, data.ItemQty, change);
      q.claimed = true;
      received.push(q.id);
      this.saveQuest(q);
    }
    this.trigger(QuestCondition.TowerBookWithSpecificEvent, claimList.length, 0, 0);
    change.setExtraData(received);
    return change.setSuccess(true);
  }

  receiveStarTowerQuestReward(questId: number): PlayerChangeInfo | null {
    const claimList: GameQuest[] = [];
    if (questId > 0) {
      const q = this.getQuest(QuestType.Tower, questId);
      if (q && q.canClaim()) claimList.push(q);
    } else {
      for (const q of this.list.values()) {
        if (q.type === QuestType.Tower && q.canClaim()) claimList.push(q);
      }
    }
    if (claimList.length === 0) return null;

    const change = new PlayerChangeInfo();
    for (const q of claimList) {
      const data = this.host.gameData.starTowerQuestDataTable.get(q.id);
      if (data) this.host.addItems(data.rewards, change);
      q.claimed = true;
      this.saveQuest(q);
    }
    this.unlockStarTowerQuests();
    return change.setSuccess(true);
  }

  // Daily quests

  getDailyActivity(): number {
    let activity = 0;
    for (const q of this.list.values()) {
      if (q.type !== QuestType.Daily || !q.claimed) continue;
      const data = this.host.gameData.dailyQuestDataTable.get(q.id);
      if (data) activity += data.Active;
    }
    return activity;
  }

  receiveDailyQuestReward(questId: number): PlayerChangeInfo | null {
    const claimList: GameQuest[] = [];
    if (questId > 0) {
      const q = this.getQuest(QuestType.Daily, questId);
      if (q && !q.claimed) claimList.push(q);
    } else {
      for (const q of this.list.values()) {
        if (q.type === QuestType.Daily && q.canClaim()) claimList.push(q);
      }
    }
    if (claimList.length === 0) return null;

    const change = new PlayerChangeInfo();
    for (const q of claimList) {
      const data = this.host.gameData.dailyQuestDataTable.get(q.id);
      if (data) this.host.addItem(data.ItemTid, data.ItemQty, change);
      q.claimed = true;
      this.saveQuest(q);
    }
    this.host.trigger(QuestCondition.QuestWithSpecificType, claimList.length, QuestType.Daily, 0);
    return change.setSuccess(true);
  }

  claimDailyActiveRewards(): PlayerChangeInfo | null {
    const claimList: number[] = [];
    const rewards = new ItemParamMap();
    const activity = this.getDailyActivity();

    for (const data of this.host.gameData.dailyQuestActiveDataTable) {
      if (this.claimedActiveIds.has(data.Id)) continue;
      if (activity >= data.Active) {
        rewards.add(data.rewards);
        claimList.push(data.Id);
      }
    }
    if (claimList.length === 0) return null;

    const change = this.host.addItems(rewards);
    change.setExtraData(claimList);
    for (const id of claimList) this.claimedActiveIds.add(id);
    this.host.queueWrite(() =>
      this.host.updateFields('quests', this.host.uid, { claimedActiveIds: this.claimedActiveIds })
    );
    return change.setSuccess(true);
  }

  // Weekly quests

  getWeeklyActivity(): number {
    let activity = 0;
    for (const q of this.list.values()) {
      if (q.type !== QuestType.Weekly || !q.claimed) continue;
      const data = this.host.gameData.weeklyQuestDataTable.get(q.id);
      if (data) activity += data.Active;
    }
    return activity;
  }

  receiveWeeklyQuestReward(questId: number): PlayerChangeInfo | null {
    const claimList: GameQuest[] = [];
    if (questId > 0) {
      const q = this.getQuest(QuestType.Weekly, questId);
      if (q && !q.claimed) claimList.push(q);
    } else {
      for (const q of this.list.values()) {
        if (q.type === QuestType.Weekly && q.canClaim()) claimList.push(q);
      }
    }
    if (claimList.length === 0) return null;

    const change = new PlayerChangeInfo();
    for (const q of claimList) {
      const data = this.host.gameData.weeklyQuestDataTable.get(q.id);
      if (data) this.host.addItem(data.ItemTid, data.ItemQty, change);
      q.claimed = true;
      this.saveQuest(q);
    }
    this.host.trigger(QuestCondition.QuestWithSpecificType, claimList.length, QuestType.Weekly, 0);
    return change.setSuccess(true);
  }

  claimWeeklyActiveRewards(): PlayerChangeInfo | null {
    const claimList: number[] = [];
    const rewards = new ItemParamMap();
    const activity = this.getWeeklyActivity();

    for (const data of this.host.gameData.weeklyQuestActiveDataTable) {
      if (this.claimedWeeklyIds.has(data.Id)) continue;
      if (activity >= data.Active) {
        rewards.add(data.rewards);
        claimList.push(data.Id);
      }
    }
    if (claimList.length === 0) return null;

    const change = this.host.addItems(rewards);
    change.setExtraData(claimList);
    for (const id of claimList) this.claimedWeeklyIds.add(id);
    this.host.queueWrite(() =>
      this.host.updateFields('quests', this.host.uid, { claimedWeeklyIds: this.claimedWeeklyIds })
    );
    return change.setSuccess(true);
  }

  // World level rewards

  receiveWorldClassReward(id: number): PlayerChangeInfo | null {
    const claimList: WorldClassDef[] = [];
    if (id > 0) {
      if (this.levelRewards.isSet(id)) {
        const data = this.host.gameData.worldClassDataTable.get(id);
        if (data) claimList.push(data);
      }
    } else {
      for (const data of this.host.gameData.worldClassDataTable) {
        if (this.levelRewards.isSet(data.Id)) claimList.push(data);
      }
    }
    if (claimList.length === 0) return null;

    const rewards = new ItemParamMap();
    for (const data of claimList) {
      rewards.add(data.rewards);
      this.levelRewards.unsetBit(data.Id);
    }

    const change = this.host.addItems(rewards);
    this.saveLevelRewards();
    return change.setSuccess(true);
  }

  // Daily shop / mall free gifts

  claimDailyShopGift(): PlayerChangeInfo | null {
    if (!this.hasDailyShopReward()) return null;
    const reward = DAILY_SHOP_GIFTS.next()!;
    const change = this.host.addItem(reward.id, reward.count);
    this.dailyShopReward = true;
    this.host.queueWrite(() =>
      this.host.updateFields('quests', this.host.uid, { dailyShopReward: this.dailyShopReward })
    );
    this.host.trigger(QuestCondition.DailyShopReceiveShopTotal, 1, 0, 0);
    return change.setSuccess(true);
  }

  claimDailyMallGift(): PlayerChangeInfo | null {
    if (!this.hasDailyMallReward()) return null;
    const rewards = DAILY_MALL_GIFTS.next()!;
    const change = this.host.addItems(rewards);
    this.dailyMallReward = true;
    this.host.queueWrite(() =>
      this.host.updateFields('quests', this.host.uid, { dailyMallReward: this.dailyMallReward })
    );
    this.host.trigger(QuestCondition.DailyShopReceiveShopTotal, 1, 0, 0);
    return change.setSuccess(true);
  }

  // Guide Missions

  initGuideMissionQuests(): boolean {
    let changed = false;
    for (const data of this.host.gameData.guideMissionQuestDataTable) {
      let quest = this.list.get(data.getQuestKey());
      if (!quest) {
        quest = this.addQuest(new GameQuest(data));
        changed = true;
      } else if (quest.refreshData(data)) {
        changed = true;
      }
      if (
        !quest.isComplete() &&
        quest.cond === QuestCondition.StoryClear &&
        this.host.hasCompletedStory?.(quest.param)
      ) {
        if (quest.setProgress(quest.maxProgress)) changed = true;
      }
    }
    return changed;
  }

  private hasClaimableGuideMission(): boolean {
    for (const data of this.host.gameData.guideMissionQuestDataTable) {
      const quest = this.list.get(data.getQuestKey());
      if (quest && quest.canClaim()) return true;
    }
    return false;
  }

  private syncGuideMissionState(hasNew: boolean): void {
    if (!this.host.hasSession()) return;
    this.host.addNextPackage(
      NetMsgId.guide_mission_state_notify,
      QuestStateSchema,
      create(QuestStateSchema, { Type: QuestType.GuideMission, New: hasNew })
    );
  }

  getGuideMissionInfoProto(): GuideMissionInfo {
    if (this.initGuideMissionQuests()) this.save();

    const chapters = [...this.host.gameData.guideMissionChapterDataTable].sort((a, b) => a.Id - b.Id);
    const chapterProtos = new Map<number, GuideMissionChapter>();
    const chapterCounts = new Map<number, number>();
    const chapterClaimed = new Map<number, number>();

    for (const chapter of chapters) {
      chapterProtos.set(
        chapter.Id,
        create(GuideMissionChapterSchema, {
          Id: chapter.Id,
          UnlockTime: BigInt(chapter.unlockTimestamp),
          Quests: create(QuestsSchema, { List: [] }),
        })
      );
    }

    for (const data of this.host.gameData.guideMissionQuestDataTable) {
      const group = this.host.gameData.guideMissionQuestGroupDataTable.get(data.GroupId);
      if (!group) continue;
      const chapterProto = chapterProtos.get(group.ChapterId);
      const quest = this.list.get(data.getQuestKey());
      if (!chapterProto || !quest) continue;

      chapterProto.Quests!.List.push(quest.toProto(this.host.dailyResetHour));
      chapterCounts.set(group.ChapterId, (chapterCounts.get(group.ChapterId) ?? 0) + 1);
      if (quest.claimed) {
        chapterClaimed.set(group.ChapterId, (chapterClaimed.get(group.ChapterId) ?? 0) + 1);
      }
    }

    const out: GuideMissionChapter[] = [];
    for (const chapter of chapters) {
      const count = chapterCounts.get(chapter.Id) ?? 0;
      const claimed = chapterClaimed.get(chapter.Id) ?? 0;
      const proto = chapterProtos.get(chapter.Id)!;
      proto.Done = count > 0 && claimed === count;
      out.push(proto);
    }

    return create(GuideMissionInfoSchema, { Chapters: out });
  }

  claimGuideMissionReward(questId: number, group: boolean): PlayerChangeInfo | null {
    const targetDef = this.host.gameData.guideMissionQuestDataTable.get(questId);
    if (!targetDef) return null;

    const rewards = new ItemParamMap();
    if (group) {
      let claimed = false;
      for (const def of this.host.gameData.guideMissionQuestDataTable) {
        if (def.GroupId !== targetDef.GroupId) continue;
        const quest = this.list.get(def.getQuestKey());
        if (!quest || !quest.canClaim()) continue;
        quest.claimed = true;
        rewards.add(def.rewards);
        this.syncQuest(quest);
        claimed = true;
      }
      if (!claimed) return null;
      this.save();
    } else {
      const quest = this.list.get(targetDef.getQuestKey());
      if (!quest || !quest.canClaim()) return null;
      quest.claimed = true;
      rewards.add(targetDef.rewards);
      this.syncQuest(quest);
      this.saveQuest(quest);
    }

    this.syncGuideMissionState(this.hasClaimableGuideMission());
    return this.host.addItems(rewards);
  }

  // Tour Guide & Assist Quests

  initTourGuideQuests(): boolean {
    let changed = false;
    for (const data of this.host.gameData.tourGuideQuestDataTable) {
      let quest = this.list.get(data.getQuestKey());
      if (!quest) {
        quest = this.addQuest(new GameQuest(data));
        // shortcut: TourGuideQuest.json lacks CompleteCond; wire triggers when custom param defs are added
        quest.setProgress(1);
        changed = true;
      }
    }
    return changed;
  }

  initAssistQuests(): boolean {
    let changed = false;
    for (const data of this.host.gameData.assistQuestDataTable) {
      let quest = this.list.get(data.getQuestKey());
      if (!quest) {
        quest = this.addQuest(new GameQuest(data));
        // shortcut: AssistQuest.json lacks CompleteCond; wire triggers when custom param defs are added
        quest.setProgress(1);
        changed = true;
      }
    }
    return changed;
  }

  private findTourGuideGroupByOrder(order: number): TourGuideQuestGroupDef | undefined {
    for (const group of this.host.gameData.tourGuideQuestGroupDataTable) {
      if (group.Order === order) return group;
    }
    return undefined;
  }

  claimTourGuideQuestReward(questId: number): TourGuideQuestRewardResp | null {
    const curGroup = this.findTourGuideGroupByOrder(this.tourGuideQuestGroup + 1);
    if (!curGroup) return null;

    const rewards = new ItemParamMap();
    let claimedAny = false;

    if (questId === 0) {
      for (const def of this.host.gameData.tourGuideQuestDataTable) {
        if (def.Order !== curGroup.Id) continue;
        const quest = this.list.get(def.getQuestKey());
        if (quest && quest.canClaim()) {
          quest.claimed = true;
          this.saveQuest(quest);
          rewards.add(def.rewards);
          claimedAny = true;
        }
      }
    } else {
      const def = this.host.gameData.tourGuideQuestDataTable.get(questId);
      if (!def || def.Order !== curGroup.Id) return null;
      const quest = this.list.get(def.getQuestKey());
      if (!quest || !quest.canClaim()) return null;
      quest.claimed = true;
      this.saveQuest(quest);
      rewards.add(def.rewards);
      claimedAny = true;
    }

    if (!claimedAny) return null;
    const change = this.host.addItems(rewards);
    return create(TourGuideQuestRewardRespSchema, {
      Change: change.toProto(),
      Rewards: [...rewards.entries()].map(([Tid, Qty]) => create(ItemTplSchema, { Tid, Qty })),
    });
  }

  claimTourGuideGroupReward(): TourGuideQuestGroupRewardResp | null {
    const curGroup = this.findTourGuideGroupByOrder(this.tourGuideQuestGroup + 1);
    if (!curGroup) return null;

    for (const def of this.host.gameData.tourGuideQuestDataTable) {
      if (def.Order !== curGroup.Id) continue;
      const quest = this.list.get(def.getQuestKey());
      if (!quest || !quest.claimed) return null;
    }

    this.tourGuideQuestGroup++;
    this.host.queueWrite(() =>
      this.host.updateFields('quests', this.host.uid, { tourGuideQuestGroup: this.tourGuideQuestGroup })
    );
    const change = this.host.addItems(curGroup.rewards);
    return create(TourGuideQuestGroupRewardRespSchema, {
      Change: change.toProto(),
      Rewards: [...curGroup.rewards.entries()].map(([Tid, Qty]) => create(ItemTplSchema, { Tid, Qty })),
    });
  }

  claimAssistQuestReward(groupId: number, questId: number): PlayerChangeInfo | null {
    const rewards = new ItemParamMap();
    let claimedAny = false;

    if (questId === 0 && groupId !== 0) {
      for (const def of this.host.gameData.assistQuestDataTable) {
        if (def.QuestGroup !== groupId) continue;
        const quest = this.list.get(def.getQuestKey());
        if (quest && quest.canClaim()) {
          quest.claimed = true;
          this.saveQuest(quest);
          rewards.add(def.rewards);
          claimedAny = true;
        }
      }
    } else if (questId !== 0) {
      const def = this.host.gameData.assistQuestDataTable.get(questId);
      if (!def) return null;
      const quest = this.list.get(def.getQuestKey());
      if (!quest || !quest.canClaim()) return null;
      quest.claimed = true;
      this.saveQuest(quest);
      rewards.add(def.rewards);
      claimedAny = true;
    }

    if (!claimedAny) return null;
    return this.host.addItems(rewards);
  }

  claimAssistGroupReward(groupId: number): AssistGroupRewardResp | null {
    const def = this.host.gameData.assistQuestGroupDataTable.get(groupId);
    if (!def) return null;

    const lastClaimed = this.assistQuestGroups.get(def.AttributeId) ?? 0;
    if (lastClaimed >= groupId) return null;
    if (def.PreGroup > 0 && lastClaimed !== def.PreGroup) return null;

    for (const q of this.host.gameData.assistQuestDataTable) {
      if (q.QuestGroup !== groupId) continue;
      const quest = this.list.get(q.getQuestKey());
      if (!quest || !quest.claimed) return null;
    }

    this.assistQuestGroups.set(def.AttributeId, groupId);
    this.host.queueWrite(() =>
      this.host.updateFields('quests', this.host.uid, {
        [`assistQuestGroups.${def.AttributeId}`]: groupId,
      })
    );
    // shortcut: ShowBuildId StarTowerBuildInfo grant on groups 1005/2005 omitted; client handles null BuildInfo
    const change = this.host.addItems(def.rewards);
    return create(AssistGroupRewardRespSchema, { Change: change.toProto() });
  }

  // Vampire quests

  initVampireQuests(): boolean {
    let changed = false;
    for (const data of this.host.gameData.vampireSurvivorQuestDataTable) {
      if (!this.list.has(data.getQuestKey())) {
        this.addQuest(new GameQuest(data));
        changed = true;
      }
    }
    return changed;
  }

  updateVampireQuests(levelId: number, isWin: boolean, score: number, isSeason: boolean): void {
    let changed = false;
    for (const quest of this.list.values()) {
      if (quest.type !== QuestType.VampireSurvivorNormal && quest.type !== QuestType.VampireSurvivorSeason) {
        continue;
      }
      let updated = false;
      switch (quest.cond) {
        case 77:
          updated = isWin && quest.param === levelId && quest.setProgress(1);
          break;
        case 76:
          updated = quest.param === levelId && score > quest.curProgress && quest.setProgress(score);
          break;
        case 75:
          updated = isSeason && score > 0 && quest.addProgress(score);
          break;
      }
      if (updated) {
        this.syncQuest(quest);
        changed = true;
      }
    }
    if (changed) this.save();
  }

  claimVampireQuests(wireQuestType: number, questIds: readonly number[]): PlayerChangeInfo | null {
    const questType =
      wireQuestType === 1
        ? QuestType.VampireSurvivorNormal
        : wireQuestType === 2
          ? QuestType.VampireSurvivorSeason
          : -1;
    if (questType === -1 || questIds.length === 0) return null;

    const rewards = new ItemParamMap();
    let claimedAny = false;
    for (const questId of questIds) {
      const quest = this.getQuest(questType, questId);
      const def = this.host.gameData.vampireSurvivorQuestDataTable.get(questId);
      if (quest && def && quest.canClaim()) {
        quest.claimed = true;
        def.addRewards(rewards);
        claimedAny = true;
      }
    }
    if (!claimedAny) return null;
    this.save();
    return this.host.addItems(rewards).setSuccess(true);
  }

  // Persistence

  saveQuest(quest: GameQuest): void {
    this.host.queueWrite(() =>
      this.host.updateFields('quests', this.host.uid, {
        [`list.${quest.getKey().toString()}`]: quest.toDocument(),
      })
    );
  }

  loadFromDocument(doc: GameDoc | null, fallbackLevelRewards?: Bitset): void {
    this.claimedActiveIds.clear();
    this.claimedWeeklyIds.clear();
    this.list.clear();
    this.assistQuestGroups.clear();

    if (!doc) {
      if (fallbackLevelRewards) this.levelRewards = fallbackLevelRewards;
      this.initAllNewPlayer();
      return;
    }

    for (const id of toIntSet(doc.claimedActiveIds)) this.claimedActiveIds.add(id);
    for (const id of toIntSet(doc.claimedWeeklyIds)) this.claimedWeeklyIds.add(id);
    this.levelRewards = doc.levelRewards
      ? toBitset(doc.levelRewards)
      : (fallbackLevelRewards ?? new Bitset());
    this.dailyShopReward = doc.dailyShopReward === true;
    this.dailyMallReward = doc.dailyMallReward === true;
    this.tourGuideQuestGroup = typeof doc.tourGuideQuestGroup === 'number' ? doc.tourGuideQuestGroup : 0;
    for (const [k, v] of toIntMap(doc.assistQuestGroups).entries()) {
      this.assistQuestGroups.set(k, v);
    }

    let shouldSave = false;
    if (!doc.list || typeof doc.list !== 'object' || Array.isArray(doc.list)) {
      this.initAllNewPlayer();
    } else {
      for (const value of Object.values(doc.list as GameDoc)) {
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          const q = GameQuest.fromDocument(value as GameDoc);
          this.list.set(q.getKey(), q);
        }
      }
      if (this.initStarTowerQuests()) shouldSave = true;
      if (this.initStarTowerBookEventQuests()) shouldSave = true;
      if (this.initGuideMissionQuests()) shouldSave = true;
      if (this.initTourGuideQuests()) shouldSave = true;
      if (this.initAssistQuests()) shouldSave = true;
      if (this.initVampireQuests()) shouldSave = true;
      if (shouldSave) this.save();
    }
  }

  toDocument(): GameDoc {
    const listObj: GameDoc = {};
    for (const [key, q] of this.list.entries()) {
      listObj[key.toString()] = q.toDocument();
    }
    const assistObj: GameDoc = {};
    for (const [k, v] of this.assistQuestGroups.entries()) {
      assistObj[String(k)] = v;
    }
    return {
      _id: this.host.uid,
      claimedActiveIds: this.claimedActiveIds,
      claimedWeeklyIds: this.claimedWeeklyIds,
      list: listObj,
      levelRewards: this.levelRewards,
      dailyShopReward: this.dailyShopReward,
      dailyMallReward: this.dailyMallReward,
      tourGuideQuestGroup: this.tourGuideQuestGroup,
      assistQuestGroups: assistObj,
    };
  }

  save(): void {
    this.host.queueWrite(() => this.host.replaceOne('quests', this.host.uid, this.toDocument()));
  }

  encodePlayerInfo(proto: PlayerInfo): void {
    if (!proto.Quests) {
      proto.Quests = create(QuestsSchema, { List: [] });
    }
    for (const quest of this.list.values()) {
      proto.Quests.List.push(quest.toProto(this.host.dailyResetHour));
    }
    for (const id of this.claimedActiveIds) {
      proto.DailyActiveIds.push(id);
    }
    for (const id of this.claimedWeeklyIds) {
      proto.WeeklyActiveIds.push(id);
    }
    if (proto.State?.WorldClassReward) {
      proto.State.WorldClassReward.Flag = this.levelRewards.toBigEndianByteArray();
    }
    proto.TourGuideQuestGroup = this.tourGuideQuestGroup;
    for (const [Attribute, Group] of this.assistQuestGroups.entries()) {
      proto.Assists.push(create(AssistInfoSchema, { Attribute, Group }));
    }
  }
}
