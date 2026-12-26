import { create, type DescMessage, type MessageShape } from '@bufbuild/protobuf';
import {
  DropPkgDef,
  ItemSubType,
  ItemType,
  QuestCondition,
  type CharacterDef,
  type DiscDef,
  type GameData,
  type GameDoc,
  type MallGemDef,
  type MallMonthlyCardDef,
  type MallPackageDef,
  type MallShopDef,
  type ResidentGoodsDef,
} from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import { SkinSchema } from '@nebula/proto/gen/Notify_pb';
import {
  AvatarFrameSchema,
  CharSchema,
  DiscSchema,
  DormItemSchema,
  HeadIconSchema,
  HonorSchema,
  ItemSchema,
  ResSchema,
  TitleSchema,
  UI32Schema,
  type Char,
  type Disc,
} from '@nebula/proto/gen/Public_pb';
import {
  AFFINITY_HONOR_UNLOCK_LEVEL,
  DEFAULT_HONOR_ID,
  FREE_STELLANITE_LUMINA_ITEM_ID,
  ItemParamMap,
  PAID_STELLANITE_LUMINA_ITEM_ID,
  REFRESH_TYPE_MONTHLY,
  REFRESH_TYPE_WEEKLY,
  STELLANITE_DUST_ITEM_ID,
  String2IntMap,
  VITA_ENERGY_ITEM_ID,
  VITA_ENERGY_MAX,
  escapeKey,
  javaStringHashCode,
  safeAdd,
  safeSubtract,
  unescapeKey,
} from '@nebula/shared';
import { PlayerChangeInfo } from '../player/player-change-info';
import { AchievementCondition } from '../player/player-manager';

export interface InventoryCharacterRef {
  readonly charId: number;
  readonly advance: number;
  readonly affinityLevel?: number;
  readonly data: CharacterDef;
  hasTalentBit(index: number): boolean;
  toProto?(): Char;
}

export interface InventoryDiscRef {
  readonly discId: number;
  toProto?(): Disc;
}

export interface InventoryHost {
  readonly uid: number;
  readonly gameData: GameData;
  readonly titlePrefix: number;
  readonly titleSuffix: number;
  queueWrite(fn: () => Promise<void>): void;
  replaceOne(collection: string, id: number, doc: GameDoc): Promise<void>;
  updateFields(collection: string, id: number, fields: GameDoc): Promise<void>;
  unsetField(collection: string, id: number, field: string): Promise<void>;
  addToSet(collection: string, id: number, field: string, value: unknown): Promise<void>;
  addNextPackage<Desc extends DescMessage>(msgId: number, schema: Desc, message: MessageShape<Desc>): void;
  trigger(condition: number, progress: number, param1?: number, param2?: number): void;
  addEnergy(amount: number, change: PlayerChangeInfo): PlayerChangeInfo;
  addExp(amount: number, change: PlayerChangeInfo): PlayerChangeInfo;
  getEnergyBuyCount(): number;
  setEnergyBuyCount(count: number): void;
  getCharacters(): Iterable<InventoryCharacterRef>;
  hasCharacter(id: number): boolean;
  getCharacterById(id: number): InventoryCharacterRef | undefined;
  addCharacter(def: CharacterDef): InventoryCharacterRef | null;
  hasDisc(id: number): boolean;
  addDisc(def: DiscDef): InventoryDiscRef | null;
  setUpdateCharHandbook(value: boolean): void;
  // Optional Tier 2/3 hooks
  unlockDormRoom?(id: number, change: PlayerChangeInfo): void;
  getDormFurnitureCount?(id: number): number;
  addDormFurniture?(id: number, amount: number): void;
  addTraceRequests?(amount: number, dailyDelta: number, change: PlayerChangeInfo, grant: boolean): void;
  addHuntPermits?(amount: number, dailyDelta: number, change: PlayerChangeInfo, grant: boolean): void;
  getTraceRequests?(): number;
  getHuntPermits?(): number;
  canPurchaseMallShop?(def: MallShopDef, buyCount: number): boolean;
  canPurchaseMallPackage?(def: MallPackageDef): boolean;
  buildMallGemProducts?(def: MallGemDef): ItemParamMap;
  getResidentGoodsStock?(def: ResidentGoodsDef): number;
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

function toItemParamMap(raw: unknown): ItemParamMap {
  const map = new ItemParamMap();
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as GameDoc)) {
      const id = Number(k);
      if (Number.isInteger(id) && typeof v === 'number') {
        map.set(id, v);
      }
    }
  }
  return map;
}

