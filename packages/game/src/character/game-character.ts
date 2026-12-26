import { create, type DescMessage, type MessageShape } from '@bufbuild/protobuf';
import {
  ElementType,
  QuestCondition,
  isOpaqueBsonId,
  type AffinityQuestDef,
  type CharItemExpDef,
  type CharRaritySequenceDef,
  type CharacterArchiveDef,
  type CharacterDef,
  type DatingCharacterEventDef,
  type GameData,
  type GameDoc,
  type GameDocId,
  type StarTowerBookPotentialRewardDef,
  type TalentGroupDef,
} from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import { SkinChangeSchema, SkinSchema } from '@nebula/proto/gen/Notify_pb';
import {
  AffinityInfoSchema,
  CharGemPresetSchema,
  CharGemSlotSchema,
  CharSchema,
  HonorSchema,
  QuestProgressSchema,
  QuestSchema,
  QuestsSchema,
  UI32Schema,
  type AffinityInfo,
  type Char,
} from '@nebula/proto/gen/Public_pb';
import {
  AFFINITY_HONOR_UNLOCK_LEVEL,
  Bitset,
  CHARACTER_MAX_GEM_PRESETS,
  CHARACTER_MAX_GEM_SLOTS,
  CHARACTER_MAX_OVERLOCK_COUNT,
  CustomIntArray,
  ErrorCode,
  GOLD_ITEM_ID,
  ItemParamMap,
  NebulaError,
  getCurrentServerTime,
  newUid,
} from '@nebula/shared';
import { PlayerChangeInfo } from '../player/player-change-info';
import { AchievementCondition } from '../player/player-manager';
import type { Inventory } from '../inventory/inventory';
import { CharacterContact, type ContactCharacterHost } from './character-contact';
import { CharacterGem, CharacterGemPreset, CharacterGemSlot } from './character-gem';

export interface BuildScoreRef {
  readonly score: number;
  readonly charIds: readonly number[];
}

export interface CharacterParentHost {
  readonly uid: number;
  readonly level: number;
  readonly gameData: GameData;
  readonly inventory: Inventory;
  queueWrite(fn: () => Promise<void>): void;
  replaceOne(collection: string, id: GameDocId, doc: GameDoc): Promise<void>;
  addNextPackage<Desc extends DescMessage>(msgId: number, schema: Desc, message: MessageShape<Desc>): void;
  trigger(condition: number, progress: number, param1?: number, param2?: number): void;
  triggerCharacterAchievements(character: GameCharacter): void;
  setUpdateCharHandbook(value: boolean): void;
  getBuilds(): Iterable<BuildScoreRef>;
}

function toIntSet(raw: unknown): Set<number> {
  const out = new Set<number>();
  if (Array.isArray(raw)) {
    for (const v of raw) {
      if (typeof v === 'number') out.add(v);
    }
  }
  return out;
}

function toBitset(raw: unknown): Bitset {
  if (!Array.isArray(raw)) return new Bitset();
  const words = raw.map((entry) =>
    typeof entry === 'bigint' ? entry : typeof entry === 'number' ? BigInt(entry) : 0n
  );
  return new Bitset(words);
}

/** Ported from emu.nebula.game.character.GameCharacter. */
export class GameCharacter {
  uid: GameDocId;
  playerUid: number;
  charId: number;
  advanceLevel = 0;
  level = 1;
  exp = 0;
  favorite = false;
  affinityLevel = 0;
  affinityExp = 0;
  skin: number;
  skills: number[] = [1, 1, 1, 1, 1];
  talents = new Bitset();
  createTime: number;

  archives = new Set<number>();
  plots = new Set<number>();
  seenPotentials = new Map<number, number>();
  receivedPotentialRewards = new Set<number>();

  gemPresetIndex = 0;
  gemPresets: CharacterGemPreset[] = [];
  gemSlots: (CharacterGemSlot | null)[] = new Array<CharacterGemSlot | null>(CHARACTER_MAX_GEM_SLOTS).fill(
    null
  );

  contact: CharacterContact;

  datingEventIds = new Set<number>();
  datingEventRewardIds = new Set<number>();
  claimedAffinityQuests = new Set<number>();
  datingCount = 0;
  towerCount = 0;

  constructor(
    private readonly parent: CharacterParentHost,
    public readonly data: CharacterDef,
    uid?: GameDocId,
    initContact = true
  ) {
    this.uid = uid ?? newUid().toString();
    this.playerUid = parent.uid;
    this.charId = data.Id;
    this.skin = data.DefaultSkinId;
    this.createTime = getCurrentServerTime();
    this.contact = new CharacterContact(this.makeContactHost(), initContact);
  }

