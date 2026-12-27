import {
  CustomIntArray,
  GOLD_ITEM_ID,
  ItemParamMap,
  WeightedList,
  randomElement,
  randomRange,
  safeJsonDecode,
} from '@nebula/shared';
import { BaseDef } from './base';
import type { CharGemAttrGroupDef, CustomDefTargetContext } from './custom';
import type { DataTable } from './data-table';
import { DatingEventType, ElementType, type DatingEvent } from './enums';

export interface CharactersDefContext {
  characterDataTable: DataTable<CharacterDef>;
  charGemDataTable: DataTable<CharGemDef>;
  charGemAttrGroupDataTable: DataTable<CharGemAttrGroupDef>;
  charGemAttrValueDataTable: DataTable<CharGemAttrValueDef>;
  characterSkillUpgradeDataTable: DataTable<CharacterSkillUpgradeDef>;
  talentGroupDataTable: DataTable<TalentGroupDef>;
  datingLandmarkDataTable: DataTable<DatingLandmarkDef>;
  maxAffinityLevel: number;
}

/** Ported from emu.nebula.data.resources.CharacterDef. */
export class CharacterDef extends BaseDef {
  Id = 0;
  Visible = false;
  Available = false;
  Name = '';
  Grade = 0;
  EET = 0;
  DefaultSkinId = 0;
  AdvanceSkinId = 0;
  AdvanceSkinUnlockLevel = 0;
  AdvanceGroup = 0;
  SkillsUpgradeGroup: number[] = [];
  FragmentsId = 0;
  TransformQty = 0;
  RecruitmentQty = 0;
  GemSlots: number[] = [];

  des?: CharacterDesDef;
  honor?: HonorDef;
  elementType?: ElementType | undefined;
  chats: ChatDef[] = [];
  affinityQuests: AffinityQuestDef[] = [];
  potentialBookRewards = new Map<number, BaseDef>();

  override getId(): number {
    return this.Id;
  }

  getSkillsUpgradeGroup(index: number): number {
    if (!this.SkillsUpgradeGroup || index < 0 || index >= this.SkillsUpgradeGroup.length) {
      return -1;
    }
    return this.SkillsUpgradeGroup[index] ?? -1;
  }

  getCharGemData(slotId: number, gameData: CharactersDefContext): CharGemDef | undefined {
    const id = this.GemSlots?.[slotId - 1];
    return id === undefined ? undefined : gameData.charGemDataTable.get(id);
  }

  override onLoad(): void {
    this.elementType = ElementType.getByValue(this.EET);
    this.chats = [];
    this.affinityQuests = [];
    this.potentialBookRewards = new Map();
  }
}

/** Ported from emu.nebula.data.resources.CharacterDesDef (table-less, LOW). */
export class CharacterDesDef extends BaseDef {
  Id = 0;
  Tag: number[] = [];
  PreferTags: number[] | null = null;
  HateTags: number[] | null = null;

  tagSet = new Set<number>();
  preferTagSet = new Set<number>();
  hateTagSet = new Set<number>();

  override getId(): number {
    return this.Id;
  }

  isPreferGift(gift: AffinityGiftDef): boolean {
    if (this.preferTagSet.size === 0 || !gift.Tags) {
      return false;
    }
    return gift.Tags.some((tag) => this.preferTagSet.has(tag));
  }

  isHateGift(gift: AffinityGiftDef): boolean {
    if (this.hateTagSet.size === 0 || !gift.Tags) {
      return false;
    }
    return gift.Tags.some((tag) => this.hateTagSet.has(tag));
  }

  override onLoad(gameData: CharactersDefContext): void {
    this.tagSet = new Set(this.Tag ?? []);
    this.preferTagSet = new Set(this.PreferTags ?? []);
    this.hateTagSet = new Set(this.HateTags ?? []);

    const character = gameData.characterDataTable.get(this.Id);
    if (character) {
      character.des = this;
    }
  }
}

/** Ported from emu.nebula.data.resources.CharacterAdvanceDef (LOW). */
export class CharacterAdvanceDef extends BaseDef {
  Id = 0;
  Group = 0;
  AdvanceLvl = 0;
  Tid1 = 0;
  Qty1 = 0;
  Tid2 = 0;
  Qty2 = 0;
  Tid3 = 0;
  Qty3 = 0;
  Tid4 = 0;
  Qty4 = 0;
  GoldQty = 0;

