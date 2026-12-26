import { randomBytes, randomInt } from 'node:crypto';
import { ItemParamMap } from './collections';

const INT32_MAX_VAL = 2_147_483_647;
const INT32_MIN_VAL = -2_147_483_648;
const MALL_COUNTER_DOT_ESCAPE = '__dot__';
const UINT53_DIVISOR = 2 ** 53;

/** Cryptographically strong uniform float in (0, 1) with 53 bits of precision. */
function cryptoRandom(): number {
  return Number(randomBytes(8).readBigUInt64BE() >> 11n) / UINT53_DIVISOR;
}

/** Clamped integer addition matching Java Utils.safeAdd. */
export function safeAdd(a: number, b: number, max = INT32_MAX_VAL, min = 0): number {
  const sum = a + b;
  if (sum > max) return max;
  if (sum < min) return min;
  return Math.trunc(sum);
}

/** Clamped integer subtraction matching Java Utils.safeSubtract. */
export function safeSubtract(a: number, b: number, max = INT32_MAX_VAL, min = INT32_MIN_VAL): number {
  const diff = a - b;
  if (diff > max) return max;
  if (diff < min) return min;
  return Math.trunc(diff);
}

export function escapeKey(key: string): string {
  return key.includes('.') ? key.replaceAll('.', MALL_COUNTER_DOT_ESCAPE) : key;
}

export function unescapeKey(key: string): string {
  return key.includes(MALL_COUNTER_DOT_ESCAPE) ? key.replaceAll(MALL_COUNTER_DOT_ESCAPE, '.') : key;
}

/** Parses a string as a signed 32-bit decimal integer, returning 0 on invalid input (matches Java Utils.parseSafeInt). */
export function parseSafeInt(s: string | null | undefined): number {
  if (s == null || !/^[+-]?\d+$/.test(s)) {
    return 0;
  }
  const n = Number(s);
  if (!Number.isSafeInteger(n) || n > INT32_MAX_VAL || n < INT32_MIN_VAL) {
    return 0;
  }
  return n | 0;
}

/** Checks whether a string matches Java Utils.isNumeric (`-?\d+(\.\d+)?`). */
export function isNumeric(str: string): boolean {
  return /^-?\d+(\.\d+)?$/.test(str);
}

/** Minimum ascension/advance tier for a level (matches Java Utils.getMinAdvanceForLevel). */
export function getMinAdvanceForLevel(level: number): number {
  return Math.max(Math.min(Math.trunc((level - 1) / 10), 8), 0);
}

/** Formats epoch ms in UTC as `yyyy-MM-dd HH:mm:ss` (matches Java Utils.formatTimestamp). */
export function formatTimestamp(timestampMs: number): string {
  const d = new Date(timestampMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

/** Random integer in [min, max] inclusive, matching Java Utils.randomRange. */
export function randomRange(min: number, max: number): number {
  return randomInt(min, max + 1);
}

/** Returns true with the given probability in (0, 1), matching Java Utils.randomChance. */
export function randomChance(chance: number): boolean {
  if (chance <= 0) {
    return false;
  }
  return cryptoRandom() < chance;
}

/** Picks a uniformly random element from an array, or undefined if empty. */
export function randomElement<T>(array: readonly T[]): T | undefined {
  if (array.length === 0) {
    return undefined;
  }
  return array[randomInt(array.length)];
}

/** Fisher-Yates shuffle, in place. */
export function shuffle<T>(array: T[]): void {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j]!, array[i]!];
  }
}

/** Safely parses JSON, returning null on nullish input or parse error (matches Java JsonUtils.decode). */
export function safeJsonDecode<T = unknown>(jsonData: string | null | undefined): T | null {
  if (jsonData == null) {
    return null;
  }
  try {
    return JSON.parse(jsonData) as T;
  } catch {
    return null;
  }
}

