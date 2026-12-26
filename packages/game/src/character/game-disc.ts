import { create } from '@bufbuild/protobuf';
import {
  QuestCondition,
  isOpaqueBsonId,
  type DiscDef,
  type DiscItemExpDef,
  type DiscPromoteLimitDef,
  type GameData,
  type GameDoc,
  type GameDocId,
  type SubNoteSkillPromoteGroupDef,
} from '@nebula/model';
import { DiscSchema, type Disc } from '@nebula/proto/gen/Public_pb';
import { GOLD_ITEM_ID, ItemParamMap, getCurrentServerTime, newUid } from '@nebula/shared';
import { PlayerChangeInfo } from '../player/player-change-info';
import { AchievementCondition } from '../achievement/achievement-condition';
import type { Inventory } from '../inventory/inventory';
import { num } from '../doc';

export interface DiscParentHost {
  readonly uid: number;
  readonly level: number;
  readonly gameData: GameData;
  readonly inventory: Inventory;
  queueWrite(fn: () => Promise<void>, key?: string): void;
  replaceOne(collection: string, id: GameDocId, doc: GameDoc): Promise<void>;
  trigger(condition: number, progress: number, param1?: number, param2?: number): void;
}

/** Ported from emu.nebula.game.character.GameDisc. */
export class GameDisc {
  uid: GameDocId;
  playerUid: number;
  discId: number;
  level = 1;
  exp = 0;
  phase = 0;
  star = 0;
  read = false;
  avg = false;
  createTime: number;

  constructor(
    private readonly parent: DiscParentHost,
    public readonly data: DiscDef,
    uid?: GameDocId
  ) {
    this.uid = uid ?? newUid().toString();
    this.playerUid = parent.uid;
    this.discId = data.Id;
    this.createTime = getCurrentServerTime();
  }

  isMaster(): boolean {
    return (this.parent.gameData.itemDataTable.get(this.discId)?.Rarity ?? 0) === 1;
  }

  getSubNoteSkillDef(): SubNoteSkillPromoteGroupDef | undefined {
    const id = this.data.SubNoteSkillGroupId * 100 + this.phase;
    return this.parent.gameData.subNoteSkillPromoteGroupDataTable.get(id);
  }

  getMaxLevel(): number {
    return 10 + this.phase * 10;
  }

  getMaxExp(): number {
    if (this.level >= this.getMaxLevel()) return 0;
    const dataId = this.data.StrengthenGroupId * 1000 + (this.level + 1);
    return this.parent.gameData.discStrengthenDataTable.get(dataId)?.Exp ?? 0;
  }

  getMaxGainableExp(): number {
    const maxLevel = this.getMaxLevel();
    if (this.level >= maxLevel) return 0;
    let max = 0;
    for (let i = this.level + 1; i <= maxLevel; i++) {
      const def = this.parent.gameData.discStrengthenDataTable.get(this.data.StrengthenGroupId * 1000 + i);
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
      this.parent.trigger(QuestCondition.DiscStrengthenTotal, this.level - oldLevel, 0, 0);
    }
    this.save();
  }

  upgrade(params: ItemParamMap): PlayerChangeInfo | null {
    let exp = 0;
    for (const [itemId, qty] of params.entries()) {
      const def = this.parent.gameData.discItemExpDataTable.get(itemId);
      if (!def) return null;
      exp += def.Exp * qty;
    }
    exp = Math.min(this.getMaxGainableExp(), exp);
    const cost = params.clone();
    cost.add(GOLD_ITEM_ID, Math.ceil(exp * 0.25));
    if (!this.parent.inventory.hasItems(cost)) return null;

    const change = new PlayerChangeInfo();
    this.parent.inventory.removeItems(cost, change);
    this.addExp(exp);
    return change.setSuccess(true);
  }

  private getPromoteLimit(phase: number): DiscPromoteLimitDef | undefined {
    const rarity = this.parent.gameData.itemDataTable.get(this.discId)?.Rarity ?? 0;
    for (const limit of this.parent.gameData.discPromoteLimitDataTable) {
      if (limit.Rarity === rarity && limit.Phase === phase) return limit;
    }
    return undefined;
  }

  private getWorldClassMaxPhase(): number {
    let maxPhase = this.phase;
    const worldClass = this.parent.level;
    while (true) {
      const limit = this.getPromoteLimit(maxPhase + 1);
      if (!limit || worldClass < limit.WorldClassLimit) return maxPhase;
      maxPhase++;
    }
  }

