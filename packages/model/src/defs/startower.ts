import {
  ItemParamMap,
  WeightedList,
  randomChance,
  randomElement,
  safeJsonDecode,
  type IntMap,
} from '@nebula/shared';
import { BaseDef } from './base';
import type { CharacterDef } from './characters';
import type { StarTowerQuestParamDef } from './custom';
import type { DataTable } from './data-table';
import { ElementType, QuestType, computeQuestKey, type QuestData, type RoomType } from './enums';

export interface StarTowerDefContext {
  characterDataTable: DataTable<CharacterDef>;
  starTowerEventDataTable: DataTable<StarTowerEventDef>;
  fateCardDataTable: DataTable<FateCardDef>;
  starTowerBookFateCardBundleDataTable: DataTable<StarTowerBookFateCardBundleDef>;
  subNoteSkillDropGroups: Map<number, number[]>;
}

/** Ported from emu.nebula.data.resources.StarTowerDef. */
export class StarTowerDef extends BaseDef {
  Id = 0;
  GroupId = 0;
  Difficulty = 0;
  SubNoteSkillDropGroupId = 0;
  FloorNum: number[] = [];

  maxFloors = 0;

  override getId(): number {
    return this.Id;
  }

  getMaxFloor(stageNum: number): number {
    const index = stageNum - 1;
    if (!this.FloorNum || index < 0 || index >= this.FloorNum.length) {
      return 0;
    }
    return this.FloorNum[index] ?? 0;
  }

  override onLoad(): void {
    this.maxFloors = (this.FloorNum ?? []).reduce((acc, n) => acc + n, 0);
  }
}

/** Ported from emu.nebula.data.resources.StarTowerStageDef. */
export class StarTowerStageDef extends BaseDef {
  Id = 0;
  Stage = 0;
  Floor = 0;
  InteriorCurrencyQuantity = 0;
  RoomTypeValue = 0;

  roomType?: RoomType;

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.roomType = this.RoomTypeValue as RoomType;
  }
}

/** Ported from emu.nebula.data.resources.StarTowerGrowthNodeDef. */
export class StarTowerGrowthNodeDef extends BaseDef {
  Id = 0;
  NodeId = 0;
  Group = 0;
  ItemId1 = 0;
  ItemQty1 = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.StarTowerFloorExpDef. */
export class StarTowerFloorExpDef extends BaseDef {
  Id = 0;
  StarTowerId = 0;
  Stage = 0;
  NormalExp = 0;
  EliteExp = 0;
  BossExp = 0;
  FinalBossExp = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.StarTowerTeamExpDef. */
export class StarTowerTeamExpDef extends BaseDef {
  Id = 0;
  GroupId = 0;
  Level = 0;
  NeedExp = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.StarTowerEventDef. */
export class StarTowerEventDef extends BaseDef {
  Id = 0;
  RelatedNPCs: number[] = [];

  optionIds: number[] = [];

  override getId(): number {
    return this.Id;
  }

  getClonedOptionIds(): number[] {
    return [...this.optionIds];
  }

  override onLoad(): void {
    this.optionIds = [];
  }
}

/** Ported from emu.nebula.data.resources.EventOptionsDef (table-less, LOW). */
export class EventOptionsDef extends BaseDef {
  Id = 0;

  override getId(): number {
    return this.Id;
  }

  override onLoad(gameData: StarTowerDefContext): void {
    const event = gameData.starTowerEventDataTable.get(Math.trunc(this.Id / 100));
    if (event) {
      event.optionIds.push(this.Id);
    }
  }
}

/** Ported from emu.nebula.data.resources.StarTowerQuestDef. */
export class StarTowerQuestDef extends BaseDef implements QuestData {
  Id = 0;
  Title = '';
  TowerQuestType = 0;
  PreTowerQuestIds: number[] = [];
  Reward1 = 0;
  RewardQty1 = 0;
  Reward2 = 0;
  RewardQty2 = 0;

