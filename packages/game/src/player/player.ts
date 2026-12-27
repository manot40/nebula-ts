import { create, type DescMessage, type MessageShape } from '@bufbuild/protobuf';
import {
  QuestCondition,
  QuestType,
  type DictionaryEntryDef,
  type GameData,
  type GameDoc,
  type GameStore,
  type MallMonthlyCardDef,
  type MallPackageDef,
  type MallShopDef,
  type ResidentGoodsDef,
} from '@nebula/model';
import { NetMsgId, createQueuedPacketFromMessage, type NetMsgPacket } from '@nebula/proto';
import { MonthlyCardRewardsSchema, SigninRewardUpdateSchema } from '@nebula/proto/gen/Notify_pb';
import {
  DictionaryEntrySchema,
  DictionaryTabSchema,
  EnergyInfoSchema,
  PlayerInfoSchema,
  WorldClassInfoSchema,
  type PlayerInfo,
} from '@nebula/proto/gen/PlayerData_pb';
import {
  ChangeInfoSchema,
  AccInfoSchema,
  ActivityHonorSchema,
  CharShowSchema,
  EnergySchema,
  FriendSchema,
  HonorInfoSchema,
  ItemSchema,
  MallPackageStateSchema,
  NewbieInfoSchema,
  QuestStateSchema,
  ResSchema,
  StateInfoSchema,
  TitleSchema,
  TowerFormationSchema,
  WorldClassRewardStateSchema,
  WorldClassSchema,
  type Energy,
  type Friend,
  type HonorInfo,
} from '@nebula/proto/gen/Public_pb';
import {
  Bitset,
  ENERGY_BATTERY_MAX,
  ENERGY_BATTERY_REGEN_TIME,
  ENERGY_OBTAIN_LIMIT,
  ENERGY_REGEN_TIME,
  INTRO_GUIDE_ID,
  ItemParamMap,
  JOINT_DRILL_TICKET_ID,
  MAX_ENERGY,
  MAX_SHOWCASE_IDS,
  MAX_MUSIC_LIST_SIZE,
  ResetCycle,
  String2IntMap,
  TRACE_HUNT_PERMIT_ITEM_ID,
  TRACE_HUNT_REQUEST_ITEM_ID,
  WEEKLY_ENTRY_ITEM_ID,
  getCurrentServerTime,
  getDaysOfMonth,
  getResetEpochDay,
  getResetPeriodIndex,
  getResetTimeSecondsByEpochDay,
  javaStringHashCode,
  type AppConfig,
} from '@nebula/shared';
import { AchievementManager } from '../achievement/achievement-manager';
import { ActivityManager } from '../activity/activity-manager';
import { ActivityModule } from '../activity/activity-module';
import { GingerbreadActivity } from '../activity/type/gingerbread-activity';
import { StoryActivity } from '../activity/type/story-activity';
import { AgentManager } from '../agent/agent-manager';
import { BattlePassManager } from '../battlepass/battle-pass-manager';
import { CharacterStorage } from '../character/character-storage';
import { DatingManager } from '../dating/dating-manager';
import { DormManager } from '../dorm/dorm-manager';
import { FormationManager } from '../formation/formation-manager';
import { FriendList } from '../friends/friend-list';
import { GachaManager } from '../gacha/gacha-manager';
import { InfinityTowerManager } from '../infinitytower/infinity-tower-manager';
import { InstanceManager } from '../instance/instance-manager';
import { JointDrillModule } from '../jointdrill/joint-drill-module';
import type { GameCharacter } from '../character/game-character';
import { Inventory, type InventoryCharacterRef } from '../inventory/inventory';
import { matchesShopCondition } from '../inventory/shop-condition';
import { Mailbox } from '../mail/mailbox';
import { QuestManager } from '../quest/quest-manager';
import { ScoreBossManager } from '../scoreboss/score-boss-manager';
import { StoryManager } from '../story/story-manager';
import { TraceHuntManager } from '../tracehunt/trace-hunt-manager';
import { SoldierManager } from '../soldier/soldier-manager';
import { StarTowerManager } from '../tower/star-tower-manager';
import { VampireSurvivorManager } from '../vampire/vampire-survivor-manager';
import { PlayerChangeInfo } from './player-change-info';
import { AchievementCondition } from '../achievement/achievement-condition';
import { PlayerProgress } from './player-progress';
import { WriteBatcher } from './write-batcher';
import { mapToDoc, num, numArray, numEntries, toBitset, toIntSet, toString2IntMap } from '../doc';
import { toItemTpls } from '../inventory/item-tpls';

export interface PlayerAccount {
  readonly uid: string;
  readonly reservedPlayerUid: number;
  readonly permissions?: readonly string[];
}

export interface PlayerSessionLike {
  readonly ipAddress: string;
  clearPlayer(): void;
}

export interface PlayerDeps {
  readonly gameStore: GameStore;
  readonly gameData: GameData;
  readonly config: AppConfig;
  readonly removeFromCache?: (player: Player) => void;
  readonly getAccountByUid?: (uid: string) => Promise<PlayerAccount | null>;
  readonly getPlayerByUid?: (uid: number) => Promise<Player | null>;
  readonly getCachedPlayerByUid?: (uid: number) => Player | undefined;
  readonly getCachedPlayers?: () => ReadonlyMap<number, Player>;
  readonly getScoreBossControlId?: () => number;
  readonly getTraceHuntControlId?: () => number;
  readonly getActivityModule?: () => ActivityModule | undefined;
  readonly getJointDrillModule?: () => JointDrillModule | undefined;
}

function toCharacterRef(c: GameCharacter): InventoryCharacterRef {
  return {
    charId: c.charId,
    advance: c.advanceLevel,
    affinityLevel: c.affinityLevel,
    data: c.data,
    hasTalentBit: (idx) => c.hasTalentBit(idx),
    toProto: () => c.toProto(),
  };
}

/** Ported from emu.nebula.game.player.Player (Tier 1 core + Tier 2/3 seams). */
export class Player {
  uid: number;
  accountUid: string;
  remoteToken: string | null = null;

  name: string;
  signature = '';
  gender: boolean;
  headIcon: number;
  avatarFrame = 0;
  skinId = 10301;
  titlePrefix = 1;
  titleSuffix = 2;
  music = 0;
  musicList: number[] = [];
  honor: number[] = [0, 0, 0];
  showChars: number[] = [0, 0, 0];
  boards: number[] = [410301];

  level = 1;
  exp = 0;
  worldClassStage = 1;
  energy = MAX_ENERGY;
  energyBattery = 0;
  energyLastUpdate = 0;
  energyBuyCount = 0;
  claimedDictionaryEntries = new Set<number>();

  // Legacy player doc field retained for migration into QuestManager.levelRewards
  private legacyLevelRewards = new Bitset();
  claimedLevelRewards = new Bitset();

  signInIndex = 0;
  lastEpochDay = 0;
  lastLogin = 0;
  createTime = 0;
  monthlyCardExpireDays = new String2IntMap();
  monthlyCardLastRewardDays = new String2IntMap();
  newbieInfo = new Map<number, number>();
  hasNewbieInfoInDoc = true;

  // Tier 1 managers
  readonly inventory: Inventory;
  readonly characters: CharacterStorage;
  readonly formations: FormationManager;
  readonly progress: PlayerProgress;
  readonly datingManager: DatingManager;
  readonly mailbox: Mailbox;
  readonly achievementManager: AchievementManager;
  readonly questManager: QuestManager;
  readonly storyManager: StoryManager;
  readonly instanceManager: InstanceManager;
  readonly gachaManager: GachaManager;
  readonly battlePassManager: BattlePassManager;
  readonly friendList: FriendList;
  readonly agentManager: AgentManager;
  readonly dormManager: DormManager;
  readonly infinityTowerManager: InfinityTowerManager;
  readonly vampireSurvivorManager: VampireSurvivorManager;
  readonly scoreBossManager: ScoreBossManager;
  readonly traceHuntManager: TraceHuntManager;
  readonly starTowerManager: StarTowerManager;
  readonly soldierManager: SoldierManager;
  readonly activityManager: ActivityManager;

  get levelRewards(): Bitset {
    return this.questManager.levelRewards;
  }

  set levelRewards(value: Bitset) {
    this.questManager.levelRewards = value;
  }

  // Runtime state
  session: PlayerSessionLike | null = null;
  readonly nextPackages: NetMsgPacket[] = [];
  loaded = false;
  questsLoaded = false;
  private readonly store: WriteBatcher;
  private writeQueue = new Map<unknown, () => Promise<void>>();
  private flushTail: Promise<void> = Promise.resolve();