function toString2IntMap(raw: unknown): String2IntMap {
  const map = new String2IntMap();
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as GameDoc)) {
      if (typeof v === 'number') {
        map.set(k, v);
      }
    }
  }
  return map;
}

/** Ported from emu.nebula.game.inventory.Inventory. */
export class Inventory {
  readonly uid: number;
  items = new ItemParamMap();
  resources = new ItemParamMap();

  extraSkins = new Set<number>();
  headIcons = new Set<number>();
  avatarFrames = new Set<number>();
  titles = new Set<number>();
  honorList = new Set<number>();
  honorLevels = new ItemParamMap();

  shopBuyCount = new ItemParamMap();
  mallBuyCount = new String2IntMap();
  mallPackageBuyCount = new String2IntMap();
  gemMaidenClaimed = new String2IntMap();
  monthlyCardBuyCount = new String2IntMap();

  constructor(private readonly host: InventoryHost) {
    this.uid = host.uid;
  }

  static createNew(host: InventoryHost): Inventory {
    const inv = new Inventory(host);
    inv.headIcons.add(101);
    inv.headIcons.add(102);
    inv.titles.add(host.titlePrefix);
    inv.titles.add(host.titleSuffix);
    inv.save();
    return inv;
  }

  loadFromDocument(doc: GameDoc | null): void {
    if (!doc) {
      this.headIcons.add(101);
      this.headIcons.add(102);
      this.titles.add(this.host.titlePrefix);
      this.titles.add(this.host.titleSuffix);
      this.save();
      return;
    }

    this.items = toItemParamMap(doc.items);
    this.resources = toItemParamMap(doc.resources);
    this.extraSkins = toIntSet(doc.extraSkins);
    this.headIcons = toIntSet(doc.headIcons);
    this.avatarFrames = toIntSet(doc.avatarFrames);
    this.titles = toIntSet(doc.titles);
    this.honorList = toIntSet(doc.honorList);
    this.honorLevels = toItemParamMap(doc.honorLevels);
    this.shopBuyCount = toItemParamMap(doc.shopBuyCount);
    this.mallBuyCount = toString2IntMap(doc.mallBuyCount);
    this.mallPackageBuyCount = toString2IntMap(doc.mallPackageBuyCount);
    this.gemMaidenClaimed = toString2IntMap(doc.gemMaidenClaimed);
    this.monthlyCardBuyCount = toString2IntMap(doc.monthlyCardBuyCount);

    let changed = false;
    if (doc.mallPackageBuyCount === undefined) changed = true;
    if (doc.gemMaidenClaimed === undefined) changed = true;
    if (doc.monthlyCardBuyCount === undefined) changed = true;
    if (doc.avatarFrames === undefined) changed = true;

    changed = this.pruneInvalidItemParams(this.items, 'items', false) || changed;
    changed = this.pruneInvalidItemParams(this.resources, 'resources', true) || changed;

    if (changed) {
      this.save();
    }
  }

  private pruneInvalidItemParams(map: ItemParamMap, field: string, resourceBag: boolean): boolean {
    let changed = false;
    for (const [id, count] of [...map.entries()]) {
      const data = this.host.gameData.itemDataTable.get(id);
      const invalid =
        id <= 0 ||
        count <= 0 ||
        !data ||
        (resourceBag ? data.itemType !== ItemType.Res : data.itemType !== ItemType.Item);
      if (!invalid) continue;
      map.delete(id);
      changed = true;
      this.host.queueWrite(() => this.host.unsetField('inventory', this.uid, `${field}.${id}`));
    }
    return changed;
  }

  // Skins / Heads / Frames / Titles / Honors

  getAllSkinIds(): Set<number> {
    const skins = new Set<number>();
    for (const character of this.host.getCharacters()) {
      skins.add(character.data.DefaultSkinId);
      if (character.advance >= character.data.AdvanceSkinUnlockLevel) {
        skins.add(character.data.AdvanceSkinId);
      }
    }
    for (const id of this.extraSkins) skins.add(id);
    return skins;
  }

  hasSkin(id: number): boolean {
    const skinData = this.host.gameData.characterSkinDataTable.get(id);
    if (!skinData) return false;
    const character = this.host.getCharacterById(skinData.CharId);
    if (!character) return false;

    switch (skinData.Type) {
      case 1:
        return true;
      case 2:
        return character.advance >= character.data.AdvanceSkinUnlockLevel;
      default:
        return this.extraSkins.has(id);
    }
  }