  rewards = new ItemParamMap();
  completeCond = 0;
  aim = 0;
  param1 = 0;
  paramCond1 = 0;
  param2 = 0;
  paramCond2 = 0;
  condParams: number[] = [1, 0, 0];

  override getId(): number {
    return this.Id;
  }

  getQuestKey(): bigint {
    return computeQuestKey(this.getQuestType(), this.Id);
  }

  getQuestType(): number {
    return QuestType.Tower;
  }

  getCompleteCond(): number {
    return this.completeCond;
  }

  getCompleteCondParams(): readonly number[] {
    return this.condParams;
  }

  setParams(params: StarTowerQuestParamDef): void {
    this.completeCond = params.CompleteCond;
    this.aim = params.Aim;
    this.param1 = params.Param1;
    this.paramCond1 = params.ParamCond1;
    this.param2 = params.Param2;
    this.paramCond2 = params.ParamCond2;
    this.condParams = [this.aim, this.param1, this.param2];
  }

  override onLoad(): void {
    if (!this.PreTowerQuestIds) {
      this.PreTowerQuestIds = [];
    }
    this.rewards = new ItemParamMap();
    if (this.Reward1 > 0) this.rewards.add(this.Reward1, this.RewardQty1);
    if (this.Reward2 > 0) this.rewards.add(this.Reward2, this.RewardQty2);
  }
}

/** Ported from emu.nebula.data.resources.StarTowerBuildRankDef. */
export class StarTowerBuildRankDef extends BaseDef {
  Id = 0;
  MinGrade = 0;
  Level = 0;
  Rarity = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.StarTowerBookPotentialRewardDef (LOW). */
export class StarTowerBookPotentialRewardDef extends BaseDef {
  Id = 0;
  CharId = 0;
  Sort = 0;
  Params = '';
  ItemId = 0;
  ItemQty = 0;

  conditions: number[] = [];

  override getId(): number {
    return this.Id;
  }

  getRequiredPotentials(): number {
    if (this.conditions.length < 2) {
      return Number.MAX_SAFE_INTEGER;
    }
    return this.conditions[1] ?? Number.MAX_SAFE_INTEGER;
  }

  override onLoad(gameData: StarTowerDefContext): void {
    this.conditions = (this.Params ?? '')
      .replace(/[[\] ]/g, '')
      .split(',')
      .filter((s) => s.length > 0)
      .map((s) => Number.parseInt(s, 10));

    const characterDef = gameData.characterDataTable.get(this.CharId);
    if (characterDef) {
      characterDef.potentialBookRewards.set(this.Sort, this);
    }
  }
}

/** Ported from emu.nebula.data.resources.StarTowerBookEventRewardDef (LOW). */
export class StarTowerBookEventRewardDef extends BaseDef implements QuestData {
  Id = 0;
  Type = 0;
  NPCId = 0;
  Sort = 0;
  CompleteCond = 0;
  CompleteCondParams = '';
  ItemId = 0;
  ItemQty = 0;

  condParams: number[] = [1, 0];

  override getId(): number {
    return this.Id;
  }

  getQuestKey(): bigint {
    return computeQuestKey(this.getQuestType(), this.Id);
  }

  getQuestType(): number {
    return QuestType.TowerEvent;
  }

  getCompleteCond(): number {
    return this.CompleteCond;
  }

  getCompleteCondParams(): readonly number[] {
    return this.condParams;
  }

  override onLoad(): void {
    if (this.CompleteCondParams && this.CompleteCondParams.trim().length > 0) {
      const params = this.CompleteCondParams.replace(/[[\] ]/g, '')
        .split(',')
        .filter((v) => v.length > 0)
        .map((v) => Number.parseInt(v, 10));
      if (params.length >= 2) {
        // Flip [target id, required amount] -> [required amount, target id].
        this.condParams = [params[1]!, params[0]!];
        return;
      }
    }
    this.condParams = [1, 0];
  }
}

/** Ported from emu.nebula.data.resources.TowerVitaOptionDef. */
export class TowerVitaOptionDef extends BaseDef {
  Id = 0;
  Categories = 0;
  Sort = 0;
  OptionType = 0;
  OptionGroup = 0;
  DefaultValue = '';

