import { LoadPriority, makeDefSpec, type BaseDef, type DefTableSpec } from './base';
import { loadDefSpecs, type LoadDefCount, type LoadDefsOptions } from './loader';
import { GameData } from './game-data';
import {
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
  MiningControlDef,
  MiningDemoConfigDef,
  MiningQuestDef,
  MiningStoryDef,
  MiningSupportDef,
  MiningTreasureDef,
  PeriodicQuestControlDef,
  PeriodicQuestDef,
  TowerDefenseLevelDef,
  TowerDefenseQuestDef,
  TowerDefenseQuestGroupDef,
  TrialControlDef,
  TrialGroupDef,
} from './activity-core';
import {
  AgentDef,
  BattlePassDef,
  BattlePassLevelDef,
  BattlePassQuestDef,
  BattlePassRewardDef,
  DictionaryEntryDef,
  DictionaryTabDef,
} from './battlepass-commissions-dict';
import {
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
  CharacterDesDef,
  CharacterSkillUpgradeDef,
  CharacterSkinDef,
  CharacterUpgradeDef,
  ChatDef,
  DatingBranchDef,
  DatingCharacterEventDef,
  DatingLandmarkDef,
  DatingLandmarkEventDef,
  HonorDef,
  PlotDef,
  TalentDef,
  TalentGroupDef,
} from './characters';
import {
  AchievementParamDef,
  AchievementParamSchema,
  ActivityTaskParamDef,
  ActivityTaskParamSchema,
  CharGemAttrGroupDef,
  CharGemAttrGroupsSchema,
  DormQuestParamDef,
  DormQuestParamSchema,
  StarTowerQuestParamDef,
  StarTowerQuestParamSchema,
} from './custom';
import {
  DiscDef,
  DiscItemExpDef,
  DiscPromoteDef,
  DiscPromoteLimitDef,
  DiscStrengthenDef,
  SecondarySkillDef,
} from './discs';
import {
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
import {
  GachaATypeProbDef,
  GachaDef,
  GachaNewbieDef,
  GachaPkgDef,
  GachaRewardDef,
  GachaStorageDef,
  GachaTypeDef,
} from './gacha';
import {
  AssistQuestDef,
  AssistQuestGroupDef,
  GuideMissionChapterDef,
  GuideMissionQuestDef,
  GuideMissionQuestGroupDef,
  TourGuideQuestDef,
  TourGuideQuestGroupDef,
} from './guide-tour-assist';
import {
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
import {
  CharGemInstanceDef,
  CharGemInstanceRewardGroupDef,
  DailyInstanceDef,
  DailyInstanceRewardGroupDef,
  RegionBossLevelDef,
  SkillInstanceDef,
  WeekBossLevelDef,
} from './instances';
import {
  DropDef,
  DropPkgDef,
  EnergyBuyDef,
  HonorLevelDef,
  ItemDef,
  PlayerHeadDef,
  PlayerHeadFrameDef,
  ProductionDef,
  TitleDef,
} from './items';
import { DemonAdvanceDef, GuideGroupDef, HandbookDef, SignInDef, WorldClassDef } from './misc';
import {
  MallActivityDef,
  MallGemDef,
  MallMonthlyCardDef,
  MallPackageDef,
  MallShopDef,
  MonthlyCardRewardDef,
  ResidentGoodsDef,
  ResidentShopDef,
} from './shops';
import {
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
import {
  CharPotentialDef,
  EventOptionsDef,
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
  SubNoteSkillDropGroupDef,
  SubNoteSkillPromoteGroupDef,
  TowerVitaOptionDef,
} from './startower';
import {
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
import {
  TravelerDuelChallengeAffixDef,
  TravelerDuelChallengeControlDef,
  TravelerDuelChallengeQuestDef,
  TravelerDuelFansLevelDef,
  TravelerDuelHotValueItemDef,
  TravelerDuelHotValueRewardsDef,
  TravelerDuelIdleRewardsDef,
  TravelerDuelTargetDef,
} from './traveler-duel';

const ID_TO_STRING = { Id: 'IdString' } as const;
const ROOM_TYPE_RENAME = { RoomType: 'RoomTypeValue' } as const;

/** Static registry of all 198 @ResourceType definitions (193 external + 5 internal). */
export const DEF_REGISTRY: readonly DefTableSpec<GameData, BaseDef>[] = [
  // ===== Internal Custom Defs (5) =====
  makeDefSpec('CharGemAttrGroups.json', CharGemAttrGroupDef, {
    useInternal: true,
    schema: CharGemAttrGroupsSchema,
    getTable: (gd) => gd.charGemAttrGroupDataTable,
  }),
  makeDefSpec('AchievementParam.json', AchievementParamDef, {
    useInternal: true,
    loadPriority: LoadPriority.LOW,
    schema: AchievementParamSchema,
  }),
  makeDefSpec('ActivityTaskParam.json', ActivityTaskParamDef, {
    useInternal: true,
    loadPriority: LoadPriority.LOW,
    schema: ActivityTaskParamSchema,
  }),
  makeDefSpec('DormQuestParam.json', DormQuestParamDef, {
    useInternal: true,
    loadPriority: LoadPriority.LOW,
    schema: DormQuestParamSchema,
  }),
  makeDefSpec('StarTowerQuestParam.json', StarTowerQuestParamDef, {
    useInternal: true,
    loadPriority: LoadPriority.LOW,
    schema: StarTowerQuestParamSchema,
  }),

  // ===== Characters (24) =====
  makeDefSpec('Character.json', CharacterDef, { getTable: (gd) => gd.characterDataTable }),
  makeDefSpec('CharacterDes.json', CharacterDesDef, { loadPriority: LoadPriority.LOW }),
  makeDefSpec('CharacterAdvance.json', CharacterAdvanceDef, {
    loadPriority: LoadPriority.LOW,
    getTable: (gd) => gd.characterAdvanceDataTable,
  }),
  makeDefSpec('CharGrade.json', CharGradeDef, { getTable: (gd) => gd.charGradeDataTable }),
  makeDefSpec('CharRaritySequence.json', CharRaritySequenceDef, {
    getTable: (gd) => gd.charRaritySequenceDataTable,
  }),
  makeDefSpec('CharacterSkillUpgrade.json', CharacterSkillUpgradeDef, {
    getTable: (gd) => gd.characterSkillUpgradeDataTable,
  }),
  makeDefSpec('CharacterUpgrade.json', CharacterUpgradeDef, {
    getTable: (gd) => gd.characterUpgradeDataTable,
  }),
  makeDefSpec('CharItemExp.json', CharItemExpDef, { getTable: (gd) => gd.charItemExpDataTable }),
  makeDefSpec('CharacterSkin.json', CharacterSkinDef, {
    getTable: (gd) => gd.characterSkinDataTable,
  }),
  makeDefSpec('CharacterArchive.json', CharacterArchiveDef, {
    getTable: (gd) => gd.characterArchiveDataTable,
  }),
  makeDefSpec('TalentGroup.json', TalentGroupDef, { getTable: (gd) => gd.talentGroupDataTable }),
  makeDefSpec('Talent.json', TalentDef, {
    loadPriority: LoadPriority.LOW,
    getTable: (gd) => gd.talentDataTable,
  }),
  makeDefSpec('CharGem.json', CharGemDef, { getTable: (gd) => gd.charGemDataTable }),
  makeDefSpec('CharGemSlotControl.json', CharGemSlotControlDef, {
    getTable: (gd) => gd.charGemSlotControlDataTable,
  }),
  makeDefSpec('CharGemAttrValue.json', CharGemAttrValueDef, {
    loadPriority: LoadPriority.LOW,
    getTable: (gd) => gd.charGemAttrValueDataTable,
  }),
  makeDefSpec('AffinityLevel.json', AffinityLevelDef, {
    getTable: (gd) => gd.affinityLevelDataTable,
  }),
  makeDefSpec('AffinityGift.json', AffinityGiftDef, { getTable: (gd) => gd.affinityGiftDataTable }),
  makeDefSpec('AffinityQuest.json', AffinityQuestDef, {
    loadPriority: LoadPriority.LOW,
    getTable: (gd) => gd.affinityQuestDataTable,
  }),
  makeDefSpec('Plot.json', PlotDef, { getTable: (gd) => gd.plotDataTable }),
  makeDefSpec('Chat.json', ChatDef, {
    loadPriority: LoadPriority.LOW,
    getTable: (gd) => gd.chatDataTable,
  }),
  makeDefSpec('DatingLandmark.json', DatingLandmarkDef, {
    getTable: (gd) => gd.datingLandmarkDataTable,
  }),
  makeDefSpec('DatingLandmarkEvent.json', DatingLandmarkEventDef, {
    loadPriority: LoadPriority.LOW,
    getTable: (gd) => gd.datingLandmarkEventDataTable,
  }),
  makeDefSpec('DatingCharacterEvent.json', DatingCharacterEventDef, {
    loadPriority: LoadPriority.LOW,
    getTable: (gd) => gd.datingCharacterEventDataTable,
  }),
  makeDefSpec('DatingBranch.json', DatingBranchDef, { loadPriority: LoadPriority.LOW }),

  // ===== Discs (6) =====
  makeDefSpec('Disc.json', DiscDef, { getTable: (gd) => gd.discDataTable }),
  makeDefSpec('DiscStrengthen.json', DiscStrengthenDef, {
    getTable: (gd) => gd.discStrengthenDataTable,
  }),
  makeDefSpec('DiscItemExp.json', DiscItemExpDef, { getTable: (gd) => gd.discItemExpDataTable }),
  makeDefSpec('DiscPromote.json', DiscPromoteDef, {
    loadPriority: LoadPriority.LOW,
    getTable: (gd) => gd.discPromoteDataTable,
  }),
  makeDefSpec('DiscPromoteLimit.json', DiscPromoteLimitDef, {
    getTable: (gd) => gd.discPromoteLimitDataTable,
  }),
  makeDefSpec('SecondarySkill.json', SecondarySkillDef, {
    getTable: (gd) => gd.secondarySkillDataTable,
  }),

  // ===== Items (10) =====
  makeDefSpec('Item.json', ItemDef, { getTable: (gd) => gd.itemDataTable }),
  makeDefSpec('Production.json', ProductionDef, { getTable: (gd) => gd.productionDataTable }),
  makeDefSpec('PlayerHead.json', PlayerHeadDef, { getTable: (gd) => gd.playerHeadDataTable }),
  makeDefSpec('PlayerHeadFrame.json', PlayerHeadFrameDef, {
    getTable: (gd) => gd.playerHeadFrameDataTable,
  }),
  makeDefSpec('Title.json', TitleDef, {
    loadPriority: LoadPriority.LOW,
    getTable: (gd) => gd.titleDataTable,
  }),
  makeDefSpec('Honor.json', HonorDef, {
    loadPriority: LoadPriority.LOW,
    getTable: (gd) => gd.honorDataTable,
  }),
  makeDefSpec('HonorLevel.json', HonorLevelDef, { getTable: (gd) => gd.honorLevelDataTable }),
  makeDefSpec('Drop.json', DropDef, { getTable: (gd) => gd.dropDataTable }),
  makeDefSpec('DropPkg.json', DropPkgDef),
  makeDefSpec('EnergyBuy.json', EnergyBuyDef, { getTable: (gd) => gd.energyBuyDataTable }),

  // ===== Shops (8) =====
  makeDefSpec('MallMonthlyCard.json', MallMonthlyCardDef, {
    renames: ID_TO_STRING,
    getTable: (gd) => gd.mallMonthlyCardDataTable,
  }),
  makeDefSpec('MallPackage.json', MallPackageDef, {
    renames: ID_TO_STRING,
    getTable: (gd) => gd.mallPackageDataTable,
  }),
  makeDefSpec('MallShop.json', MallShopDef, {
    renames: ID_TO_STRING,
    getTable: (gd) => gd.mallShopDataTable,
  }),
  makeDefSpec('MallGem.json', MallGemDef, {
    renames: ID_TO_STRING,
    getTable: (gd) => gd.mallGemDataTable,
  }),
  makeDefSpec('MallActivity.json', MallActivityDef, {
    renames: ID_TO_STRING,
    getTable: (gd) => gd.mallActivityDataTable,
  }),
  makeDefSpec('MonthlyCard.json', MonthlyCardRewardDef, {
    getTable: (gd) => gd.monthlyCardRewardDataTable,
  }),
  makeDefSpec('ResidentShop.json', ResidentShopDef, { getTable: (gd) => gd.residentShopDataTable }),
  makeDefSpec('ResidentGoods.json', ResidentGoodsDef, {
    getTable: (gd) => gd.residentGoodsDataTable,
  }),

  // ===== Battle Pass, Commissions, Dictionary (7) =====
  makeDefSpec('BattlePass.json', BattlePassDef, { getTable: (gd) => gd.battlePassDataTable }),
  makeDefSpec('BattlePassLevel.json', BattlePassLevelDef, {
    getTable: (gd) => gd.battlePassLevelDataTable,
  }),
  makeDefSpec('BattlePassQuest.json', BattlePassQuestDef, {
    getTable: (gd) => gd.battlePassQuestDataTable,
  }),
  makeDefSpec('BattlePassReward.json', BattlePassRewardDef, {
    getTable: (gd) => gd.battlePassRewardDataTable,
  }),
  makeDefSpec('Agent.json', AgentDef, { getTable: (gd) => gd.agentDataTable }),
  makeDefSpec('DictionaryTab.json', DictionaryTabDef, {
    getTable: (gd) => gd.dictionaryTabDataTable,
  }),
  makeDefSpec('DictionaryEntry.json', DictionaryEntryDef, {
    loadPriority: LoadPriority.LOW,
    getTable: (gd) => gd.dictionaryEntryDataTable,
  }),

  // ===== Gacha (7) =====
  makeDefSpec('GachaATypeProb.json', GachaATypeProbDef, {
    loadPriority: LoadPriority.HIGH,
    getTable: (gd) => gd.gachaATypeProbDataTable,
  }),
  makeDefSpec('GachaStorage.json', GachaStorageDef, {
    loadPriority: LoadPriority.HIGH,
    getTable: (gd) => gd.gachaStorageDataTable,
  }),
  makeDefSpec('GachaType.json', GachaTypeDef, { getTable: (gd) => gd.gachaTypeDataTable }),
  makeDefSpec('GachaReward.json', GachaRewardDef, { getTable: (gd) => gd.gachaRewardDataTable }),
  makeDefSpec('GachaNewbie.json', GachaNewbieDef, { getTable: (gd) => gd.gachaNewbieDataTable }),
  makeDefSpec('GachaPkg.json', GachaPkgDef, { loadPriority: LoadPriority.LOW }),
  makeDefSpec('Gacha.json', GachaDef, {
    loadPriority: LoadPriority.LOWEST,
    getTable: (gd) => gd.gachaDataTable,
  }),

  // ===== Story, Quests, Achievements, Tutorials (10) =====
  makeDefSpec('Story.json', StoryDef, { getTable: (gd) => gd.storyDataTable }),
  makeDefSpec('StorySetSection.json', StorySetSectionDef, {
    getTable: (gd) => gd.storySetSectionDataTable,
  }),
  makeDefSpec('StoryEvidence.json', StoryEvidenceDef, {
    getTable: (gd) => gd.storyEvidenceDataTable,
  }),
  makeDefSpec('MainScreenCG.json', MainScreenCGDef, {
    loadPriority: LoadPriority.LOW,
    getTable: (gd) => gd.mainScreenCGDataTable,
  }),
  makeDefSpec('DailyQuest.json', DailyQuestDef, { getTable: (gd) => gd.dailyQuestDataTable }),
  makeDefSpec('DailyQuestActive.json', DailyQuestActiveDef, {
    getTable: (gd) => gd.dailyQuestActiveDataTable,
  }),
  makeDefSpec('WeeklyQuest.json', WeeklyQuestDef, { getTable: (gd) => gd.weeklyQuestDataTable }),
  makeDefSpec('WeeklyQuestActive.json', WeeklyQuestActiveDef, {
    getTable: (gd) => gd.weeklyQuestActiveDataTable,
  }),
  makeDefSpec('Achievement.json', AchievementDef, { getTable: (gd) => gd.achievementDataTable }),
  makeDefSpec('TutorialLevel.json', TutorialLevelDef, {
    getTable: (gd) => gd.tutorialLevelDataTable,
  }),

  // ===== Instances (7) =====
  makeDefSpec('DailyInstance.json', DailyInstanceDef, {
    getTable: (gd) => gd.dailyInstanceDataTable,
  }),
  makeDefSpec('DailyInstanceRewardGroup.json', DailyInstanceRewardGroupDef, {
    getTable: (gd) => gd.dailyInstanceRewardGroupDataTable,
  }),
  makeDefSpec('RegionBossLevel.json', RegionBossLevelDef, {
    getTable: (gd) => gd.regionBossLevelDataTable,
  }),
  makeDefSpec('SkillInstance.json', SkillInstanceDef, {
    getTable: (gd) => gd.skillInstanceDataTable,
  }),
  makeDefSpec('CharGemInstance.json', CharGemInstanceDef, {
    getTable: (gd) => gd.charGemInstanceDataTable,
  }),
  makeDefSpec('CharGemInstanceRewardGroup.json', CharGemInstanceRewardGroupDef, {
    getTable: (gd) => gd.charGemInstanceRewardGroupDataTable,
  }),
  makeDefSpec('WeekBossLevel.json', WeekBossLevelDef, {
    loadPriority: LoadPriority.LOW,
    getTable: (gd) => gd.weekBossLevelDataTable,
  }),

  // ===== Star Tower (23) =====
  makeDefSpec('StarTower.json', StarTowerDef, { getTable: (gd) => gd.starTowerDataTable }),
  makeDefSpec('StarTowerStage.json', StarTowerStageDef, {
    renames: ROOM_TYPE_RENAME,
    getTable: (gd) => gd.starTowerStageDataTable,
  }),
  makeDefSpec('StarTowerGrowthNode.json', StarTowerGrowthNodeDef, {
    getTable: (gd) => gd.starTowerGrowthNodeDataTable,
  }),
  makeDefSpec('StarTowerFloorExp.json', StarTowerFloorExpDef, {
    getTable: (gd) => gd.starTowerFloorExpDataTable,
  }),
  makeDefSpec('StarTowerTeamExp.json', StarTowerTeamExpDef, {
    getTable: (gd) => gd.starTowerTeamExpDataTable,
  }),
  makeDefSpec('StarTowerEvent.json', StarTowerEventDef, {
    getTable: (gd) => gd.starTowerEventDataTable,
  }),
  makeDefSpec('EventOptions.json', EventOptionsDef, { loadPriority: LoadPriority.LOW }),
  makeDefSpec('StarTowerQuest.json', StarTowerQuestDef, {
    getTable: (gd) => gd.starTowerQuestDataTable,
  }),
  makeDefSpec('StarTowerBuildRank.json', StarTowerBuildRankDef, {
    getTable: (gd) => gd.starTowerBuildRankDataTable,
  }),
  makeDefSpec('StarTowerBookPotentialReward.json', StarTowerBookPotentialRewardDef, {
    loadPriority: LoadPriority.LOW,
    getTable: (gd) => gd.starTowerBookPotentialRewardDataTable,
  }),
  makeDefSpec('StarTowerBookEventReward.json', StarTowerBookEventRewardDef, {
    loadPriority: LoadPriority.LOW,
    getTable: (gd) => gd.starTowerBookEventRewardDataTable,
  }),
  makeDefSpec('TowerVitaOption.json', TowerVitaOptionDef, {
    getTable: (gd) => gd.towerVitaOptionDataTable,
  }),
  makeDefSpec('SubNoteSkillPromoteGroup.json', SubNoteSkillPromoteGroupDef, {
    getTable: (gd) => gd.subNoteSkillPromoteGroupDataTable,
  }),
  makeDefSpec('SubNoteSkillDropGroup.json', SubNoteSkillDropGroupDef),
  makeDefSpec('Potential.json', PotentialDef, { getTable: (gd) => gd.potentialDataTable }),
  makeDefSpec('CharPotential.json', CharPotentialDef, {
    getTable: (gd) => gd.charPotentialDataTable,
  }),
  makeDefSpec('StarTowerBookFateCardBundle.json', StarTowerBookFateCardBundleDef, {
    getTable: (gd) => gd.starTowerBookFateCardBundleDataTable,
  }),
  makeDefSpec('StarTowerBookFateCardQuest.json', StarTowerBookFateCardQuestDef, {
    getTable: (gd) => gd.starTowerBookFateCardQuestDataTable,
  }),
  makeDefSpec('StarTowerBookFateCard.json', StarTowerBookFateCardDef, {
    loadPriority: LoadPriority.LOW,
    getTable: (gd) => gd.starTowerBookFateCardDataTable,
  }),
  makeDefSpec('FateCard.json', FateCardDef, { getTable: (gd) => gd.fateCardDataTable }),
  makeDefSpec('StarTowerNPC.json', StarTowerNpcDef, { getTable: (gd) => gd.starTowerNpcDataTable }),
  makeDefSpec('NPCAffinityGroup.json', NpcAffinityGroupDef, {
    getTable: (gd) => gd.npcAffinityGroupDataTable,
  }),
  makeDefSpec('NPCAffinityPlot.json', NpcAffinityPlotDef, {
    getTable: (gd) => gd.npcAffinityPlotDataTable,
  }),

  // ===== Infinity Tower, Vampire, Score Boss, Trace Hunt (16) =====
  makeDefSpec('InfinityTowerLevel.json', InfinityTowerLevelDef, {
    getTable: (gd) => gd.infinityTowerLevelDataTable,
  }),
  makeDefSpec('InfinityTowerDifficulty.json', InfinityTowerDifficultyDef, {
    getTable: (gd) => gd.infinityTowerDifficultyDataTable,
  }),
  makeDefSpec('InfinityTowerSeasonControl.json', InfinityTowerSeasonControlDef, {
    getTable: (gd) => gd.infinityTowerSeasonControlDataTable,
  }),
  makeDefSpec('InfinityTowerSeasonStage.json', InfinityTowerSeasonStageDef, {
    getTable: (gd) => gd.infinityTowerSeasonStageDataTable,
  }),
  makeDefSpec('InfinityTowerSeasonFloor.json', InfinityTowerSeasonFloorDef, {
    getTable: (gd) => gd.infinityTowerSeasonFloorDataTable,
  }),
  makeDefSpec('InfinityTowerSeasonControlStarReward.json', InfinityTowerSeasonControlStarRewardDef, {
    getTable: (gd) => gd.infinityTowerSeasonControlStarRewardDataTable,
  }),
  makeDefSpec('InfinityTowerSeasonStageStarReward.json', InfinityTowerSeasonStageStarRewardDef, {
    getTable: (gd) => gd.infinityTowerSeasonStageStarRewardDataTable,
  }),
  makeDefSpec('VampireSurvivor.json', VampireSurvivorDef, {
    getTable: (gd) => gd.vampireSurvivorDataTable,
  }),
  makeDefSpec('VampireSurvivorQuest.json', VampireSurvivorQuestDef, {
    getTable: (gd) => gd.vampireSurvivorQuestDataTable,
  }),
  makeDefSpec('VampireTalent.json', VampireTalentDef, {
    getTable: (gd) => gd.vampireTalentDataTable,
  }),
  makeDefSpec('ScoreBossControl.json', ScoreBossControlDef, {
    getTable: (gd) => gd.scoreBossControlDataTable,
  }),
  makeDefSpec('ScoreBossReward.json', ScoreBossRewardDef, {
    getTable: (gd) => gd.scoreBossRewardDataTable,
  }),
  makeDefSpec('TraceHuntControl.json', TraceHuntControlDef, {
    getTable: (gd) => gd.traceHuntControlDataTable,
  }),
  makeDefSpec('TraceHuntLevel.json', TraceHuntLevelDef, {
    getTable: (gd) => gd.traceHuntLevelDataTable,
  }),
  makeDefSpec('TraceHuntNpcBoss.json', TraceHuntNpcBossDef, {
    getTable: (gd) => gd.traceHuntNpcBossDataTable,
  }),
  makeDefSpec('TraceHuntSelfHuntExtraCost.json', TraceHuntSelfHuntExtraCostDef, {
    getTable: (gd) => gd.traceHuntSelfHuntExtraCostDataTable,
  }),
  makeDefSpec('TraceHuntStar.json', TraceHuntStarDef, {
    getTable: (gd) => gd.traceHuntStarDataTable,
  }),

  // ===== Dorm (13) =====
  makeDefSpec('DormRoom.json', DormRoomDef, { getTable: (gd) => gd.dormRoomDataTable }),
  makeDefSpec('DormFurniture.json', DormFurnitureDef, {
    getTable: (gd) => gd.dormFurnitureDataTable,
  }),
  makeDefSpec('DormLayoutReward.json', DormLayoutRewardDef, {
    getTable: (gd) => gd.dormLayoutRewardDataTable,
  }),
  makeDefSpec('DormRoomLayout.json', DormRoomLayoutDef, {
    getTable: (gd) => gd.dormRoomLayoutDataTable,
  }),
  makeDefSpec('DormReward.json', DormRewardDef, { getTable: (gd) => gd.dormRewardDataTable }),
  makeDefSpec('DormAchievement.json', DormAchievementDef, {
    getTable: (gd) => gd.dormAchievementDataTable,
  }),
  makeDefSpec('DormHonorTitle.json', DormHonorTitleDef, {
    getTable: (gd) => gd.dormHonorTitleDataTable,
  }),
  makeDefSpec('DormRole.json', DormRoleDef, { getTable: (gd) => gd.dormRoleDataTable }),
  makeDefSpec('DormRoleSkin.json', DormRoleSkinDef, { getTable: (gd) => gd.dormRoleSkinDataTable }),
  makeDefSpec('DormInteractive.json', DormInteractiveDef, {
    getTable: (gd) => gd.dormInteractiveDataTable,
  }),
  makeDefSpec('DormQuest.json', DormQuestDef, { getTable: (gd) => gd.dormQuestDataTable }),
  makeDefSpec('DormQuestGroup.json', DormQuestGroupDef, {
    getTable: (gd) => gd.dormQuestGroupDataTable,
  }),
  makeDefSpec('DormRoomScene.json', DormRoomSceneDef, {
    getTable: (gd) => gd.dormRoomSceneDataTable,
  }),

  // ===== Misc (5) =====
  makeDefSpec('WorldClass.json', WorldClassDef, { getTable: (gd) => gd.worldClassDataTable }),
  makeDefSpec('DemonAdvance.json', DemonAdvanceDef, { getTable: (gd) => gd.demonAdvanceDataTable }),
  makeDefSpec('GuideGroup.json', GuideGroupDef, { getTable: (gd) => gd.guideGroupDataTable }),
  makeDefSpec('Handbook.json', HandbookDef, { getTable: (gd) => gd.handbookDataTable }),
  makeDefSpec('SignIn.json', SignInDef, { getTable: (gd) => gd.signInDataTable }),

  // ===== Activity Core (20) =====
  makeDefSpec('Activity.json', ActivityDef, { getTable: (gd) => gd.activityDataTable }),
  makeDefSpec('LoginRewardGroup.json', LoginRewardGroupControlDef, {
    getTable: (gd) => gd.loginRewardGroupControlDataTable,
  }),
  makeDefSpec('TowerDefenseLevel.json', TowerDefenseLevelDef, {
    getTable: (gd) => gd.towerDefenseLevelDataTable,
  }),
  makeDefSpec('TowerDefenseQuestGroup.json', TowerDefenseQuestGroupDef, {
    getTable: (gd) => gd.towerDefenseQuestGroupDataTable,
  }),
  makeDefSpec('TowerDefenseQuest.json', TowerDefenseQuestDef, {
    getTable: (gd) => gd.towerDefenseQuestDataTable,
  }),
  makeDefSpec('ActivityPenguinCardLevel.json', ActivityPenguinCardLevelDef, {
    getTable: (gd) => gd.activityPenguinCardLevelDataTable,
  }),
  makeDefSpec('ActivityPenguinCardQuestGroup.json', ActivityPenguinCardQuestGroupDef, {
    getTable: (gd) => gd.activityPenguinCardQuestGroupDataTable,
  }),
  makeDefSpec('ActivityPenguinCardQuest.json', ActivityPenguinCardQuestDef, {
    getTable: (gd) => gd.activityPenguinCardQuestDataTable,
  }),
  makeDefSpec('FollowSocialMediaControl.json', FollowSocialMediaControlDef, {
    getTable: (gd) => gd.followSocialMediaControlDataTable,
  }),
  makeDefSpec('FollowSocialMediaLinkConfig.json', FollowSocialMediaLinkConfigDef, {
    getTable: (gd) => gd.followSocialMediaLinkConfigDataTable,
  }),
  makeDefSpec('PeriodicQuest.json', PeriodicQuestDef, {
    getTable: (gd) => gd.periodicQuestDataTable,
  }),
  makeDefSpec('PeriodicQuestControl.json', PeriodicQuestControlDef, {
    getTable: (gd) => gd.periodicQuestControlDataTable,
  }),
  makeDefSpec('ActivityAvgLevel.json', ActivityAvgLevelDef, {
    getTable: (gd) => gd.activityAvgLevelDataTable,
  }),
  makeDefSpec('ActivityDouble.json', ActivityDoubleDef, {
    getTable: (gd) => gd.activityDoubleDataTable,
  }),
  makeDefSpec('ActivityDoubleQuest.json', ActivityDoubleQuestDef, {
    getTable: (gd) => gd.activityDoubleQuestDataTable,
  }),
  makeDefSpec('ActivityMailBindControl.json', ActivityMailBindControlDef, {
    getTable: (gd) => gd.activityMailBindControlDataTable,
  }),
  makeDefSpec('CookieLevel.json', CookieLevelDef, {
    getTable: (gd) => gd.cookieLevelDataTable,
  }),
  makeDefSpec('BdConvert.json', BdConvertDef, {
    getTable: (gd) => gd.bdConvertDataTable,
  }),
  makeDefSpec('BdConvertContent.json', BdConvertContentDef, {
    getTable: (gd) => gd.bdConvertContentDataTable,
  }),
  makeDefSpec('BdConvertRewardGroup.json', BdConvertRewardGroupDef, {
    getTable: (gd) => gd.bdConvertRewardGroupDataTable,
  }),
  makeDefSpec('MiningControl.json', MiningControlDef, {
    getTable: (gd) => gd.miningControlDataTable,
  }),
  makeDefSpec('MiningDemoConfig.json', MiningDemoConfigDef, {
    getTable: (gd) => gd.miningDemoConfigDataTable,
  }),
  makeDefSpec('MiningTreasure.json', MiningTreasureDef, {
    getTable: (gd) => gd.miningTreasureDataTable,
  }),
  makeDefSpec('MiningQuest.json', MiningQuestDef, {
    getTable: (gd) => gd.miningQuestDataTable,
  }),
  makeDefSpec('MiningStory.json', MiningStoryDef, {
    getTable: (gd) => gd.miningStoryDataTable,
  }),
  makeDefSpec('MiningSupport.json', MiningSupportDef, {
    getTable: (gd) => gd.miningSupportDataTable,
  }),
  makeDefSpec('TrialControl.json', TrialControlDef, { getTable: (gd) => gd.trialControlDataTable }),
  makeDefSpec('TrialGroup.json', TrialGroupDef, { getTable: (gd) => gd.trialGroupDataTable }),
  makeDefSpec('JointDrillControl.json', JointDrillControlDef, {
    getTable: (gd) => gd.jointDrillControlDataTable,
  }),
  makeDefSpec('JointDrillLevel.json', JointDrillLevelDef, {
    getTable: (gd) => gd.jointDrillLevelDataTable,
  }),
  makeDefSpec('JointDrill_2_Level.json', JointDrill2LevelDef, {
    getTable: (gd) => gd.jointDrill2LevelDataTable,
  }),
  makeDefSpec('JointDrillQuest.json', JointDrillQuestDef, {
    getTable: (gd) => gd.jointDrillQuestDataTable,
  }),
  makeDefSpec('JointDrillRank.json', JointDrillRankDef, {
    getTable: (gd) => gd.jointDrillRankDataTable,
  }),
  makeDefSpec('ActivityLevelsLevel.json', ActivityLevelsLevelDef, {
    getTable: (gd) => gd.activityLevelsLevelDataTable,
  }),
  makeDefSpec('ActivityTask.json', ActivityTaskDef, { getTable: (gd) => gd.activityTaskDataTable }),
  makeDefSpec('ActivityTaskGroup.json', ActivityTaskGroupDef, {
    getTable: (gd) => gd.activityTaskGroupDataTable,
  }),
  makeDefSpec('ActivityStory.json', ActivityStoryDef, {
    getTable: (gd) => gd.activityStoryDataTable,
  }),
  makeDefSpec('ActivityStoryChapter.json', ActivityStoryChapterDef, {
    getTable: (gd) => gd.activityStoryChapterDataTable,
  }),
  makeDefSpec('ActivityShop.json', ActivityShopDef, { getTable: (gd) => gd.activityShopDataTable }),
  makeDefSpec('ActivityShopControl.json', ActivityShopControlDef, {
    getTable: (gd) => gd.activityShopControlDataTable,
  }),
  makeDefSpec('ActivityGoods.json', ActivityGoodsDef, {
    loadPriority: LoadPriority.LOW,
    getTable: (gd) => gd.activityGoodsDataTable,
  }),
  makeDefSpec('GingerbreadControl.json', GingerbreadControlDef, {
    getTable: (gd) => gd.gingerbreadControlDataTable,
  }),
  makeDefSpec('GingerbreadQuest.json', GingerbreadQuestDef, {
    getTable: (gd) => gd.gingerbreadQuestDataTable,
  }),

  // ===== Soldier (22) =====
  makeDefSpec('SoldierGradeChallenge.json', SoldierGradeChallengeDef, {
    getTable: (gd) => gd.soldierGradeChallengeDataTable,
  }),
  makeDefSpec('SoldierSeason.json', SoldierSeasonDef, {
    getTable: (gd) => gd.soldierSeasonDataTable,
  }),
  makeDefSpec('SoldierNodePlan.json', SoldierNodePlanDef, {
    getTable: (gd) => gd.soldierNodePlanDataTable,
  }),
  makeDefSpec('SoldierCharacter.json', SoldierCharacterDef, {
    getTable: (gd) => gd.soldierCharacterDataTable,
  }),
  makeDefSpec('SoldierFloor.json', SoldierFloorDef, { getTable: (gd) => gd.soldierFloorDataTable }),
  makeDefSpec('SoldierShopPool.json', SoldierShopPoolDef, {
    getTable: (gd) => gd.soldierShopPoolDataTable,
  }),
  makeDefSpec('SoldierShopLevel.json', SoldierShopLevelDef, {
    getTable: (gd) => gd.soldierShopLevelDataTable,
  }),
  makeDefSpec('SoldierEventPlan.json', SoldierEventPlanDef, {
    getTable: (gd) => gd.soldierEventPlanDataTable,
  }),
  makeDefSpec('SoldierEventBattlePool.json', SoldierEventBattlePoolDef, {
    getTable: (gd) => gd.soldierEventBattlePoolDataTable,
  }),
  makeDefSpec('SoldierStrategyCard.json', SoldierStrategyCardDef, {
    getTable: (gd) => gd.soldierStrategyCardDataTable,
  }),
  makeDefSpec('SoldierCardEffect.json', SoldierCardEffectDef, {
    getTable: (gd) => gd.soldierCardEffectDataTable,
  }),
  makeDefSpec('SoldierBossTemplate.json', SoldierBossTemplateDef, {
    getTable: (gd) => gd.soldierBossTemplateDataTable,
  }),
  makeDefSpec('SoldierTechNode.json', SoldierTechNodeDef, {
    getTable: (gd) => gd.soldierTechNodeDataTable,
  }),
  makeDefSpec('SoldierTotalReward.json', SoldierTotalRewardDef, {
    getTable: (gd) => gd.soldierTotalRewardDataTable,
  }),
  makeDefSpec('SoldierCheckStageAddScore.json', SoldierCheckStageAddScoreDef, {
    getTable: (gd) => gd.soldierCheckStageAddScoreDataTable,
  }),
  makeDefSpec('SoldierEventPersonalityStory.json', SoldierEventPersonalityStoryDef, {
    getTable: (gd) => gd.soldierEventPersonalityStoryDataTable,
  }),
  makeDefSpec('SoldierStoryPersonalityOption.json', SoldierStoryPersonalityOptionDef, {
    getTable: (gd) => gd.soldierStoryPersonalityOptionDataTable,
  }),
  makeDefSpec('SoldierStoryResult.json', SoldierStoryResultDef, {
    getTable: (gd) => gd.soldierStoryResultDataTable,
  }),
  makeDefSpec('SoldierStoryReward.json', SoldierStoryRewardDef, {
    getTable: (gd) => gd.soldierStoryRewardDataTable,
  }),
  makeDefSpec('SoldierEndingPlan.json', SoldierEndingPlanDef, {
    getTable: (gd) => gd.soldierEndingPlanDataTable,
  }),
  makeDefSpec('SoldierEquipment.json', SoldierEquipmentDef, {
    getTable: (gd) => gd.soldierEquipmentDataTable,
  }),
  makeDefSpec('SoldierSpecialItem.json', SoldierSpecialItemDef, {
    getTable: (gd) => gd.soldierSpecialItemDataTable,
  }),

  // ===== Traveler Duel (8) =====
  makeDefSpec('TravelerDuelChallengeControl.json', TravelerDuelChallengeControlDef, {
    getTable: (gd) => gd.travelerDuelChallengeControlDataTable,
  }),
  makeDefSpec('TravelerDuelChallengeAffix.json', TravelerDuelChallengeAffixDef, {
    getTable: (gd) => gd.travelerDuelChallengeAffixDataTable,
  }),
  makeDefSpec('TravelerDuelChallengeQuest.json', TravelerDuelChallengeQuestDef, {
    getTable: (gd) => gd.travelerDuelChallengeQuestDataTable,
  }),
  makeDefSpec('TravelerDuelFansLevel.json', TravelerDuelFansLevelDef, {
    getTable: (gd) => gd.travelerDuelFansLevelDataTable,
  }),
  makeDefSpec('TravelerDuelHotValueItem.json', TravelerDuelHotValueItemDef, {
    getTable: (gd) => gd.travelerDuelHotValueItemDataTable,
  }),
  makeDefSpec('TravelerDuelHotValueRewards.json', TravelerDuelHotValueRewardsDef, {
    getTable: (gd) => gd.travelerDuelHotValueRewardsDataTable,
  }),
  makeDefSpec('TravelerDuelIdleRewards.json', TravelerDuelIdleRewardsDef, {
    getTable: (gd) => gd.travelerDuelIdleRewardsDataTable,
  }),
  makeDefSpec('TravelerDuelTarget.json', TravelerDuelTargetDef, {
    getTable: (gd) => gd.travelerDuelTargetDataTable,
  }),

  // ===== Guide Missions, Tour Guide, Assist Quests (7) =====
  makeDefSpec('GuideMissionChapter.json', GuideMissionChapterDef, {
    getTable: (gd) => gd.guideMissionChapterDataTable,
  }),
  makeDefSpec('GuideMissionQuestGroup.json', GuideMissionQuestGroupDef, {
    getTable: (gd) => gd.guideMissionQuestGroupDataTable,
  }),
  makeDefSpec('GuideMissionQuest.json', GuideMissionQuestDef, {
    getTable: (gd) => gd.guideMissionQuestDataTable,
  }),
  makeDefSpec('TourGuideQuest.json', TourGuideQuestDef, {
    getTable: (gd) => gd.tourGuideQuestDataTable,
  }),
  makeDefSpec('TourGuideQuestGroup.json', TourGuideQuestGroupDef, {
    getTable: (gd) => gd.tourGuideQuestGroupDataTable,
  }),
  makeDefSpec('AssistQuest.json', AssistQuestDef, { getTable: (gd) => gd.assistQuestDataTable }),
  makeDefSpec('AssistQuestGroup.json', AssistQuestGroupDef, {
    getTable: (gd) => gd.assistQuestGroupDataTable,
  }),
];

/** Loads all 198 def tables into a fresh GameData instance. */
export async function loadGameData(
  options: LoadDefsOptions
): Promise<{ gameData: GameData; counts: LoadDefCount[] }> {
  const gameData = new GameData();
  const counts = await loadDefSpecs(gameData, DEF_REGISTRY, options);
  return { gameData, counts };
}
