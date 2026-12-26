import type { ItemRewardList } from '@nebula/shared';
import type { GameData } from './game-data';

/** Element metadata ported from emu.nebula.game.character.ElementType. */
export class ElementType {
  readonly value: number;
  readonly subNoteSkillItemId: number;
  readonly gemAttrTypes: ReadonlySet<number>;

  private static readonly byValue = new Map<number, ElementType>();
  private static readonly elementSubNotes = new Set<number>();

  private constructor(value: number, subNoteSkillItemId = 0, attrTypes: readonly number[] = []) {
    this.value = value;
    this.subNoteSkillItemId = subNoteSkillItemId;
    this.gemAttrTypes = new Set(attrTypes);
    ElementType.byValue.set(value, this);
    if (subNoteSkillItemId > 0) {
      ElementType.elementSubNotes.add(subNoteSkillItemId);
    }
  }

  static readonly INHERIT = new ElementType(0);
  static readonly AQUA = new ElementType(1, 90018, [17, 23]);
  static readonly FIRE = new ElementType(2, 90019, [18, 24]);
  static readonly EARTH = new ElementType(3, 90021, [19, 25]);
  static readonly WIND = new ElementType(4, 90020, [20, 26]);
  static readonly LIGHT = new ElementType(5, 90022, [21, 27]);
  static readonly DARK = new ElementType(6, 90023, [22, 28]);
  static readonly NONE = new ElementType(7);

  static getByValue(value: number): ElementType | undefined {
    return ElementType.byValue.get(value);
  }

  static isElementSubNote(itemId: number): boolean {
    return ElementType.elementSubNotes.has(itemId);
  }
}

/** Ported from emu.nebula.game.inventory.ItemType. */
export enum ItemType {
  Res = 1,
  Item = 2,
  Char = 3,
  Energy = 4,
  WorldRankExp = 5,
  RogueItem = 6,
  Disc = 7,
  Equipment = 9,
  CharacterSkin = 10,
  MonthlyCard = 11,
  Title = 12,
  Honor = 13,
  HeadItem = 14,
  LevelHonor = 15,
  TraceRequest = 16,
  HuntPermit = 17,
  SoldierItem = 18,
  DormFurniture = 19,
  DormHonor = 20,
  BattlePassExp = 21,
  AvatarFrame = 22,
}

/** Ported from emu.nebula.game.inventory.ItemSubType. */
export enum ItemSubType {
  Res = 1,
  Item = 2,
  Char = 3,
  Energy = 4,
  WorldRankExp = 5,
  CharShard = 6,
  Disc = 8,
  TalentStrengthen = 9,
  DiscStrengthen = 12,
  DiscPromote = 13,
  LevelHonor = 15,
  TreasureBox = 17,
  GearTreasureBox = 18,
  SubNoteSkill = 19,
  SkillStrengthen = 24,
  CharacterLimitBreak = 25,
  MonthlyCard = 30,
  EnergyItem = 31,
  ComCYO = 32,
  OutfitCYO = 33,
  RandomPackage = 34,
  Equipment = 35,
  FateCard = 37,
  EquipmentExp = 38,
  DiscLimitBreak = 40,
  Potential = 41,
  SpecificPotential = 42,
  Honor = 43,
  CharacterYO = 44,
  PlayHead = 45,
  CharacterSkin = 46,
  SouvenirEnergyItem = 47,
  Build = 48,
  Chess = 49,
  DormHonor = 50,
  DormFurniture = 51,
  DormKit = 52,
  DormScene = 53,
  DormSkin = 54,
  DormRoom = 55,
  DormLayout = 56,
  TokenItem = 57,
  SoldierEquip = 58,
  AvatarFrame = 59,
}

/** Ported from emu.nebula.game.dating.DatingEventType. */
export enum DatingEventType {
  Start = 1,
  End = 2,
  Landmark = 3,
  Regular = 4,
  LimitedLandmark = 5,
  BranchA = 6,
  BranchB = 7,
  BeforeBranch = 8,
  AfterBranch = 9,
}