  addSkin(id: number): boolean {
    if (this.extraSkins.has(id)) return false;
    this.extraSkins.add(id);
    this.host.queueWrite(() => this.host.addToSet('inventory', this.uid, 'extraSkins', id));
    this.host.addNextPackage(
      NetMsgId.character_skin_gain_notify,
      SkinSchema,
      create(SkinSchema, { New: create(UI32Schema, { Value: id }) })
    );
    this.host.setUpdateCharHandbook(true);
    return true;
  }

  getAllHeadIcons(): Set<number> {
    const icons = new Set<number>();
    for (const character of this.host.getCharacters()) {
      icons.add(character.data.DefaultSkinId);
      if (character.advance >= character.data.AdvanceSkinUnlockLevel) {
        icons.add(character.data.AdvanceSkinId);
      }
    }
    for (const id of this.headIcons) icons.add(id);
    return icons;
  }

  hasHeadIcon(id: number): boolean {
    const data = this.host.gameData.playerHeadDataTable.get(id);
    if (!data) return false;
    return data.HeadType === 3 ? this.hasSkin(id) : this.headIcons.has(id);
  }

  addHeadIcon(id: number): boolean {
    if (this.headIcons.has(id)) return false;
    this.headIcons.add(id);
    this.host.queueWrite(() => this.host.addToSet('inventory', this.uid, 'headIcons', id));
    return true;
  }

  getAllAvatarFrames(): Set<number> {
    return this.avatarFrames;
  }

  hasAvatarFrame(id: number): boolean {
    if (!this.host.gameData.playerHeadFrameDataTable.get(id)) return false;
    return this.avatarFrames.has(id);
  }

  addAvatarFrame(id: number): boolean {
    if (this.avatarFrames.has(id)) return false;
    const data = this.host.gameData.playerHeadFrameDataTable.get(id);
    if (!data || data.IsLockShow) return false;
    this.avatarFrames.add(id);
    this.host.queueWrite(() => this.host.addToSet('inventory', this.uid, 'avatarFrames', id));
    return true;
  }

  addTitle(id: number): boolean {
    if (this.titles.has(id)) return false;
    this.titles.add(id);
    this.host.queueWrite(() => this.host.addToSet('inventory', this.uid, 'titles', id));
    return true;
  }

  getAllHonorTitles(): Set<number> {
    const list = new Set<number>();
    for (const character of this.host.getCharacters()) {
      if ((character.affinityLevel ?? 0) < AFFINITY_HONOR_UNLOCK_LEVEL) continue;
      const honor = character.data.honor;
      if (honor) list.add(honor.Id);
    }
    for (const id of this.honorList) list.add(id);
    return list;
  }

  addHonor(id: number): boolean {
    if (this.honorList.has(id)) return false;
    const honor = this.host.gameData.honorDataTable.get(id);
    if (!honor || honor.isCharacterHonor()) return false;
    this.honorList.add(id);
    this.host.queueWrite(() => this.host.addToSet('inventory', this.uid, 'honorList', id));
    return true;
  }

  addLevelHonor(id: number, level: number): boolean {
    if (level <= this.honorLevels.get(id)) return false;
    if (!this.host.gameData.honorLevelDataTable.get(id * 100 + level)) return false;
    this.honorLevels.set(id, level);
    this.host.queueWrite(() =>
      this.host.updateFields('inventory', this.uid, { [`honorLevels.${id}`]: level })
    );
    return true;
  }

  hasHonor(id: number): boolean {
    if (id === DEFAULT_HONOR_ID || this.honorList.has(id) || this.honorLevels.has(id)) {
      return true;
    }
    const honor = this.host.gameData.honorDataTable.get(id);
    if (!honor) return false;
    if (honor.isCharacterHonor()) {
      const character = this.host.getCharacterById(honor.getCharacterId());
      return !!character && (character.affinityLevel ?? 0) >= AFFINITY_HONOR_UNLOCK_LEVEL;
    }
    return false;
  }

  // Counts

  getResourceCount(id: number): number {
    return this.resources.get(id);
  }

  getItemCount(id: number): number {
    return this.items.get(id);
  }

  // Mutations