  constructor(
    public readonly deps: PlayerDeps,
    uid: number,
    accountUid: string,
    name: string,
    gender: boolean
  ) {
    this.store = new WriteBatcher(deps.gameStore);
    this.uid = uid;
    this.accountUid = accountUid;
    this.name = name;
    this.gender = gender;
    this.headIcon = gender ? 101 : 102;
    this.createTime = getCurrentServerTime();
    this.energyLastUpdate = this.createTime;

    this.inventory = new Inventory(this.makeInventoryHost());
    const getLevel = () => this.level;
    this.characters = new CharacterStorage({
      uid: this.uid,
      get level() {
        return getLevel();
      },
      gameData: deps.gameData,
      gameStore: this.store,
      inventory: this.inventory,
      queueWrite: (fn, key) => this.queueWrite(fn, key),
      addNextPackage: (msgId, schema, message) => this.addNextPackage(msgId, schema, message),
      trigger: (cond, prog, p1, p2) => this.trigger(cond, prog, p1 ?? 0, p2 ?? 0),
      getBuilds: () => this.starTowerManager.getBuilds().values(),
    });
    this.formations = new FormationManager({
      uid: this.uid,
      queueWrite: (fn) => this.queueWrite(fn),
      updateFields: (col, id, fields) => this.store.updateFields(col, id, fields),
      replaceOne: (col, id, doc) => this.store.replaceOne(col, id, doc),
      hasCharacter: (charId) => this.characters.hasCharacter(charId),
      hasDisc: (discId) => this.characters.hasDisc(discId),
      getValidPresetId: (presetId, charIds) => {
        if (presetId <= 0n) return 0n;
        const preset = this.starTowerManager.getPresetById(presetId);
        if (!preset) return 0n;
        return charIds.some((cid) => preset.charPotentials.has(cid)) ? presetId : 0n;
      },
    });
    this.progress = new PlayerProgress({
      uid: this.uid,
      gameData: deps.gameData,
      unlockInstances: deps.config.serverOptions.unlockInstances,
      queueWrite: (fn) => this.queueWrite(fn),
      replaceOne: (col, id, doc) => this.store.replaceOne(col, id, doc),
      updateFields: (col, id, fields) => this.store.updateFields(col, id, fields),
      addToSet: (col, id, field, value) => this.store.addToSet(col, id, field, value),
      hasGrowthNode: (nodeId) => this.starTowerManager.hasGrowthNode(nodeId),
    });
    this.datingManager = new DatingManager(deps.gameData, (cond, prog) => {
      this.trigger(cond, prog, 0, 0);
    });
    this.mailbox = new Mailbox({
      uid: this.uid,
      hasSession: () => this.hasSession(),
      queueWrite: (fn) => this.queueWrite(fn),
      replaceOne: (col, id, doc) => this.store.replaceOne(col, id, doc),
      updateFields: (col, id, fields) => this.store.updateFields(col, id, fields),
      addItems: (items, changes) => this.inventory.addItems(items, changes),
    });
    this.achievementManager = new AchievementManager({
      uid: this.uid,
      hasSession: () => this.hasSession(),
      getAchievementDef: (id) => deps.gameData.achievementDataTable.get(id),
      getAchievementsByCondition: (cond) => deps.gameData.achievementsByCondition.get(cond),
      queueWrite: (fn, key) => this.queueWrite(fn, key),
      replaceOne: (col, id, doc) => this.store.replaceOne(col, id, doc),
      addNextPackage: (msgId, schema, message) => this.addNextPackage(msgId, schema, message),
      addItems: (items) => this.inventory.addItems(items),
      trigger: (cond, prog, p1, p2) => this.trigger(cond, prog, p1, p2),
    });
    this.questManager = new QuestManager({
      uid: this.uid,
      gameData: deps.gameData,
      dailyResetHour: deps.config.serverOptions.dailyResetHour,
      hasSession: () => this.hasSession(),
      queueWrite: (fn, key) => this.queueWrite(fn, key),
      replaceOne: (col, id, doc) => this.store.replaceOne(col, id, doc),
      updateFields: (col, id, fields) => this.store.updateFields(col, id, fields),
      addNextPackage: (msgId, schema, message) => this.addNextPackage(msgId, schema, message),
      addItem: (itemId, count, changes) => this.inventory.addItem(itemId, count, changes),
      addItems: (items, changes) => this.inventory.addItems(items, changes),
      trigger: (cond, prog, p1 = 0, p2 = 0) => this.trigger(cond, prog, p1, p2),
      getTowerNpcLevel: (npcId) => this.progress.getTowerNpcLevel(npcId),
      hasCompletedStory: (storyId) => this.storyManager.completedStories.has(storyId),
      hasGrowthNode: (nodeId) => this.starTowerManager.hasGrowthNode(nodeId),
    });
    this.storyManager = new StoryManager({
      uid: this.uid,
      gameData: deps.gameData,
      unlockAllStoryCGs: deps.config.serverOptions.unlockAllStoryCGs,
      queueWrite: (fn) => this.queueWrite(fn),
      replaceOne: (col, id, doc) => this.store.replaceOne(col, id, doc),
      updateFields: (col, id, fields) => this.store.updateFields(col, id, fields),
      addToSet: (col, id, field, value) => this.store.addToSet(col, id, field, value),
      addItems: (items, changes) => this.inventory.addItems(items, changes),
      trigger: (cond, prog, p1, p2) => this.trigger(cond, prog, p1, p2),
      getLiveStoryActivity: (chapterId) =>
        this.activityManager.getActivity(StoryActivity, chapterId * 100 + 2),
    });
    this.instanceManager = new InstanceManager({
      gameData: deps.gameData,
      unlockInstances: deps.config.serverOptions.unlockInstances,
      getEnergy: () => this.getEnergy(),
      consumeEnergy: (amount, change) => this.consumeEnergy(amount, change),
      addItem: (itemId, count, change) => this.inventory.addItem(itemId, count, change),
      addItems: (items, change) => this.inventory.addItems(items, change),
      removeItem: (itemId, count, change) => this.inventory.removeItem(itemId, count, change),
      getResourceCount: (itemId) => this.inventory.getResourceCount(itemId),
      saveInstanceLog: (log, logName, id, star) => this.progress.saveInstanceLog(log, logName, id, star),
      trigger: (cond, prog, p1 = 0, p2 = 0) => this.trigger(cond, prog, p1, p2),
      getWeekBossLog: () => this.progress.weekBossLog,
    });
    this.gachaManager = new GachaManager({
      uid: this.uid,
      queueWrite: (fn) => this.queueWrite(fn),
      replaceOne: (col, id, doc) => this.store.replaceOne(col, id, doc),
      updateFields: (col, id, fields) => this.store.updateFields(col, id, fields),
      unsetField: (col, id, field) => this.store.unsetField(col, id, field),
    });
    this.battlePassManager = new BattlePassManager({
      uid: this.uid,
      gameData: deps.gameData,
      dailyResetHour: deps.config.serverOptions.dailyResetHour,
      getLevel: () => this.level,
      hasSession: () => this.hasSession(),
      queueWrite: (fn, key) => this.queueWrite(fn, key),
      replaceOne: (col, id, doc) => this.store.replaceOne(col, id, doc),
      updateFields: (col, id, fields) => this.store.updateFields(col, id, fields),
      addNextPackage: (msgId, schema, message) => this.addNextPackage(msgId, schema, message),
      addItem: (itemId, count, changes) => this.inventory.addItem(itemId, count, changes),
      addItems: (items, changes) => this.inventory.addItems(items, changes),
      getResourceCount: (itemId) => this.inventory.getResourceCount(itemId),
    });
    this.friendList = new FriendList({
      uid: this.uid,
      getLastEpochDay: () => this.lastEpochDay,
      isLoaded: () => this.loaded,
      queueWrite: (fn) => this.queueWrite(fn),
      gameStore: this.store,
      getCachedPlayerByUid: (uid) => deps.getCachedPlayerByUid?.(uid),
      getPlayer: async (uid) => (deps.getPlayerByUid ? deps.getPlayerByUid(uid) : null),
      addEnergy: (amount, change) => this.addEnergy(amount, change),
      addNextPackage: (msgId, schema, message) => this.addNextPackage(msgId, schema, message),
    });
    this.agentManager = new AgentManager({
      uid: this.uid,
      getAgentDef: (id) => deps.gameData.agentDataTable.get(id),
      getCharacter: (charId) => {
        const ch = this.characters.getCharacterById(charId);
        if (!ch) return undefined;
        return {
          charId: ch.charId,
          level: ch.level,
          tags: ch.data.des?.Tag ?? [],
        };
      },
      queueWrite: (fn) => this.queueWrite(fn),
      replaceOne: (col, id, doc) => this.store.replaceOne(col, id, doc),
      addItems: (items, change) => this.inventory.addItems(items, change),
      trigger: (cond, prog, p1 = 0, p2 = 0) => this.trigger(cond, prog, p1, p2),
    });
    this.dormManager = new DormManager({
      uid: this.uid,
      gameData: deps.gameData,
      dailyResetHour: deps.config.serverOptions.dailyResetHour,
      hasSession: () => this.hasSession(),
      queueWrite: (fn) => this.queueWrite(fn),
      replaceOne: (col, id, doc) => this.store.replaceOne(col, id, doc),
      addNextPackage: (msgId, schema, message) => this.addNextPackage(msgId, schema, message),
      trigger: (cond, prog, p1 = 0, p2 = 0) => this.trigger(cond, prog, p1, p2),
      hasQuestsLoaded: () => this.questsLoaded,
      hasItem: (id, count) => this.inventory.hasItem(id, count),
      getItemCount: (id) => this.inventory.getItemCount(id),
      addItem: (id, count, change) => this.inventory.addItem(id, count, change),
      addItems: (items, change) => this.inventory.addItems(items, change),
      removeItem: (id, count, change) => this.inventory.removeItem(id, count, change),
      getCharacterById: (charId) => this.characters.getCharacterById(charId),
      getQuest: (type, id) => this.questManager.getQuest(type, id),
      addQuest: (quest) => this.questManager.addQuest(quest),
      saveQuest: (quest) => this.questManager.saveQuest(quest),
      saveQuests: () => this.questManager.save(),
      syncQuest: (quest) => this.questManager.syncQuest(quest),
      getFriendDorm: async (uid) => {
        const cached = deps.getCachedPlayerByUid?.(uid);
        if (cached) return cached.dormManager;
        const friend = await deps.getPlayerByUid?.(uid);
        if (!friend) return null;
        // Offline players come back without managers loaded; saving an unloaded dorm would wipe theirs.
        friend.dormManager.loadFromDocument(await this.store.findOne('dorm', { _id: uid }));
        return friend.dormManager;
      },
    });
    this.infinityTowerManager = new InfinityTowerManager({
      uid: this.uid,
      gameData: deps.gameData,
      progress: this.progress,
      queueWrite: (fn) => this.queueWrite(fn),
      updateFields: (col, id, fields) => this.store.updateFields(col, id, fields),
      addItems: (items, change) => this.inventory.addItems(items, change),
      trigger: (cond, prog, p1 = 0, p2 = 0) => this.trigger(cond, prog, p1, p2),
    });
    this.vampireSurvivorManager = new VampireSurvivorManager({
      uid: this.uid,
      gameData: deps.gameData,
      progress: this.progress,
      getLevel: () => this.level,
      hasBuild: (id) => this.starTowerManager.hasBuild(id),
      queueWrite: (fn) => this.queueWrite(fn),
      updateFields: (col, id, fields) => this.store.updateFields(col, id, fields),
      addToSet: (col, id, field, value) => this.store.addToSet(col, id, field, value),
      addNextPackage: (msgId, schema, message) => this.addNextPackage(msgId, schema, message),
      trigger: (cond, prog, p1 = 0, p2 = 0) => this.trigger(cond, prog, p1, p2),
      updateVampireQuests: (levelId, isWin, score, isSeason) =>
        this.questManager.updateVampireQuests(levelId, isWin, score, isSeason),
    });
    const getRankPlayerView = () => ({
      uid: this.uid,
      name: this.name,
      level: this.level,
      headIcon: this.headIcon,
      avatarFrame: this.avatarFrame,
      titlePrefix: this.titlePrefix,
      titleSuffix: this.titleSuffix,
      honor: this.honor,
      getCharacterLevel: (charId: number) => this.characters.getCharacterById(charId)?.level,
      getCharacterAffinityLevel: (charId: number) => this.characters.getCharacterById(charId)?.affinityLevel,
    });
    this.scoreBossManager = new ScoreBossManager({
      uid: this.uid,
      gameData: deps.gameData,
      gameStore: this.store,
      getControlId: () => deps.getScoreBossControlId?.() ?? 1,
      getRankPlayerView,
      getBuildById: (id) => this.starTowerManager.getBuildById(id) ?? null,
      queueWrite: (fn) => this.queueWrite(fn),
      addItems: (items) => this.inventory.addItems(items),
    });
    this.starTowerManager = new StarTowerManager({
      uid: this.uid,
      gameData: deps.gameData,
      gameStore: this.store,
      progress: this.progress,
      unlockInstances: deps.config.serverOptions.unlockInstances,
      queueWrite: (fn) => this.queueWrite(fn),
      hasItem: (id, count) => this.inventory.hasItem(id, count),
      getResourceCount: (id) => this.inventory.getResourceCount(id),
      addItem: (id, count, change) => this.inventory.addItem(id, count, change),
      removeItem: (id, count, change) => this.inventory.removeItem(id, count, change),
      getCharacterById: (charId) => this.characters.getCharacterById(charId),
      getCharacterCollection: () => this.characters.getCharacterCollection(),
      getCharacterFromPotential: (potId) => this.characters.getCharacterFromPotential(potId),
      getDiscById: (discId) => this.characters.getDiscById(discId),
      getFormationById: (id) => this.formations.getFormationById(id),
      trigger: (cond, prog, p1, p2) => this.trigger(cond, prog, p1, p2),
      triggerQuestOnly: (cond, prog, p1, p2) => this.questManager.trigger(cond, prog, p1, p2),
      triggerAchievement: (cond, prog, p1, p2) => this.achievementManager.trigger(cond, prog, p1, p2),
      triggerAchievementOne: (id, prog, p1, p2) => this.achievementManager.triggerOne(id, prog, p1, p2),
      handleClientEvents: (events) => this.achievementManager.handleClientEvents(events),
      addWeeklyTowerTicketLog: (tickets) => this.progress.addWeeklyTowerTicketLog(tickets),
    });
    this.soldierManager = new SoldierManager({
      uid: this.uid,
      gameData: deps.gameData,
      queueWrite: (fn) => this.queueWrite(fn),
      replaceOne: (col, id, doc) => this.store.replaceOne(col, id, doc),
      hasItem: (id, count) => this.inventory.hasItem(id, count),
      addItem: (id, count, change) => this.inventory.addItem(id, count, change),
      addItems: (items, change) => this.inventory.addItems(items, change),
      removeItem: (id, count, change) => this.inventory.removeItem(id, count, change),
    });
    this.traceHuntManager = new TraceHuntManager({
      uid: this.uid,
      playerName: this.name,
      gameData: deps.gameData,
      getModuleControlId: () => deps.getTraceHuntControlId?.() ?? 1,
      queueWrite: (fn) => this.queueWrite(fn),
      replaceOne: (col, id, doc) => this.store.replaceOne(col, id, doc),
      hasItem: (id, count) => this.inventory.hasItem(id, count),
      addItem: (id, count, change) => this.inventory.addItem(id, count, change),
      removeItem: (id, count, change) => this.inventory.removeItem(id, count, change),
      addNextPackage: (msgId, schema, message) => this.addNextPackage(msgId, schema, message),
      getPlayerByUid: (uid) => deps.getCachedPlayerByUid?.(uid),
      getRecommendCandidates: () => deps.getCachedPlayers?.().values() ?? [],
      isFriend: (uid) => this.friendList.friends.has(uid),
      isStarFriend: (uid) => this.friendList.friends.get(uid)?.star === true,
    });
    const getOrFallbackDrillModule = () =>
      deps.getJointDrillModule?.() ??
      new JointDrillModule({
        gameData: deps.gameData,
        gameStore: this.store,
        config: deps.config,
      });
    const getOrFallbackActivityModule = () =>
      deps.getActivityModule?.() ?? new ActivityModule({ jointDrillModule: getOrFallbackDrillModule() });
    this.activityManager = new ActivityManager({
      uid: this.uid,
      gameData: deps.gameData,
      gameStore: this.store,
      config: deps.config,
      get activityModule() {
        return getOrFallbackActivityModule();
      },
      get jointDrillModule() {
        return getOrFallbackDrillModule();
      },
      hasSession: () => this.hasSession(),
      getLastEpochDay: () => this.lastEpochDay,
      getEnergy: () => this.getEnergy(),
      consumeEnergy: (amount, change) => this.consumeEnergy(amount, change),
      queueWrite: (fn) => this.queueWrite(fn),
      addNextPackage: (msgId, schema, message) => this.addNextPackage(msgId, schema, message),
      trigger: (cond, prog, p1, p2) => this.trigger(cond, prog, p1, p2),
      hasItem: (id, count) => this.inventory.hasItem(id, count),
      hasItems: (items) => this.inventory.hasItems(items),
      getResourceCount: (id) => this.inventory.getResourceCount(id),
      getItemCount: (id) => this.inventory.getItemCount(id),
      addItem: (id, count, change) => this.inventory.addItem(id, count, change),
      addItems: (items, change) => this.inventory.addItems(items, change),
      removeItem: (id, count, change) => this.inventory.removeItem(id, count, change),
      removeItems: (items, change) => this.inventory.removeItems(items, change),
      buyItem: (currencyId, price, items, count) => this.inventory.buyItem(currencyId, price, items, count),
      getBuildById: (id) => this.starTowerManager.getBuildById(id) ?? null,
      getRankPlayerView,
      sendMail: (mail) => this.mailbox.sendMail(mail),
      hasArchiveStory: (chapterId, storyId) => this.storyManager.hasArchiveStory(chapterId, storyId),
    });
  }

