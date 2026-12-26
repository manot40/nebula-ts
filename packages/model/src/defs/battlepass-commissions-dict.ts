import {
  IntMap,
  ItemParamMap,
  ItemRewardList,
  ItemRewardParam,
  dateToSeconds,
  safeJsonDecode,
} from '@nebula/shared';
import { BaseDef } from './base';
import type { DataTable } from './data-table';
import { QuestCondition, QuestType, type QuestData } from './enums';

export interface BattlePassDictDefContext {
  dictionaryTabDataTable: DataTable<DictionaryTabDef>;
}

export interface QuestParams {
  completeCond: number;
  completeCondParams: readonly number[];
}

const DEFAULT_QUEST_PARAMS: QuestParams = { completeCond: 0, completeCondParams: [0] };

/** Ported verbatim from emu.nebula.game.quest.QuestHelper.battlePassQuestParams. */
export const BATTLE_PASS_QUEST_PARAMS: ReadonlyMap<number, QuestParams> = new Map([
  [1001, { completeCond: QuestCondition.LoginTotal, completeCondParams: [1] }],
  [1002, { completeCond: QuestCondition.EnergyDeplete, completeCondParams: [160] }],
  [1003, { completeCond: QuestCondition.BattleTotal, completeCondParams: [6] }],
  [1004, { completeCond: QuestCondition.QuestWithSpecificType, completeCondParams: [5, QuestType.Daily] }],
  [2001, { completeCond: QuestCondition.TowerEnterFloor, completeCondParams: [1] }],
  [
    2002,
    {
      completeCond: QuestCondition.WeekBoosClearSpecificDifficultyAndTotal,
      completeCondParams: [3],
    },
  ],
  [2003, { completeCond: QuestCondition.BattleTotal, completeCondParams: [20] }],
  [2004, { completeCond: QuestCondition.LoginTotal, completeCondParams: [5] }],
  [2005, { completeCond: QuestCondition.AgentFinishTotal, completeCondParams: [3] }],
  [2006, { completeCond: QuestCondition.ItemsDeplete, completeCondParams: [100000, 1] }],
  [2007, { completeCond: QuestCondition.GiftGiveTotal, completeCondParams: [5] }],
  [2008, { completeCond: QuestCondition.EnergyDeplete, completeCondParams: [1200] }],
]);

/** Ported from emu.nebula.data.resources.BattlePassDef. */
export class BattlePassDef extends BaseDef {
  ID = 0;
  Name = '';
  StartTime = '';
  EndTime = '';
  LuxuryProductId = '';
  LuxuryPrice = 0;
  LuxuryShowPrice = '';
  LuxuryBonusLevel = 0;
  LuxuryTid = 0;
  LuxuryQty = 0;
  PremiumProductId = '';
  PremiumPrice = 0;
  PremiumShowPrice = '';
  ComplementaryProductId = '';
  ComplementaryPrice = 0;
  ComplementaryShowPrice = '';
  ComplementaryTid = 0;
  ComplementaryQty = 0;
  OriginShowPrice = '';
  CoverColor = '';
  Cover = 0;
  PremiumShowItems: number[] = [];
  LuxuryShowItems: number[] = [];
  OutfitPackageShowItem = 0;

  startTimeTimestamp = 0;
  endTimeTimestamp = 0;

  override getId(): number {
    return this.ID;
  }

  override onLoad(): void {
    this.startTimeTimestamp = dateToSeconds(this.StartTime);
    this.endTimeTimestamp = dateToSeconds(this.EndTime);
  }
}

/** Ported from emu.nebula.data.resources.BattlePassLevelDef. */
export class BattlePassLevelDef extends BaseDef {
  ID = 0;
  Exp = 0;
  Tid = 0;
  Qty = 0;

  override getId(): number {
    return this.ID;
  }
}

/** Ported from emu.nebula.data.resources.BattlePassQuestDef. */
export class BattlePassQuestDef extends BaseDef implements QuestData {
  Id = 0;
  Type = 0;
  Exp = 0;

  questType = QuestType.BattlePassWeekly;
  params: QuestParams = DEFAULT_QUEST_PARAMS;

  override getId(): number {
    return this.Id;
  }

  getQuestKey(): bigint {
    return BigInt(this.Id);
  }

  getQuestType(): number {
    return this.questType;
  }

  isDaily(): boolean {
    return this.Type === 1;
  }

  getCompleteCond(): number {
    return this.params.completeCond;
  }

  getCompleteCondParams(): readonly number[] {
    return this.params.completeCondParams;
  }

  override onLoad(): void {
    this.questType = this.isDaily() ? QuestType.BattlePassDaily : QuestType.BattlePassWeekly;
    this.params = BATTLE_PASS_QUEST_PARAMS.get(this.Id) ?? DEFAULT_QUEST_PARAMS;
  }
}