  addItem(id: number, count: number, change: PlayerChangeInfo = new PlayerChangeInfo()): PlayerChangeInfo {
    if (id <= 0 || count === 0) {
      return change;
    }
    const data = this.host.gameData.itemDataTable.get(id);
    if (!data) {
      return change;
    }

    switch (data.itemType) {
      case ItemType.Res: {
        const oldAmount = this.resources.get(id);
        let newAmount: number;
        if (count > 0) {
          newAmount = safeAdd(oldAmount, count);
          if (id === VITA_ENERGY_ITEM_ID) {
            newAmount = Math.min(newAmount, VITA_ENERGY_MAX);
          }
          if (newAmount !== oldAmount) {
            this.resources.set(id, newAmount);
          }
        } else {
          newAmount = safeSubtract(oldAmount, Math.abs(count));
          if (newAmount > 0) {
            this.resources.set(id, newAmount);
          } else {
            this.resources.delete(id);
          }
        }
        const diff = newAmount - oldAmount;
        this.host.queueWrite(() =>
          newAmount > 0
            ? this.host.updateFields('inventory', this.uid, { [`resources.${id}`]: newAmount })
            : this.host.unsetField('inventory', this.uid, `resources.${id}`)
        );
        if (diff !== 0) {
          change.add(ResSchema, create(ResSchema, { Tid: id, Qty: diff }));
        }
        break;
      }
      case ItemType.Item: {
        if (data.itemSubType === ItemSubType.RandomPackage && data.useParams) {
          if (count <= 0) break;
          for (const [pkgId, pkgQty] of data.useParams.entries()) {
            const total = pkgQty * count;
            for (let i = 0; i < total; i++) {
              const dropId = DropPkgDef.getRandomDrop(pkgId, this.host.gameData);
              this.addItem(dropId, 1, change);
            }
          }
          break;
        }

        const oldAmount = this.items.get(id);
        let newAmount: number;
        if (count > 0) {
          newAmount = safeAdd(oldAmount, count);
          this.items.set(id, newAmount);
        } else {
          newAmount = safeSubtract(oldAmount, Math.abs(count));
          if (newAmount > 0) {
            this.items.set(id, newAmount);
          } else {
            this.items.delete(id);
          }
        }
        const diff = newAmount - oldAmount;
        this.host.queueWrite(() =>
          newAmount > 0
            ? this.host.updateFields('inventory', this.uid, { [`items.${id}`]: newAmount })
            : this.host.unsetField('inventory', this.uid, `items.${id}`)
        );
        if (diff !== 0) {
          change.add(ItemSchema, create(ItemSchema, { Tid: id, Qty: diff }));
        }
        break;
      }
      case ItemType.DormFurniture: {
        if (count <= 0) break;
        if (data.useParams && data.useParams.size > 0) {
          for (const [subId, subQty] of data.useParams.entries()) {
            this.addItem(subId, subQty * count, change);
          }
          break;
        }
        if (data.itemSubType === ItemSubType.DormRoom) {
          this.host.unlockDormRoom?.(id, change);
        } else if (data.itemSubType === ItemSubType.DormFurniture && this.host.addDormFurniture) {
          const isFirst = (this.host.getDormFurnitureCount?.(id) ?? 0) <= 0;
          this.host.addDormFurniture(id, count);
          change.add(DormItemSchema, create(DormItemSchema, { Tid: id, Qty: count, IsFirst: isFirst }));
        }
        break;
      }
      case ItemType.Disc: {
        if (count <= 0) break;
        const discData = this.host.gameData.discDataTable.get(id);
        if (!discData) break;
        if (this.host.hasDisc(id)) {
          this.addItem(discData.TransformItemId, count, change);
          break;
        }
        const disc = this.host.addDisc(discData);
        if (disc?.toProto) {
          change.add(DiscSchema, disc.toProto());
        }
        break;
      }
      case ItemType.Char: {
        if (count <= 0) break;
        const charData = this.host.gameData.characterDataTable.get(id);
        if (!charData) break;
        if (this.host.hasCharacter(id)) {
          this.addItem(charData.FragmentsId, charData.TransformQty, change);
          break;
        }
        const ch = this.host.addCharacter(charData);
        if (ch?.toProto) {
          change.add(CharSchema, ch.toProto());
        }
        break;
      }
      case ItemType.Energy: {
        this.host.addEnergy(count, change);
        break;
      }
      case ItemType.WorldRankExp: {
        this.host.addExp(count, change);
        break;
      }
      case ItemType.CharacterSkin: {
        if (count <= 0) break;
        const skinData = this.host.gameData.characterSkinDataTable.get(id);
        if (skinData && skinData.Type >= 3) {
          this.addSkin(id);
        }
        break;
      }
      case ItemType.Title: {
        if (count <= 0 || !data.titleData) break;
        const titleId = data.titleData.Id;
        if (this.addTitle(titleId)) {
          change.add(TitleSchema, create(TitleSchema, { TitleId: titleId }));
        }
        break;
      }
      case ItemType.Honor: {
        if (count <= 0) break;
        if (this.addHonor(id)) {
          change.add(HonorSchema, create(HonorSchema, { NewId: id }));
        }
        break;
      }
      case ItemType.LevelHonor: {
        if (this.addLevelHonor(id, count)) {
          change.add(HonorSchema, create(HonorSchema, { NewId: id, Level: count }));
        }
        break;
      }
      case ItemType.HeadItem: {
        if (count <= 0 || !this.host.gameData.playerHeadDataTable.get(id)) break;
        if (this.addHeadIcon(id)) {
          change.add(HeadIconSchema, create(HeadIconSchema, { Tid: id }));
        }
        break;
      }
      case ItemType.AvatarFrame: {
        if (count <= 0 || !this.host.gameData.playerHeadFrameDataTable.get(id)) break;
        if (this.addAvatarFrame(id)) {
          change.add(AvatarFrameSchema, create(AvatarFrameSchema, { Tid: id }));
        }
        break;
      }
      case ItemType.TraceRequest: {
        this.host.addTraceRequests?.(count, 0, change, true);
        break;
      }
      case ItemType.HuntPermit: {
        this.host.addHuntPermits?.(count, 0, change, true);
        break;
      }
      default:
        break;
    }

    if (count > 0) {
      this.host.trigger(QuestCondition.ItemsAdd, count, id, 0);
    } else if (count < 0) {
      this.host.trigger(QuestCondition.ItemsDeplete, Math.abs(count), id, 0);
    }
    return change;
  }

