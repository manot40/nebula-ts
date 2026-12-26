import { describe, expect, test } from 'bun:test';
import { Int32, ObjectId, type Db } from 'mongodb';
import { MongoGameStore, PLAYER_COLLECTIONS } from '../src/index';

interface RecordedCall {
  collection: string;
  op: string;
  args: unknown[];
}

function createFakeDb(): { db: Db; calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];
  const db = {
    collection(name: string) {
      return {
        async findOne(filter: unknown) {
          calls.push({ collection: name, op: 'findOne', args: [filter] });
          return { _id: new Int32(10001), name: 'Alpha' };
        },
        find(filter: unknown) {
          calls.push({ collection: name, op: 'find', args: [filter] });
          const cursor = {
            limit(n: number) {
              calls.push({ collection: name, op: 'limit', args: [n] });
              return cursor;
            },
            async toArray() {
              return [{ _id: new Int32(10002), name: 'Beta' }];
            },
          };
          return cursor;
        },
        async replaceOne(filter: unknown, doc: unknown, options: unknown) {
          calls.push({ collection: name, op: 'replaceOne', args: [filter, doc, options] });
          return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
        },
        async updateOne(filter: unknown, update: unknown, options?: unknown) {
          calls.push({ collection: name, op: 'updateOne', args: [filter, update, options] });
          return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
        },
        async deleteOne(filter: unknown) {
          calls.push({ collection: name, op: 'deleteOne', args: [filter] });
          return { acknowledged: true, deletedCount: 1 };
        },
        async deleteMany(filter: unknown) {
          calls.push({ collection: name, op: 'deleteMany', args: [filter] });
          return { acknowledged: true, deletedCount: 2 };
        },
        async findOneAndUpdate(filter: unknown, update: unknown, options: unknown) {
          calls.push({ collection: name, op: 'findOneAndUpdate', args: [filter, update, options] });
          return { _id: 'Player', count: new Int32(10001) };
        },
      };
    },
  } as unknown as Db;

  return { db, calls };
}

describe('MongoGameStore', () => {
  test('encodes integer _id and delegates CRUD and dot-path updates', async () => {
    const { db, calls } = createFakeDb();
    const store = new MongoGameStore(db);

    const found = await store.findOne('players', { _id: 10001 });
    expect(found).toEqual({ _id: 10001, name: 'Alpha' });
    const findFilter = calls[0]!.args[0] as Record<string, unknown>;
    expect(findFilter._id).toBeInstanceOf(Int32);

    await store.replaceOne('players', 10001, { _id: 10001, name: 'Alpha' });
    const replaceCall = calls.find((c) => c.op === 'replaceOne')!;
    expect((replaceCall.args[0] as Record<string, unknown>)._id).toBeInstanceOf(Int32);
    expect(replaceCall.args[2]).toEqual({ upsert: true });

    await store.updateFields('players', 10001, { 'newbieInfo.101': 5, level: 2 });
    const updateCall = calls.find((c) => c.op === 'updateOne')!;
    expect(updateCall.args[1]).toEqual({
      $set: { 'newbieInfo.101': new Int32(5), level: new Int32(2) },
    });

    await store.unsetField('players', 10001, 'newbieInfo');
    const unsetCall = calls.filter((c) => c.op === 'updateOne')[1]!;
    expect(unsetCall.args[1]).toEqual({ $unset: { newbieInfo: '' } });

    await store.addToSet('progress', 10001, 'starTowerLog', 101);
    const addCall = calls.filter((c) => c.op === 'updateOne')[2]!;
    expect(addCall.args[1]).toEqual({ $addToSet: { starTowerLog: new Int32(101) } });

    await store.addToSet('progress', 10001, 'claimedFateCardQuests', [1, 2]);
    const addManyCall = calls.filter((c) => c.op === 'updateOne')[3]!;
    expect(addManyCall.args[1]).toEqual({
      $addToSet: { claimedFateCardQuests: { $each: [new Int32(1), new Int32(2)] } },
    });

    expect(await store.getNextObjectId('Player')).toBe(10001);
  });

  test('deletes all player collections and escapes regex in searchPlayersByName', async () => {
    const { db, calls } = createFakeDb();
    const store = new MongoGameStore(db);

    await store.deletePlayer(42);
    expect(calls.length).toBe(PLAYER_COLLECTIONS.length);

    calls.length = 0;
    const results = await store.searchPlayersByName('a.b*(c)', 10001, 5);
    expect(results).toEqual([{ _id: 10002, name: 'Beta' }]);
    const findCall = calls.find((c) => c.op === 'find')!;
    expect(findCall.args[0]).toEqual({
      name: { $regex: 'a\\.b\\*\\(c\\)', $options: 'i' },
      _id: { $ne: new Int32(10001) },
    });
    expect(calls.find((c) => c.op === 'limit')?.args[0]).toBe(5);
  });

  test('preserves BSON ObjectId and Date through replaceOne and findOne', async () => {
    const stored = new Map<string, Record<string, unknown>>();
    const db = {
      collection() {
        return {
          async replaceOne(_filter: unknown, doc: Record<string, unknown>) {
            stored.set(String(doc._id), doc);
            return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
          },
          async findOne(filter: Record<string, unknown>) {
            return stored.get(String(filter._id)) ?? null;
          },
        };
      },
    } as unknown as Db;

    const store = new MongoGameStore(db);
    const oid = new ObjectId('507f1f77bcf86cd799439011');
    const createdAt = new Date('2026-01-02T03:04:05.000Z');

    await store.replaceOne('characters', oid, { _id: oid, charId: 103, createdAt });
    const raw = stored.get(oid.toString())!;
    expect(raw._id).toBeInstanceOf(ObjectId);
    expect(raw.createdAt).toBeInstanceOf(Date);

    const loaded = await store.findOne('characters', { _id: oid });
    expect(loaded).not.toBeNull();
    expect(loaded!._id).toBeInstanceOf(ObjectId);
    expect(loaded!._id).toEqual(oid);
    expect(loaded!.createdAt).toBeInstanceOf(Date);
    expect(loaded!.createdAt).toEqual(createdAt);
  });
});
