export interface ItemParam {
  id: number;
  count: number;
}

/**
 * Numeric map with fastutil `Int2IntMap` default-0 semantics.
 * Iteration order follows insertion order.
 */
export class IntMap implements Iterable<[number, number]> {
  private readonly map = new Map<number, number>();

  constructor(entries?: Iterable<readonly [number, number]>) {
    if (entries) {
      for (const [key, value] of entries) {
        this.map.set(key, value);
      }
    }
  }

  get size(): number {
    return this.map.size;
  }

  isEmpty(): boolean {
    return this.map.size === 0;
  }

  has(key: number): boolean {
    return this.map.has(key);
  }

  /** Missing keys return 0, matching fastutil maps. */
  get(key: number): number {
    return this.map.get(key) ?? 0;
  }

  set(key: number, value: number): this {
    this.map.set(key, value);
    return this;
  }

  /** Returns the previous value (or 0 when the key was absent). */
  put(key: number, value: number): number {
    const previous = this.map.get(key) ?? 0;
    this.map.set(key, value);
    return previous;
  }

  /** Adds delta to the current value and returns the new total. */
  addTo(key: number, delta: number): number {
    const next = (this.map.get(key) ?? 0) + delta;
    this.map.set(key, next);
    return next;
  }

  delete(key: number): boolean {
    return this.map.delete(key);
  }

  clear(): void {
    this.map.clear();
  }

  keys(): IterableIterator<number> {
    return this.map.keys();
  }

  values(): IterableIterator<number> {
    return this.map.values();
  }

  entries(): IterableIterator<[number, number]> {
    return this.map.entries();
  }

  [Symbol.iterator](): IterableIterator<[number, number]> {
    return this.map.entries();
  }

  clone(): IntMap {
    return new IntMap(this.map.entries());
  }

  multiply(multiplier: number): IntMap {
    const result = new IntMap();
    for (const [key, value] of this.map.entries()) {
      result.set(key, value * multiplier);
    }
    return result;
  }
}

export class ItemParamMap extends IntMap {
  override clone(): ItemParamMap {
    return new ItemParamMap(this.entries());
  }

  override multiply(multiplier: number): ItemParamMap {
    const result = new ItemParamMap();
    for (const [key, value] of this.entries()) {
      result.set(key, value * multiplier);
    }
    return result;
  }

  add(itemId: number, count: number): number;
  add(map: IntMap): void;
  add(itemIdOrMap: number | IntMap, count?: number): number | void {
    if (typeof itemIdOrMap === 'number') {
      if (count === undefined || count === 0) {
        return this.get(itemIdOrMap);
      }
      return this.addTo(itemIdOrMap, count);
    }

    for (const [itemId, itemCount] of itemIdOrMap.entries()) {
      this.addTo(itemId, itemCount);
    }
  }

  addMap(map: IntMap): void {
    for (const [itemId, itemCount] of map.entries()) {
      this.addTo(itemId, itemCount);
    }
  }

  toList(): ItemParam[] {
    const list: ItemParam[] = [];
    for (const [id, count] of this.entries()) {
      list.push({ id, count });
    }
    return list;
  }

  static of(...entries: number[]): ItemParamMap {
    const params = new ItemParamMap();
    for (let i = 0; i < entries.length; i++) {
      const itemId = entries[i]!;
      i++;
      if (i < entries.length) {
        params.add(itemId, entries[i]!);
      }
    }
    return params;
  }

  static fromItemParams(items: Iterable<ItemParam>): ItemParamMap {
    const params = new ItemParamMap();
    for (const item of items) {
      params.add(item.id, item.count);
    }
    return params;
  }

  static fromJsonString(jsonString: string): ItemParamMap {
    const params = new ItemParamMap();
    try {
      const parsed: unknown = JSON.parse(jsonString);
      if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [key, value] of Object.entries(parsed)) {
          const itemId = Number.parseInt(key, 10);
          if (Number.isInteger(itemId) && typeof value === 'number' && Number.isInteger(value)) {
            params.add(itemId, value);
          }
        }
      }
    } catch {
      // Match Java: malformed JSON returns an empty map.
    }
    return params;
  }
}

