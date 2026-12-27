import { DataTable } from './data-table';
import type {
  AchievementDef,
  DailyQuestActiveDef,
  DailyQuestDef,
  MainScreenCGDef,
  StoryDef,
  StoryEvidenceDef,
  StorySetSectionDef,
  TutorialLevelDef,
  WeeklyQuestActiveDef,
  WeeklyQuestDef,
} from './story-quests-achievements';
import type {
  ActivityAvgLevelDef,
  ActivityDef,
  ActivityDoubleDef,
  ActivityDoubleQuestDef,
  ActivityGoodsDef,
  ActivityLevelsLevelDef,
  ActivityMailBindControlDef,
  ActivityPenguinCardLevelDef,
  ActivityPenguinCardQuestDef,
  ActivityPenguinCardQuestGroupDef,
  ActivityShopControlDef,
  ActivityShopDef,
  ActivityStoryChapterDef,
  ActivityStoryDef,
  ActivityTaskDef,
  ActivityTaskGroupDef,
  BdConvertContentDef,
  BdConvertDef,
  BdConvertRewardGroupDef,
  CookieLevelDef,
  MiningControlDef,
  MiningDemoConfigDef,
  MiningQuestDef,
  MiningStoryDef,
  MiningSupportDef,
  MiningTreasureDef,
  FollowSocialMediaControlDef,
  FollowSocialMediaLinkConfigDef,
  GingerbreadControlDef,
  GingerbreadQuestDef,
  JointDrill2LevelDef,
  JointDrillControlDef,
  JointDrillLevelDef,
  JointDrillQuestDef,
  JointDrillRankDef,
  LoginRewardGroupControlDef,
  PeriodicQuestControlDef,
  PeriodicQuestDef,
  TowerDefenseLevelDef,
  TowerDefenseQuestDef,
  TowerDefenseQuestGroupDef,
  TrialControlDef,
  TrialGroupDef,
} from './activity-core';
import type {
  AgentDef,
  BattlePassDef,
  BattlePassLevelDef,
  BattlePassQuestDef,
  BattlePassRewardDef,
  DictionaryEntryDef,
  DictionaryTabDef,
} from './battlepass-commissions-dict';
import type {
  AffinityGiftDef,
  AffinityLevelDef,
  AffinityQuestDef,
  CharGemAttrValueDef,
  CharGemDef,
  CharGemSlotControlDef,
  CharGradeDef,
  CharItemExpDef,
  CharRaritySequenceDef,
  CharacterAdvanceDef,
  CharacterArchiveDef,
  CharacterDef,
  CharacterSkillUpgradeDef,
  CharacterSkinDef,
  CharacterUpgradeDef,
  ChatDef,
  DatingCharacterEventDef,
  DatingLandmarkDef,
  DatingLandmarkEventDef,
  HonorDef,
  PlotDef,
  TalentDef,
  TalentGroupDef,
} from './characters';
import type { CharGemAttrGroupDef } from './custom';
import type {
  DiscDef,
  DiscItemExpDef,
  DiscPromoteDef,
  DiscPromoteLimitDef,
  DiscStrengthenDef,
  SecondarySkillDef,
} from './discs';
import type {
  DormAchievementDef,
  DormFurnitureDef,
  DormHonorTitleDef,
  DormInteractiveDef,
  DormLayoutRewardDef,
  DormQuestDef,
  DormQuestGroupDef,
  DormRewardDef,
  DormRoleDef,
  DormRoleSkinDef,
  DormRoomDef,
  DormRoomLayoutDef,
  DormRoomSceneDef,
} from './dorm';
import type {
  GachaATypeProbDef,
  GachaDef,
  GachaNewbieDef,
  GachaRewardDef,
  GachaStorageDef,
  GachaTypeDef,
} from './gacha';
import type {
  AssistQuestDef,
  AssistQuestGroupDef,
  GuideMissionChapterDef,
  GuideMissionQuestDef,
  GuideMissionQuestGroupDef,
  TourGuideQuestDef,
  TourGuideQuestGroupDef,
} from './guide-tour-assist';
import type {
  InfinityTowerDifficultyDef,
  InfinityTowerLevelDef,
  InfinityTowerSeasonControlDef,
  InfinityTowerSeasonControlStarRewardDef,
  InfinityTowerSeasonFloorDef,
  InfinityTowerSeasonStageDef,
  InfinityTowerSeasonStageStarRewardDef,
  ScoreBossControlDef,
  ScoreBossRewardDef,
  TraceHuntControlDef,
  TraceHuntLevelDef,
  TraceHuntNpcBossDef,
  TraceHuntSelfHuntExtraCostDef,
  TraceHuntStarDef,
  VampireSurvivorDef,
  VampireSurvivorQuestDef,
  VampireTalentDef,
} from './infinitytower-endgame';
import type {
  CharGemInstanceDef,
  CharGemInstanceRewardGroupDef,
  DailyInstanceDef,
  DailyInstanceRewardGroupDef,
  RegionBossLevelDef,
  SkillInstanceDef,
  WeekBossLevelDef,
} from './instances';
import type {
  DropDef,
  EnergyBuyDef,
  HonorLevelDef,
  ItemDef,
  PlayerHeadDef,
  PlayerHeadFrameDef,
  ProductionDef,
  TitleDef,
} from './items';
import type { DemonAdvanceDef, GuideGroupDef, HandbookDef, SignInDef, WorldClassDef } from './misc';
import type {
  MallActivityDef,
  MallGemDef,
  MallMonthlyCardDef,
  MallPackageDef,
  MallShopDef,
  MonthlyCardRewardDef,
  ResidentGoodsDef,
  ResidentShopDef,
} from './shops';
import type {
  SoldierBossTemplateDef,
  SoldierCardEffectDef,
  SoldierCharacterDef,
  SoldierCheckStageAddScoreDef,
  SoldierEndingPlanDef,
  SoldierEquipmentDef,
  SoldierEventBattlePoolDef,
  SoldierEventPersonalityStoryDef,
  SoldierEventPlanDef,
  SoldierFloorDef,
  SoldierGradeChallengeDef,
  SoldierNodePlanDef,
  SoldierSeasonDef,
  SoldierShopLevelDef,
  SoldierShopPoolDef,
  SoldierSpecialItemDef,
  SoldierStoryPersonalityOptionDef,
  SoldierStoryResultDef,
  SoldierStoryRewardDef,
  SoldierStrategyCardDef,
  SoldierTechNodeDef,
  SoldierTotalRewardDef,
} from './soldier';
import type {
  CharPotentialDef,
  FateCardDef,
  NpcAffinityGroupDef,
  NpcAffinityPlotDef,
  PotentialDef,
  StarTowerBookEventRewardDef,
  StarTowerBookFateCardBundleDef,
  StarTowerBookFateCardDef,
  StarTowerBookFateCardQuestDef,
  StarTowerBookPotentialRewardDef,
  StarTowerBuildRankDef,
  StarTowerDef,
  StarTowerEventDef,
  StarTowerFloorExpDef,
  StarTowerGrowthNodeDef,
  StarTowerNpcDef,
  StarTowerQuestDef,
  StarTowerStageDef,
  StarTowerTeamExpDef,
  SubNoteSkillPromoteGroupDef,
  TowerVitaOptionDef,
} from './startower';
import type {
  TravelerDuelChallengeAffixDef,
  TravelerDuelChallengeControlDef,
  TravelerDuelChallengeQuestDef,
  TravelerDuelFansLevelDef,
  TravelerDuelHotValueItemDef,
  TravelerDuelHotValueRewardsDef,
  TravelerDuelIdleRewardsDef,
  TravelerDuelTargetDef,
} from './traveler-duel';
import type { WeightedList } from '@nebula/shared';