  /** The caller saves the player document itself, once the writes queued here have succeeded. */
  static createNew(
    deps: PlayerDeps,
    uid: number,
    account: PlayerAccount,
    name: string,
    gender: boolean
  ): Player {
    const p = new Player(deps, uid, account.uid, name, gender);
    p.newbieInfo.set(INTRO_GUIDE_ID, -1);
    if (deps.config.serverOptions.skipIntro) {
      p.completeAllGuideGroups();
    }
    p.inventory.loadFromDocument(null);

    for (const charId of [103, 112, 113]) {
      p.characters.addCharacter(charId);
    }
    for (const discId of [211001, 211005, 211007, 211008]) {
      p.characters.addDisc(discId);
    }
    p.formations.save();
    p.progress.save();
    p.mailbox.sendWelcomeMail(deps.config.serverOptions.welcome);
    p.achievementManager.save();
    p.storyManager.save();
    p.gachaManager.save();
    p.battlePassManager.battlePass.initNew();
    p.agentManager.save();
    p.questsLoaded = true;
    p.dormManager.initNew();
    p.traceHuntManager.initNew();
    p.activityManager.init();
    p.questManager.initAllNewPlayer();
    p.loaded = true;
    return p;
  }

  static fromDocument(deps: PlayerDeps, doc: GameDoc): Player {
    const uid = num(doc._id);
    const accountUid = typeof doc.accountUid === 'string' ? doc.accountUid : '';
    const name = typeof doc.name === 'string' ? doc.name : '';
    const gender = doc.gender === true;
    const p = new Player(deps, uid, accountUid, name, gender);

    p.remoteToken = typeof doc.remoteToken === 'string' ? doc.remoteToken : null;
    p.signature = typeof doc.signature === 'string' ? doc.signature : '';
    p.headIcon = num(doc.headIcon, p.headIcon);
    p.avatarFrame = num(doc.avatarFrame);
    p.skinId = num(doc.skinId, 10301);
    p.titlePrefix = num(doc.titlePrefix, 1);
    p.titleSuffix = num(doc.titleSuffix, 2);
    p.music = num(doc.music);
    p.musicList = numArray(doc.musicList);
    p.honor = numArray(doc.honor, [0, 0, 0]);
    while (p.honor.length < 3) p.honor.push(0);
    p.showChars = numArray(doc.showChars, [0, 0, 0]);
    while (p.showChars.length < 3) p.showChars.push(0);
    p.boards = numArray(doc.boards, [410301]);

    p.level = num(doc.level, 1);
    p.exp = num(doc.exp);
    p.worldClassStage = num(doc.worldClassStage, 1);
    p.energy = num(doc.energy, MAX_ENERGY);
    p.energyBattery = num(doc.energyBattery);
    p.energyLastUpdate = num(doc.energyLastUpdate, getCurrentServerTime());
    p.energyBuyCount = num(doc.energyBuyCount);
    p.claimedDictionaryEntries = toIntSet(doc.claimedDictionaryEntries);
    p.legacyLevelRewards = toBitset(doc.levelRewards);
    p.questManager.levelRewards = p.legacyLevelRewards;
    p.claimedLevelRewards = toBitset(doc.claimedLevelRewards);

    p.signInIndex = num(doc.signInIndex);
    p.lastEpochDay = num(doc.lastEpochDay);
    p.lastLogin = num(doc.lastLogin);
    p.createTime = num(doc.createTime, getCurrentServerTime());
    p.monthlyCardExpireDays = toString2IntMap(doc.monthlyCardExpireDays);
    p.monthlyCardLastRewardDays = toString2IntMap(doc.monthlyCardLastRewardDays);

    p.hasNewbieInfoInDoc = doc.newbieInfo !== undefined && doc.newbieInfo !== null;
    p.newbieInfo = new Map(numEntries(doc.newbieInfo));
    return p;
  }