/** Ported from emu.nebula.game.tower.room.RoomType. */
export enum RoomType {
  BattleRoom = 0,
  EliteBattleRoom = 1,
  BossRoom = 2,
  FinalBossRoom = 3,
  DangerRoom = 4,
  HorrorRoom = 5,
  ShopRoom = 6,
  EventRoom = 7,
  UnifyBattleRoom = 15,
}

/** Ported from emu.nebula.game.quest.QuestType. */
export enum QuestType {
  UnknownQuest = 0,
  TourGuide = 1,
  Daily = 2,
  TravelerDuel = 3,
  TravelerDuelChallenge = 4,
  Affinity = 5,
  BattlePassDaily = 6,
  BattlePassWeekly = 7,
  VampireSurvivorNormal = 8,
  VampireSurvivorSeason = 9,
  Tower = 10,
  Demon = 11,
  TowerEvent = 12,
  Weekly = 13,
  Assist = 14,
  Dorm = 15,
  GuideMission = 16,
}

/** Ported verbatim from emu.nebula.game.quest.QuestCondition. */
export enum QuestCondition {
  BattleTotal = 3,
  BattlesTotalWithPartner = 4,
  CharacterAcquireQuantityRarityAndAdvancement = 6,
  CharacterAdvanceTotal = 7,
  CharacterSkillUpTotal = 8,
  CharacterSkillWithSpecificUpTotal = 9,
  CharacterUpTotal = 12,
  CharacterWithSpecificAdvance = 13,
  CharacterWithSpecificUpLevel = 15,
  CharactersWithSpecificNumberLevelAndAttributes = 17,
  CharactersWithSpecificQuantityAdvancementCountAndAttribute = 19,
  CharactersWithSpecificQuantityRarityAndLevel = 22,
  ChatTotal = 23,
  DailyInstanceClearSpecificDifficultyAndTotal = 24,
  DailyInstanceClearSpecificTypeAndTotal = 25,
  DailyInstanceClearTotal = 26,
  DiscAcquireQuantityLevelAndRarity = 30,
  DiscAcquireQuantityPhaseAndRarity = 31,
  DiscAcquireQuantityStarAndRarity = 32,
  DiscLimitBreakTotal = 33,
  DiscPromoteTotal = 34,
  DiscStrengthenTotal = 35,
  DiscWithSpecificQuantityLevelAndRarity = 36,
  DiscWithSpecificQuantityPhaseAndRarity = 37,
  DiscWithSpecificQuantityStarAndRarity = 38,
  EnergyDeplete = 39,
  GachaTotal = 44,
  GiftGiveTotal = 45,
  InfinityTowerClearSpecificFloor = 46,
  InfinityTowerClearTotal = 47,
  ItemsAdd = 48,
  ItemsDeplete = 49,
  ItemsProductTotal = 50,
  LoginTotal = 51,
  QuestTravelerDuelChallengeTotal = 52,
  QuestTourGuideSpecific = 53,
  QuestWithSpecificType = 55,
  RegionBossClearSpecificFullStarWithBossIdAndDifficulty = 56,
  RegionBossClearSpecificLevelWithDifficultyAndTotal = 57,
  RegionBossClearSpecificTotal = 58,
  RegionBossClearTotal = 59,
  SkillsWithSpecificQuantityAndLevel = 60,
  StageClearSpecificStars = 62,
  StoryClear = 63,
  TrekkerVersusClearCount = 64,
  TrekkerVersusClearWithSpecificAffix = 65,
  TrekkerVersusClearWithSpecificDifficultyAndTotal = 66,
  TrekkerVersusFansWithSpecificLevel = 67,
  WorldClassSpecific = 71,
  RegionBossClearSpecificTypeWithTotal = 72,
  CharactersWithSpecificDatingCount = 73,
  CharactersDatingTotal = 74,
  VampireSurvivorSeasonScore = 75,
  VampireSurvivorLevelScore = 76,
  VampireSurvivorPassedSpecificLevel = 77,
  CharacterParticipateTowerNumber = 78,
  CharacterAllSkillReachSpecificLevel = 79,
  VampireClearTotal = 81,
  VampireWithSpecificClearTotal = 82,
  AgentFinishTotal = 83,
  AgentWithSpecificFinishTotal = 84,
  ActivityMiningEnterLayer = 86,
  ActivityMiningDestroyGrid = 87,
  BossRushTotalStars = 88,
  InfinityTowerClearSpecificDifficultyAndTotal = 89,
  SkillInstanceClearTotal = 90,
  VampireSurvivorSpecificPassedLevel = 91,
  WeekBoosClearSpecificDifficultyAndTotal = 92,
  NpcAffinityWithSpecificLevel = 93,
  CharacterPassedWithSpecificTowerAndCount = 94,
  ActivityCookieLevelAccPackage = 96,
  ActivityCookieLevelScore = 97,
  ActivityCookieTypeAccPackage = 98,
  ActivityCookieTypeAccPackCookie = 99,
  ActivityCookieTypeAccRhythm = 100,
  ActivityCookieTypeChallenge = 101,
  CharGemInstanceClearTotal = 104,
  DailyShopReceiveShopTotal = 105,
  AgentApplyTotal = 106,
  ActivityScore = 107,
  ActivityTypeAvgReadWithSpecificIdAndLevelId = 108,
  ActivityTypeLevelPassedWithSpecificIdAndLevelId = 109,
  ActivityTypeLevel3StarPassedWithSpecificIdAndLevelId = 110,
  ActivityTypeLevelStarWithSpecificIdAndLevelTypeTotal = 111,
  ActivityTypeLevelPassedWithSpecificIdAndLevelIdAndSpecificPositionAndCharElem = 112,
  ActivityTypeLevelPassedSpecificIdTotal = 113,
  StorySetClearSpecific = 116,
  CharacterWithSpecificSkillAndLevel = 118,
  DiscWithSpecificQuantityLevelAndAttr = 119,
  TutorialLevelClearSpecific = 120,
  TutorialLevelSpecificClearTotal = 121,
  DiscWithSpecificQuantityPhaseAndAttr = 122,
  WeekBossClearTotal = 123,
  ActivityStoryReadStory = 124,
  ActivitySoldierScore = 158,
  DormRewardReceive = 162,
  DormUnlockRoom = 163,
  DormPlaceFurniture = 164,
  DormRoleInteractionReward = 165,
  DormFurnitureCollect = 166,
  DormDailyReceiveReward = 171,
  DormSendGift = 172,
  ActivityStoryPass = 173,
  SoldierClearTotal = 174,
  SoldierClearTotalWithSeason = 175,
  SoldierSpecificRankWithSeason = 176,
  DormSaveRoom = 177,
  HandbookUnlock = 178,
  DormFurnitureDecompose = 179,
  DormFurnitureCraft = 180,
  ThemeChange = 181,
  DemonKingSkinChange = 182,
  DormSetRoomScene = 184,
  SoldierDiceFailTotalWithSeason = 185,
  SoldierBossAppearTotalWithSeason = 186,
  SoldierDiceAllSuccessWithSeason = 187,
  ClientReport = 200,
  TowerBattleTimes = 501,
  TowerBossChallengeSpecificHighRewardWithTotal = 502,
  TowerBuildSpecificCharacter = 503,
  TowerBuildSpecificScoreWithTotal = 504,
  TowerClearSpecificCharacterTypeWithTotal = 505,
  TowerClearSpecificGroupIdAndDifficulty = 506,
  TowerClearSpecificLevelWithDifficultyAndTotal = 507,
  TowerClearTotal = 508,
  TowerEnterRoom = 509,
  TowerEnterTotal = 510,
  TowerEventTimes = 511,
  TowerFateTimes = 512,
  TowerItemsGet = 513,
  TowerSpecificDifficultyShopBuyTimes = 514,
  TowerGrowthSpecificNote = 515,
  TowerClearSpecificLevelWithDifficultyAndTotalHistory = 516,
  TowerBookWithSpecificEvent = 517,
  TowerBookWithSpecificFateCard = 518,
  TowerBookWithSpecificPotential = 520,
  TowerBuildSpecificDifficultyAndScoreWithTotal = 521,
  TowerSpecificDifficultyStrengthenMachineTotal = 522,
  TowerSpecificDifficultyKillBossTotal = 524,
  TowerBookSpecificCharWithPotentialTotal = 525,
  TowerBuildSpecificCharSpecificScoreWithTotal = 526,
  TowerGrowthWithSpecificNote = 527,
  TowerSpecificFateCardReRollTotal = 528,
  TowerSpecificPotentialReRollTotal = 529,
  TowerSpecificShopReRollTotal = 530,
  TowerSpecificNoteActivateTotal = 531,
  TowerSpecificNoteLevelTotal = 532,
  TowerSpecificPotentialBonusTotal = 533,
  TowerSpecificPotentialLuckyTotal = 534,
  TowerSpecificShopBuyDiscountTotal = 535,
  TowerSpecificSecondarySkillActivateTotal = 536,
  TowerSpecificGetExtraNoteLvTotal = 537,
  TowerEnterFloor = 538,
  TowerSweepTimes = 539,
  TowerSweepTotal = 540,
  TowerBattleWithPartner = 541,
}