/** Container holding all 188 static DataTables and derived cross-table indexes. */
export class GameData {
  // ===== Characters =====
  readonly characterDataTable = new DataTable<CharacterDef>();
  readonly characterAdvanceDataTable = new DataTable<CharacterAdvanceDef>();
  readonly charGradeDataTable = new DataTable<CharGradeDef>();
  readonly charRaritySequenceDataTable = new DataTable<CharRaritySequenceDef>();
  readonly characterSkillUpgradeDataTable = new DataTable<CharacterSkillUpgradeDef>();
  readonly characterUpgradeDataTable = new DataTable<CharacterUpgradeDef>();
  readonly charItemExpDataTable = new DataTable<CharItemExpDef>();
  readonly characterSkinDataTable = new DataTable<CharacterSkinDef>();
  readonly characterArchiveDataTable = new DataTable<CharacterArchiveDef>();
  readonly talentGroupDataTable = new DataTable<TalentGroupDef>();
  readonly talentDataTable = new DataTable<TalentDef>();

  // Characters: Emblems
  readonly charGemDataTable = new DataTable<CharGemDef>();
  readonly charGemSlotControlDataTable = new DataTable<CharGemSlotControlDef>();
  readonly charGemAttrGroupDataTable = new DataTable<CharGemAttrGroupDef>();
  readonly charGemAttrValueDataTable = new DataTable<CharGemAttrValueDef>();

