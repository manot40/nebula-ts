import { ItemParamMap } from './collections';

/** Random integer in [min, max] inclusive, matching Java Utils.randomRange. */
export function randomRange(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/** Returns true with the given probability in (0, 1), matching Java Utils.randomChance. */
export function randomChance(chance: number): boolean {
  if (chance <= 0) {
    return false;
  }
  return Math.random() < chance;
}

/** Picks a uniformly random element from an array, or undefined if empty. */
export function randomElement<T>(array: readonly T[]): T | undefined {
  if (array.length === 0) {
    return undefined;
  }
  return array[Math.floor(Math.random() * array.length)];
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
    const target = Math.random() * this.total;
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
