import { create, type DescMessage, type MessageShape } from '@bufbuild/protobuf';
import { type CharacterDef, type DiscDef, type GameData, type GameStore } from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import { HandbookInfoSchema, type HandbookInfo } from '@nebula/proto/gen/Public_pb';
import { Bitset, ItemParamMap } from '@nebula/shared';
import { PlayerChangeInfo } from '../player/player-change-info';
import { AchievementCondition } from '../achievement/achievement-condition';
import type { Inventory } from '../inventory/inventory';
import { GameCharacter, type BuildScoreRef, type CharacterParentHost } from './game-character';
import { GameDisc, type DiscParentHost } from './game-disc';
import { num } from '../doc';

export interface CharacterHost {
  readonly uid: number;
  readonly level: number;
  readonly gameData: GameData;
  readonly gameStore: GameStore;
  readonly inventory: Inventory;
  queueWrite(fn: () => Promise<void>, key?: string): void;
  addNextPackage<Desc extends DescMessage>(msgId: number, schema: Desc, message: MessageShape<Desc>): void;
  trigger(condition: number, progress: number, param1?: number, param2?: number): void;
  getBuilds(): Iterable<BuildScoreRef>;
}

/** Ported from emu.nebula.game.character.CharacterStorage. */
export class CharacterStorage {
  readonly characters = new Map<number, GameCharacter>();
  readonly discs = new Map<number, GameDisc>();

  hasAddedChar = false;
  hasAddedDisc = false;
  updateCharHandbook = false;
  updateDiscHandbook = false;

  constructor(private readonly host: CharacterHost) {}

  private charParentHost(): CharacterParentHost {
    const host = this.host;
    return {
      uid: host.uid,
      get level() {
        return host.level;
      },
      gameData: host.gameData,
      inventory: host.inventory,
      queueWrite: (fn, key) => host.queueWrite(fn, key),
      replaceOne: (col, id, doc) => host.gameStore.replaceOne(col, id, doc),
      addNextPackage: (msgId, schema, msg) => host.addNextPackage(msgId, schema, msg),
      trigger: (cond, progress, p1, p2) => host.trigger(cond, progress, p1, p2),
      triggerCharacterAchievements: (c) => this.triggerCharacterAchievements(c),
      setUpdateCharHandbook: (v) => {
        this.updateCharHandbook = v;
      },
      getBuilds: () => host.getBuilds(),
    };
  }

  private discParentHost(): DiscParentHost {
    const host = this.host;
    return {
      uid: host.uid,
      get level() {
        return host.level;
      },
      gameData: host.gameData,
      inventory: host.inventory,
      queueWrite: (fn, key) => host.queueWrite(fn, key),
      replaceOne: (col, id, doc) => host.gameStore.replaceOne(col, id, doc),
      trigger: (cond, progress, p1, p2) => host.trigger(cond, progress, p1, p2),
    };
  }

  // Characters

  getCharacterById(id: number): GameCharacter | undefined {
    return id <= 0 ? undefined : this.characters.get(id);
  }

  getCharacterFromPotential(potentialId: number): GameCharacter | undefined {
    return this.getCharacterById(Math.trunc(potentialId / 100) % 1000);
  }

  hasCharacter(id: number): boolean {
    return this.characters.has(id);
  }

  addCharacter(charIdOrDef: number | CharacterDef): GameCharacter | null {
    const def =
      typeof charIdOrDef === 'number' ? this.host.gameData.characterDataTable.get(charIdOrDef) : charIdOrDef;
    if (!def || this.hasCharacter(def.Id) || !def.Available) return null;

    const ch = new GameCharacter(this.charParentHost(), def);
    ch.save();
    this.characters.set(ch.charId, ch);
    this.updateCharHandbook = true;
    this.hasAddedChar = true;
    return ch;
  }

  getCharacterCollection(): IterableIterator<GameCharacter> {
    return this.characters.values();
  }

  getCharacterHandbook(): HandbookInfo {
    const bitset = new Bitset();
    for (const skinId of this.host.inventory.getAllSkinIds()) {
      const data = this.host.gameData.handbookDataTable.get(400_000 + skinId);
      if (data) bitset.setBit(data.Index);
    }
    return create(HandbookInfoSchema, { Type: 1, Data: bitset.toByteArray() });
  }

  triggerCharacterAchievements(character: GameCharacter): void {
    const elements = new ItemParamMap();
    elements.set(character.getElementType().value, 0);
    this.triggerElementAchievements(elements, character.level);
  }

  private triggerElementAchievements(elements: ItemParamMap, level: number): void {
    let anyCount = 0;
    for (const ch of this.characters.values()) {
      if (ch.level < level) continue;
      anyCount++;
      const el = ch.getElementType().value;
      if (elements.has(el)) elements.add(el, 1);
    }
    this.host.trigger(AchievementCondition.CharactersWithSpecificLevelAndQuantity, anyCount, level, 0);
    for (const [element, amount] of elements.entries()) {
      this.host.trigger(
        AchievementCondition.CharactersWithSpecificNumberLevelAndAttributes,
        amount,
        level,
        element
      );
    }
  }