  private makeInventoryHost() {
    const getTitlePrefix = () => this.titlePrefix;
    const getTitleSuffix = () => this.titleSuffix;
    return {
      uid: this.uid,
      gameData: this.deps.gameData,
      get titlePrefix() {
        return getTitlePrefix();
      },
      get titleSuffix() {
        return getTitleSuffix();
      },
      queueWrite: (fn: () => Promise<void>) => this.queueWrite(fn),
      replaceOne: (col: string, id: number, doc: GameDoc) => this.store.replaceOne(col, id, doc),
      updateFields: (col: string, id: number, fields: GameDoc) => this.store.updateFields(col, id, fields),
      unsetField: (col: string, id: number, field: string) => this.store.unsetField(col, id, field),
      addToSet: (col: string, id: number, field: string, value: unknown) =>
        this.store.addToSet(col, id, field, value),
      addNextPackage: <Desc extends DescMessage>(msgId: number, schema: Desc, message: MessageShape<Desc>) =>
        this.addNextPackage(msgId, schema, message),
      trigger: (cond: number, prog: number, p1 = 0, p2 = 0) => this.trigger(cond, prog, p1, p2),
      addEnergy: (amount: number, change: PlayerChangeInfo) => this.addEnergy(amount, change),
      addExp: (amount: number, change: PlayerChangeInfo) => this.addExp(amount, change),
      getEnergyBuyCount: () => this.energyBuyCount,
      setEnergyBuyCount: (count: number) => this.setEnergyBuyCount(count),
      getCharacters: () => Array.from(this.characters.getCharacterCollection(), toCharacterRef),
      hasCharacter: (id: number) => this.characters.hasCharacter(id),
      getCharacterById: (id: number) => {
        const c = this.characters.getCharacterById(id);
        return c && toCharacterRef(c);
      },
      addCharacter: (def: Parameters<CharacterStorage['addCharacter']>[0]) => {
        const c = this.characters.addCharacter(def);
        return c && toCharacterRef(c);
      },
      hasDisc: (id: number) => this.characters.hasDisc(id),
      addDisc: (def: Parameters<CharacterStorage['addDisc']>[0]) => {
        const d = this.characters.addDisc(def);
        if (!d) return null;
        return { discId: d.discId, toProto: () => d.toProto() };
      },
      setUpdateCharHandbook: (v: boolean) => {
        this.characters.updateCharHandbook = v;
      },
      unlockDormRoom: (id: number, change: PlayerChangeInfo) => {
        this.dormManager.unlockRoom(id, change);
      },
      getDormFurnitureCount: (id: number) => this.dormManager.getFurnitureCount(id),
      addDormFurniture: (id: number, amount: number) => {
        this.dormManager.addFurniture(id, amount);
      },
      addTraceRequests: (amount: number, daily: number, _change: PlayerChangeInfo, shouldSave: boolean) => {
        this.traceHuntManager.addTraceRequests(amount, daily, shouldSave);
      },
      addHuntPermits: (amount: number, daily: number, _change: PlayerChangeInfo, shouldSave: boolean) => {
        this.traceHuntManager.addHuntPermits(amount, daily, shouldSave);
      },
      getTraceRequests: () => this.traceHuntManager.traceRequests,
      getHuntPermits: () => this.traceHuntManager.huntPermits,
      canPurchaseMallShop: (data: MallShopDef, count: number) =>
        data.canPurchase(this.inventory.mallBuyCount.get(data.IdString), count, getCurrentServerTime()),
      getResidentGoodsStock: (data: ResidentGoodsDef) =>
        data.MaximumLimit > 0
          ? data.getStock(this.inventory.shopBuyCount.get(data.Id))
          : Number.MAX_SAFE_INTEGER,
      canPurchaseMallPackage: (data: MallPackageDef) =>
        data.canPurchase(
          this.inventory.getMallPackagePurchaseCount(data.IdString),
          getCurrentServerTime(),
          this.deps.config.serverOptions.showAllSkinInMall,
          matchesShopCondition(this.level, data.ListCondType, data.listCondParams),
          matchesShopCondition(this.level, data.OrderCondType, data.orderCondParams)
        ),
    };
  }

  // Write queue

  /**
   * Queues a write until the next flush. A write with the same key replaces the queued one and moves to
   * the end, so keyed writes must read current state when they run rather than capture it.
   */
  queueWrite(fn: () => Promise<void>, key: unknown = fn): void {
    this.writeQueue.delete(key);
    this.writeQueue.set(key, fn);
  }

  private saveFields(...fields: (keyof Player)[]): void {
    this.queueWrite(() =>
      this.store.updateFields(
        'players',
        this.uid,
        Object.fromEntries(fields.map((field) => [field, this[field]]))
      )
    );
  }

  /**
   * Runs every queued write even if one fails, then throws the failures. Failed writes are not retried.
   * Flushes run one at a time because they share the batcher; a queued write must not call this.
   */
  flushWrites(): Promise<void> {
    const flush = this.flushTail.then(() => this.runFlush());
    this.flushTail = flush.catch(() => {});
    return flush;
  }