  // Characters: Affinity
  readonly affinityLevelDataTable = new DataTable<AffinityLevelDef>();
  readonly affinityGiftDataTable = new DataTable<AffinityGiftDef>();
  readonly affinityQuestDataTable = new DataTable<AffinityQuestDef>();
  readonly plotDataTable = new DataTable<PlotDef>();

  // Characters: Phone
  readonly chatDataTable = new DataTable<ChatDef>();

  // Characters: Dating
  readonly datingLandmarkDataTable = new DataTable<DatingLandmarkDef>();
  readonly datingLandmarkEventDataTable = new DataTable<DatingLandmarkEventDef>();
  readonly datingCharacterEventDataTable = new DataTable<DatingCharacterEventDef>();

  // ===== Discs =====
  readonly discDataTable = new DataTable<DiscDef>();
  readonly discStrengthenDataTable = new DataTable<DiscStrengthenDef>();
  readonly discItemExpDataTable = new DataTable<DiscItemExpDef>();
  readonly discPromoteDataTable = new DataTable<DiscPromoteDef>();
  readonly discPromoteLimitDataTable = new DataTable<DiscPromoteLimitDef>();
  readonly secondarySkillDataTable = new DataTable<SecondarySkillDef>();

  // ===== Items =====
  readonly itemDataTable = new DataTable<ItemDef>();
  readonly productionDataTable = new DataTable<ProductionDef>();
  readonly playerHeadDataTable = new DataTable<PlayerHeadDef>();
  readonly playerHeadFrameDataTable = new DataTable<PlayerHeadFrameDef>();
  readonly titleDataTable = new DataTable<TitleDef>();
  readonly honorDataTable = new DataTable<HonorDef>();
  readonly honorLevelDataTable = new DataTable<HonorLevelDef>();
  readonly dropDataTable = new DataTable<DropDef>();
  readonly energyBuyDataTable = new DataTable<EnergyBuyDef>();

  // ===== Shops =====
  readonly mallMonthlyCardDataTable = new DataTable<MallMonthlyCardDef>();
  readonly mallPackageDataTable = new DataTable<MallPackageDef>();
  readonly mallShopDataTable = new DataTable<MallShopDef>();
  readonly mallGemDataTable = new DataTable<MallGemDef>();
  readonly mallActivityDataTable = new DataTable<MallActivityDef>();
  readonly monthlyCardRewardDataTable = new DataTable<MonthlyCardRewardDef>();
  readonly residentShopDataTable = new DataTable<ResidentShopDef>();
  readonly residentGoodsDataTable = new DataTable<ResidentGoodsDef>();

  // ===== Battle Pass =====
  readonly battlePassDataTable = new DataTable<BattlePassDef>();
  readonly battlePassLevelDataTable = new DataTable<BattlePassLevelDef>();
  readonly battlePassQuestDataTable = new DataTable<BattlePassQuestDef>();
  readonly battlePassRewardDataTable = new DataTable<BattlePassRewardDef>();

  // ===== Commissions =====
  readonly agentDataTable = new DataTable<AgentDef>();

