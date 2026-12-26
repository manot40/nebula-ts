import type { BaseDef } from './base';

/** Numeric-keyed resource table ported from emu.nebula.data.DataTable. */
export class DataTable<T extends BaseDef> implements Iterable<T> {
  private readonly map = new Map<number, T>();

  add(res: T): void {
    let key = res.getId();
    if (res.hasSecondaryKey()) {
      key = (key << 16) + res.getSecondaryId();
    }
    this.map.set(key, res);
  }

  contains(id: number): boolean {
    return this.map.has(id);
  }

  containsKey(id: number): boolean {
    return this.map.has(id);
  }

  has(id: number): boolean {
    return this.map.has(id);
  }

  size(): number {
    return this.map.size;
  }

  get(id: number, secondaryId?: number): T | undefined {
    const key = secondaryId === undefined ? id : (id << 16) + secondaryId;
    return this.map.get(key);
  }

  keys(): IterableIterator<number> {
    return this.map.keys();
  }

  values(): IterableIterator<T> {
    return this.map.values();
  }

  entries(): IterableIterator<[number, T]> {
    return this.map.entries();
  }

  [Symbol.iterator](): IterableIterator<T> {
    return this.map.values();
  }
}