  addItems(
    params: ItemParamMap | null | undefined,
    change: PlayerChangeInfo = new PlayerChangeInfo()
  ): PlayerChangeInfo {
    if (!params || params.size === 0) return change;
    for (const [id, qty] of params.entries()) {
      this.addItem(id, qty, change);
    }
    return change;
  }

  removeItem(id: number, count: number, change: PlayerChangeInfo = new PlayerChangeInfo()): PlayerChangeInfo {
    const delta = count > 0 ? -count : count;
    return this.addItem(id, delta, change);
  }

  removeItems(
    params: ItemParamMap | null | undefined,
    change: PlayerChangeInfo = new PlayerChangeInfo()
  ): PlayerChangeInfo {
    if (!params || params.size === 0) return change;
    for (const [id, qty] of params.entries()) {
      this.removeItem(id, qty, change);
    }
    return change;
  }

  hasItem(id: number, count: number): boolean {
    if (count === 0) return true;
    if (count < 0) return false;
    const data = this.host.gameData.itemDataTable.get(id);
    if (!data) return false;

    switch (data.itemType) {
      case ItemType.Res:
        return this.getResourceCount(id) >= count;
      case ItemType.Item:
        return this.getItemCount(id) >= count;
      case ItemType.Disc:
        return this.host.hasDisc(id);
      case ItemType.Char:
        return this.host.hasCharacter(id);
      case ItemType.CharacterSkin:
        return this.hasSkin(id);
      case ItemType.Title:
        return this.titles.has(id);
      case ItemType.TraceRequest:
        return (this.host.getTraceRequests?.() ?? 0) >= count;
      case ItemType.HuntPermit:
        return (this.host.getHuntPermits?.() ?? 0) >= count;
      default:
        return false;
    }
  }

  hasItems(params: ItemParamMap): boolean {
    for (const [id, qty] of params.entries()) {
      if (!this.hasItem(id, qty)) return false;
    }
    return true;
  }

  // Utilities

  produce(id: number, num: number, change: PlayerChangeInfo = new PlayerChangeInfo()): PlayerChangeInfo {
    const data = this.host.gameData.productionDataTable.get(id);
    if (!data) return change;
    const materials = data.materials.multiply(num);
    if (!this.hasItems(materials)) return change;

    this.removeItems(materials, change);
    this.addItem(data.ProductionId, data.ProductionPerBatch * num, change);
    this.host.trigger(AchievementCondition.ItemsProductTotal, num, 0, 0);
    return change.setSuccess(true);
  }

  buyEnergy(count: number): PlayerChangeInfo | null {
    if (count <= 0) return null;
    const bought = this.host.getEnergyBuyCount();
    const costs = new ItemParamMap();
    let totalEnergy = 0;

    for (let i = 1; i <= count; i++) {
      const def = this.host.gameData.energyBuyDataTable.get(bought + i);
      if (!def) return null;
      costs.add(def.CurrencyItemId, def.CurrencyItemQty);
      totalEnergy += def.EnergyValue;
    }

    if (!this.hasItems(costs)) return null;

    const change = new PlayerChangeInfo();
    this.removeItems(costs, change);
    this.host.addEnergy(totalEnergy, change);
    this.host.setEnergyBuyCount(bought + count);
    return change;
  }