  materials = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.materials = new ItemParamMap();
    if (this.Tid1 > 0) this.materials.add(this.Tid1, this.Qty1);
    if (this.Tid2 > 0) this.materials.add(this.Tid2, this.Qty2);
    if (this.Tid3 > 0) this.materials.add(this.Tid3, this.Qty3);
    if (this.Tid4 > 0) this.materials.add(this.Tid4, this.Qty4);
    if (this.GoldQty > 0) this.materials.add(GOLD_ITEM_ID, this.GoldQty);
  }
}

/** Ported from emu.nebula.data.resources.CharGradeDef. */
export class CharGradeDef extends BaseDef {
  Grade = 0;
  FragmentsQty = 0;
  GeneralFragmentId = 0;
  SubstituteItemId = 0;
  SubstituteItemQty = 0;

  override getId(): number {
    return this.Grade;
  }
}

/** Ported from emu.nebula.data.resources.CharRaritySequenceDef. */
export class CharRaritySequenceDef extends BaseDef {
  Id = 0;
  Grade = 0;
  AdvanceLvl = 0;
  LvLimit = 0;
  WorldClassLimit = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.CharacterSkillUpgradeDef. */
export class CharacterSkillUpgradeDef extends BaseDef {
  Group = 0;
  AdvanceNum = 0;
  Tid1 = 0;
  Qty1 = 0;
  Tid2 = 0;
  Qty2 = 0;
  Tid3 = 0;
  Qty3 = 0;
  Tid4 = 0;
  Qty4 = 0;
  GoldQty = 0;

  upgradeId = 0;
  materials = new ItemParamMap();

  override getId(): number {
    return this.upgradeId;
  }

  override onLoad(gameData: CharactersDefContext): void {
    this.materials = new ItemParamMap();
    if (this.Tid1 > 0) this.materials.add(this.Tid1, this.Qty1);
    if (this.Tid2 > 0) this.materials.add(this.Tid2, this.Qty2);
    if (this.Tid3 > 0) this.materials.add(this.Tid3, this.Qty3);
    if (this.Tid4 > 0) this.materials.add(this.Tid4, this.Qty4);
    if (this.GoldQty > 0) this.materials.add(GOLD_ITEM_ID, this.GoldQty);

    this.upgradeId = this.Group * 100 + this.AdvanceNum;
    while (gameData.characterSkillUpgradeDataTable.has(this.upgradeId)) {
      this.upgradeId += 1;
    }
  }
}

/** Ported from emu.nebula.data.resources.CharacterUpgradeDef. */
export class CharacterUpgradeDef extends BaseDef {
  Level = 0;
  Exp = 0;

  override getId(): number {
    return this.Level;
  }
}

/** Ported from emu.nebula.data.resources.CharItemExpDef. */
export class CharItemExpDef extends BaseDef {
  ItemId = 0;
  ExpValue = 0;

  override getId(): number {
    return this.ItemId;
  }
}

/** Ported from emu.nebula.data.resources.CharacterSkinDef. */
export class CharacterSkinDef extends BaseDef {
  Id = 0;
  CharId = 0;
  Type = 0;

  released = false;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.CharacterArchiveDef. */
export class CharacterArchiveDef extends BaseDef {
  Id = 0;
  ArchType = 0;
  CharacterId = 0;
  UnlockAffinityLevel = 0;
  ArchReward = 0;
  ArchRewardQuantity = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.TalentGroupDef. */
export class TalentGroupDef extends BaseDef {
  Id = 0;
  CharId = 0;
  PreGroup = 0;
  NodeLimit = 0;

  mainTalent?: TalentDef;
  talents: TalentDef[] = [];

  override getId(): number {
    return this.Id;
  }

  addTalent(talent: TalentDef): void {
    // Keep talents sorted by Id to match Java's TreeSet<TalentDef>.
    let i = 0;
    while (i < this.talents.length && this.talents[i]!.Id < talent.Id) {
      i++;
    }
    if (this.talents[i]?.Id !== talent.Id) {
      this.talents.splice(i, 0, talent);
    }
  }
}

/** Ported from emu.nebula.data.resources.TalentDef (LOW). */
export class TalentDef extends BaseDef {
  Id = 0;
  Index = 0;
  Type = 0;
  GroupId = 0;
  Sort = 0;

