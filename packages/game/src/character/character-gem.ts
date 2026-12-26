import { create } from '@bufbuild/protobuf';
import {
  CharGemPresetSchema,
  CharGemSchema,
  CharGemSlotSchema,
  type CharGem,
  type CharGemPreset,
  type CharGemSlot,
} from '@nebula/proto/gen/Public_pb';
import { CHARACTER_MAX_GEMS_PER_SLOT } from '@nebula/shared';
import type { GameDoc } from '@nebula/model';

/** Ported from emu.nebula.game.character.CharacterGem. */
export class CharacterGem {
  locked = false;
  attributes: number[];
  overlock: number[];
  alterAttributes: number[];
  alterOverlock: number[];

  constructor(attributes: readonly number[]) {
    this.attributes = [...attributes];
    this.overlock = new Array<number>(this.attributes.length).fill(0);
    this.alterAttributes = [0, 0, 0, 0];
    this.alterOverlock = [0, 0, 0, 0];
  }

  setNewAttributes(attributes: readonly number[], lockedSet: ReadonlySet<number>): void {
    this.alterAttributes = [...attributes];
    this.alterOverlock = new Array<number>(this.overlock.length).fill(0);
    if (lockedSet.size > 0) {
      for (let i = 0; i < this.overlock.length; i++) {
        const attr = this.alterAttributes[i];
        if (attr !== undefined && lockedSet.has(attr)) {
          this.alterOverlock[i] = this.overlock[i] ?? 0;
        }
      }
    }
  }

  hasAlterAttributes(): boolean {
    if (this.alterAttributes.length === 0) return false;
    for (const v of this.alterAttributes) {
      if (v <= 0) return false;
    }
    return true;
  }

  replaceAttributes(): boolean {
    if (!this.hasAlterAttributes()) {
      return false;
    }
    this.attributes = [...this.alterAttributes];
    this.overlock = [...this.alterOverlock];
    this.alterAttributes = [0, 0, 0, 0];
    this.alterOverlock = [0, 0, 0, 0];
    return true;
  }

  getOverlockCount(): number {
    let count = 0;
    for (const v of this.overlock) count += v;
    return count;
  }

  toDocument(): GameDoc {
    return {
      locked: this.locked,
      attributes: [...this.attributes],
      overlock: [...this.overlock],
      alterAttributes: [...this.alterAttributes],
      alterOverlock: [...this.alterOverlock],
    };
  }

  static fromDocument(doc: GameDoc): CharacterGem {
    const toNums = (raw: unknown, fallbackLen: number): number[] =>
      Array.isArray(raw)
        ? raw.filter((v): v is number => typeof v === 'number')
        : new Array<number>(fallbackLen).fill(0);
    const attrs = toNums(doc.attributes, 4);
    const gem = new CharacterGem(attrs);
    gem.locked = doc.locked === true;
    gem.overlock = toNums(doc.overlock, attrs.length);
    gem.alterAttributes = toNums(doc.alterAttributes, 4);
    gem.alterOverlock = toNums(doc.alterOverlock, attrs.length);
    return gem;
  }

  toProto(): CharGem {
    return create(CharGemSchema, {
      Lock: this.locked,
      Attributes: [...this.attributes],
      AlterAttributes: [...this.alterAttributes],
      OverlockCount: [...this.overlock],
      AlterOverlockCount: [...this.alterOverlock],
    });
  }
}

/** Ported from emu.nebula.game.character.CharacterGemSlot. */
export class CharacterGemSlot {
  id: number;
  gems: CharacterGem[];

  constructor(id: number, gems: CharacterGem[] = []) {
    this.id = id;
    this.gems = gems;
  }

  getGem(gemIndex: number): CharacterGem | undefined {
    if (gemIndex < 0 || gemIndex >= this.gems.length) {
      return undefined;
    }
    return this.gems[gemIndex];
  }

  isFull(): boolean {
    return this.gems.length >= CHARACTER_MAX_GEMS_PER_SLOT;
  }

  isEmpty(): boolean {
    return this.gems.length <= 0;
  }

  toDocument(): GameDoc {
    return {
      id: this.id,
      gems: this.gems.map((g) => g.toDocument()),
    };
  }

  static fromDocument(doc: GameDoc): CharacterGemSlot {
    const id = typeof doc.id === 'number' ? doc.id : 0;
    const rawGems = Array.isArray(doc.gems) ? doc.gems : [];
    const gems = rawGems
      .filter((g): g is GameDoc => typeof g === 'object' && g !== null && !Array.isArray(g))
      .map((g) => CharacterGem.fromDocument(g));
    return new CharacterGemSlot(id, gems);
  }

  toProto(): CharGemSlot {
    return create(CharGemSlotSchema, {
      Id: this.id,
      AlterGems: this.gems.map((g) => g.toProto()),
    });
  }
}

/** Ported from emu.nebula.game.character.CharacterGemPreset. */
export class CharacterGemPreset {
  name: string | null = null;
  gems: number[] = [-1, -1, -1];

  getLength(): number {
    return this.gems.length;
  }

  getGemIndex(slotId: number): number {
    const idx = slotId - 1;
    if (idx < 0 || idx >= this.gems.length) return -1;
    return this.gems[idx] ?? -1;
  }

  setGemIndex(slotId: number, gemIndex: number): boolean {
    const idx = slotId - 1;
    if (idx < 0 || idx >= this.gems.length) return false;
    this.gems[idx] = gemIndex;
    return true;
  }

  toDocument(): GameDoc {
    const doc: GameDoc = { gems: [...this.gems] };
    if (this.name !== null) doc.name = this.name;
    return doc;
  }

  static fromDocument(doc: GameDoc): CharacterGemPreset {
    const preset = new CharacterGemPreset();
    if (typeof doc.name === 'string') preset.name = doc.name;
    if (Array.isArray(doc.gems)) {
      preset.gems = doc.gems.filter((v): v is number => typeof v === 'number');
    }
    return preset;
  }

  toProto(): CharGemPreset {
    const proto = create(CharGemPresetSchema, {
      SlotGem: [...this.gems],
    });
    if (this.name !== null) {
      proto.Name = this.name;
    }
    return proto;
  }
}