/** Ported from emu.nebula.game.achievement.AchievementParamCond. */
export class AchievementParamCond {
  readonly value: number;
  private readonly op: (param: number, value: number) => boolean;

  private static readonly cache: AchievementParamCond[] = [];

  private constructor(value: number, op: (param: number, value: number) => boolean) {
    this.value = value;
    this.op = op;
    AchievementParamCond.cache[value] = this;
  }

  static readonly EQUALS = new AchievementParamCond(0, (param, value) => value === param);
  static readonly ANY = new AchievementParamCond(1, () => true);
  static readonly NOT_EQUALS = new AchievementParamCond(2, (param, value) => value !== param);
  static readonly GREATER_THAN = new AchievementParamCond(3, (param, value) => value > param);
  static readonly GREATER_THAN_OR_EQ = new AchievementParamCond(4, (param, value) => value >= param);
  static readonly LESS_THAN = new AchievementParamCond(5, (param, value) => value < param);
  static readonly LESS_THAN_OR_EQ = new AchievementParamCond(6, (param, value) => value <= param);

  test(param: number, value: number): boolean {
    return this.op(param, value);
  }

  static getByValue(value: number): AchievementParamCond {
    return AchievementParamCond.cache[value] ?? AchievementParamCond.EQUALS;
  }
}