  // ===== Dictionary =====
  readonly dictionaryTabDataTable = new DataTable<DictionaryTabDef>();
  readonly dictionaryEntryDataTable = new DataTable<DictionaryEntryDef>();

  // ===== Gacha =====
  readonly gachaATypeProbDataTable = new DataTable<GachaATypeProbDef>();
  readonly gachaDataTable = new DataTable<GachaDef>();
  readonly gachaNewbieDataTable = new DataTable<GachaNewbieDef>();
  readonly gachaRewardDataTable = new DataTable<GachaRewardDef>();
  readonly gachaStorageDataTable = new DataTable<GachaStorageDef>();
  readonly gachaTypeDataTable = new DataTable<GachaTypeDef>();

  // ===== Story =====
  readonly storyDataTable = new DataTable<StoryDef>();
  readonly storySetSectionDataTable = new DataTable<StorySetSectionDef>();
  readonly storyEvidenceDataTable = new DataTable<StoryEvidenceDef>();
  readonly mainScreenCGDataTable = new DataTable<MainScreenCGDef>();

  // ===== Daily/Weekly Quests =====
  readonly dailyQuestDataTable = new DataTable<DailyQuestDef>();
  readonly dailyQuestActiveDataTable = new DataTable<DailyQuestActiveDef>();
  readonly weeklyQuestDataTable = new DataTable<WeeklyQuestDef>();
  readonly weeklyQuestActiveDataTable = new DataTable<WeeklyQuestActiveDef>();

  // ===== Achievements =====
  readonly achievementDataTable = new DataTable<AchievementDef>();

  // ===== Tutorials =====
  readonly tutorialLevelDataTable = new DataTable<TutorialLevelDef>();

  // ===== Instances =====
  readonly dailyInstanceDataTable = new DataTable<DailyInstanceDef>();
  readonly dailyInstanceRewardGroupDataTable = new DataTable<DailyInstanceRewardGroupDef>();
  readonly regionBossLevelDataTable = new DataTable<RegionBossLevelDef>();
  readonly skillInstanceDataTable = new DataTable<SkillInstanceDef>();
  readonly charGemInstanceDataTable = new DataTable<CharGemInstanceDef>();
  readonly charGemInstanceRewardGroupDataTable = new DataTable<CharGemInstanceRewardGroupDef>();
  readonly weekBossLevelDataTable = new DataTable<WeekBossLevelDef>();

  // ===== Star Tower =====
  readonly starTowerDataTable = new DataTable<StarTowerDef>();
  readonly starTowerStageDataTable = new DataTable<StarTowerStageDef>();
  readonly starTowerGrowthNodeDataTable = new DataTable<StarTowerGrowthNodeDef>();
  readonly starTowerFloorExpDataTable = new DataTable<StarTowerFloorExpDef>();
  readonly starTowerTeamExpDataTable = new DataTable<StarTowerTeamExpDef>();
  readonly starTowerEventDataTable = new DataTable<StarTowerEventDef>();
  readonly starTowerQuestDataTable = new DataTable<StarTowerQuestDef>();
  readonly starTowerBuildRankDataTable = new DataTable<StarTowerBuildRankDef>();
  readonly starTowerBookPotentialRewardDataTable = new DataTable<StarTowerBookPotentialRewardDef>();
  readonly starTowerBookEventRewardDataTable = new DataTable<StarTowerBookEventRewardDef>();
  readonly towerVitaOptionDataTable = new DataTable<TowerVitaOptionDef>();
  readonly subNoteSkillPromoteGroupDataTable = new DataTable<SubNoteSkillPromoteGroupDef>();
  readonly potentialDataTable = new DataTable<PotentialDef>();
  readonly charPotentialDataTable = new DataTable<CharPotentialDef>();
  readonly starTowerBookFateCardBundleDataTable = new DataTable<StarTowerBookFateCardBundleDef>();
  readonly starTowerBookFateCardQuestDataTable = new DataTable<StarTowerBookFateCardQuestDef>();
  readonly starTowerBookFateCardDataTable = new DataTable<StarTowerBookFateCardDef>();
  readonly fateCardDataTable = new DataTable<FateCardDef>();
  readonly starTowerNpcDataTable = new DataTable<StarTowerNpcDef>();
  readonly npcAffinityGroupDataTable = new DataTable<NpcAffinityGroupDef>();
  readonly npcAffinityPlotDataTable = new DataTable<NpcAffinityPlotDef>();