  override getId(): number {
    return this.Id;
  }

  override onLoad(gameData: CharactersDefContext): void {
    const talentGroup = gameData.talentGroupDataTable.get(this.GroupId);
    if (!talentGroup) {
      return;
    }
    if (this.Type === 1) {
      talentGroup.mainTalent = this;
    } else if (this.Type === 2) {
      talentGroup.addTalent(this);
    }
  }
}

/** Ported from emu.nebula.data.resources.CharGemDef. */
export class CharGemDef extends BaseDef {
  Id = 0;
  GenerateCostTid = 0;
  RefreshCostTid = 0;
  OverlockCostTid = 0;
  Type = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.CharGemSlotControlDef. */
export class CharGemSlotControlDef extends BaseDef {
  Id = 0;
  Position = 0;
  MaxAlterNum = 0;
  UnlockLevel = 0;
  GeneratenCostQty = 0;
  RefreshCostQty = 0;
  OverlockCostQty = 0;
  OverlockDoraCostQty = 0;
  LockableNum = 0;
  LockItemTid = 0;
  LockItemQty = 0;

  uniqueAttrGroupProb = 0;
  uniqueAttrGroupId = 0;
  attrGroupId: number[] = [];

  override getId(): number {
    return this.Id;
  }

  generateAttributes(
    elementType: ElementType,
    gameData: CharactersDefContext,
    list: CustomIntArray = new CustomIntArray()
  ): CustomIntArray {
    const customCtx = gameData as unknown as CustomDefTargetContext;
    if (this.uniqueAttrGroupId > 0 && randomRange(1, 10000) <= this.uniqueAttrGroupProb) {
      const group = gameData.charGemAttrGroupDataTable.get(this.uniqueAttrGroupId);
      if (group) {
        const num = group.getRandomUniqueAttrNum();
        for (let i = 0; i < num; i++) {
          const attributeType = group.getRandomAttributeType(elementType, list.values, customCtx);
          if (!attributeType) {
            break;
          }
          list.add(attributeType.getRandomValue());
        }
        if (list.getValueCount() >= this.MaxAlterNum) {
          return list;
        }
      }
    }

    const random = new WeightedList<CharGemAttrGroupDef>();
    for (const groupId of this.attrGroupId) {
      const group = gameData.charGemAttrGroupDataTable.get(groupId);
      if (!group || group.Weight === 0) {
        continue;
      }
      random.add(group.Weight, group);
    }

    while (list.getValueCount() < this.MaxAlterNum && random.size() > 0) {
      const group = random.next();
      const attributeType = group.getRandomAttributeType(elementType, list.values, customCtx);
      if (!attributeType) {
        break;
      }
      list.add(attributeType.getRandomValue());
    }

    return list;
  }

  override onLoad(): void {
    switch (this.Id) {
      case 3:
        this.uniqueAttrGroupProb = 3300;
        this.uniqueAttrGroupId = 12;
        this.attrGroupId = [9, 10];
        break;
      case 2:
        this.uniqueAttrGroupProb = 4000;
        this.uniqueAttrGroupId = 11;
        this.attrGroupId = [5, 6, 7, 8];
        break;
      case 1:
      default:
        this.attrGroupId = [1, 2, 3, 4];
        break;
    }
  }
}

/** Ported from emu.nebula.data.resources.CharGemAttrValueDef (LOW). */
export class CharGemAttrValueDef extends BaseDef {
  Id = 0;
  TypeId = 0;
  AttrType = 0;
  AttrTypeFirstSubtype = 0;
  OverlockCount = 0;
  Rarity = 0;

  override getId(): number {
    return this.Id;
  }

  getTypeId(): number {
    return this.TypeId;
  }

  override onLoad(gameData: CharactersDefContext): void {
    for (const data of gameData.charGemAttrGroupDataTable) {
      for (const type of data.attributeTypes) {
        if (type.id === this.TypeId) {
          type.addValue(this);
        }
      }
    }
  }
}

/** Ported from emu.nebula.data.resources.AffinityLevelDef. */
export class AffinityLevelDef extends BaseDef {
  AffinityLevel = 0;
  NeedExp = 0;