  promote(): PlayerChangeInfo | null {
    const limit = this.getPromoteLimit(this.phase + 1);
    if (!limit || this.parent.level < limit.WorldClassLimit) return null;

    const phaseId = this.data.PromoteGroupId * 1000 + (this.phase + 1);
    const def = this.parent.gameData.discPromoteDataTable.get(phaseId);
    if (!def || !this.parent.inventory.hasItems(def.materials)) return null;

    const change = this.parent.inventory.removeItems(def.materials);
    this.phase++;
    this.save();
    this.parent.trigger(AchievementCondition.DiscPromoteTotal, 1, 0, 0);
    return change.setSuccess(true);
  }

  promoteAuto(params: ItemParamMap): PlayerChangeInfo | null {
    const targetPhase = this.getWorldClassMaxPhase();
    if (targetPhase <= this.phase) return null;

    const expItems: DiscItemExpDef[] = [];
    for (const [itemId] of params.entries()) {
      const def = this.parent.gameData.discItemExpDataTable.get(itemId);
      if (!def) return null;
      expItems.push(def);
    }
    expItems.sort((a, b) => a.Exp - b.Exp);

    if (!this.parent.inventory.hasItems(params)) return null;

    const remaining = params.clone();
    const change = new PlayerChangeInfo();
    const startPhase = this.phase;
    let expPool = 0;
    let expIndex = 0;

    while (this.phase < targetPhase) {
      const needed = this.getMaxGainableExp();
      if (needed > 0) {
        const gold = Math.ceil(needed * 0.25);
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
          expPool += item.Exp;
        }
        if (expPool < needed) break;

        this.parent.inventory.removeItems(used, change);
        this.parent.inventory.removeItem(GOLD_ITEM_ID, gold, change);
        this.addExp(needed);
        expPool -= needed;
      }

      if (this.level < this.getMaxLevel()) break;
      const promoteChange = this.promote();
      if (!promoteChange) break;
      change.addChange(promoteChange);
    }

    if (this.phase === startPhase && change.isEmpty()) return null;
    return change.setSuccess(true);
  }

  limitBreak(count: number): PlayerChangeInfo | null {
    // Deviation from Java: clamps cost to stars needed for 5★ instead of burning overflow materials.
    const stars = Math.min(count, 5 - this.star);
    if (stars <= 0) return null;
    const materials = ItemParamMap.of(this.data.TransformItemId, stars);
    if (!this.parent.inventory.hasItems(materials)) return null;

    const change = this.parent.inventory.removeItems(materials);
    this.star += stars;
    this.save();
    return change.setSuccess(true);
  }

  receiveReadReward(readType: number): PlayerChangeInfo | null {
    if (readType === 1) {
      if (this.read) return null;
    } else if (readType === 2) {
      if (this.avg) return null;
    } else {
      return null;
    }

    const change = new PlayerChangeInfo();
    if (this.data.ReadReward && this.data.ReadReward.length >= 2) {
      this.parent.inventory.addItem(this.data.ReadReward[0]!, this.data.ReadReward[1]!, change);
    }
    if (readType === 1) this.read = true;
    else this.avg = true;
    this.save();
    return change;
  }

  toDocument(): GameDoc {
    return {
      _id: this.uid,
      playerUid: this.playerUid,
      discId: this.discId,
      level: this.level,
      exp: this.exp,
      phase: this.phase,
      star: this.star,
      read: this.read,
      avg: this.avg,
      createTime: this.createTime,
    };
  }

  static fromDocument(doc: GameDoc, parent: DiscParentHost, data: DiscDef): GameDisc {
    const idRaw = doc._id;
    const uid: GameDocId =
      typeof idRaw === 'string' || typeof idRaw === 'number' || isOpaqueBsonId(idRaw)
        ? idRaw
        : newUid().toString();
    const disc = new GameDisc(parent, data, uid);
    disc.level = num(doc.level, 1);
    disc.exp = num(doc.exp);
    disc.phase = num(doc.phase);
    disc.star = num(doc.star);
    disc.read = doc.read === true;
    disc.avg = doc.avg === true;
    disc.createTime = num(doc.createTime, getCurrentServerTime());
    return disc;
  }

  save(): void {
    this.parent.queueWrite(
      () => this.parent.replaceOne('discs', this.uid, this.toDocument()),
      `discs.${String(this.uid)}`
    );
  }

  toProto(): Disc {
    return create(DiscSchema, {
      Id: this.discId,
      Level: this.level,
      Exp: this.exp,
      Phase: this.phase,
      Star: this.star,
      Read: this.read,
      Avg: this.avg,
      CreateTime: BigInt(this.createTime),
    });
  }
}