  private makeContactHost(): ContactCharacterHost {
    return {
      charId: this.charId,
      createTime: this.createTime,
      chatsDef: this.data.chats,
      save: () => this.save(),
      addItem: (id, qty, change) => {
        this.parent.inventory.addItem(id, qty, change);
      },
      addNextPackage: (msgId, chatId) => {
        this.parent.addNextPackage(msgId, UI32Schema, create(UI32Schema, { Value: chatId }));
      },
      trigger: (condition, progress) => {
        this.parent.trigger(condition, progress, 0, 0);
      },
    };
  }

  getElementType(): ElementType {
    return this.data.elementType ?? ElementType.NONE;
  }

  isMaster(): boolean {
    return this.data.Grade === 1;
  }

  hasTalentBit(index: number): boolean {
    return this.talents.isSet(index);
  }

  setAdvance(advance: number): void {
    this.advanceLevel = advance;
  }

  setAffinityLevel(level: number): void {
    this.affinityLevel = Math.max(level, 0);
    this.affinityExp = 0;
  }

  getMaxLevel(): number {
    return 10 + this.advanceLevel * 10;
  }

  getMaxExp(): number {
    if (this.level >= this.getMaxLevel()) return 0;
    return this.parent.gameData.characterUpgradeDataTable.get(this.level + 1)?.Exp ?? 0;
  }

  getMaxGainableExp(): number {
    const maxLevel = this.getMaxLevel();
    if (this.level >= maxLevel) return 0;
    let max = 0;
    for (let i = this.level + 1; i <= maxLevel; i++) {
      const def = this.parent.gameData.characterUpgradeDataTable.get(i);
      if (def) max += def.Exp;
    }
    return Math.max(max - this.exp, 0);
  }

  addExp(amount: number): void {
    let expRequired = this.getMaxExp();
    const oldLevel = this.level;
    this.exp += amount;

    while (this.exp >= expRequired && expRequired > 0) {
      this.level += 1;
      this.exp -= expRequired;
      expRequired = this.getMaxExp();
    }
    if (this.level >= this.getMaxLevel()) {
      this.exp = 0;
    }
    if (this.level > oldLevel) {
      this.parent.trigger(QuestCondition.CharacterUpTotal, this.level - oldLevel, 0, 0);
      this.parent.triggerCharacterAchievements(this);
    }
    this.save();
  }

  upgrade(params: ItemParamMap): PlayerChangeInfo | null {
    let exp = 0;
    for (const [itemId, qty] of params.entries()) {
      const def = this.parent.gameData.charItemExpDataTable.get(itemId);
      if (!def) return null;
      exp += def.ExpValue * qty;
    }
    exp = Math.min(this.getMaxGainableExp(), exp);
    const cost = params.clone();
    cost.add(GOLD_ITEM_ID, Math.ceil(exp * 0.15));

    if (!this.parent.inventory.hasItems(cost)) {
      return null;
    }
    const changes = this.parent.inventory.removeItems(cost);
    this.addExp(exp);
    return changes.setSuccess(true);
  }

  private getRaritySequence(advanceLvl: number): CharRaritySequenceDef | undefined {
    for (const seq of this.parent.gameData.charRaritySequenceDataTable) {
      if (seq.Grade === this.data.Grade && seq.AdvanceLvl === advanceLvl) {
        return seq;
      }
    }
    return undefined;
  }

  private getWorldClassMaxAdvance(): number {
    let maxAdv = this.advanceLevel;
    const worldClass = this.parent.level;
    while (true) {
      const seq = this.getRaritySequence(maxAdv + 1);
      if (!seq || worldClass < seq.WorldClassLimit) return maxAdv;
      maxAdv++;
    }
  }

  advance(): PlayerChangeInfo | null {
    const seq = this.getRaritySequence(this.advanceLevel + 1);
    if (!seq || this.parent.level < seq.WorldClassLimit) return null;

    const advanceId = this.data.AdvanceGroup * 100 + (this.advanceLevel + 1);
    const def = this.parent.gameData.characterAdvanceDataTable.get(advanceId);
    if (!def || !this.parent.inventory.hasItems(def.materials)) return null;

    const changes = this.parent.inventory.removeItems(def.materials);
    this.advanceLevel++;

    if (this.advanceLevel === this.data.AdvanceSkinUnlockLevel) {
      this.skin = this.data.AdvanceSkinId;
      this.parent.addNextPackage(
        NetMsgId.character_skin_gain_notify,
        SkinSchema,
        create(SkinSchema, { New: create(UI32Schema, { Value: this.skin }) })
      );
      this.parent.addNextPackage(
        NetMsgId.character_skin_change_notify,
        SkinChangeSchema,
        create(SkinChangeSchema, { CharId: this.charId, SkinId: this.skin })
      );
      this.parent.setUpdateCharHandbook(true);
    }

    this.save();
    this.parent.trigger(AchievementCondition.CharacterAdvanceTotal, 1, 0, 0);
    return changes.setSuccess(true);
  }