  // ===== Infinity Tower =====
  readonly infinityTowerLevelDataTable = new DataTable<InfinityTowerLevelDef>();
  readonly infinityTowerDifficultyDataTable = new DataTable<InfinityTowerDifficultyDef>();
  readonly infinityTowerSeasonControlDataTable = new DataTable<InfinityTowerSeasonControlDef>();
  readonly infinityTowerSeasonStageDataTable = new DataTable<InfinityTowerSeasonStageDef>();
  readonly infinityTowerSeasonFloorDataTable = new DataTable<InfinityTowerSeasonFloorDef>();
  readonly infinityTowerSeasonControlStarRewardDataTable =
    new DataTable<InfinityTowerSeasonControlStarRewardDef>();
  readonly infinityTowerSeasonStageStarRewardDataTable =
    new DataTable<InfinityTowerSeasonStageStarRewardDef>();

  // ===== Vampire Survivor =====
  readonly vampireSurvivorDataTable = new DataTable<VampireSurvivorDef>();
  readonly vampireSurvivorQuestDataTable = new DataTable<VampireSurvivorQuestDef>();
  readonly vampireTalentDataTable = new DataTable<VampireTalentDef>();

  // ===== Score Boss =====
  readonly scoreBossControlDataTable = new DataTable<ScoreBossControlDef>();
  readonly scoreBossRewardDataTable = new DataTable<ScoreBossRewardDef>();

  // ===== Trace Hunt =====
  readonly traceHuntControlDataTable = new DataTable<TraceHuntControlDef>();
  readonly traceHuntLevelDataTable = new DataTable<TraceHuntLevelDef>();
  readonly traceHuntNpcBossDataTable = new DataTable<TraceHuntNpcBossDef>();
  readonly traceHuntSelfHuntExtraCostDataTable = new DataTable<TraceHuntSelfHuntExtraCostDef>();
  readonly traceHuntStarDataTable = new DataTable<TraceHuntStarDef>();

  // ===== Dorm =====
  readonly dormRoomDataTable = new DataTable<DormRoomDef>();
  readonly dormFurnitureDataTable = new DataTable<DormFurnitureDef>();
  readonly dormLayoutRewardDataTable = new DataTable<DormLayoutRewardDef>();
  readonly dormRoomLayoutDataTable = new DataTable<DormRoomLayoutDef>();
  readonly dormRewardDataTable = new DataTable<DormRewardDef>();
  readonly dormAchievementDataTable = new DataTable<DormAchievementDef>();
  readonly dormHonorTitleDataTable = new DataTable<DormHonorTitleDef>();
  readonly dormRoleDataTable = new DataTable<DormRoleDef>();
  readonly dormRoleSkinDataTable = new DataTable<DormRoleSkinDef>();
  readonly dormInteractiveDataTable = new DataTable<DormInteractiveDef>();
  readonly dormQuestDataTable = new DataTable<DormQuestDef>();
  readonly dormQuestGroupDataTable = new DataTable<DormQuestGroupDef>();
  readonly dormRoomSceneDataTable = new DataTable<DormRoomSceneDef>();

  // ===== Misc =====
  readonly worldClassDataTable = new DataTable<WorldClassDef>();
  readonly demonAdvanceDataTable = new DataTable<DemonAdvanceDef>();
  readonly guideGroupDataTable = new DataTable<GuideGroupDef>();
  readonly handbookDataTable = new DataTable<HandbookDef>();
  readonly signInDataTable = new DataTable<SignInDef>();