/** Java String.hashCode() (32-bit signed int). */
export function javaStringHashCode(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (Math.imul(31, hash) + value.charCodeAt(i)) | 0;
  }
  return hash;
}

/** Parses an ISO offset datetime string to epoch milliseconds (matches Java Utils.dateToMilliseconds). */
export function dateToMilliseconds(dateString: string): number {
  const ms = Date.parse(dateString);
  if (Number.isNaN(ms)) {
    throw new RangeError(`Invalid date string: ${dateString}`);
  }
  return ms;
}

/** Parses an ISO offset datetime string to epoch seconds, returning 0 on empty/invalid (matches Java Utils.dateToSeconds). */
export function dateToSeconds(dateString: string | null | undefined): number {
  if (dateString == null || dateString.trim().length === 0) {
    return 0;
  }
  try {
    return Math.trunc(dateToMilliseconds(dateString) / 1000);
  } catch {
    return 0;
  }
}

/** Weighted random selector ported from emu.nebula.util.WeightedList. */
export class WeightedList<E> {
  private readonly entries: { cumulative: number; value: E }[] = [];
  private total = 0;

  add(weight: number, result: E): this {
    if (weight <= 0) {
      return this;
    }
    this.total += weight;
    this.entries.push({ cumulative: this.total, value: result });
    return this;
  }

  next(): E {
    if (this.entries.length === 0) {
      throw new RangeError('WeightedList is empty');
    }
    const target = cryptoRandom() * this.total;
    for (const entry of this.entries) {
      if (entry.cumulative > target) {
        return entry.value;
      }
    }
    return this.entries[this.entries.length - 1]!.value;
  }

  size(): number {
    return this.entries.length;
  }

  clear(): void {
    this.entries.length = 0;
    this.total = 0;
  }
}

/** Fixed-slot zero-reusing int array ported from emu.nebula.util.ints.CustomIntArray. */
export class CustomIntArray {
  readonly values: number[] = [];

  add(value: number): boolean {
    for (let i = 0; i < this.values.length; i++) {
      if (this.values[i] === 0) {
        this.values[i] = value;
        return true;
      }
    }
    this.values.push(value);
    return true;
  }

  addAt(index: number, value: number): void {
    while (index > this.values.length) {
      this.values.push(0);
    }
    this.values.splice(index, 0, value);
  }

  get(index: number): number {
    return this.values[index] ?? 0;
  }

  set(index: number, value: number): void {
    this.values[index] = value;
  }

  getValueCount(): number {
    let count = 0;
    for (const value of this.values) {
      if (value !== 0) {
        count++;
      }
    }
    return count;
  }
}

/** Reward range entry ported from emu.nebula.game.inventory.ItemRewardParam. */
export class ItemRewardParam {
  constructor(
    public id: number,
    public min: number,
    public max: number
  ) {}

  getRandomCount(): number {
    if (this.min === this.max) {
      return this.min;
    }
    return randomRange(this.min, this.max);
  }
}

/** Reward list ported from emu.nebula.game.inventory.ItemRewardList. */
export class ItemRewardList extends Array<ItemRewardParam> {
  static override get [Symbol.species](): ArrayConstructor {
    return Array;
  }

  constructor(items?: Iterable<ItemRewardParam>) {
    super();
    if (items) {
      this.push(...items);
    }
  }

  generate(): ItemParamMap {
    const map = new ItemParamMap();
    for (const param of this) {
      map.add(param.id, param.getRandomCount());
    }
    return map;
  }
}

/** Per-key async mutex to prevent concurrent interleaving across await boundaries. */
export class KeyedLock<K> {
  private readonly tails = new Map<K, Promise<void>>();

  async withLock<T>(key: K, fn: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => current);
    this.tails.set(key, tail);

    await previous;
    try {
      return await fn();
    } finally {
      release();
      if (this.tails.get(key) === tail) {
        this.tails.delete(key);
      }
    }
  }
}