  advanceAuto(params: ItemParamMap): PlayerChangeInfo | null {
    const targetAdvance = this.getWorldClassMaxAdvance();
    if (targetAdvance <= this.advanceLevel) return null;

    const expItems: CharItemExpDef[] = [];
    for (const [itemId] of params.entries()) {
      const def = this.parent.gameData.charItemExpDataTable.get(itemId);
      if (!def) return null;
      expItems.push(def);
    }
    expItems.sort((a, b) => a.ExpValue - b.ExpValue);

    if (!this.parent.inventory.hasItems(params)) return null;

    const remaining = params.clone();
    const change = new PlayerChangeInfo();
    const startAdvance = this.advanceLevel;
    let expPool = 0;
    let expIndex = 0;

    while (this.advanceLevel < targetAdvance) {
      const needed = this.getMaxGainableExp();
      if (needed > 0) {
        const gold = Math.ceil(needed * 0.15);
        if (!this.parent.inventory.hasItem(GOLD_ITEM_ID, gold)) break;

        const used = new ItemParamMap();
        while (expPool < needed && expIndex < expItems.length) {
          const item = expItems[expIndex]!;
          if (remaining.get(item.ItemId) <= 0) {
            expIndex++;
            continue;
          }
          remaining.add(item.ItemId, -1);
          used.add(item.ItemId, 1);
          expPool += item.ExpValue;
        }
        if (expPool < needed) break;

        this.parent.inventory.removeItems(used, change);
        this.parent.inventory.removeItem(GOLD_ITEM_ID, gold, change);
        this.addExp(needed);
        expPool -= needed;
      }

      if (this.level < this.getMaxLevel()) break;
      const advChange = this.advance();
      if (!advChange) break;
      change.addChange(advChange);
    }

    if (this.advanceLevel === startAdvance && change.isEmpty()) return null;
    return change.setSuccess(true);
  }

  upgradeSkill(index: number): PlayerChangeInfo | null {
    if (index < 0 || index >= this.skills.length) return null;
    const currentLv = this.skills[index] ?? 1;
    const upgradeId = this.data.getSkillsUpgradeGroup(index) * 100 + currentLv;
    const def = this.parent.gameData.characterSkillUpgradeDataTable.get(upgradeId);
    if (!def || !this.parent.inventory.hasItems(def.materials)) return null;

    const changes = this.parent.inventory.removeItems(def.materials);
    this.skills[index] = currentLv + 1;
    this.save();
    return changes.setSuccess(true);
  }

  unlockTalent(talentGroup: TalentGroupDef): PlayerChangeInfo | null {
    const gradeDef = this.parent.gameData.charGradeDataTable.get(this.data.Grade);
    const costPerNode = gradeDef && gradeDef.FragmentsQty > 0 ? gradeDef.FragmentsQty : 6;
    const talentItemId = this.data.FragmentsId;
    const talentItemCount = this.parent.inventory.getItemCount(talentItemId);
    const unlockCount = Math.trunc(talentItemCount / costPerNode);
    if (unlockCount <= 0) return null;

    let amount = 0;
    const nodes: number[] = [];

    for (const talent of talentGroup.talents) {
      if (this.talents.isSet(talent.Index)) continue;
      this.talents.setBit(talent.Index);
      nodes.push(talent.Id);
      amount++;

      if (talent.Sort === 10 && talentGroup.mainTalent) {
        this.talents.setBit(talentGroup.mainTalent.Index);
        nodes.push(talentGroup.mainTalent.Id);
      }
      if (amount >= unlockCount) break;
    }

    if (nodes.length === 0) return null;
    const changes = this.parent.inventory.removeItem(talentItemId, amount * costPerNode);
    changes.setExtraData(nodes);
    this.save();
    return changes.setSuccess(true);
  }

  setSkin(skinId: number): boolean {
    if (this.skin === skinId) return false;
    if (!this.parent.inventory.hasSkin(skinId)) return false;
    this.skin = skinId;
    this.save();
    return true;
  }

  // Affinity

  getMaxAffinityExp(): number {
    return this.parent.gameData.affinityLevelDataTable.get(this.affinityLevel + 1)?.NeedExp ?? 0;
  }