  override getId(): number {
    return this.AffinityLevel;
  }

  override onLoad(gameData: CharactersDefContext): void {
    if (this.AffinityLevel > gameData.maxAffinityLevel) {
      gameData.maxAffinityLevel = this.AffinityLevel;
    }
  }
}

/** Ported from emu.nebula.data.resources.AffinityGiftDef. */
export class AffinityGiftDef extends BaseDef {
  Id = 0;
  BaseAffinity = 0;
  Tags: number[] = [];

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.AffinityQuestDef (LOW). */
export class AffinityQuestDef extends BaseDef {
  Id = 0;
  CharId = 0;
  SortId = 0;
  CompleteCond = 0;
  CompleteCondParams = '';
  AffinityExp = 0;

  params: number[] = [];

  override getId(): number {
    return this.Id;
  }

  override onLoad(gameData: CharactersDefContext): void {
    this.params = safeJsonDecode<number[]>(this.CompleteCondParams) ?? [];
    const character = gameData.characterDataTable.get(this.CharId);
    if (character) {
      character.affinityQuests.push(this);
    }
  }
}

/** Ported from emu.nebula.data.resources.PlotDef. */
export class PlotDef extends BaseDef {
  Id = 0;
  Char = 0;
  UnlockAffinityLevel = 0;
  Rewards = '';

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = ItemParamMap.fromJsonString(this.Rewards);
  }
}

/** Ported from emu.nebula.data.resources.ChatDef (LOW). */
export class ChatDef extends BaseDef {
  Id = 0;
  AddressBookId = 0;
  PreChatId = 0;
  TriggerType = 0;
  TriggerCond = 0;
  TriggerCondParam = '';
  Reward1 = 0;
  RewardQty1 = 0;

  override getId(): number {
    return this.Id;
  }

  override onLoad(gameData: CharactersDefContext): void {
    const character = gameData.characterDataTable.get(this.AddressBookId);
    if (character) {
      character.chats.push(this);
    }
  }
}

/** Ported from emu.nebula.data.resources.HonorDef (LOW). */
export class HonorDef extends BaseDef {
  Id = 0;
  Type = 0;
  Params: number[] = [];

  valid = false;

  override getId(): number {
    return this.Id;
  }

  isCharacterHonor(): boolean {
    return this.Type === 2 && this.Params.length > 0;
  }

  getCharacterId(): number {
    return this.Params[0] ?? 0;
  }

  override onLoad(gameData: CharactersDefContext): void {
    switch (this.Type) {
      case 1:
      case 3:
      case 4:
      case 5:
        this.valid = true;
        break;
      case 2: {
        if (!this.Params || this.Params.length < 1) {
          break;
        }
        const charData = gameData.characterDataTable.get(this.Params[0]!);
        if (!charData || !charData.Available) {
          break;
        }
        charData.honor = this;
        this.valid = true;
        break;
      }
      default:
        break;
    }
  }
}

/** Ported from emu.nebula.data.resources.DatingLandmarkDef. */
export class DatingLandmarkDef extends BaseDef {
  Id = 0;

  afterBranches: DatingEvent[] = [];
  characterEvents = new Map<string, DatingEvent[]>();
  landmarkEvents = new Map<string, DatingEvent[]>();
  limitedEventsByChar = new Map<number, DatingCharacterEventDef[]>();
  branchA: DatingBranchDef | null = null;
  branchB: DatingBranchDef | null = null;

  override getId(): number {
    return this.Id;
  }

  getRandomAfterBranchId(): number {
    return randomElement(this.afterBranches)?.getId() ?? 0;
  }

  getRandomCharacterEventId(): number {
    const all: DatingEvent[] = [];
    for (const events of this.characterEvents.values()) {
      all.push(...events);
    }
    return randomElement(all)?.getId() ?? 0;
  }

  getLimitedEvent(charId: number, branchTag: number): DatingCharacterEventDef | undefined {
    const list = this.limitedEventsByChar.get(charId);
    if (!list || list.length === 0) {
      return undefined;
    }
    if (branchTag > 0) {
      for (const event of list) {
        if (event.BranchTag === branchTag) {
          return event;
        }
      }
    }
    return list[0];
  }