  private async runFlush(): Promise<void> {
    const errors: unknown[] = [];
    this.store.beginBatch();
    try {
      // hasPending catches direct store writes buffered while a commit was in flight.
      while (this.writeQueue.size > 0 || this.store.hasPending) {
        const batch = this.writeQueue;
        this.writeQueue = new Map();
        for (const fn of batch.values()) {
          try {
            await fn();
          } catch (error) {
            errors.push(error);
          }
        }
        errors.push(...(await this.store.commit()));
      }
    } finally {
      this.store.endBatch();
    }
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) throw new AggregateError(errors, `${errors.length} queued writes failed`);
  }

  // Session

  setSession(session: PlayerSessionLike | null): void {
    if (this.session === session) return;
    const prev = this.session;
    this.session = session;
    if (prev !== null) {
      prev.clearPlayer();
    }
    if (this.session === null) {
      this.deps.removeFromCache?.(this);
    }
  }

  getSession(): PlayerSessionLike | null {
    return this.session;
  }

  hasSession(): boolean {
    return this.session !== null;
  }

  async getAccountPermissions(): Promise<readonly string[]> {
    const account = await this.deps.getAccountByUid?.(this.accountUid);
    return account?.permissions ?? [];
  }

  // Next packages

  hasNextPackages(): boolean {
    return this.nextPackages.length > 0;
  }

  addNextPackage<Desc extends DescMessage>(msgId: number, schema: Desc, message: MessageShape<Desc>): void {
    this.nextPackages.push(createQueuedPacketFromMessage(msgId, schema, message));
  }

  // Trigger

  trigger(condition: number, progress: number, param1 = 0, param2 = 0): void {
    this.questManager.trigger(condition, progress, param1, param2);
    this.battlePassManager.battlePass.trigger(condition, progress, param1, param2);
    this.achievementManager.trigger(condition, progress, param1, param2);
    // Activities are initialized last
    if (this.loaded) this.activityManager.trigger(condition, progress, param1, param2);
  }

  // Lifecycle

  async onLoad(): Promise<void> {
    // Must finish first: the star tower build migration below reads the loaded characters.
    await this.characters.loadFromDatabase();
    const [
      invDoc,
      formDoc,
      progDoc,
      mailDoc,
      achDoc,
      questDoc,
      storyDoc,
      gachaDoc,
      bpDoc,
      agentDoc,
      dormDoc,
      traceDoc,
      activityDoc,
      soldierDoc,
    ] = await Promise.all([
      this.store.findOne('inventory', { _id: this.uid }),
      this.store.findOne('formations', { _id: this.uid }),
      this.store.findOne('progress', { _id: this.uid }),
      this.store.findOne('mailbox', { _id: this.uid }),
      this.store.findOne('achievements', { _id: this.uid }),
      this.store.findOne('quests', { _id: this.uid }),
      this.store.findOne('story', { _id: this.uid }),
      this.store.findOne('gacha', { _id: this.uid }),
      this.store.findOne('battlepass', { _id: this.uid }),
      this.store.findOne('agents', { _id: this.uid }),
      this.store.findOne('dorm', { _id: this.uid }),
      this.store.findOne('trace_hunts', { _id: this.uid }),
      this.store.findOne('activity', { _id: this.uid }),
      this.store.findOne('soldier', { _id: this.uid }),
      this.friendList.loadFromDatabase(),
      this.starTowerManager.loadFromDatabase(),
    ]);

    if (invDoc) await this.migrateLegacyInventory(invDoc);
    this.inventory.loadFromDocument(invDoc);
    this.formations.loadFromDocument(formDoc);
    this.progress.loadFromDocument(progDoc);
    this.starTowerManager.loadProgressExtras();
    this.mailbox.loadFromDocument(mailDoc);
    this.storyManager.loadFromDocument(storyDoc);
    this.gachaManager.loadFromDocument(gachaDoc, this.deps.gameData);
    this.battlePassManager.loadFromDocument(bpDoc);
    this.agentManager.loadFromDocument(agentDoc);
    this.achievementManager.loadFromDocument(achDoc);
    this.questManager.loadFromDocument(questDoc, this.legacyLevelRewards);
    this.questsLoaded = true;
    this.dormManager.loadFromDocument(dormDoc);
    this.traceHuntManager.loadFromDocument(traceDoc);
    this.activityManager.loadFromDocument(activityDoc);
    this.soldierManager.loadFromDocument(soldierDoc);

    // shortcut: legacy accounts predate persisted newbieInfo (or got migrated to {} on 7f04422..60a433d);
    // seed all GuideGroups as completed (-1) so established accounts aren't forced through first-time tutorials
    const skipIntro = this.deps.config.serverOptions.skipIntro;
    const legacyNoNewbieInfo = !this.hasNewbieInfoInDoc;
    const migratedEstablished =
      this.hasNewbieInfoInDoc &&
      !this.newbieInfo.has(INTRO_GUIDE_ID) &&
      (this.level > 1 || this.characters.characters.size > 3);
    if (legacyNoNewbieInfo || migratedEstablished || (skipIntro && this.hasIncompleteGuideGroups())) {
      this.completeAllGuideGroups();
      this.save();
    }

    if (this.worldClassStage <= 0) {
      this.worldClassStage = 1;
      this.saveFields('worldClassStage');
    }

    let honorChanged = false;
    for (const id of [...this.inventory.honorList]) {
      const honorDef = this.deps.gameData.honorDataTable.get(id);
      if (!honorDef || honorDef.isCharacterHonor()) {
        this.inventory.honorList.delete(id);
        honorChanged = true;
      }
    }
    if (honorChanged) {
      this.queueWrite(() =>
        this.store.updateFields('inventory', this.uid, { honorList: this.inventory.honorList })
      );
    }

    await this.flushWrites();
    this.loaded = true;
  }

  /** Early servers stored items and resources as one document each instead of inside the inventory. */
  private async migrateLegacyInventory(invDoc: GameDoc): Promise<void> {
    for (const [field, idKey] of [
      ['items', 'itemId'],
      ['resources', 'resourceId'],
    ] as const) {
      if (invDoc[field] !== undefined) continue;
      const rows = await this.store.findMany(field, { playerUid: this.uid });
      if (rows.length === 0) continue;
      invDoc[field] = Object.fromEntries(rows.map((row) => [num(row[idKey]), num(row.count)]));
      this.queueWrite(async () => {
        await this.store.updateFields('inventory', this.uid, { [field]: this.inventory[field] });
        await this.store.deleteMany(field, { playerUid: this.uid });
      });
    }
  }

  async onLogin(): Promise<void> {
    this.checkResetDailies();
    await this.activityManager.onLogin();
    if (this.traceHuntManager.updateControl()) this.traceHuntManager.save();
    this.checkBrokenHonor();
    this.lastLogin = Date.now();
    this.saveFields('lastLogin');
  }

  async afterResponse(): Promise<void> {
    this.dormManager.flushIfQueued();
    await this.flushWrites();
  }

  private checkBrokenHonor(): void {
    let changed = false;
    for (let i = 0; i < this.honor.length; i++) {
      const id = this.honor[i] ?? 0;
      if (id === 0) continue;
      const def = this.deps.gameData.honorDataTable.get(id);
      if (!def || !def.valid) {
        this.honor[i] = 0;
        changed = true;
      }
    }
    if (changed) {
      this.saveFields('honor');
    }
  }

  // Profile edits

  setLevel(level: number): void {
    const oldLevel = this.level;
    this.level = level;
    this.saveFields('level');
    this.trigger(AchievementCondition.WorldClassSpecific, this.level, 0, 0);
    this.battlePassManager.queueUnlockNotify(oldLevel);
  }

  setExp(exp: number): void {
    this.exp = exp;
    this.saveFields('exp');
  }

  setRemoteToken(token: string | null): void {
    if (this.remoteToken === token) return;
    this.remoteToken = token;
    this.saveFields('remoteToken');
  }

  editName(newName: string | null | undefined): boolean {
    if (!newName || newName.length === 0 || newName === this.name) return false;
    this.name = newName.length > 20 ? newName.slice(0, 19) : newName;
    this.saveFields('name');
    return true;
  }

  editGender(): void {
    this.gender = !this.gender;
    this.saveFields('gender');
  }

  editTitle(prefix: number, suffix: number): boolean {
    if (!this.inventory.titles.has(prefix) || !this.inventory.titles.has(suffix)) return false;
    if (prefix !== 0 && this.deps.gameData.titleDataTable.get(prefix)?.TitleType !== 1) return false;
    if (suffix !== 0 && this.deps.gameData.titleDataTable.get(suffix)?.TitleType !== 2) return false;
    if (this.titlePrefix === prefix && this.titleSuffix === suffix) return true;
    this.titlePrefix = prefix;
    this.titleSuffix = suffix;
    this.saveFields('titlePrefix', 'titleSuffix');
    return true;
  }

  editHeadIcon(headIcon: number, avatarFrame: number): boolean {
    if (headIcon !== this.headIcon && !this.inventory.hasHeadIcon(headIcon)) return false;
    if (
      avatarFrame !== this.avatarFrame &&
      avatarFrame !== 0 &&
      !this.inventory.hasAvatarFrame(avatarFrame)
    ) {
      return false;
    }
    if (this.headIcon === headIcon && this.avatarFrame === avatarFrame) return true;
    this.headIcon = headIcon;
    this.avatarFrame = avatarFrame;
    this.saveFields('headIcon', 'avatarFrame');
    return true;
  }

  editSignature(signature: string | null | undefined): boolean {
    if (signature === null || signature === undefined) return false;
    this.signature = signature.length > 30 ? signature.slice(0, 29) : signature;
    this.saveFields('signature');
    return true;
  }

  setMusicList(ids: readonly number[]): boolean {
    if (ids.length > MAX_MUSIC_LIST_SIZE) return false;
    for (const id of ids) {
      if (this.deps.gameData.discDataTable.has(id) && !this.characters.hasDisc(id)) return false;
    }
    this.musicList = [...ids];
    this.music = this.musicList.length > 0 ? this.musicList[0]! : 0;
    this.saveFields('musicList', 'music');
    return true;
  }

  setSkin(skinId: number): boolean {
    if (this.skinId === skinId) return true;
    if (!this.inventory.hasSkin(skinId)) return false;
    this.skinId = skinId;
    this.saveFields('skinId');
    return true;
  }

  setShowChars(charIds: readonly number[]): boolean {
    if (charIds.length > this.showChars.length) return false;
    const seen = new Set<number>();
    for (const id of charIds) {
      if (id === 0) continue;
      if (seen.has(id) || !this.characters.hasCharacter(id)) return false;
      seen.add(id);
    }
    this.showChars = [0, 0, 0];
    for (let i = 0; i < charIds.length; i++) this.showChars[i] = charIds[i]!;
    this.saveFields('showChars');
    return true;
  }

  setHonor(honorIds: readonly number[]): boolean {
    if (honorIds.length > this.honor.length) return false;
    const seen = new Set<number>();
    for (const id of honorIds) {
      if (id === 0) continue;
      if (seen.has(id) || !this.inventory.hasHonor(id)) return false;
      const def = this.deps.gameData.honorDataTable.get(id);
      if (!def || !def.valid) return false;
      seen.add(id);
    }
    this.honor = [0, 0, 0];
    for (let i = 0; i < honorIds.length; i++) this.honor[i] = honorIds[i]!;
    this.saveFields('honor');
    return true;
  }

  setBoard(ids: readonly number[]): boolean {
    if (ids.length <= 0 || ids.length > MAX_SHOWCASE_IDS) return false;
    this.boards = [...ids];
    this.saveFields('boards');
    return true;
  }

  setEnergyBuyCount(count: number): void {
    this.energyBuyCount = count;
    this.saveFields('energyBuyCount');
  }

  setNewbieInfo(groupId: number, stepId: number): void {
    this.newbieInfo.set(groupId, stepId);
    this.hasNewbieInfoInDoc = true;
    this.queueWrite(() =>
      this.store.updateFields('players', this.uid, { [`newbieInfo.${groupId}`]: stepId })
    );
  }

  private completeAllGuideGroups(): void {
    this.newbieInfo.set(INTRO_GUIDE_ID, -1);
    for (const guide of this.deps.gameData.guideGroupDataTable) {
      this.newbieInfo.set(guide.Id, -1);
    }
    this.hasNewbieInfoInDoc = true;
  }

  private hasIncompleteGuideGroups(): boolean {
    if ((this.newbieInfo.get(INTRO_GUIDE_ID) ?? 0) !== -1) return true;
    for (const guide of this.deps.gameData.guideGroupDataTable) {
      if ((this.newbieInfo.get(guide.Id) ?? 0) !== -1) return true;
    }
    return false;
  }

  // Progression

  getMaxExp(): number {
    return this.deps.gameData.worldClassDataTable.get(this.level + 1)?.Exp ?? 0;
  }

  addExp(amount: number, changes: PlayerChangeInfo = new PlayerChangeInfo()): PlayerChangeInfo {
    if (amount <= 0) return changes;
    const oldLevel = this.level;
    const oldExp = this.exp;
    let expRequired = this.getMaxExp();
    this.exp += amount;

    while (this.exp >= expRequired && expRequired > 0) {
      this.level += 1;
      this.exp -= expRequired;
      expRequired = this.getMaxExp();
      this.levelRewards.setBit(this.level);
    }

    this.queueWrite(() =>
      this.store.updateFields('players', this.uid, {
        level: this.level,
        exp: this.exp,
        ...(oldLevel !== this.level ? { levelRewards: this.levelRewards } : {}),
      })
    );

    if (oldLevel !== this.level) {
      this.questManager.saveLevelRewards();
      this.addNextPackage(
        NetMsgId.world_class_reward_state_notify,
        WorldClassRewardStateSchema,
        create(WorldClassRewardStateSchema, { Flag: this.levelRewards.toBigEndianByteArray() })
      );
      this.trigger(AchievementCondition.WorldClassSpecific, this.level, 0, 0);
      this.battlePassManager.queueUnlockNotify(oldLevel);
    }

    changes.add(
      WorldClassSchema,
      create(WorldClassSchema, {
        AddClass: this.level - oldLevel,
        ExpChange: this.exp - oldExp,
      })
    );
    return changes;
  }

  receiveWorldClassReward(id = 0): PlayerChangeInfo | null {
    return this.questManager.receiveWorldClassReward(id);
  }

  advanceWorldClass(): PlayerChangeInfo | null {
    const cur = this.deps.gameData.demonAdvanceDataTable.get(this.worldClassStage);
    const next = this.deps.gameData.demonAdvanceDataTable.get(this.worldClassStage + 1);
    if (!cur || !next || this.level < cur.getMaxLevel()) return null;

    this.worldClassStage++;
    this.saveFields('worldClassStage');
    return cur.rewards.size === 0 ? new PlayerChangeInfo() : this.inventory.addItems(cur.rewards);
  }

  claimDictionaryReward(tabId: number, index: number): PlayerChangeInfo | null {
    const tab = this.deps.gameData.dictionaryTabDataTable.get(tabId);
    if (!tab) return null;

    const rewards = new ItemParamMap();
    let claimedAny = false;

    if (index === 0) {
      for (const entry of tab.entries) {
        if (!this.claimedDictionaryEntries.has(entry.Id)) {
          this.claimedDictionaryEntries.add(entry.Id);
          if (entry.ItemId > 0 && entry.Qty > 0) rewards.add(entry.ItemId, entry.Qty);
          claimedAny = true;
        }
      }
    } else {
      let target: DictionaryEntryDef | undefined;
      for (const entry of tab.entries) {
        if (entry.Index === index) {
          target = entry;
          break;
        }
      }
      if (!target || this.claimedDictionaryEntries.has(target.Id)) return null;
      this.claimedDictionaryEntries.add(target.Id);
      if (target.ItemId > 0 && target.Qty > 0) rewards.add(target.ItemId, target.Qty);
      claimedAny = true;
    }

    if (!claimedAny) return null;
    this.saveFields('claimedDictionaryEntries');
    return this.inventory.addItems(rewards);
  }

  // Energy

  getEnergy(): number {
    const time = getCurrentServerTime();
    const diff = Math.max(time - this.energyLastUpdate, 0);

    if (this.energy < MAX_ENERGY) {
      const bonus = Math.trunc(diff / ENERGY_REGEN_TIME);
      if (bonus > 0) {
        this.energy = Math.min(this.energy + bonus, MAX_ENERGY);
        this.energyLastUpdate += bonus * ENERGY_REGEN_TIME;
      }
    } else if (this.energyBattery < ENERGY_BATTERY_MAX) {
      const bonus = Math.trunc(diff / ENERGY_BATTERY_REGEN_TIME);
      if (bonus > 0) {
        this.energyBattery = Math.min(this.energyBattery + bonus, ENERGY_BATTERY_MAX);
        this.energyLastUpdate += bonus * ENERGY_BATTERY_REGEN_TIME;
      }
    } else {
      this.energyLastUpdate = time;
    }
    return this.energy;
  }

  setEnergyBattery(energyBattery: number): void {
    this.energyBattery = Math.max(0, Math.min(energyBattery, ENERGY_BATTERY_MAX));
    this.saveFields('energyBattery');
  }

  extractEnergyBattery(amount: number): PlayerChangeInfo | null {
    this.getEnergy();
    if (amount <= 0 || amount > this.energyBattery || this.energy + amount > ENERGY_OBTAIN_LIMIT) {
      return null;
    }
    if (this.energyBattery === ENERGY_BATTERY_MAX) {
      this.energyLastUpdate = getCurrentServerTime();
    }
    this.energyBattery -= amount;
    this.energy += amount;
    this.saveFields('energy', 'energyLastUpdate', 'energyBattery');
    const change = new PlayerChangeInfo();
    change.add(EnergySchema, this.getEnergyProto());
    return change;
  }

  addEnergy(amount: number, change: PlayerChangeInfo = new PlayerChangeInfo()): PlayerChangeInfo {
    if (amount <= 0) return change;
    return this.modifyEnergy(amount, change);
  }

  consumeEnergy(amount: number, change: PlayerChangeInfo = new PlayerChangeInfo()): PlayerChangeInfo {
    if (amount <= 0) return change;
    const out = this.modifyEnergy(-amount, change);
    this.trigger(QuestCondition.EnergyDeplete, amount, 0, 0);
    this.traceHuntManager.onSpendEnergy(amount);
    const gb = this.activityManager.getFirstActivity(GingerbreadActivity);
    gb?.onSpendEnergy(amount, change);
    return out;
  }

  private modifyEnergy(amount: number, change: PlayerChangeInfo): PlayerChangeInfo {
    this.getEnergy();
    this.energy = Math.max(this.energy + amount, 0);
    this.saveFields('energy', 'energyLastUpdate', 'energyBattery');
    change.add(EnergySchema, this.getEnergyProto());
    return change;
  }

  // Dailies & Monthly cards

  private getResetDay(): number {
    return getResetEpochDay(getCurrentServerTime(), this.deps.config.serverOptions.dailyResetHour);
  }

  checkResetDailies(): void {
    const resetHour = this.deps.config.serverOptions.dailyResetHour;
    const currentResetDay = this.getResetDay();

    if (currentResetDay <= this.lastEpochDay) {
      if (this.signInIndex <= 0) {
        this.grantSignInRewards(false);
      }
      this.refreshMonthlyCardRewards(false);
      return;
    }

    const lastTime = getResetTimeSecondsByEpochDay(this.lastEpochDay, resetHour);
    const now = getCurrentServerTime();
    const hasWeekChanged =
      getResetPeriodIndex(ResetCycle.WEEKLY, now, resetHour) >
      getResetPeriodIndex(ResetCycle.WEEKLY, lastTime, resetHour);
    const hasMonthChanged =
      getResetPeriodIndex(ResetCycle.MONTHLY, now, resetHour) >
      getResetPeriodIndex(ResetCycle.MONTHLY, lastTime, resetHour);

    this.resetDailies(hasWeekChanged, hasMonthChanged);
    this.trigger(QuestCondition.LoginTotal, 1, 0, 0);
    this.grantSignInRewards(hasMonthChanged);
    this.refreshMonthlyCardRewards(true);

    this.lastEpochDay = currentResetDay;
    this.saveFields('lastEpochDay');
  }

  private grantSignInRewards(resetMonthly: boolean): void {
    if (resetMonthly) this.signInIndex = 0;
    const nextSignIn = this.signInIndex + 1;
    const group = getDaysOfMonth(this.getResetDay());
    const data = this.deps.gameData.signInDataTable.get((group << 16) + nextSignIn);
    if (!data) return;

    const change = this.inventory.addItem(data.ItemId, data.ItemQty);
    this.addNextPackage(
      NetMsgId.signin_reward_change_notify,
      SigninRewardUpdateSchema,
      create(SigninRewardUpdateSchema, {
        Index: nextSignIn,
        Switch: resetMonthly,
        Change: change.toProto(),
      })
    );
    this.signInIndex = nextSignIn;
    this.saveFields('signInIndex');
  }

  resetDailies(resetWeekly: boolean, resetMonthly: boolean): void {
    const tickets = this.inventory.getResourceCount(JOINT_DRILL_TICKET_ID);
    if (tickets < 3) {
      this.inventory.addItem(JOINT_DRILL_TICKET_ID, 3 - tickets);
    }
    if (this.energyBuyCount !== 0) {
      this.setEnergyBuyCount(0);
    }
    if (resetWeekly) {
      const entries = this.inventory.getResourceCount(WEEKLY_ENTRY_ITEM_ID);
      if (entries < 3) {
        this.inventory.addItem(WEEKLY_ENTRY_ITEM_ID, 3 - entries);
      }
      this.progress.clearWeeklyTowerTicketLog();
      this.inventory.resetWeeklyMallPackagePurchases();
    }
    if (resetMonthly) {
      this.inventory.resetShopPurchases();
      this.inventory.resetMonthlyMallPackagePurchases();
    }
    this.questManager.resetDailyQuests(resetWeekly);
    this.battlePassManager.battlePass.resetDailyQuests(resetWeekly);
    this.dormManager.resetDailies();
    this.traceHuntManager.resetDailyQuota();
    this.activityManager.onDailyReset();
  }

  getMonthlyCardRemainingDays(cardId: string): number {
    const endDay = this.monthlyCardExpireDays.get(cardId);
    const currentDay = this.getResetDay();
    return endDay < currentDay ? 0 : endDay - currentDay;
  }

  receivedMonthlyCardRewardToday(cardId: string): boolean {
    const currentDay = this.getResetDay();
    return this.monthlyCardLastRewardDays.get(cardId) >= currentDay;
  }

  getMonthlyCardEndTime(cardId: string): number {
    const endDay = this.monthlyCardExpireDays.get(cardId);
    if (endDay <= 0) return 0;
    return getResetTimeSecondsByEpochDay(endDay + 1, this.deps.config.serverOptions.dailyResetHour);
  }

  activateMonthlyCard(cardId: string, durationDays: number): void {
    if (!cardId || durationDays <= 0) return;
    const currentDay = this.getResetDay();
    const remaining = this.getMonthlyCardRemainingDays(cardId);
    const claimedToday = this.receivedMonthlyCardRewardToday(cardId);
    const newRemaining =
      remaining > 0 || claimedToday ? remaining + durationDays : Math.max(durationDays - 1, 0);
    this.monthlyCardExpireDays.set(cardId, currentDay + newRemaining);
    this.saveFields('monthlyCardExpireDays');
  }

  private getMonthlyCardData(cardId: string): MallMonthlyCardDef | undefined {
    return this.deps.gameData.mallMonthlyCardDataTable.get(javaStringHashCode(cardId));
  }

  /** Adds today's reward for an active card, or returns null when there is nothing to claim. */
  claimMonthlyCardReward(cardId: string, change = new PlayerChangeInfo()): PlayerChangeInfo | null {
    const today = this.getResetDay();
    const endDay = this.monthlyCardExpireDays.get(cardId);
    if (endDay <= 0 || today > endDay || this.receivedMonthlyCardRewardToday(cardId)) return null;
    const rewards = this.getMonthlyCardData(cardId)?.getDailyRewards(this.deps.gameData);
    if (!rewards?.size) return null;

    this.inventory.addItems(rewards, change);
    this.monthlyCardLastRewardDays.set(cardId, today);
    this.saveFields('monthlyCardLastRewardDays');
    return change;
  }

  private refreshMonthlyCardRewards(notifyOnly: boolean): void {
    for (const [cardId] of this.monthlyCardExpireDays.entries()) {
      const cardData = this.getMonthlyCardData(cardId);
      const change = this.claimMonthlyCardReward(cardId);
      if (!cardData || !change) continue;

      this.addNextPackage(
        NetMsgId.monthly_card_rewards_notify,
        MonthlyCardRewardsSchema,
        create(MonthlyCardRewardsSchema, {
          Id: cardData.MonthlyCardId,
          Remaining: this.getMonthlyCardRemainingDays(cardId),
          Switch: !notifyOnly,
          EndTime: BigInt(this.getMonthlyCardEndTime(cardId)),
          Change: change.toProto(),
          Rewards: toItemTpls(cardData.getDailyRewards(this.deps.gameData)),
        })
      );
      this.addNextPackage(NetMsgId.items_change_notify, ChangeInfoSchema, change.toProto());
    }
  }

  // Mall state red dot

  hasAvailableFreeMallPackage(): boolean {
    for (const def of this.deps.gameData.mallPackageDataTable) {
      if (!def.isFreePackage()) continue;
      if (
        def.canPurchase(
          this.inventory.getMallPackagePurchaseCount(def.IdString),
          getCurrentServerTime(),
          this.deps.config.serverOptions.showAllSkinInMall,
          matchesShopCondition(this.level, def.ListCondType, def.listCondParams),
          matchesShopCondition(this.level, def.OrderCondType, def.orderCondParams)
        )
      ) {
        return true;
      }
    }
    return false;
  }

  queueMallPackageStateNotify(): void {
    this.addNextPackage(
      NetMsgId.mall_package_state_notify,
      MallPackageStateSchema,
      create(MallPackageStateSchema, { New: this.hasAvailableFreeMallPackage() })
    );
  }

  // Persistence

  toDocument(): GameDoc {
    return {
      _id: this.uid,
      accountUid: this.accountUid,
      ...(this.remoteToken !== null ? { remoteToken: this.remoteToken } : {}),
      name: this.name,
      signature: this.signature,
      gender: this.gender,
      headIcon: this.headIcon,
      avatarFrame: this.avatarFrame,
      skinId: this.skinId,
      titlePrefix: this.titlePrefix,
      titleSuffix: this.titleSuffix,
      music: this.music,
      musicList: [...this.musicList],
      honor: [...this.honor],
      showChars: [...this.showChars],
      boards: [...this.boards],
      level: this.level,
      exp: this.exp,
      worldClassStage: this.worldClassStage,
      energy: this.energy,
      energyBattery: this.energyBattery,
      energyLastUpdate: this.energyLastUpdate,
      energyBuyCount: this.energyBuyCount,
      claimedDictionaryEntries: this.claimedDictionaryEntries,
      levelRewards: this.levelRewards,
      claimedLevelRewards: this.claimedLevelRewards,
      signInIndex: this.signInIndex,
      lastEpochDay: this.lastEpochDay,
      lastLogin: this.lastLogin,
      createTime: this.createTime,
      monthlyCardExpireDays: this.monthlyCardExpireDays,
      monthlyCardLastRewardDays: this.monthlyCardLastRewardDays,
      newbieInfo: mapToDoc(this.newbieInfo),
    };
  }

  save(): void {
    this.queueWrite(() => this.store.replaceOne('players', this.uid, this.toDocument()));
  }

  // Proto

  getHonorInfo(honorId: number): HonorInfo {
    const info = create(HonorInfoSchema, { Id: honorId });
    if (this.inventory.honorLevels.has(honorId)) {
      info.AffinityLV = this.inventory.honorLevels.get(honorId);
    }
    return info;
  }

  getEnergyProto(): Energy {
    const primary = this.getEnergy();
    const elapsed = Math.max(getCurrentServerTime() - this.energyLastUpdate, 0);
    let isPrimary: boolean;
    let nextDuration: number;

    if (primary < MAX_ENERGY) {
      isPrimary = true;
      nextDuration = Math.max(ENERGY_REGEN_TIME - elapsed, 1);
    } else if (this.energyBattery < ENERGY_BATTERY_MAX) {
      isPrimary = false;
      nextDuration = Math.max(ENERGY_BATTERY_REGEN_TIME - elapsed, 1);
    } else {
      isPrimary = false;
      nextDuration = 0;
    }

    return create(EnergySchema, {
      UpdateTime: BigInt(this.energyLastUpdate),
      NextDuration: BigInt(nextDuration),
      Primary: primary,
      Secondary: this.energyBattery,
      IsPrimary: isPrimary,
    });
  }

  getFriendProto(): Friend {
    return create(FriendSchema, {
      Id: BigInt(this.uid),
      WorldClass: this.level,
      HeadIcon: this.headIcon,
      AvatarFrame: this.avatarFrame,
      NickName: this.name,
      Signature: this.signature,
      TitlePrefix: this.titlePrefix,
      TitleSuffix: this.titleSuffix,
      LastLoginTime: BigInt(this.lastLogin) * 1_000_000n,
      CharShows: this.showChars.map((charId) => {
        const ch = this.characters.getCharacterById(charId);
        if (ch) return create(CharShowSchema, { CharId: ch.charId, Level: ch.level, Skin: ch.skin });
        if (charId === 0) return create(CharShowSchema, {});
        return create(CharShowSchema, { CharId: charId, Level: 1, Skin: charId * 100 + 1 });
      }),
      Honors: this.honor.map((id) => this.getHonorInfo(id)),
    });
  }

  toProto(): PlayerInfo {
    const newbies = [...this.newbieInfo.entries()].map(([GroupId, StepId]) =>
      create(NewbieInfoSchema, { GroupId, StepId })
    );
    if (!this.newbieInfo.has(INTRO_GUIDE_ID)) {
      newbies.push(create(NewbieInfoSchema, { GroupId: INTRO_GUIDE_ID, StepId: -1 }));
    }

    const showCharProtos = this.showChars.map((charId) => {
      const ch = this.characters.getCharacterById(charId);
      if (!ch) return create(CharShowSchema, {});
      return create(CharShowSchema, { CharId: ch.charId, Level: ch.level, Skin: ch.skin });
    });

    const items = [];
    for (const [tid, qty] of this.inventory.items.entries()) {
      if (tid <= 0 || qty <= 0 || !this.deps.gameData.itemDataTable.get(tid)) continue;
      items.push(create(ItemSchema, { Tid: tid, Qty: qty }));
    }

    const res = [];
    for (const [tid, qty] of this.inventory.resources.entries()) {
      if (tid <= 0 || qty <= 0 || !this.deps.gameData.itemDataTable.get(tid)) continue;
      res.push(create(ResSchema, { Tid: tid, Qty: qty }));
    }

    const dictionaries = [];
    for (const tab of this.deps.gameData.dictionaryTabDataTable) {
      dictionaries.push(
        create(DictionaryTabSchema, {
          TabId: tab.Id,
          Entries: tab.entries.map((entry) =>
            create(DictionaryEntrySchema, {
              Index: entry.Index,
              // shortcut: DictionaryEntry.json has no client unlock conditions; expose entries as claimable until claimed
              Status: this.claimedDictionaryEntries.has(entry.Id) ? 2 : 1,
            })
          ),
        })
      );
    }

    const bookCharIds: number[] = [];
    for (const ch of this.characters.getCharacterCollection()) {
      if (ch.hasPendingPotentialBookRewards()) bookCharIds.push(ch.charId);
    }

    const proto = create(PlayerInfoSchema, {
      ServerTs: BigInt(getCurrentServerTime()),
      SigninIndex: this.signInIndex,
      TowerTicket: this.progress.towerTickets,
      DailyShopRewardStatus: this.questManager.hasDailyShopReward(),
      DailyMallRewardStatus: this.questManager.hasDailyMallReward(),
      MusicInfo: BigInt(this.music),
      Achievements: new Uint8Array(64),
      Dorm: this.dormManager.getDormHotProto(),
      Acc: create(AccInfoSchema, {
        NickName: this.name,
        Signature: this.signature,
        Gender: this.gender,
        Id: BigInt(this.uid),
        HeadIcon: this.headIcon,
        AvatorFrame: this.avatarFrame,
        SkinId: this.skinId,
        TitlePrefix: this.titlePrefix,
        TitleSuffix: this.titleSuffix,
        CreateTime: BigInt(this.createTime),
        Chars: showCharProtos,
        Newbies: newbies,
      }),
      Honors: this.honor.map((id) => this.getHonorInfo(id)),
      HonorList: [...this.inventory.getAllHonorTitles()],
      ActivityHonors: [...this.inventory.honorLevels.entries()].map(([Id, Lv]) =>
        create(ActivityHonorSchema, { Id, Lv })
      ),
      WorldClass: create(WorldClassInfoSchema, { Cur: this.level, LastExp: this.exp }),
      Energy: create(EnergyInfoSchema, {
        Energy: this.getEnergyProto(),
        Count: this.energyBuyCount,
      }),
      Chars: [...this.characters.getCharacterCollection()].map((c) => c.toProto()),
      Discs: [...this.characters.getDiscCollection()].map((d) => d.toProto()),
      Items: items,
      Res: res,
      Formation: create(TowerFormationSchema, {
        Info: [...this.formations.formations.values()].map((f) => f.toProto()),
      }),
      State: create(StateInfoSchema, {
        StorySet: this.storyManager.hasNew(),
        Friend: this.friendList.hasPendingRequests(),
        Mail: { New: this.mailbox.hasNewMail() },
        BattlePass: this.battlePassManager.getStateProto(),
        WorldClassReward: { Flag: this.levelRewards.toBigEndianByteArray() },
        Achievement: { New: this.achievementManager.hasNewAchievements() },
        FriendEnergy: { State: this.friendList.hasEnergy() },
        MallPackage: { New: this.hasAvailableFreeMallPackage() },
        TravelerDuelQuest: create(QuestStateSchema, { Type: QuestType.TravelerDuel }),
        StarTower: {},
        ScoreBoss: {},
        CharAffinityRewards: [],
        TraceHunt: { BossRewardCanReceive: this.traceHuntManager.isHuntComplete() },
        DormStateFlag: this.dormManager.getState(),
        Soldier: this.soldierManager.getStateProto(),
        StarTowerBook: { CharIds: bookCharIds },
      }),
      Titles: [...this.inventory.titles].map((TitleId) => create(TitleSchema, { TitleId })),
      Board: [...this.boards],
      MusicList: this.musicList.length > 0 ? [...this.musicList] : this.music > 0 ? [this.music] : [],
      Dictionaries: dictionaries,
      Handbook: [
        this.characters.getCharacterHandbook(),
        this.characters.getDiscHandbook(),
        this.storyManager.getCgHandbook(),
      ],
      Phone: { NewMessage: this.characters.getNewPhoneMessageCount() },
      Agent: { Infos: [...this.agentManager.agents.values()].map((a) => a.toProto()) },
      Activities: [...this.activityManager.activities.values()].map((a) => a.toProto()),
      HuntPermit: {
        Tid: TRACE_HUNT_PERMIT_ITEM_ID,
        DailyCount: this.traceHuntManager.dailyPermits,
        GrantedCount: this.traceHuntManager.huntPermits,
      },
      TraceRequest: {
        Tid: TRACE_HUNT_REQUEST_ITEM_ID,
        DailyCount: this.traceHuntManager.dailyRequests,
        GrantedCount: this.traceHuntManager.traceRequests,
      },
    });

    this.progress.encodePlayerInfo(proto);
    this.questManager.encodePlayerInfo(proto);
    this.storyManager.encodePlayerInfo(proto);
    return proto;
  }
}