  addAffinityExp(amount: number, change: PlayerChangeInfo): void {
    let expRequired = this.getMaxAffinityExp();
    this.affinityExp += amount;

    while (this.affinityExp >= expRequired && expRequired > 0) {
      this.affinityLevel += 1;
      this.affinityExp -= expRequired;
      expRequired = this.getMaxAffinityExp();

      if (this.affinityLevel === AFFINITY_HONOR_UNLOCK_LEVEL && this.data.honor) {
        change.add(HonorSchema, create(HonorSchema, { NewId: this.data.honor.Id }));
      }
    }
    if (expRequired <= 0) {
      this.affinityExp = 0;
    }
    this.save();
  }

  sendGift(items: ItemParamMap): PlayerChangeInfo | null {
    if (!this.parent.inventory.hasItems(items)) return null;
    const des = this.data.des;
    let exp = 0;
    let count = 0;

    for (const [giftId, qty] of items.entries()) {
      const gift = this.parent.gameData.affinityGiftDataTable.get(giftId);
      if (!gift) return null;
      let amount = gift.BaseAffinity * qty;
      if (des?.isPreferGift(gift)) {
        amount = amount * 1.5;
      } else if (des?.isHateGift(gift)) {
        amount = amount * 0.8;
      }
      exp += Math.trunc(amount);
      count += qty;
    }
    if (exp <= 0) return null;

    const change = this.parent.inventory.removeItems(items);
    this.addAffinityExp(exp, change);
    this.parent.trigger(QuestCondition.GiftGiveTotal, count, 0, 0);
    return change;
  }

  recvPlotReward(plotId: number): PlayerChangeInfo {
    const change = new PlayerChangeInfo();
    if (this.plots.has(plotId)) return change;
    const plot = this.parent.gameData.plotDataTable.get(plotId);
    if (!plot || plot.Char !== this.charId || plot.UnlockAffinityLevel > this.affinityLevel) {
      return change;
    }
    this.plots.add(plotId);
    this.save();
    this.parent.inventory.addItems(plot.rewards, change);
    return change;
  }

  recvArchiveReward(archive: CharacterArchiveDef): PlayerChangeInfo | null {
    if (this.archives.has(archive.Id)) return null;
    if (archive.UnlockAffinityLevel > this.affinityLevel) return null;
    if (archive.ArchReward === 0) return null;
    this.archives.add(archive.Id);
    this.save();
    return this.parent.inventory.addItem(archive.ArchReward, archive.ArchRewardQuantity);
  }

  // Dating events

  addDatingEvent(eventId: number): boolean {
    if (this.datingEventIds.has(eventId)) return false;
    this.datingEventIds.add(eventId);
    return true;
  }

  hasDatingEvent(eventId: number): boolean {
    return this.datingEventIds.has(eventId);
  }

  hasClaimedDatingEventReward(eventId: number): boolean {
    return this.datingEventRewardIds.has(eventId);
  }

  claimDatingEventReward(eventDef: DatingCharacterEventDef | undefined): PlayerChangeInfo | null {
    if (!eventDef || !eventDef.isLimitedLandmark() || eventDef.getCharId() !== this.charId) {
      return null;
    }
    if (!this.hasDatingEvent(eventDef.Id) || this.hasClaimedDatingEventReward(eventDef.Id)) {
      return null;
    }
    const reward = eventDef.Reward;
    if (!reward || reward.length < 2 || (reward[0] ?? 0) <= 0 || (reward[1] ?? 0) <= 0) {
      return null;
    }
    this.datingEventRewardIds.add(eventDef.Id);
    this.save();
    return this.parent.inventory.addItem(reward[0]!, reward[1]!);
  }

  // Affinity quests

  incrementDatingCount(): void {
    this.datingCount++;
    this.save();
  }

  incrementTowerCount(): void {
    this.towerCount++;
    this.save();
  }

  getAffinityQuestProgress(def: AffinityQuestDef): [number, number] {
    const params = def.params;
    let cur = 0;
    let max = 1;

    switch (def.CompleteCond) {
      case 9:
        max = params.length >= 2 ? params[1]! : 1;
        for (let i = 0; i < Math.min(4, this.skills.length); i++) {
          cur += Math.max(0, (this.skills[i] ?? 1) - 1);
        }
        break;
      case 13:
        max = params.length >= 2 ? params[1]! : 1;
        cur = this.advanceLevel;
        break;
      case 73:
        max = params.length >= 1 ? params[0]! : 1;
        cur = this.datingCount;
        break;
      case 78:
        max = params.length >= 2 ? params[1]! : 1;
        cur = this.towerCount;
        break;
      case 79:
        max = params.length >= 2 ? params[1]! : 1;
        cur = Number.MAX_SAFE_INTEGER;
        for (let i = 0; i < Math.min(4, this.skills.length); i++) {
          cur = Math.min(cur, this.skills[i] ?? 1);
        }
        if (cur === Number.MAX_SAFE_INTEGER) cur = 0;
        break;
      case 525:
        max = params.length >= 2 ? params[1]! : 1;
        cur = this.getTotalSeenPotentials();
        break;
      case 526: {
        max = params.length >= 2 ? params[1]! : 1;
        const minScore = params.length >= 3 ? params[2]! : 0;
        for (const build of this.parent.getBuilds()) {
          if (build.score < minScore) continue;
          if (build.charIds.includes(this.charId)) cur++;
        }
        break;
      }
      default:
        break;
    }

    max = Math.max(max, 1);
    cur = Math.min(Math.max(cur, 0), max);
    return [cur, max];
  }