/** Ported from emu.nebula.data.resources.BattlePassRewardDef. */
export class BattlePassRewardDef extends BaseDef {
  ID = 0;
  Level = 0;
  Tid1 = 0;
  Qty1 = 0;
  Tid2 = 0;
  Qty2 = 0;
  Tid3 = 0;
  Qty3 = 0;
  Focus = false;

  basicRewards = new ItemParamMap();
  premiumRewards = new ItemParamMap();
  luxuryRewards = new ItemParamMap();

  override getId(): number {
    return (this.ID << 16) + this.Level;
  }

  hasLuxuryRewards(): boolean {
    return !this.luxuryRewards.isEmpty();
  }

  override onLoad(): void {
    this.basicRewards = new ItemParamMap();
    this.premiumRewards = new ItemParamMap();
    this.luxuryRewards = new ItemParamMap();
    if (this.Tid1 > 0) this.basicRewards.add(this.Tid1, this.Qty1);
    if (this.Tid2 > 0) this.premiumRewards.add(this.Tid2, this.Qty2);
    if (this.Tid3 > 0) this.luxuryRewards.add(this.Tid3, this.Qty3);
  }
}

export class AgentDurationDef {
  readonly time: number;
  readonly rewards = new ItemRewardList();
  readonly bonus = new ItemRewardList();

  constructor(time: number, rewardPreview: string, bonusPreview: string) {
    this.time = time;
    const rewardArray = safeJsonDecode<number[][]>(rewardPreview);
    if (Array.isArray(rewardArray)) {
      for (const award of rewardArray) {
        if (award.length >= 3) {
          this.rewards.push(new ItemRewardParam(award[0]!, award[1]!, award[2]!));
        }
      }
    }
    const bonusArray = safeJsonDecode<number[][]>(bonusPreview);
    if (Array.isArray(bonusArray)) {
      for (const award of bonusArray) {
        if (award.length >= 3) {
          this.bonus.push(new ItemRewardParam(award[0]!, award[1]!, award[2]!));
        }
      }
    }
  }
}

/** Ported from emu.nebula.data.resources.AgentDef. */
export class AgentDef extends BaseDef {
  Id = 0;
  Level = 0;
  MemberLimit = 0;
  Tags: number[] = [];
  ExtraTags: number[] = [];
  Time1 = 0;
  RewardPreview1 = '';
  BonusPreview1 = '';
  Time2 = 0;
  RewardPreview2 = '';
  BonusPreview2 = '';
  Time3 = 0;
  RewardPreview3 = '';
  BonusPreview3 = '';
  Time4 = 0;
  RewardPreview4 = '';
  BonusPreview4 = '';

  durations = new Map<number, AgentDurationDef>();
  tags = new IntMap();
  extraTags = new IntMap();

  override getId(): number {
    return this.Id;
  }

  private matchesTagMap(required: IntMap, characterTagLists: readonly (readonly number[])[]): boolean {
    const characterTags = new IntMap();
    for (const tags of characterTagLists) {
      for (const tag of tags) {
        characterTags.addTo(tag, 1);
      }
    }
    for (const [reqTagId, reqCount] of required.entries()) {
      if (reqCount > characterTags.get(reqTagId)) {
        return false;
      }
    }
    return true;
  }

  hasTags(characterTagLists: readonly (readonly number[])[]): boolean {
    return this.matchesTagMap(this.tags, characterTagLists);
  }

  hasExtraTags(characterTagLists: readonly (readonly number[])[]): boolean {
    return this.matchesTagMap(this.extraTags, characterTagLists);
  }

  override onLoad(): void {
    this.durations = new Map();
    for (const d of [
      new AgentDurationDef(this.Time1, this.RewardPreview1, this.BonusPreview1),
      new AgentDurationDef(this.Time2, this.RewardPreview2, this.BonusPreview2),
      new AgentDurationDef(this.Time3, this.RewardPreview3, this.BonusPreview3),
      new AgentDurationDef(this.Time4, this.RewardPreview4, this.BonusPreview4),
    ]) {
      this.durations.set(d.time, d);
    }

    this.tags = new IntMap();
    this.extraTags = new IntMap();
    for (const tag of this.Tags ?? []) {
      this.tags.addTo(tag, 1);
    }
    for (const tag of this.ExtraTags ?? []) {
      this.extraTags.addTo(tag, 1);
    }
  }
}

/** Ported from emu.nebula.data.resources.DictionaryTabDef. */
export class DictionaryTabDef extends BaseDef {
  Id = 0;
  entries: DictionaryEntryDef[] = [];

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.DictionaryEntryDef (LOW). */
export class DictionaryEntryDef extends BaseDef {
  Id = 0;
  Tab = 0;
  Index = 0;
  ItemId = 0;
  Qty = 0;

  override getId(): number {
    return this.Id;
  }

  override onLoad(gameData: BattlePassDictDefContext): void {
    const dictionary = gameData.dictionaryTabDataTable.get(this.Tab);
    if (dictionary) {
      dictionary.entries.push(this);
    }
  }
}