  override onLoad(): void {
    this.afterBranches = [];
    this.characterEvents = new Map();
    this.landmarkEvents = new Map();
    this.limitedEventsByChar = new Map();
    this.branchA = null;
    this.branchB = null;
  }
}

/** Ported from emu.nebula.data.resources.DatingLandmarkEventDef (LOW). */
export class DatingLandmarkEventDef extends BaseDef implements DatingEvent {
  Id = 0;
  DatingEventType = 0;
  Affinity = 0;
  DatingEventParams: number[] = [];
  Response = '';

  type?: DatingEventType;

  override getId(): number {
    return this.Id;
  }

  getLandmarkId(): number {
    if (!this.DatingEventParams || this.DatingEventParams.length <= 0) {
      return 0;
    }
    return this.DatingEventParams[0] ?? 0;
  }

  override onLoad(gameData: CharactersDefContext): void {
    this.type = this.DatingEventType as DatingEventType;

    const data = gameData.datingLandmarkDataTable.get(this.getLandmarkId());
    if (!data) {
      return;
    }

    switch (this.type) {
      case DatingEventType.Landmark: {
        let list = data.landmarkEvents.get(this.Response);
        if (!list) {
          list = [];
          data.landmarkEvents.set(this.Response, list);
        }
        list.push(this);
        break;
      }
      case DatingEventType.Regular: {
        let list = data.characterEvents.get(this.Response);
        if (!list) {
          list = [];
          data.characterEvents.set(this.Response, list);
        }
        list.push(this);
        break;
      }
      case DatingEventType.AfterBranch:
        data.afterBranches.push(this);
        break;
      default:
        break;
    }
  }
}

/** Ported from emu.nebula.data.resources.DatingCharacterEventDef (LOW). */
export class DatingCharacterEventDef extends DatingLandmarkEventDef {
  BranchTag = 0;
  Reward: number[] = [];

  isLimitedLandmark(): boolean {
    return this.DatingEventType === DatingEventType.LimitedLandmark;
  }

  getCharId(): number {
    if (this.isLimitedLandmark() && this.DatingEventParams && this.DatingEventParams.length >= 1) {
      return this.DatingEventParams[0] ?? 0;
    }
    return 0;
  }

  override getLandmarkId(): number {
    if (this.isLimitedLandmark()) {
      return this.DatingEventParams && this.DatingEventParams.length >= 2
        ? (this.DatingEventParams[1] ?? 0)
        : 0;
    }
    return super.getLandmarkId();
  }

  override onLoad(gameData: CharactersDefContext): void {
    super.onLoad(gameData);
    if (!this.isLimitedLandmark()) {
      return;
    }

    const charId = this.getCharId();
    const landmark = gameData.datingLandmarkDataTable.get(this.getLandmarkId());
    if (charId > 0 && landmark) {
      let list = landmark.limitedEventsByChar.get(charId);
      if (!list) {
        list = [];
        landmark.limitedEventsByChar.set(charId, list);
      }
      list.push(this);
    }
  }
}

/** Ported from emu.nebula.data.resources.DatingBranchDef. */
export class DatingBranchDef extends BaseDef {
  Id = 0;
  DatingEventType = 0;
  DatingEventParams: number[] = [];
  DatingEventExclude: number[] = [];
  Option1 = '';
  Option2 = '';
  Option3 = '';
  Option4 = '';
  Option5 = '';

  override getId(): number {
    return this.Id;
  }

  getLandmarkId(): number {
    if (!this.DatingEventParams || this.DatingEventParams.length <= 0) {
      return 0;
    }
    return this.DatingEventParams[0] ?? 0;
  }

  getValidOptionIds(): number[] {
    const out: number[] = [];
    if (this.Option1) out.push(1);
    if (this.Option2) out.push(2);
    if (this.Option3) out.push(3);
    if (this.Option4) out.push(4);
    if (this.Option5) out.push(5);
    return out;
  }

  override onLoad(gameData: CharactersDefContext): void {
    const landmark = gameData.datingLandmarkDataTable.get(this.getLandmarkId());
    if (!landmark) return;
    if (this.DatingEventType === DatingEventType.BranchA) {
      landmark.branchA = this;
    } else if (this.DatingEventType === DatingEventType.BranchB) {
      landmark.branchB = this;
    }
  }
}