  receiveAffinityQuestReward(questId: number): PlayerChangeInfo | null {
    const defs = this.data.affinityQuests;
    if (!defs || defs.length === 0) return null;

    let totalExp = 0;
    const claimed: number[] = [];
    for (const def of defs) {
      if (questId > 0 && def.Id !== questId) continue;
      if (this.claimedAffinityQuests.has(def.Id)) continue;
      const [cur, max] = this.getAffinityQuestProgress(def);
      if (cur < max) continue;
      totalExp += def.AffinityExp;
      claimed.push(def.Id);
    }
    if (claimed.length === 0) return null;

    for (const id of claimed) this.claimedAffinityQuests.add(id);
    const change = new PlayerChangeInfo();
    this.addAffinityExp(totalExp, change);
    return change.setSuccess(true);
  }

  // Gems

  hasGemPreset(index: number): boolean {
    return index >= 0 && index < this.gemPresets.length;
  }

  getGemPreset(presetIndex: number): CharacterGemPreset {
    while (presetIndex >= this.gemPresets.length) {
      this.gemPresets.push(new CharacterGemPreset());
    }
    return this.gemPresets[presetIndex]!;
  }

  getCurrentGemPreset(): CharacterGemPreset {
    return this.getGemPreset(this.gemPresetIndex);
  }

  setCurrentGemPreset(index: number): boolean {
    if (index < 0 || index >= CHARACTER_MAX_GEM_PRESETS) return false;
    this.gemPresetIndex = index;
    this.save();
    return true;
  }

  renameGemPreset(index: number, name: string): boolean {
    if (index < 0 || index >= CHARACTER_MAX_GEM_PRESETS || name.length > 32) return false;
    this.getGemPreset(index).name = name;
    this.save();
    return true;
  }

  hasGemSlot(slotId: number): boolean {
    const idx = slotId - 1;
    if (idx < 0 || idx >= this.gemSlots.length) return false;
    return this.gemSlots[idx] !== null && this.gemSlots[idx] !== undefined;
  }

  getGemSlot(slotId: number): CharacterGemSlot | null {
    const idx = slotId - 1;
    if (idx < 0 || idx >= this.gemSlots.length) return null;
    if (!this.gemSlots[idx]) {
      this.gemSlots[idx] = new CharacterGemSlot(slotId);
    }
    return this.gemSlots[idx]!;
  }

  getGemFromSlot(slotId: number, gemIndex: number): CharacterGem | undefined {
    if (!this.hasGemSlot(slotId)) return undefined;
    return this.getGemSlot(slotId)?.getGem(gemIndex);
  }

  equipGem(presetIndex: number, slotId: number, gemIndex: number): boolean {
    if (presetIndex < 0 || presetIndex >= CHARACTER_MAX_GEM_PRESETS) return false;
    const ok = this.getGemPreset(presetIndex).setGemIndex(slotId, gemIndex);
    if (ok) this.save();
    return ok;
  }

  lockGem(slotId: number, gemIndex: number, lock: boolean): boolean {
    const gem = this.getGemFromSlot(slotId, gemIndex);
    if (!gem) return false;
    gem.locked = lock;
    this.save();
    return true;
  }