  // ===== Activity =====
  readonly activityDataTable = new DataTable<ActivityDef>();
  readonly loginRewardGroupControlDataTable = new DataTable<LoginRewardGroupControlDef>();
  readonly towerDefenseLevelDataTable = new DataTable<TowerDefenseLevelDef>();
  readonly towerDefenseQuestGroupDataTable = new DataTable<TowerDefenseQuestGroupDef>();
  readonly towerDefenseQuestDataTable = new DataTable<TowerDefenseQuestDef>();
  readonly activityPenguinCardLevelDataTable = new DataTable<ActivityPenguinCardLevelDef>();
  readonly activityPenguinCardQuestGroupDataTable = new DataTable<ActivityPenguinCardQuestGroupDef>();
  readonly activityPenguinCardQuestDataTable = new DataTable<ActivityPenguinCardQuestDef>();
  readonly followSocialMediaControlDataTable = new DataTable<FollowSocialMediaControlDef>();
  readonly followSocialMediaLinkConfigDataTable = new DataTable<FollowSocialMediaLinkConfigDef>();
  readonly periodicQuestDataTable = new DataTable<PeriodicQuestDef>();
  readonly periodicQuestControlDataTable = new DataTable<PeriodicQuestControlDef>();
  readonly activityAvgLevelDataTable = new DataTable<ActivityAvgLevelDef>();
  readonly activityDoubleDataTable = new DataTable<ActivityDoubleDef>();
  readonly activityDoubleQuestDataTable = new DataTable<ActivityDoubleQuestDef>();
  readonly activityMailBindControlDataTable = new DataTable<ActivityMailBindControlDef>();
  readonly cookieLevelDataTable = new DataTable<CookieLevelDef>();
  readonly bdConvertDataTable = new DataTable<BdConvertDef>();
  readonly bdConvertContentDataTable = new DataTable<BdConvertContentDef>();
  readonly bdConvertRewardGroupDataTable = new DataTable<BdConvertRewardGroupDef>();
  readonly miningControlDataTable = new DataTable<MiningControlDef>();
  readonly miningDemoConfigDataTable = new DataTable<MiningDemoConfigDef>();
  readonly miningTreasureDataTable = new DataTable<MiningTreasureDef>();
  readonly miningQuestDataTable = new DataTable<MiningQuestDef>();
  readonly miningStoryDataTable = new DataTable<MiningStoryDef>();
  readonly miningSupportDataTable = new DataTable<MiningSupportDef>();
  readonly soldierGradeChallengeDataTable = new DataTable<SoldierGradeChallengeDef>();
  readonly soldierSeasonDataTable = new DataTable<SoldierSeasonDef>();
  readonly soldierNodePlanDataTable = new DataTable<SoldierNodePlanDef>();
  readonly soldierCharacterDataTable = new DataTable<SoldierCharacterDef>();
  readonly soldierFloorDataTable = new DataTable<SoldierFloorDef>();
  readonly soldierShopPoolDataTable = new DataTable<SoldierShopPoolDef>();
  readonly soldierShopLevelDataTable = new DataTable<SoldierShopLevelDef>();
  readonly soldierEventPlanDataTable = new DataTable<SoldierEventPlanDef>();
  readonly soldierEventBattlePoolDataTable = new DataTable<SoldierEventBattlePoolDef>();
  readonly soldierStrategyCardDataTable = new DataTable<SoldierStrategyCardDef>();
  readonly soldierCardEffectDataTable = new DataTable<SoldierCardEffectDef>();
  readonly soldierBossTemplateDataTable = new DataTable<SoldierBossTemplateDef>();
  readonly soldierTechNodeDataTable = new DataTable<SoldierTechNodeDef>();
  readonly soldierTotalRewardDataTable = new DataTable<SoldierTotalRewardDef>();
  readonly soldierCheckStageAddScoreDataTable = new DataTable<SoldierCheckStageAddScoreDef>();
  readonly soldierEventPersonalityStoryDataTable = new DataTable<SoldierEventPersonalityStoryDef>();
  readonly soldierStoryPersonalityOptionDataTable = new DataTable<SoldierStoryPersonalityOptionDef>();
  readonly soldierStoryResultDataTable = new DataTable<SoldierStoryResultDef>();
  readonly soldierStoryRewardDataTable = new DataTable<SoldierStoryRewardDef>();
  readonly soldierEndingPlanDataTable = new DataTable<SoldierEndingPlanDef>();
  readonly soldierEquipmentDataTable = new DataTable<SoldierEquipmentDef>();
  readonly soldierSpecialItemDataTable = new DataTable<SoldierSpecialItemDef>();
  readonly trialControlDataTable = new DataTable<TrialControlDef>();
  readonly trialGroupDataTable = new DataTable<TrialGroupDef>();
  readonly jointDrillControlDataTable = new DataTable<JointDrillControlDef>();
  readonly jointDrillLevelDataTable = new DataTable<JointDrillLevelDef>();
  readonly jointDrill2LevelDataTable = new DataTable<JointDrill2LevelDef>();
  readonly jointDrillQuestDataTable = new DataTable<JointDrillQuestDef>();
  readonly jointDrillRankDataTable = new DataTable<JointDrillRankDef>();
  readonly activityLevelsLevelDataTable = new DataTable<ActivityLevelsLevelDef>();
  readonly activityTaskDataTable = new DataTable<ActivityTaskDef>();
  readonly activityTaskGroupDataTable = new DataTable<ActivityTaskGroupDef>();
  readonly activityStoryDataTable = new DataTable<ActivityStoryDef>();
  readonly activityStoryChapterDataTable = new DataTable<ActivityStoryChapterDef>();
  readonly activityShopDataTable = new DataTable<ActivityShopDef>();
  readonly activityShopControlDataTable = new DataTable<ActivityShopControlDef>();
  readonly activityGoodsDataTable = new DataTable<ActivityGoodsDef>();
  readonly gingerbreadControlDataTable = new DataTable<GingerbreadControlDef>();
  readonly gingerbreadQuestDataTable = new DataTable<GingerbreadQuestDef>();
  readonly travelerDuelChallengeControlDataTable = new DataTable<TravelerDuelChallengeControlDef>();
  readonly travelerDuelChallengeAffixDataTable = new DataTable<TravelerDuelChallengeAffixDef>();
  readonly travelerDuelChallengeQuestDataTable = new DataTable<TravelerDuelChallengeQuestDef>();
  readonly travelerDuelFansLevelDataTable = new DataTable<TravelerDuelFansLevelDef>();
  readonly travelerDuelHotValueItemDataTable = new DataTable<TravelerDuelHotValueItemDef>();
  readonly travelerDuelHotValueRewardsDataTable = new DataTable<TravelerDuelHotValueRewardsDef>();
  readonly travelerDuelIdleRewardsDataTable = new DataTable<TravelerDuelIdleRewardsDef>();
  readonly travelerDuelTargetDataTable = new DataTable<TravelerDuelTargetDef>();