  claimAllPotentialBookRewards(): PlayerChangeInfo | null {
    const rewards = new ItemParamMap();
    const received: number[] = [];
    for (const ch of this.characters.values()) {
      const charReceived: number[] = [];
      const charRewards = ch.collectPotentialBookRewards(charReceived);
      if (charRewards.size === 0) continue;
      rewards.add(charRewards);
      received.push(...charReceived);
      ch.save();
    }
    if (rewards.size === 0) return null;
    const change = this.host.inventory.addItems(rewards);
    change.setExtraData(received);
    return change.setSuccess(true);
  }

  // Discs

  getDiscById(id: number): GameDisc | undefined {
    return id <= 0 ? undefined : this.discs.get(id);
  }

  hasDisc(id: number): boolean {
    return this.discs.has(id);
  }

  addDisc(discIdOrDef: number | DiscDef): GameDisc | null {
    const def =
      typeof discIdOrDef === 'number' ? this.host.gameData.discDataTable.get(discIdOrDef) : discIdOrDef;
    if (!def || this.hasDisc(def.Id) || !def.Available) return null;

    const disc = new GameDisc(this.discParentHost(), def);
    disc.save();
    this.discs.set(disc.discId, disc);
    this.updateDiscHandbook = true;
    this.hasAddedDisc = true;
    return disc;
  }

  getDiscCollection(): IterableIterator<GameDisc> {
    return this.discs.values();
  }

  getDiscHandbook(): HandbookInfo {
    const bitset = new Bitset();
    for (const disc of this.discs.values()) {
      const data = this.host.gameData.handbookDataTable.get(disc.discId);
      if (data) bitset.setBit(data.Index);
    }
    return create(HandbookInfoSchema, { Type: 2, Data: bitset.toByteArray() });
  }

  limitBreakAllDiscs(): PlayerChangeInfo {
    const change = new PlayerChangeInfo();
    const modified: GameDisc[] = [];
    for (const disc of this.discs.values()) {
      if (disc.star >= 5) continue;
      const count = this.host.inventory.getItemCount(disc.data.TransformItemId);
      if (count <= 0) continue;
      const discChange = disc.limitBreak(count);
      if (!discChange) continue;
      change.addChange(discChange);
      modified.push(disc);
    }
    return change.setExtraData(modified);
  }

  // Contacts

  getNewPhoneMessageCount(): number {
    let count = 0;
    for (const ch of this.characters.values()) {
      if (ch.contact.hasNew()) count++;
    }
    return count;
  }

  // State checks

  checkPlayerState(): void {
    if (this.hasAddedChar) {
      this.hasAddedChar = false;
      this.host.trigger(
        AchievementCondition.CharactersWithSpecificQuantityAndRarity,
        this.characters.size,
        0,
        0
      );
      let masterCount = 0;
      for (const ch of this.characters.values()) if (ch.isMaster()) masterCount++;
      this.host.trigger(AchievementCondition.CharactersWithSpecificQuantityAndRarity, masterCount, 1, 0);
    }

    if (this.updateCharHandbook) {
      this.updateCharHandbook = false;
      this.host.addNextPackage(
        NetMsgId.handbook_change_notify,
        HandbookInfoSchema,
        this.getCharacterHandbook()
      );
    }

    if (this.hasAddedDisc) {
      // Deviation from Java: Java re-checks the already-cleared hasAddedChar flag (dead trigger).
      this.hasAddedDisc = false;
      this.host.trigger(AchievementCondition.DiscAcquireSpecificQuantityAndRarity, this.discs.size, 0, 0);
      let masterCount = 0;
      for (const disc of this.discs.values()) if (disc.isMaster()) masterCount++;
      this.host.trigger(AchievementCondition.DiscAcquireSpecificQuantityAndRarity, masterCount, 1, 0);
    }

    if (this.updateDiscHandbook) {
      this.updateDiscHandbook = false;
      this.host.addNextPackage(NetMsgId.handbook_change_notify, HandbookInfoSchema, this.getDiscHandbook());
    }
  }

  async loadFromDatabase(): Promise<void> {
    const [charDocs, discDocs] = await Promise.all([
      this.host.gameStore.findMany('characters', { playerUid: this.host.uid }),
      this.host.gameStore.findMany('discs', { playerUid: this.host.uid }),
    ]);

    const charParent = this.charParentHost();
    for (const doc of charDocs) {
      const charId = num(doc.charId);
      const data = this.host.gameData.characterDataTable.get(charId);
      if (!data) continue;
      const ch = GameCharacter.fromDocument(doc, charParent, data);
      this.characters.set(ch.charId, ch);
    }

    const discParent = this.discParentHost();
    for (const doc of discDocs) {
      const discId = num(doc.discId);
      const data = this.host.gameData.discDataTable.get(discId);
      if (!data) continue;
      const disc = GameDisc.fromDocument(doc, discParent, data);
      this.discs.set(disc.discId, disc);
    }
  }
}