  generateGem(slotId: number): PlayerChangeInfo {
    const slot = this.getGemSlot(slotId);
    if (!slot) throw new NebulaError(ErrorCode.SERVER_ERROR, "Emblem slot doesn't exist");
    if (slot.isFull()) throw new NebulaError(ErrorCode.SERVER_ERROR, 'Emblem slots are full');

    const gemData = this.data.getCharGemData(slotId, this.parent.gameData);
    const gemControl = this.parent.gameData.charGemSlotControlDataTable.get(slotId);
    if (!gemData || !gemControl) {
      throw new NebulaError(ErrorCode.SERVER_ERROR, "Emblem slot data doesn't exist");
    }
    if (this.level < gemControl.UnlockLevel) {
      throw new NebulaError(
        ErrorCode.SERVER_ERROR,
        `Trekker needs to be at least level ${gemControl.UnlockLevel}`
      );
    }
    if (!this.parent.inventory.hasItem(gemData.GenerateCostTid, gemControl.GeneratenCostQty)) {
      throw new NebulaError(ErrorCode.INSUFFICIENT_RESOURCES);
    }

    const attrs = gemControl.generateAttributes(this.getElementType(), this.parent.gameData);
    const gem = new CharacterGem(attrs.values);
    slot.gems.push(gem);
    this.save();

    const change = this.parent.inventory.removeItem(gemData.GenerateCostTid, gemControl.GeneratenCostQty);
    change.setExtraData(gem);
    return change;
  }

  refreshGem(slotId: number, gemIndex: number, lockedAttributes: readonly number[]): PlayerChangeInfo | null {
    const gem = this.getGemFromSlot(slotId, gemIndex);
    if (!gem) throw new NebulaError(ErrorCode.GEM_NOT_EXIST);

    const gemData = this.data.getCharGemData(slotId, this.parent.gameData);
    const gemControl = this.parent.gameData.charGemSlotControlDataTable.get(slotId);
    if (!gemData || !gemControl) {
      throw new NebulaError(ErrorCode.SERVER_ERROR, "Emblem slot data doesn't exist");
    }
    if (this.level < gemControl.UnlockLevel) {
      throw new NebulaError(
        ErrorCode.SERVER_ERROR,
        `Trekker needs to be at least level ${gemControl.UnlockLevel}`
      );
    }
    if (lockedAttributes.length > gemControl.LockableNum) {
      throw new NebulaError(
        ErrorCode.SERVER_ERROR,
        `You can only lock up to ${gemControl.LockableNum} attributes`
      );
    }

    const materials = new ItemParamMap();
    materials.add(gemData.RefreshCostTid, gemControl.RefreshCostQty);
    materials.add(gemControl.LockItemTid, gemControl.LockItemQty * lockedAttributes.length);
    if (!this.parent.inventory.hasItems(materials)) return null;

    const list = new CustomIntArray();
    const locked = new Set<number>(lockedAttributes);
    if (locked.size > 0) {
      for (let i = 0; i < gem.attributes.length; i++) {
        const attr = gem.attributes[i]!;
        if (locked.has(attr)) list.addAt(i, attr);
      }
    }

    const attrs = gemControl.generateAttributes(this.getElementType(), this.parent.gameData, list);
    gem.setNewAttributes(attrs.values, locked);
    this.save();

    const change = this.parent.inventory.removeItems(materials);
    change.setExtraData(gem);
    return change;
  }

  replaceGemAttributes(slotId: number, gemIndex: number): boolean {
    const gem = this.getGemFromSlot(slotId, gemIndex);
    if (!gem) return false;
    const ok = gem.replaceAttributes();
    if (ok) this.save();
    return ok;
  }

  overlockGem(slotId: number, gemIndex: number, attrIndex: number): PlayerChangeInfo | null {
    const gem = this.getGemFromSlot(slotId, gemIndex);
    if (!gem || attrIndex < 0 || attrIndex >= gem.attributes.length) return null;
    if (gem.getOverlockCount() >= CHARACTER_MAX_OVERLOCK_COUNT) return null;

    const gemData = this.data.getCharGemData(slotId, this.parent.gameData);
    const gemControl = this.parent.gameData.charGemSlotControlDataTable.get(slotId);
    if (!gemData || !gemControl) return null;

    const materials = new ItemParamMap();
    materials.add(gemData.OverlockCostTid, gemControl.OverlockCostQty);
    materials.add(GOLD_ITEM_ID, gemControl.OverlockDoraCostQty);
    if (!this.parent.inventory.hasItems(materials)) return null;

    const attrId = gem.attributes[attrIndex]!;
    const attrDef = this.parent.gameData.charGemAttrValueDataTable.get(attrId);
    if (!attrDef || (gem.overlock[attrIndex] ?? 0) >= attrDef.OverlockCount) return null;

    gem.overlock[attrIndex] = (gem.overlock[attrIndex] ?? 0) + 1;
    const change = this.parent.inventory.removeItems(materials);
    this.save();
    return change;
  }

  revertOverlockGem(slotId: number, gemIndex: number, attrIndex: number): PlayerChangeInfo | null {
    const gem = this.getGemFromSlot(slotId, gemIndex);
    if (!gem || attrIndex < 0 || attrIndex >= gem.attributes.length) return null;
    if ((gem.overlock[attrIndex] ?? 0) <= 0) return null;

    gem.overlock[attrIndex] = (gem.overlock[attrIndex] ?? 0) - 1;
    this.save();
    return new PlayerChangeInfo();
  }

