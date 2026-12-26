import type { GameData } from '@nebula/model';
import { getMinAdvanceForLevel, parseSafeInt } from '@nebula/shared';
import type { GameCharacter } from '../character/game-character';
import type { GameDisc } from '../character/game-disc';
import type { Player } from '../player/player';
import type { PlayerModule } from '../player/player-module';

class BitReader {
  private arrayIndex = 0;
  private bitIndex = 0;

  constructor(private readonly bits: Uint8Array) {}

  readBits(count: number): number {
    let result = 0;
    for (let i = 0; i < count; i++) {
      const byte = this.bits[this.arrayIndex];
      if (byte === undefined) {
        throw new RangeError('Preset code truncated');
      }
      result <<= 1;
      result |= (byte >> (7 - this.bitIndex)) & 1;
      this.bitIndex++;
      if (this.bitIndex >= 8) {
        this.bitIndex = 0;
        this.arrayIndex++;
      }
    }
    return result;
  }
}

/** Ported from emu.nebula.command.CommandArgs. */
export class CommandArgs {
  readonly raw: string;
  readonly list: string[];
  readonly sender: Player | null;
  readonly target: Player | null;

  readonly targetUid: number = 0;
  readonly amount: number = 0;
  readonly level: number = -1;
  readonly advance: number = -1;
  readonly talent: number = -1;
  readonly skill: number = -1;
  readonly affinity: number = -1;

  readonly map: Map<number, number> | null = null;
  readonly flags: Set<string> | null = null;

  constructor(sender: Player | null, args: string[], playerModule?: PlayerModule) {
    this.sender = sender;
    this.raw = args.join(' ');
    this.list = [...args];

    let targetUid = 0;
    let amount = 0;
    let level = -1;
    let advance = -1;
    let talent = -1;
    let skill = -1;
    let affinity = -1;
    let map: Map<number, number> | null = null;
    let flags: Set<string> | null = null;

    const remaining: string[] = [];
    for (const orig of this.list) {
      const arg = orig.toLowerCase();
      let consumed = false;

      if (
        arg.length >= 2 &&
        !isAsciiDigit(arg.charCodeAt(0)) &&
        isAsciiDigit(arg.charCodeAt(arg.length - 1))
      ) {
        if (arg.startsWith('@')) {
          targetUid = parseSafeInt(arg.slice(1));
          consumed = true;
        } else if (arg.startsWith('x')) {
          amount = parseSafeInt(arg.slice(1));
          consumed = true;
        } else if (arg.startsWith('lvl')) {
          level = parseSafeInt(arg.slice(3));
          consumed = true;
        } else if (arg.startsWith('lv')) {
          level = parseSafeInt(arg.slice(2));
          consumed = true;
        } else if (arg.startsWith('a')) {
          advance = parseSafeInt(arg.slice(1));
          consumed = true;
        } else if (arg.startsWith('t') || arg.startsWith('c')) {
          talent = parseSafeInt(arg.slice(1));
          consumed = true;
        } else if (arg.startsWith('s')) {
          skill = parseSafeInt(arg.slice(1));
          consumed = true;
        } else if (arg.startsWith('f')) {
          affinity = parseSafeInt(arg.slice(1));
          consumed = true;
        }
      } else if (arg.startsWith('-')) {
        if (!flags) flags = new Set<string>();
        flags.add(arg);
        consumed = true;
      } else if (arg.includes(':') || arg.includes(',')) {
        const split = arg.split(/[:,]/);
        if (split.length >= 2) {
          const k = strictParseInt(split[0]!);
          const v = strictParseInt(split[1]!);
          if (k !== null && v !== null) {
            if (!map) map = new Map<number, number>();
            map.set(k, v);
            consumed = true;
          }
        }
      }

      if (!consumed) {
        remaining.push(orig);
      }
    }

    this.list = remaining;
    this.amount = amount;
    this.level = level;
    this.advance = advance;
    this.talent = talent;
    this.skill = skill;
    this.affinity = affinity;
    this.map = map;
    this.flags = flags;

    if (targetUid !== 0) {
      this.target = playerModule?.getCachedPlayerByUid(targetUid) ?? null;
    } else {
      this.target = sender;
    }
    this.targetUid = this.target ? this.target.uid : targetUid;
  }

  size(): number {
    return this.list.length;
  }

  get(index: number): string {
    if (index < 0 || index >= this.list.length) {
      return '';
    }
    return this.list[index]!;
  }