  convertOverFragments(): PlayerChangeInfo | null {
    const maxNormalNodes = new Map<number, number>();
    const normalTalentIndices = new Map<number, number[]>();

    for (const group of this.host.gameData.talentGroupDataTable) {
      maxNormalNodes.set(group.CharId, (maxNormalNodes.get(group.CharId) ?? 0) + group.NodeLimit);
      let list = normalTalentIndices.get(group.CharId);
      if (!list) {
        list = [];
        normalTalentIndices.set(group.CharId, list);
      }
      for (const talent of group.talents) {
        list.push(talent.Index);
      }
    }

    const toConsume = new ItemParamMap();
    const toGrant = new ItemParamMap();

    for (const charDef of this.host.gameData.characterDataTable) {
      const fragId = charDef.FragmentsId;
      const has = this.getItemCount(fragId);
      if (has <= 0) continue;

      const gradeDef = this.host.gameData.charGradeDataTable.get(charDef.Grade);
      if (!gradeDef || gradeDef.SubstituteItemId <= 0 || gradeDef.SubstituteItemQty <= 0) {
        continue;
      }

      const ch = this.host.getCharacterById(charDef.Id);
      const compositeFragments = ch === undefined ? charDef.RecruitmentQty : 0;

      let unlockedNormalNodes = 0;
      if (ch !== undefined) {
        const indices = normalTalentIndices.get(charDef.Id);
        if (indices) {
          for (const idx of indices) {
            if (ch.hasTalentBit(idx)) unlockedNormalNodes++;
          }
        }
      }

      const remainingNodes = Math.max((maxNormalNodes.get(charDef.Id) ?? 0) - unlockedNormalNodes, 0);
      const overflow = has - remainingNodes * gradeDef.FragmentsQty - compositeFragments;
      if (overflow > 0) {
        toConsume.add(fragId, overflow);
        toGrant.add(gradeDef.SubstituteItemId, overflow * gradeDef.SubstituteItemQty);
      }
    }

    if (toConsume.size === 0) return null;

    const change = new PlayerChangeInfo();
    this.removeItems(toConsume, change);
    this.addItems(toGrant, change);
    return change;
  }

  buyItem(
    currencyId: number,
    currencyCount: number,
    buyItems: ItemParamMap,
    buyCount: number
  ): PlayerChangeInfo | null {
    if (buyCount <= 0) return null;
    const cost = buyCount * currencyCount;
    if (!this.hasItem(currencyId, cost)) return null;

    const change = new PlayerChangeInfo();
    this.removeItem(currencyId, cost, change);
    this.addItems(buyItems.multiply(buyCount), change);
    return change.setSuccess(true);
  }

  buyMallItem(data: MallShopDef, buyCount: number): PlayerChangeInfo | null {
    if (this.host.canPurchaseMallShop && !this.host.canPurchaseMallShop(data, buyCount)) {
      return null;
    }
    const change = this.buyItem(data.ExchangeItemId, data.ExchangeItemQty, data.products, buyCount);
    if (!change) return null;
    const count = this.getMallShopPurchaseCount(data.IdString);
    this.setMallCounterValue(this.mallBuyCount, data.IdString, count + buyCount);
    this.host.queueWrite(() =>
      this.host.updateFields('inventory', this.uid, { mallBuyCount: this.mallBuyCount })
    );
    return change;
  }

  buyShopItem(data: ResidentGoodsDef, buyCount: number): PlayerChangeInfo | null {
    if (this.host.getResidentGoodsStock && buyCount > this.host.getResidentGoodsStock(data)) {
      return null;
    }
    const change = this.buyItem(data.CurrencyItemId, data.Price, data.products, buyCount);
    if (!change) return null;
    const next = this.shopBuyCount.add(data.Id, buyCount);
    this.host.queueWrite(() =>
      this.host.updateFields('inventory', this.uid, { [`shopBuyCount.${data.Id}`]: next })
    );
    return change;
  }