export const EMPTY_ITEM_PARAM_MAP: ItemParamMap = new (class extends ItemParamMap {
  override set(): this {
    return this;
  }

  override put(): number {
    return 0;
  }

  override addTo(): number {
    return 0;
  }

  override delete(): boolean {
    return false;
  }

  override clear(): void {
    // no-op
  }

  override clone(): ItemParamMap {
    return new ItemParamMap();
  }

  override multiply(): ItemParamMap {
    return new ItemParamMap();
  }
})();

/** String keyed map with fastutil `Object2IntMap` default-0 semantics. */
export class String2IntMap implements Iterable<[string, number]> {
  private readonly map = new Map<string, number>();

  constructor(entries?: Iterable<readonly [string, number]>) {
    if (entries) {
      for (const [key, value] of entries) {
        this.map.set(key, value);
      }
    }
  }

  get size(): number {
    return this.map.size;
  }

  isEmpty(): boolean {
    return this.map.size === 0;
  }

  has(key: string): boolean {
    return this.map.has(key);
  }

  get(key: string): number {
    return this.map.get(key) ?? 0;
  }

  set(key: string, value: number): this {
    this.map.set(key, value);
    return this;
  }

  put(key: string, value: number): number {
    const previous = this.map.get(key) ?? 0;
    this.map.set(key, value);
    return previous;
  }

  addTo(key: string, delta: number): number {
    const next = (this.map.get(key) ?? 0) + delta;
    this.map.set(key, next);
    return next;
  }

  delete(key: string): boolean {
    return this.map.delete(key);
  }

  clear(): void {
    this.map.clear();
  }

  keys(): IterableIterator<string> {
    return this.map.keys();
  }

  values(): IterableIterator<number> {
    return this.map.values();
  }

  entries(): IterableIterator<[string, number]> {
    return this.map.entries();
  }

  [Symbol.iterator](): IterableIterator<[string, number]> {
    return this.map.entries();
  }

  clone(): String2IntMap {
    return new String2IntMap(this.map.entries());
  }
}

/**
 * 1-based bitset ported from emu.nebula.util.Bitset.
 * Words are stored as signed 64-bit bigints to preserve Java long semantics.
 */
export class Bitset {
  private data: bigint[];

  constructor(longArray?: readonly bigint[]) {
    this.data = longArray ? longArray.map((value) => BigInt.asIntN(64, BigInt(value))) : [0n];
  }

  getData(): readonly bigint[] {
    return this.data;
  }

  isEmpty(): boolean {
    return this.data.length === 1 && this.data[0] === 0n;
  }

  clear(): void {
    this.data = [0n];
  }

  private static getWordOffset(index: number): number {
    const offset = Math.floor((index - 1) / 64);
    if (offset < 0) {
      throw new RangeError(`Bitset index out of range: ${index}`);
    }
    return offset;
  }

  private static getBitMask(index: number): bigint {
    const position = ((((index - 1) % 64) + 64) % 64) | 0;
    return BigInt.asIntN(64, 1n << BigInt(position));
  }

  isSet(index: number): boolean {
    const offset = Bitset.getWordOffset(index);
    if (offset >= this.data.length) {
      return false;
    }
    const flag = Bitset.getBitMask(index);
    const word = this.data[offset]!;
    return (word & flag) === flag;
  }

  setBit(index: number): void {
    const offset = Bitset.getWordOffset(index);
    while (this.data.length <= offset) {
      this.data.push(0n);
    }
    this.data[offset] = BigInt.asIntN(64, this.data[offset]! | Bitset.getBitMask(index));
  }

  unsetBit(index: number): void {
    const offset = Bitset.getWordOffset(index);
    while (this.data.length <= offset) {
      this.data.push(0n);
    }
    this.data[offset] = BigInt.asIntN(64, this.data[offset]! & ~Bitset.getBitMask(index));
  }

  toByteArray(): Uint8Array {
    const array = new Uint8Array(this.data.length * 8);
    for (let i = 0; i < this.data.length; i++) {
      let value = BigInt.asUintN(64, this.data[i]!);
      for (let x = 7; x >= 0; x--) {
        array[i * 8 + x] = Number(value & 0xffn);
        value >>= 8n;
      }
    }
    return array;
  }

  toBigEndianByteArray(): Uint8Array {
    const array = new Uint8Array(this.data.length * 8);
    for (let i = 0; i < this.data.length; i++) {
      let value = BigInt.asUintN(64, this.data[i]!);
      for (let x = 0; x <= 7; x++) {
        array[i * 8 + x] = Number(value & 0xffn);
        value >>= 8n;
      }
    }
    return array;
  }
}