  hasFlag(flag: string): boolean {
    return this.flags !== null && this.flags.has(flag);
  }

  setCharacterProperties(character: GameCharacter, gameData: GameData): boolean {
    let hasChanged = false;

    const level = Math.min(this.level, 90);
    if (level > 0 && character.level !== level) {
      character.level = level;
      character.advanceLevel = getMinAdvanceForLevel(character.level);
      hasChanged = true;
    }

    const advance = Math.min(this.advance, 8);
    if (advance >= 0 && character.advanceLevel !== advance) {
      character.advanceLevel = advance;
      hasChanged = true;
    }

    if (this.skill > 0) {
      const skill = Math.min(this.skill, 10);
      for (let i = 0; i < 4; i++) {
        if (character.skills[i] !== skill) {
          character.skills[i] = skill;
          hasChanged = true;
        }
      }
    }

    if (this.talent >= 0) {
      character.talents.clear();
      const talent = Math.min(this.talent, 5);
      for (let i = 0; i < talent; i++) {
        const offset = i * 16;
        for (let x = 1; x <= 10; x++) {
          character.talents.setBit(offset + x);
        }
        character.talents.setBit(offset + 16);
      }
      hasChanged = true;
    }

    if (this.affinity >= 0) {
      const maxAffinity = gameData.maxAffinityLevel;
      const target = Math.max(0, Math.min(this.affinity, maxAffinity));
      if (character.affinityLevel !== target) {
        character.affinityLevel = target;
        hasChanged = true;
      }
    }

    return hasChanged;
  }

  setDiscProperties(disc: GameDisc): boolean {
    let hasChanged = false;

    const level = Math.min(this.level, 90);
    if (level > 0 && disc.level !== level) {
      disc.level = level;
      disc.phase = getMinAdvanceForLevel(disc.level);
      hasChanged = true;
    }

    const promotion = Math.min(this.advance, 8);
    if (promotion >= 0 && disc.phase !== promotion) {
      disc.phase = promotion;
      hasChanged = true;
    }

    const star = Math.min(this.talent, 5);
    if (star >= 0 && disc.star !== star) {
      disc.star = star;
      hasChanged = true;
    }

    return hasChanged;
  }

  parsePresetCode(code: string, gameData: GameData): Map<number, number> | null {
    const items = new Map<number, number>();
    let data: Uint8Array;
    try {
      const normalized = code.trim();
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(normalized) || normalized.length % 4 !== 0) {
        return null;
      }
      data = new Uint8Array(Buffer.from(normalized, 'base64'));
    } catch {
      return null;
    }

    if (data.byteLength < 12) {
      return null;
    }
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    let offset = 0;

    const charIds: number[] = [];
    for (let i = 0; i < 3; i++) {
      const id = view.getInt32(offset, false);
      offset += 4;
      charIds.push(id);
      items.set(id, 1);
    }

    try {
      for (let i = 0; i < 3; i++) {
        const charId = charIds[i]!;
        const potentials = gameData.charPotentialDataTable.get(charId);
        if (!potentials) {
          return null;
        }

        const commonPotentialIds = potentials.CommonPotentialIds ?? [];
        const specificPotentialIds =
          i === 0
            ? (potentials.MasterSpecificPotentialIds ?? [])
            : (potentials.AssistSpecificPotentialIds ?? []);
        const normalPotentialIds =
          i === 0 ? (potentials.MasterNormalPotentialIds ?? []) : (potentials.AssistNormalPotentialIds ?? []);

        const size = Math.ceil(
          (specificPotentialIds.length + normalPotentialIds.length * 3 + commonPotentialIds.length * 3) / 8
        );
        if (offset + size > data.byteLength) {
          return null;
        }
        const potentialBytes = data.subarray(offset, offset + size);
        offset += size;
        const reader = new BitReader(potentialBytes);

        for (const id of specificPotentialIds) {
          const lv = reader.readBits(1);
          if (lv > 0) items.set(id, lv);
        }
        for (const id of normalPotentialIds) {
          const lv = reader.readBits(3);
          if (lv > 0) items.set(id, lv);
        }
        for (const id of commonPotentialIds) {
          const lv = reader.readBits(3);
          if (lv > 0) items.set(id, lv);
        }
      }
    } catch {
      return null;
    }

    return items;
  }
}

function isAsciiDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

function strictParseInt(s: string): number | null {
  if (!/^[+-]?\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n >= -2_147_483_648 && n <= 2_147_483_647 ? n | 0 : null;
}