  useItem(
    id: number,
    count: number,
    selectId: number,
    change: PlayerChangeInfo = new PlayerChangeInfo()
  ): PlayerChangeInfo {
    const qty = Math.max(count, 1);
    const data = this.host.gameData.itemDataTable.get(id);
    if (!data || !data.useParams) return change;
    if (!this.hasItem(id, qty)) return change;

    let success = false;
    switch (data.UseAction) {
      case 2:
        this.addItems(data.useParams.multiply(qty), change);
        success = true;
        break;
      case 3: {
        const selectCount = data.useParams.get(selectId) * qty;
        if (selectCount <= 0) return change;
        this.addItem(selectId, selectCount, change);
        success = true;
        break;
      }
      default:
        break;
    }
    if (success) {
      this.removeItem(id, qty, change);
    }
    return change.setSuccess(true);
  }

  convertStellaniteLuminaToDust(amount: number): PlayerChangeInfo | null {
    if (!this.hasMallPackageCurrency(FREE_STELLANITE_LUMINA_ITEM_ID, amount)) {
      return null;
    }
    const change = new PlayerChangeInfo();
    this.consumeMallPackageCurrency(FREE_STELLANITE_LUMINA_ITEM_ID, amount, change);
    this.addItem(STELLANITE_DUST_ITEM_ID, amount, change);
    return change.setSuccess(true);
  }

  resetShopPurchases(): void {
    if (this.shopBuyCount.size > 0) {
      this.shopBuyCount.clear();
      this.host.queueWrite(() =>
        this.host.updateFields('inventory', this.uid, { shopBuyCount: this.shopBuyCount })
      );
    }
    if (this.mallBuyCount.size > 0) {
      this.mallBuyCount.clear();
      this.host.queueWrite(() =>
        this.host.updateFields('inventory', this.uid, { mallBuyCount: this.mallBuyCount })
      );
    }
  }

  resetWeeklyMallPackagePurchases(): void {
    this.resetMallCounterByRefreshType(this.mallPackageBuyCount, 'mallPackageBuyCount', REFRESH_TYPE_WEEKLY);
  }

  resetMonthlyMallPackagePurchases(): void {
    this.resetMallCounterByRefreshType(this.mallPackageBuyCount, 'mallPackageBuyCount', REFRESH_TYPE_MONTHLY);
  }

  private resetMallCounterByRefreshType(
    counter: String2IntMap,
    fieldName: string,
    refreshType: number
  ): void {
    if (counter.size === 0) return;
    const updated = new String2IntMap();
    let changed = false;
    for (const [k, v] of counter.entries()) {
      const def = this.host.gameData.mallPackageDataTable.get(javaStringHashCode(unescapeKey(k)));
      if (def && def.RefreshType === refreshType) {
        changed = true;
        continue;
      }
      updated.set(k, v);
    }
    if (!changed) return;
    counter.clear();
    for (const [k, v] of updated.entries()) counter.set(k, v);
    this.host.queueWrite(() => this.host.updateFields('inventory', this.uid, { [fieldName]: counter }));
  }

  private getMallCounterValue(counter: String2IntMap, key: string): number {
    const direct = counter.get(key);
    const escaped = escapeKey(key);
    if (escaped === key) return direct;
    return Math.max(direct, counter.get(escaped));
  }

  private setMallCounterValue(counter: String2IntMap, key: string, value: number): void {
    const escaped = escapeKey(key);
    counter.set(escaped, value);
    if (escaped !== key) {
      counter.delete(key);
    }
  }

  getMallPackagePurchaseCount(packageId: string): number {
    return this.getMallCounterValue(this.mallPackageBuyCount, packageId);
  }

  getMallShopPurchaseCount(shopId: string): number {
    return this.getMallCounterValue(this.mallBuyCount, shopId);
  }

  hasMallGemMaidenBonus(gemId: string): boolean {
    return this.getMallCounterValue(this.gemMaidenClaimed, gemId) <= 0;
  }

  setMallGemMaidenClaimed(gemId: string, claimed: boolean): void {
    if (claimed) {
      this.setMallCounterValue(this.gemMaidenClaimed, gemId, 1);
    } else {
      this.gemMaidenClaimed.delete(escapeKey(gemId));
      this.gemMaidenClaimed.delete(gemId);
    }
    this.host.queueWrite(() =>
      this.host.updateFields('inventory', this.uid, { gemMaidenClaimed: this.gemMaidenClaimed })
    );
  }

  resetMallGemMaidenBonuses(): void {
    if (this.gemMaidenClaimed.size === 0) return;
    this.gemMaidenClaimed.clear();
    this.host.queueWrite(() =>
      this.host.updateFields('inventory', this.uid, { gemMaidenClaimed: this.gemMaidenClaimed })
    );
  }

