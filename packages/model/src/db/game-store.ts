import { Int32, Long, type Db, type Filter, type UpdateFilter } from 'mongodb';
import { Bitset, IntMap, ItemParamMap, String2IntMap } from '@nebula/shared';
import { deletePlayerCollections } from './collections';
import { encodeBitset, encodeInt32, encodeInt64, encodeIntMap, encodeString2IntMap } from './codecs';
import { DatabaseCounter } from './counter';

const INT32_MIN = -2_147_483_648;
const INT32_MAX = 2_147_483_647;

export interface OpaqueBsonId {
  readonly _bsontype: string;
  toString(): string;
}

export type GameDoc = Record<string, unknown>;
export type GameDocId = number | string | bigint | OpaqueBsonId;

/** Returns true for opaque BSON values (e.g. ObjectId, Binary) preserved verbatim across store boundaries. */
export function isOpaqueBsonId(value: unknown): value is OpaqueBsonId {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Record<string, unknown>)._bsontype === 'string'
  );
}

/** Persistence contract for @nebula/game; MongoDB stays isolated in this file. */
export interface GameStore {
  findOne(collection: string, filter: GameDoc): Promise<GameDoc | null>;
  findMany(
    collection: string,
    filter: GameDoc,
    limit?: number,
    sort?: Record<string, 1 | -1>
  ): Promise<GameDoc[]>;
  replaceOne(collection: string, id: GameDocId, doc: GameDoc): Promise<void>;
  updateFields(collection: string, id: GameDocId, fields: GameDoc): Promise<void>;
  unsetField(collection: string, id: GameDocId, field: string): Promise<void>;
  addToSet(collection: string, id: GameDocId, field: string, value: unknown): Promise<void>;
  deleteOne(collection: string, id: GameDocId): Promise<boolean>;
  deleteMany(collection: string, filter: GameDoc): Promise<number>;
  getNextObjectId(name: string): Promise<number>;
  deletePlayer(uid: number): Promise<void>;
  searchPlayersByName(name: string, excludeUid: number, limit: number): Promise<GameDoc[]>;
}

function encodeId(id: GameDocId): Int32 | Long | string | OpaqueBsonId {
  if (typeof id === 'number') return encodeInt32(id);
  if (typeof id === 'bigint') return encodeInt64(id);
  return id;
}

export function toBsonValue(value: unknown): unknown {
  if (value === null || value === undefined || typeof value === 'boolean' || typeof value === 'string') {
    return value;
  }
  if (typeof value === 'bigint') {
    return encodeInt64(value);
  }
  if (typeof value === 'number') {
    if (!Number.isInteger(value)) {
      return value;
    }
    if (value >= INT32_MIN && value <= INT32_MAX) {
      return encodeInt32(value);
    }
    return encodeInt64(value);
  }
  if (
    value instanceof Int32 ||
    value instanceof Long ||
    value instanceof RegExp ||
    value instanceof Date ||
    value instanceof Uint8Array ||
    isOpaqueBsonId(value)
  ) {
    return value;
  }
  if (value instanceof Bitset) {
    return encodeBitset(value);
  }
  if (value instanceof ItemParamMap || value instanceof IntMap) {
    return encodeIntMap(value);
  }
  if (value instanceof String2IntMap) {
    return encodeString2IntMap(value);
  }
  if (value instanceof Set) {
    return Array.from(value, (entry) => toBsonValue(entry));
  }
  if (value instanceof Map) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of value.entries()) {
      out[String(k)] = toBsonValue(v);
    }
    return out;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => toBsonValue(entry));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = toBsonValue(v);
      }
    }
    return out;
  }
  return value;
}

export function fromBsonValue(value: unknown): unknown {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (value instanceof Int32) {
    return value.value;
  }
  if (value instanceof Long) {
    const big = value.toBigInt();
    const num = Number(big);
    return Number.isSafeInteger(num) ? num : big;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => fromBsonValue(entry));
  }
  const record = value as Record<string, unknown>;
  if (record._bsontype === 'Int32' && typeof record.value === 'number') {
    return record.value;
  }
  if (record._bsontype === 'Long' && typeof record.toBigInt === 'function') {
    const big = (record.toBigInt as () => bigint)();
    const num = Number(big);
    return Number.isSafeInteger(num) ? num : big;
  }
  if (value instanceof Date || value instanceof Uint8Array || isOpaqueBsonId(value)) {
    return value;
  }
  const out: GameDoc = {};
  for (const [k, v] of Object.entries(record)) {
    out[k] = fromBsonValue(v);
  }
  return out;
}

