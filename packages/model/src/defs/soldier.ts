import { BaseDef } from './base';

/** Ported from emu.nebula.data.resources.SoldierGradeChallengeDef. */
export class SoldierGradeChallengeDef extends BaseDef {
  Id = 0;
  Season = 0;
  KeyGradeId = 0;
  GradeLevel = 0;
  GradeScore = 0;
  NodeGroupId = 0;
  InitialHp = 0;
  Score = 0;
  TechPoint = 0;
  CheckStageGroupId = 0;
  UnlockGradeLevel = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.SoldierSeasonDef. */
export class SoldierSeasonDef extends BaseDef {
  Id = 0;
  Season = 0;
  StarterGroupId = 0;
  StrategyGroupId = 0;
  ShopPoolGroupId = 0;
  ChessGroupId = 0;
  RewardGroupId = 0;
  TechPointTid = 0;
  EquipGroupId = 0;
  SpecialItemGroupId = 0;
  EquipTechId = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.SoldierNodePlanDef. */
export class SoldierNodePlanDef extends BaseDef {
  Id = 0;
  NodeGroupId = 0;
  Stage = 0;
  Index = 0;
  NodeType = 0;
  EventGroupId = 0;
  DifficultyLevelAdd = 0;
  Coin = 0;
  Experience = 0;
  AddHp = 0;
  LoseHp = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.SoldierCharacterDef. */
export class SoldierCharacterDef extends BaseDef {
  Id = 0;
  GroupId = 0;
  Rarity = 0;
  Cost = 0;
  MaxStar = 0;
  CharacterType = 0;
  BoardChess = false;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.SoldierFloorDef. */
export class SoldierFloorDef extends BaseDef {
  Id = 0;
  Default = 0;
  BattleTime = 0;
  IsDpsCheckStage = false;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.SoldierShopPoolDef. */
export class SoldierShopPoolDef extends BaseDef {
  Id = 0;
  GroupId = 0;
  ChessCharacterId = 0;
  Rarity = 0;
  Weight = 0;
  Cost = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.SoldierShopLevelDef. */
export class SoldierShopLevelDef extends BaseDef {
  Level = 0;
  Exp = 0;
  Count = 0;
  Rarity1 = 0;
  Rarity2 = 0;
  Rarity3 = 0;
  Rarity4 = 0;
  Rarity5 = 0;

  override getId(): number {
    return this.Level;
  }

  rarityWeight(rarity: number): number {
    switch (rarity) {
      case 1:
        return this.Rarity1;
      case 2:
        return this.Rarity2;
      case 3:
        return this.Rarity3;
      case 4:
        return this.Rarity4;
      case 5:
        return this.Rarity5;
      default:
        return 0;
    }
  }
}

/** Ported from emu.nebula.data.resources.SoldierEventPlanDef. */
export class SoldierEventPlanDef extends BaseDef {
  Id = 0;
  EventGroupId = 0;
  EventType = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.SoldierEventBattlePoolDef. */
export class SoldierEventBattlePoolDef extends BaseDef {
  Id = 0;
  PoolId = 0;
  LevelName = 0;
  AddDifficult = 0;
  weight = 0;
  FloorGroup = 0;
  coin = 0;
  CharacterCount = 0;
  StrategyCardCount = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.SoldierStrategyCardDef. */
export class SoldierStrategyCardDef extends BaseDef {
  Id = 0;
  GroupId = 0;
  Rarity = 0;
  CardEffectId = 0;
  GradeLevelCond = 0;
  CharacterShow: number[] = [];

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.SoldierCardEffectDef. */
export class SoldierCardEffectDef extends BaseDef {
  Id = 0;
  BuffIds: number[] = [];

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.SoldierBossTemplateDef. */
export class SoldierBossTemplateDef extends BaseDef {
  Id = 0;
  Personality_Intuition = 0;
  Personality_Analysis = 0;
  Personality_Chaos = 0;
  SoldierRoleSkillType = 0;
  IsUnlock = false;
  TechNodeId = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.SoldierTechNodeDef. */
export class SoldierTechNodeDef extends BaseDef {
  Id = 0;
  NodeId = 0;
  Season = 0;
  Type = 0;
  Priority = 0;
  ItemId1 = 0;
  ItemQty1 = 0;
  PreNodes: number[] = [];
  PreNodesLogic = false;
  Param = 0;
  EffectClient: number[] = [];
  EffectBattle = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.SoldierTotalRewardDef. */
export class SoldierTotalRewardDef extends BaseDef {
  Id = 0;
  SeasonId = 0;
  Level = 0;
  NeedExp = 0;
  RewardId = 0;
  RewardQty = 0;
  KeyReward = false;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.SoldierCheckStageAddScoreDef. */
export class SoldierCheckStageAddScoreDef extends BaseDef {
  Id = 0;
  Group = 0;
  Index = 0;
  DPS = 0;
  DPSAddScore = 0;
  Duration = 0;
  TankingAddScore = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.SoldierEventPersonalityStoryDef. */
export class SoldierEventPersonalityStoryDef extends BaseDef {
  Id = 0;
  GroupId = 0;
  Weight = '';
  StoryTypeId = 0;
  OptionRule = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.SoldierStoryPersonalityOptionDef. */
export class SoldierStoryPersonalityOptionDef extends BaseDef {
  Id = 0;
  OptionTypeId = 0;
  ResultId = 0;
  CheckDimension = 0;
  CheckDifficulty = 0;
  FailResultId = 0;
  OptionalCond = 0;
  OptionalParam: number[] = [];
  UnlockCond1 = 0;
  UnlockParam1: number[] = [];

  override getId(): number {
    return this.Id;
  }

  getRulePrefix(): number {
    return Math.trunc(this.Id / 10000);
  }

  getSubgroup(): number {
    return Math.trunc(this.Id / 100) % 10;
  }
}

/** Ported from emu.nebula.data.resources.SoldierStoryResultDef. */
export class SoldierStoryResultDef extends BaseDef {
  Id = 0;
  RewardId = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.SoldierStoryRewardDef. */
export class SoldierStoryRewardDef extends BaseDef {
  Id = 0;
  Type1 = 0;
  Param1: number[] = [];
  Type2 = 0;
  Param2: number[] = [];

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.SoldierEndingPlanDef. */
export class SoldierEndingPlanDef extends BaseDef {
  Id = 0;
  SeasonId = 0;
  Index = 0;
  PriorityOrder = 0;
  EndingCondition1 = 0;
  EndingCondition2 = 0;
  EndingCondition3 = 0;
  EndingParam1: number[] = [];
  EndingParam2: number[] = [];
  EndingParam3: number[] = [];

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.SoldierEquipmentDef. */
export class SoldierEquipmentDef extends BaseDef {
  Id = 0;
  GroupId = 0;
  Index = 0;
  EquipType = 0;
  Rarity = 0;
  BaseEquipId = 0;
  PartnerType = 0;
  HoldLimit = 0;
  IsWearExclusive = false;
  IsRemovable = false;
  IsRebuildable = false;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.SoldierSpecialItemDef. */
export class SoldierSpecialItemDef extends BaseDef {
  Id = 0;
  GroupId = 0;
  Index = 0;
  ItemType = 0;
  ItemSType = 0;
  Rarity = 0;
  UseType = 0;
  UseParams: number[] = [];
  HoldLimit = 0;
  IsStacked = false;

  override getId(): number {
    return this.Id;
  }
}