  // Potential book

  getSeenPotentialLevel(potentialId: number): number {
    return this.seenPotentials.get(potentialId) ?? 0;
  }

  hasSeenPotential(potentialId: number): boolean {
    return this.seenPotentials.has(potentialId);
  }

  setSeenPotential(potentialId: number, newLevel: number): boolean {
    const charId = Math.trunc(potentialId / 100) % 1000;
    if (charId !== this.charId) return false;
    if (newLevel <= this.getSeenPotentialLevel(potentialId)) return false;
    this.seenPotentials.set(potentialId, newLevel);
    return true;
  }

  getTotalSeenPotentials(): number {
    return this.seenPotentials.size;
  }

  collectPotentialBookRewards(receivedIds: number[]): ItemParamMap {
    const rewards = new ItemParamMap();
    const potentials = this.getTotalSeenPotentials();
    for (const reward of this.data.potentialBookRewards.values()) {
      const r = reward as StarTowerBookPotentialRewardDef;
      if (this.receivedPotentialRewards.has(r.Id)) continue;
      if (potentials < r.getRequiredPotentials()) continue;
      this.receivedPotentialRewards.add(r.Id);
      if (r.ItemId > 0 && r.ItemQty > 0) {
        rewards.add(r.ItemId, r.ItemQty);
      }
      receivedIds.push(r.Id);
    }
    return rewards;
  }

  claimPotentialBookRewards(): PlayerChangeInfo | null {
    const received: number[] = [];
    const rewards = this.collectPotentialBookRewards(received);
    if (rewards.size === 0) return null;
    const change = this.parent.inventory.addItems(rewards);
    change.setExtraData(received);
    this.save();
    return change;
  }

  hasPendingPotentialBookRewards(): boolean {
    const potentials = this.getTotalSeenPotentials();
    for (const reward of this.data.potentialBookRewards.values()) {
      const r = reward as StarTowerBookPotentialRewardDef;
      if (!this.receivedPotentialRewards.has(r.Id) && potentials >= r.getRequiredPotentials()) {
        return true;
      }
    }
    return false;
  }

  // Persistence

  toDocument(): GameDoc {
    const seenObj: GameDoc = {};
    for (const [k, v] of this.seenPotentials.entries()) seenObj[String(k)] = v;
    return {
      _id: this.uid,
      playerUid: this.playerUid,
      charId: this.charId,
      advance: this.advanceLevel,
      level: this.level,
      exp: this.exp,
      favorite: this.favorite,
      affinityLevel: this.affinityLevel,
      affinityExp: this.affinityExp,
      skin: this.skin,
      skills: [...this.skills],
      talents: this.talents,
      createTime: this.createTime,
      archives: this.archives,
      plots: this.plots,
      seenPotentials: seenObj,
      receivedPotentialRewards: this.receivedPotentialRewards,
      gemPresetIndex: this.gemPresetIndex,
      gemPresets: this.gemPresets.map((p) => p.toDocument()),
      gemSlots: this.gemSlots.map((s) => (s ? s.toDocument() : null)),
      contact: this.contact.toDocument(),
      datingEventIds: this.datingEventIds,
      datingEventRewardIds: this.datingEventRewardIds,
      claimedAffinityQuests: this.claimedAffinityQuests,
      datingCount: this.datingCount,
      towerCount: this.towerCount,
    };
  }