  override getId(): number {
    return this.Id;
  }

  isSwitch(): boolean {
    return this.OptionType === 1;
  }

  isInteger(): boolean {
    return this.OptionType >= 2 && this.OptionType <= 4;
  }

  isList(): boolean {
    return this.OptionType === 5;
  }
}

/** Ported from emu.nebula.data.resources.SubNoteSkillPromoteGroupDef. */
export class SubNoteSkillPromoteGroupDef extends BaseDef {
  Id = 0;
  SubNoteSkills = '';

  items = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.items = ItemParamMap.fromJsonString(this.SubNoteSkills);
  }
}

/** Ported from emu.nebula.data.resources.SubNoteSkillDropGroupDef (table-less). */
export class SubNoteSkillDropGroupDef extends BaseDef {
  Id = 0;
  GroupId = 0;
  SubNoteSkillId = 0;

  override getId(): number {
    return this.Id;
  }

  override onLoad(gameData: StarTowerDefContext): void {
    let list = gameData.subNoteSkillDropGroups.get(this.GroupId);
    if (!list) {
      list = [];
      gameData.subNoteSkillDropGroups.set(this.GroupId, list);
    }
    list.push(this.SubNoteSkillId);
  }

  static getGroup(groupId: number, gameData: StarTowerDefContext): number[] | undefined {
    return gameData.subNoteSkillDropGroups.get(groupId);
  }

  static getRandomDrop(
    groupId: number,
    bonusWeights: IntMap | undefined,
    excludeIds: ReadonlySet<number> | undefined,
    gameData: StarTowerDefContext
  ): number {
    const dropList = gameData.subNoteSkillDropGroups.get(groupId);
    if (!dropList || dropList.length === 0) {
      return 0;
    }

    const filterExcluded =
      excludeIds !== undefined && excludeIds.size > 0 && dropList.some((id) => !excludeIds.has(id));

    if ((!bonusWeights || bonusWeights.isEmpty()) && !filterExcluded) {
      return randomElement(dropList) ?? 0;
    }

    const genericIds: number[] = [];
    const elementIds: number[] = [];

    for (const id of dropList) {
      if (filterExcluded && excludeIds!.has(id)) {
        continue;
      }
      if (ElementType.isElementSubNote(id)) {
        elementIds.push(id);
      } else {
        genericIds.push(id);
      }
    }

    if (elementIds.length === 0) {
      return (genericIds.length === 0 ? randomElement(dropList) : randomElement(genericIds)) ?? 0;
    }

    const elementChance = elementIds.length / (genericIds.length + elementIds.length);
    if (genericIds.length > 0 && !randomChance(elementChance)) {
      return randomElement(genericIds) ?? 0;
    }

    const weighted = new WeightedList<number>();
    for (const id of elementIds) {
      const weight = 1 + (bonusWeights ? Math.max(0, bonusWeights.get(id)) : 0);
      weighted.add(weight, id);
    }

    return weighted.size() > 0 ? weighted.next() : (randomElement(elementIds) ?? 0);
  }
}

/** Ported from emu.nebula.data.resources.PotentialDef. */
export class PotentialDef extends BaseDef {
  Id = 0;
  CharId = 0;
  Build = 0;
  BranchType = 0;
  MaxLevel = 0;
  BuildScore: number[] = [];
  BriefDesc = '';

  override getId(): number {
    return this.Id;
  }

  isSpecial(): boolean {
    return this.BranchType !== 3;
  }

