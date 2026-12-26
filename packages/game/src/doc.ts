import type { GameDoc } from '@nebula/model';
import { Bitset, IntMap, ItemParamMap, String2IntMap } from '@nebula/shared';

/** Readers for untyped persisted documents: malformed values are skipped, never thrown on. */

export function isDoc(raw: unknown): raw is GameDoc {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw);
}

export function num(raw: unknown, fallback = 0): number {
  if (typeof raw === 'number') return raw;
  return typeof raw === 'bigint' ? Number(raw) : fallback;
}

export function big(raw: unknown, fallback = 0n): bigint {
  if (typeof raw === 'bigint') return raw;
  return typeof raw === 'number' ? BigInt(raw) : fallback;
}

export function numArray(raw: unknown, fallback: number[] = []): number[] {
  return Array.isArray(raw) ? raw.filter((v): v is number => typeof v === 'number') : fallback;
}

export function toIntSet(raw: unknown): Set<number> {
  return new Set(numArray(raw));
}

export function toBitset(raw: unknown): Bitset {
  return new Bitset(Array.isArray(raw) ? raw.map((v) => big(v)) : undefined);
}

export function docArray(raw: unknown): GameDoc[] {
  return Array.isArray(raw) ? raw.filter(isDoc) : [];
}

function* intKeyed(raw: unknown): Generator<[number, unknown]> {
  if (!isDoc(raw)) return;
  for (const [k, v] of Object.entries(raw)) {
    const id = Number(k);
    if (Number.isInteger(id)) yield [id, v];
  }
}

/** Integer-keyed numeric entries of a persisted map. */
export function* numEntries(raw: unknown): Generator<[number, number]> {
  for (const [id, v] of intKeyed(raw)) if (typeof v === 'number') yield [id, v];
}

/** Integer-keyed sub-document entries of a persisted map. */
export function* docEntries(raw: unknown): Generator<[number, GameDoc]> {
  for (const [id, v] of intKeyed(raw)) if (isDoc(v)) yield [id, v];
}

export function toItemParamMap(raw: unknown): ItemParamMap {
  const map = new ItemParamMap();
  for (const [id, v] of numEntries(raw)) map.set(id, v);
  return map;
}

export function toIntMap(raw: unknown): IntMap {
  return new IntMap(numEntries(raw));
}

export function toString2IntMap(raw: unknown): String2IntMap {
  const map = new String2IntMap();
  if (!isDoc(raw)) return map;
  for (const [k, v] of Object.entries(raw)) if (typeof v === 'number') map.set(k, v);
  return map;
}

export function mapToDoc<V>(
  map: { entries(): Iterable<[number | string | bigint, V]> },
  encode: (value: V) => unknown = (v) => v
): GameDoc {
  const doc: GameDoc = {};
  for (const [k, v] of map.entries()) doc[String(k)] = encode(v);
  return doc;
}