  getMallMonthlyCardPurchaseCount(cardId: string): number {
    return this.getMallCounterValue(this.monthlyCardBuyCount, cardId);
  }

  buyMallPackage(data: MallPackageDef): PlayerChangeInfo | null {
    if (this.host.canPurchaseMallPackage && !this.host.canPurchaseMallPackage(data)) return null;
    if (data.isItemPackage() && data.CurrencyItemId > 0 && data.CurrencyItemQty > 0) {
      if (!this.hasMallPackageCurrency(data.CurrencyItemId, data.CurrencyItemQty)) return null;
    }
    const change = new PlayerChangeInfo();
    if (data.isItemPackage() && data.CurrencyItemId > 0 && data.CurrencyItemQty > 0) {
      this.consumeMallPackageCurrency(data.CurrencyItemId, data.CurrencyItemQty, change);
    }
    this.addItems(data.products, change);
    const count = this.getMallPackagePurchaseCount(data.IdString);
    this.setMallCounterValue(this.mallPackageBuyCount, data.IdString, count + 1);
    this.host.queueWrite(() =>
      this.host.updateFields('inventory', this.uid, { mallPackageBuyCount: this.mallPackageBuyCount })
    );
    return change.setSuccess(true);
  }

  private hasMallPackageCurrency(currencyItemId: number, currencyItemQty: number): boolean {
    if (currencyItemQty <= 0) return true;
    if (
      currencyItemId === PAID_STELLANITE_LUMINA_ITEM_ID ||
      currencyItemId === FREE_STELLANITE_LUMINA_ITEM_ID
    ) {
      return (
        this.getResourceCount(PAID_STELLANITE_LUMINA_ITEM_ID) +
          this.getResourceCount(FREE_STELLANITE_LUMINA_ITEM_ID) >=
        currencyItemQty
      );
    }
    return this.hasItem(currencyItemId, currencyItemQty);
  }

  private consumeMallPackageCurrency(
    currencyItemId: number,
    currencyItemQty: number,
    change: PlayerChangeInfo
  ): void {
    if (
      currencyItemId === PAID_STELLANITE_LUMINA_ITEM_ID ||
      currencyItemId === FREE_STELLANITE_LUMINA_ITEM_ID
    ) {
      const freeOwned = this.getResourceCount(FREE_STELLANITE_LUMINA_ITEM_ID);
      const useFree = Math.min(freeOwned, currencyItemQty);
      if (useFree > 0) {
        this.removeItem(FREE_STELLANITE_LUMINA_ITEM_ID, useFree, change);
      }
      const remain = currencyItemQty - useFree;
      if (remain > 0) {
        this.removeItem(PAID_STELLANITE_LUMINA_ITEM_ID, remain, change);
      }
      return;
    }
    this.removeItem(currencyItemId, currencyItemQty, change);
  }

  buyMallGem(data: MallGemDef): PlayerChangeInfo {
    const change = new PlayerChangeInfo();
    const products =
      this.host.buildMallGemProducts?.(data) ?? data.buildProducts(this.hasMallGemMaidenBonus(data.IdString));
    this.addItems(products, change);
    this.setMallGemMaidenClaimed(data.IdString, true);
    return change.setSuccess(true);
  }

  buyMallMonthlyCard(data: MallMonthlyCardDef): PlayerChangeInfo {
    const change = new PlayerChangeInfo();
    this.addItems(data.getProducts(), change);
    const count = this.getMallMonthlyCardPurchaseCount(data.IdString);
    this.setMallCounterValue(this.monthlyCardBuyCount, data.IdString, count + 1);
    this.host.queueWrite(() =>
      this.host.updateFields('inventory', this.uid, { monthlyCardBuyCount: this.monthlyCardBuyCount })
    );
    return change.setSuccess(true);
  }

  toDocument(): GameDoc {
    return {
      _id: this.uid,
      items: this.items,
      resources: this.resources,
      extraSkins: this.extraSkins,
      headIcons: this.headIcons,
      avatarFrames: this.avatarFrames,
      titles: this.titles,
      honorList: this.honorList,
      honorLevels: this.honorLevels,
      shopBuyCount: this.shopBuyCount,
      mallBuyCount: this.mallBuyCount,
      mallPackageBuyCount: this.mallPackageBuyCount,
      gemMaidenClaimed: this.gemMaidenClaimed,
      monthlyCardBuyCount: this.monthlyCardBuyCount,
    };
  }

  save(): void {
    this.host.queueWrite(() => this.host.replaceOne('inventory', this.uid, this.toDocument()));
  }
}