  getMaxLevel(extraMaxPotentialLevel?: number): number {
    if (this.BranchType === 3) {
      return extraMaxPotentialLevel === undefined ? 6 : this.MaxLevel + extraMaxPotentialLevel;
    }
    return this.MaxLevel;
  }

  getBuildScore(level: number): number {
    if (level <= 0 || !this.BuildScore || this.BuildScore.length === 0) {
      return 0;
    }
    const index = Math.min(level - 1, this.BuildScore.length - 1);
    return this.BuildScore[index] ?? 0;
  }
}

/** Ported from emu.nebula.data.resources.CharPotentialDef. */
export class CharPotentialDef extends BaseDef {
  Id = 0;
  MasterSpecificPotentialIds: number[] = [];
  AssistSpecificPotentialIds: number[] = [];
  CommonPotentialIds: number[] = [];
  MasterNormalPotentialIds: number[] = [];
  AssistNormalPotentialIds: number[] = [];

  override getId(): number {
    return this.Id;
  }

  getPotentialList(main: boolean, special: boolean): number[] {
    const list: number[] = [];
    if (main) {
      list.push(
        ...(special ? (this.MasterSpecificPotentialIds ?? []) : (this.MasterNormalPotentialIds ?? []))
      );
    } else {
      list.push(
        ...(special ? (this.AssistSpecificPotentialIds ?? []) : (this.AssistNormalPotentialIds ?? []))
      );
    }
    if (!special) {
      list.unshift(...(this.CommonPotentialIds ?? []));
    }
    return list;
  }
}

/** Ported from emu.nebula.data.resources.StarTowerBookFateCardBundleDef. */
export class StarTowerBookFateCardBundleDef extends BaseDef {
  Id = 0;
  BundleId = 0;

  cards: FateCardDef[] = [];

  override getId(): number {
    return this.Id;
  }

  addCard(card: FateCardDef): void {
    this.cards.push(card);
  }
}

/** Ported from emu.nebula.data.resources.StarTowerBookFateCardQuestDef. */
export class StarTowerBookFateCardQuestDef extends BaseDef {
  Id = 0;
  BundleId = 0;
  FinishType = 0;
  FinishParams = '';
  Tid1 = 0;
  Qty1 = 0;

  finishParams: number[] = [];

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.finishParams = safeJsonDecode<number[]>(this.FinishParams) ?? [];
  }
}

/** Ported from emu.nebula.data.resources.StarTowerBookFateCardDef (LOW). */
export class StarTowerBookFateCardDef extends BaseDef {
  Id = 0;
  BundleId = 0;

  override getId(): number {
    return this.Id;
  }

  override onLoad(gameData: StarTowerDefContext): void {
    const card = gameData.fateCardDataTable.get(this.Id);
    if (!card) {
      return;
    }
    card.bundleId = this.BundleId;

    const bundle = gameData.starTowerBookFateCardBundleDataTable.get(this.BundleId);
    if (bundle) {
      bundle.addCard(card);
    }
  }
}

/** Ported from emu.nebula.data.resources.FateCardDef. */
export class FateCardDef extends BaseDef {
  Id = 0;
  IsTower = false;
  IsVampire = false;
  IsVampireSpecial = false;
  Removable = false;

  bundleId = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.StarTowerNpcDef (StarTowerNPC.json). */
export class StarTowerNpcDef extends BaseDef {
  Id = 0;
  AffinityGroupId = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.NpcAffinityGroupDef (NPCAffinityGroup.json). */
export class NpcAffinityGroupDef extends BaseDef {
  Id = 0;
  Level = 0;
  AffinityValue = 0;
  AffinityGroupId = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.NpcAffinityPlotDef (NPCAffinityPlot.json). */
export class NpcAffinityPlotDef extends BaseDef {
  Id = 0;
  NPCId = 0;
  AffinityLevel = 0;
  ItemId = 0;
  ItemQty = 0;

  override getId(): number {
    return this.Id;
  }
}