  // ===== Guide Missions =====
  readonly guideMissionChapterDataTable = new DataTable<GuideMissionChapterDef>();
  readonly guideMissionQuestGroupDataTable = new DataTable<GuideMissionQuestGroupDef>();
  readonly guideMissionQuestDataTable = new DataTable<GuideMissionQuestDef>();

  // ===== Tour Guide & Assist Quests =====
  readonly tourGuideQuestDataTable = new DataTable<TourGuideQuestDef>();
  readonly tourGuideQuestGroupDataTable = new DataTable<TourGuideQuestGroupDef>();
  readonly assistQuestDataTable = new DataTable<AssistQuestDef>();
  readonly assistQuestGroupDataTable = new DataTable<AssistQuestGroupDef>();

  // ===== Derived Caches (replaces mutable Java static fields) =====
  maxAffinityLevel = 0;
  readonly secondarySkillGroups = new Map<number, SecondarySkillDef[]>();
  readonly dropPackages = new Map<number, number[]>();
  readonly gachaATypeProbByGroupAndTimes = new Map<number, Map<number, number>>();
  readonly gachaPackages = new Map<number, WeightedList<number>>();
  readonly storySetChapterIds = new Set<number>();
  readonly achievementsByCondition = new Map<number, AchievementDef[]>();
  readonly subNoteSkillDropGroups = new Map<number, number[]>();
}