  static fromDocument(doc: GameDoc, parent: CharacterParentHost, data: CharacterDef): GameCharacter {
    const idRaw = doc._id;
    const uid: GameDocId =
      typeof idRaw === 'string' || typeof idRaw === 'number' || isOpaqueBsonId(idRaw)
        ? idRaw
        : newUid().toString();
    const ch = new GameCharacter(parent, data, uid, false);
    ch.advanceLevel = typeof doc.advance === 'number' ? doc.advance : 0;
    ch.level = typeof doc.level === 'number' ? doc.level : 1;
    ch.exp = typeof doc.exp === 'number' ? doc.exp : 0;
    ch.favorite = doc.favorite === true;
    ch.affinityLevel = typeof doc.affinityLevel === 'number' ? doc.affinityLevel : 0;
    ch.affinityExp = typeof doc.affinityExp === 'number' ? doc.affinityExp : 0;
    ch.skin = typeof doc.skin === 'number' ? doc.skin : data.DefaultSkinId;
    if (Array.isArray(doc.skills)) {
      ch.skills = doc.skills.filter((v): v is number => typeof v === 'number');
    }
    ch.talents = toBitset(doc.talents);
    ch.createTime = typeof doc.createTime === 'number' ? doc.createTime : getCurrentServerTime();
    ch.archives = toIntSet(doc.archives);
    ch.plots = toIntSet(doc.plots);
    if (doc.seenPotentials && typeof doc.seenPotentials === 'object' && !Array.isArray(doc.seenPotentials)) {
      for (const [k, v] of Object.entries(doc.seenPotentials as GameDoc)) {
        if (typeof v === 'number') ch.seenPotentials.set(Number(k), v);
      }
    }
    ch.receivedPotentialRewards = toIntSet(doc.receivedPotentialRewards);
    ch.gemPresetIndex = typeof doc.gemPresetIndex === 'number' ? doc.gemPresetIndex : 0;
    if (Array.isArray(doc.gemPresets)) {
      ch.gemPresets = doc.gemPresets
        .filter((p): p is GameDoc => typeof p === 'object' && p !== null && !Array.isArray(p))
        .map((p) => CharacterGemPreset.fromDocument(p));
    }
    if (Array.isArray(doc.gemSlots)) {
      ch.gemSlots = doc.gemSlots.map((s) =>
        typeof s === 'object' && s !== null && !Array.isArray(s)
          ? CharacterGemSlot.fromDocument(s as GameDoc)
          : null
      );
      while (ch.gemSlots.length < CHARACTER_MAX_GEM_SLOTS) ch.gemSlots.push(null);
    }
    if (doc.contact && typeof doc.contact === 'object' && !Array.isArray(doc.contact)) {
      ch.contact = CharacterContact.fromDocument(doc.contact as GameDoc, ch.makeContactHost());
    } else {
      ch.contact = new CharacterContact(ch.makeContactHost(), true);
      ch.save();
    }
    ch.datingEventIds = toIntSet(doc.datingEventIds);
    ch.datingEventRewardIds = toIntSet(doc.datingEventRewardIds);
    ch.claimedAffinityQuests = toIntSet(doc.claimedAffinityQuests);
    ch.datingCount = typeof doc.datingCount === 'number' ? doc.datingCount : 0;
    ch.towerCount = typeof doc.towerCount === 'number' ? doc.towerCount : 0;
    return ch;
  }

  save(): void {
    this.parent.queueWrite(() => this.parent.replaceOne('characters', this.uid, this.toDocument()));
  }

  // Proto

  toProto(): Char {
    const gemPresets = [];
    for (let i = 0; i < CHARACTER_MAX_GEM_PRESETS; i++) {
      gemPresets.push(
        this.hasGemPreset(i)
          ? this.gemPresets[i]!.toProto()
          : create(CharGemPresetSchema, { SlotGem: [-1, -1, -1] })
      );
    }

    const gemSlots = [];
    for (let i = 1; i <= CHARACTER_MAX_GEM_SLOTS; i++) {
      gemSlots.push(
        this.hasGemSlot(i) ? this.getGemSlot(i)!.toProto() : create(CharGemSlotSchema, { Id: i })
      );
    }

    const affinityList = (this.data.affinityQuests ?? []).map((def) => {
      const [cur, max] = this.getAffinityQuestProgress(def);
      const status = this.claimedAffinityQuests.has(def.Id) ? 2 : cur >= max ? 1 : 0;
      return create(QuestSchema, {
        Id: def.Id,
        Status: status,
        Progress: [create(QuestProgressSchema, { Cur: cur, Max: max })],
      });
    });

    return create(CharSchema, {
      Tid: this.charId,
      Level: this.level,
      Exp: this.exp,
      Skin: this.skin,
      Advance: this.advanceLevel,
      IsFavorite: this.favorite,
      AffinityLevel: this.affinityLevel,
      AffinityExp: this.affinityExp,
      TalentNodes: this.talents.toByteArray(),
      SkillLvs: [...this.skills],
      CreateTime: BigInt(this.createTime),
      CharGemPresets: {
        InUsePresetIndex: this.gemPresetIndex,
        CharGemPresets: gemPresets,
      },
      CharGemSlots: gemSlots,
      AffinityQuests: create(QuestsSchema, { List: affinityList }),
      DatingEventIds: [...this.datingEventIds],
      DatingEventRewardIds: [...this.datingEventRewardIds],
      Plots: [...this.plots],
      ArchiveRewardIds: [...this.archives],
    });
  }

  getAffinityProto(): AffinityInfo {
    return create(AffinityInfoSchema, {
      CharId: this.charId,
      AffinityLevel: this.affinityLevel,
      AffinityExp: this.affinityExp,
    });
  }
}