/** Shared interface ported from emu.nebula.game.quest.QuestData. */
export interface QuestData {
  getId(): number;
  getQuestKey(): bigint;
  getQuestType(): number;
  getCompleteCond(): number;
  getCompleteCondParams(): readonly number[];
}

export function computeQuestKey(questType: number, id: number): bigint {
  return (BigInt(questType) << 32n) + BigInt(id);
}

/** Shared interface ported from emu.nebula.game.instance.InstanceData. */
export interface InstanceData {
  getId(): number;
  getNeedWorldClass(): number;
  getEnergyConsume(): number;
  getMaxStar(): number;
  getFirstRewards(rewardType?: number, gameData?: GameData): ItemRewardList;
  getRewards(rewardType?: number, gameData?: GameData): ItemRewardList;
}

/** Shared interface ported from emu.nebula.game.jointdrill.JointDrillLevelData. */
export interface JointDrillLevelData {
  getId(): number;
  getDrillLevelGroupId(): number;
  getPreLevelId(): number;
  getMaxBattleNum(): number;
  getBattleTime(): number;
  getTimeScore(): number;
  getScorePerSec(): number;
  getLevelScore(): number;
  getBaseHpScore(): number;
  getFirstRewards(): ItemRewardList;
  getRewards(): ItemRewardList;
}

/** Shared interface ported from emu.nebula.game.dating.DatingEvent. */
export interface DatingEvent {
  getId(): number;
}