function toBsonFilter(filter: GameDoc): Filter<StoredDoc> {
  return toBsonValue(filter) as Filter<StoredDoc>;
}

/** Escapes regex metacharacters matching PlayerModule.searchPlayersByName. */
export function escapeRegex(input: string): string {
  return input.replace(/([\\.^$|?*+()[\]{}])/g, '\\$1');
}

type StoredDoc = GameDoc & { _id?: Int32 | string | OpaqueBsonId };

export class MongoGameStore implements GameStore {
  private readonly counter: DatabaseCounter;

  constructor(private readonly db: Db) {
    this.counter = new DatabaseCounter(db);
  }

  private col(name: string) {
    return this.db.collection<StoredDoc>(name);
  }

  async findOne(collection: string, filter: GameDoc): Promise<GameDoc | null> {
    const doc = await this.col(collection).findOne(toBsonFilter(filter));
    return doc ? (fromBsonValue(doc) as GameDoc) : null;
  }

  async findMany(
    collection: string,
    filter: GameDoc,
    limit?: number,
    sort?: Record<string, 1 | -1>
  ): Promise<GameDoc[]> {
    let cursor = this.col(collection).find(toBsonFilter(filter));
    if (sort) {
      cursor = cursor.sort(sort);
    }
    if (limit !== undefined && limit > 0) {
      cursor = cursor.limit(limit);
    }
    const docs = await cursor.toArray();
    return docs.map((doc) => fromBsonValue(doc) as GameDoc);
  }

  async replaceOne(collection: string, id: GameDocId, doc: GameDoc): Promise<void> {
    const encoded = toBsonValue(doc) as StoredDoc;
    encoded._id = encodeId(id);
    await this.col(collection).replaceOne({ _id: encodeId(id) }, encoded, { upsert: true });
  }

  async updateFields(collection: string, id: GameDocId, fields: GameDoc): Promise<void> {
    const setDoc: GameDoc = {};
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined) {
        setDoc[key] = toBsonValue(value);
      }
    }
    if (Object.keys(setDoc).length === 0) {
      return;
    }
    await this.col(collection).updateOne({ _id: encodeId(id) }, { $set: setDoc });
  }

  async unsetField(collection: string, id: GameDocId, field: string): Promise<void> {
    await this.col(collection).updateOne({ _id: encodeId(id) }, { $unset: { [field]: '' } });
  }

  async addToSet(collection: string, id: GameDocId, field: string, value: unknown): Promise<void> {
    const operand = Array.isArray(value)
      ? { $each: value.map((entry) => toBsonValue(entry)) }
      : toBsonValue(value);
    const update = { $addToSet: { [field]: operand } } as UpdateFilter<StoredDoc>;
    await this.col(collection).updateOne({ _id: encodeId(id) }, update);
  }

  async deleteOne(collection: string, id: GameDocId): Promise<boolean> {
    const result = await this.col(collection).deleteOne({ _id: encodeId(id) });
    return result.deletedCount > 0;
  }

  async deleteMany(collection: string, filter: GameDoc): Promise<number> {
    const result = await this.col(collection).deleteMany(toBsonFilter(filter));
    return result.deletedCount;
  }

  async getNextObjectId(name: string): Promise<number> {
    return this.counter.getNextObjectId(name);
  }

  async deletePlayer(uid: number): Promise<void> {
    await deletePlayerCollections(this.db, uid);
  }

  async searchPlayersByName(name: string, excludeUid: number, limit: number): Promise<GameDoc[]> {
    const trimmed = name.trim();
    if (trimmed.length === 0 || limit <= 0) {
      return [];
    }
    const filter: Filter<StoredDoc> = {
      name: { $regex: escapeRegex(trimmed), $options: 'i' },
      _id: { $ne: encodeInt32(excludeUid) },
    };
    const docs = await this.col('players').find(filter).limit(limit).toArray();
    return docs.map((doc) => fromBsonValue(doc) as GameDoc);
  }
}

export function createGameStore(db: Db): GameStore {
  return new MongoGameStore(db);
}
