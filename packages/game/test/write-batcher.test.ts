import { describe, expect, test } from 'bun:test';
import type { GameDoc, GameDocId, GameStore } from '@nebula/model';
import { WriteBatcher } from '../src/player/write-batcher';

interface RecordedCall {
  op: string;
  collection?: string;
  id?: GameDocId;
  fields?: GameDoc;
  doc?: GameDoc;
  field?: string;
  value?: unknown;
}

function makeMockStore(hooks?: {
  onOp?: (call: RecordedCall) => Promise<void> | void;
  findOneResult?: GameDoc | null;
}) {
  const calls: RecordedCall[] = [];
  const inner: GameStore = {
    async findOne(collection, filter) {
      const call: RecordedCall = { op: 'findOne', collection, fields: filter };
      calls.push(call);
      await hooks?.onOp?.(call);
      return hooks?.findOneResult ?? null;
    },
    async findMany(collection, filter) {
      const call: RecordedCall = { op: 'findMany', collection, fields: filter };
      calls.push(call);
      await hooks?.onOp?.(call);
      return [];
    },
    async replaceOne(collection, id, doc) {
      const call: RecordedCall = { op: 'replaceOne', collection, id, doc };
      calls.push(call);
      await hooks?.onOp?.(call);
    },
    async updateFields(collection, id, fields) {
      const call: RecordedCall = { op: 'updateFields', collection, id, fields };
      calls.push(call);
      await hooks?.onOp?.(call);
    },
    async unsetField(collection, id, field) {
      const call: RecordedCall = { op: 'unsetField', collection, id, field };
      calls.push(call);
      await hooks?.onOp?.(call);
    },
    async addToSet(collection, id, field, value) {
      const call: RecordedCall = { op: 'addToSet', collection, id, field, value };
      calls.push(call);
      await hooks?.onOp?.(call);
    },
    async deleteOne(collection, id) {
      const call: RecordedCall = { op: 'deleteOne', collection, id };
      calls.push(call);
      await hooks?.onOp?.(call);
      return true;
    },
    async deleteMany(collection, filter) {
      const call: RecordedCall = { op: 'deleteMany', collection, fields: filter };
      calls.push(call);
      await hooks?.onOp?.(call);
      return 0;
    },
    async getNextObjectId(name) {
      const call: RecordedCall = { op: 'getNextObjectId', field: name };
      calls.push(call);
      await hooks?.onOp?.(call);
      return 1;
    },
    async deletePlayer(uid) {
      const call: RecordedCall = { op: 'deletePlayer', id: uid };
      calls.push(call);
      await hooks?.onOp?.(call);
    },
    async searchPlayersByName(name) {
      const call: RecordedCall = { op: 'searchPlayersByName', field: name };
      calls.push(call);
      await hooks?.onOp?.(call);
      return [];
    },
  };
  return { inner, calls };
}

describe('WriteBatcher', () => {
  test('coalesces consecutive updateFields on the same (collection, id) with later values winning', async () => {
    const { inner, calls } = makeMockStore();
    const batcher = new WriteBatcher(inner);

    batcher.beginBatch();
    await batcher.updateFields('inventory', 1001, { 'items.1': 5, 'items.2': 3 });
    await batcher.updateFields('inventory', 1001, { 'items.1': 8, 'resources.10': 20 });
    expect(calls).toHaveLength(0);

    const errors = await batcher.commit();
    batcher.endBatch();

    expect(errors).toHaveLength(0);
    expect(calls).toEqual([
      {
        op: 'updateFields',
        collection: 'inventory',
        id: 1001,
        fields: { 'items.1': 8, 'items.2': 3, 'resources.10': 20 },
      },
    ]);
  });

  test('never merges a path with its ancestor into one updateFields', async () => {
    const { inner, calls } = makeMockStore();
    const batcher = new WriteBatcher(inner);

    batcher.beginBatch();
    await batcher.updateFields('inventory', 1, { 'items.1': 5, shopBuyCount: {} });
    await batcher.updateFields('inventory', 1, { 'shopBuyCount.5': 1 });
    await batcher.updateFields('inventory', 1, { shopBuyCount: { 6: 1 } });
    // A shared name prefix is not an ancestor, so this still merges.
    await batcher.updateFields('inventory', 1, { shopBuyCountTotal: 2 });
    await batcher.commit();
    batcher.endBatch();

    expect(calls.map((c) => c.fields)).toEqual([
      { 'items.1': 5, shopBuyCount: {} },
      { 'shopBuyCount.5': 1 },
      { shopBuyCount: { 6: 1 }, shopBuyCountTotal: 2 },
    ]);
  });

  test('distinguishes number, bigint, string, and opaque BSON doc IDs', async () => {
    const { inner, calls } = makeMockStore();
    const batcher = new WriteBatcher(inner);
    const opaque = { _bsontype: 'ObjectId', toString: () => '1' };

    batcher.beginBatch();
    await batcher.updateFields('items', 1, { a: 1 });
    await batcher.updateFields('items', 1n, { b: 2 });
    await batcher.updateFields('items', '1', { c: 3 });
    await batcher.updateFields('items', opaque, { d: 4 });
    await batcher.commit();
    batcher.endBatch();

    expect(calls).toHaveLength(4);
  });

  test('replaceOne supersedes earlier ops on the same doc, while later updateFields stays after it', async () => {
    const { inner, calls } = makeMockStore();
    const batcher = new WriteBatcher(inner);

    batcher.beginBatch();
    await batcher.updateFields('quests', 1001, { 'list.1': { progress: 1 } });
    await batcher.unsetField('quests', 1001, 'list.2');
    await batcher.addToSet('quests', 1001, 'tags', 'a');
    await batcher.replaceOne('quests', 1001, { _id: 1001, list: {} });
    await batcher.updateFields('quests', 1001, { dailyShopReward: true });
    await batcher.commit();
    batcher.endBatch();

    expect(calls).toEqual([
      { op: 'replaceOne', collection: 'quests', id: 1001, doc: { _id: 1001, list: {} } },
      { op: 'updateFields', collection: 'quests', id: 1001, fields: { dailyShopReward: true } },
    ]);
  });

  test('unsetField removes matching key from preceding updateFields and preserves order after unsetField', async () => {
    const { inner, calls } = makeMockStore();
    const batcher = new WriteBatcher(inner);

    batcher.beginBatch();
    // Case 1: single key in preceding updateFields -> dropped entirely
    await batcher.updateFields('inventory', 1, { 'items.5': 1 });
    await batcher.unsetField('inventory', 1, 'items.5');
    // Followed by re-setting the same key -> must stay ordered after unsetField
    await batcher.updateFields('inventory', 1, { 'items.5': 9 });

    // Case 2: one of multiple keys removed from preceding updateFields
    await batcher.updateFields('inventory', 2, { 'items.5': 1, 'items.6': 2 });
    await batcher.unsetField('inventory', 2, 'items.5');

    await batcher.commit();
    batcher.endBatch();

    const doc1 = calls.filter((c) => c.id === 1);
    expect(doc1).toEqual([
      { op: 'unsetField', collection: 'inventory', id: 1, field: 'items.5' },
      { op: 'updateFields', collection: 'inventory', id: 1, fields: { 'items.5': 9 } },
    ]);

    const doc2 = calls.filter((c) => c.id === 2);
    expect(doc2).toEqual([
      { op: 'updateFields', collection: 'inventory', id: 2, fields: { 'items.6': 2 } },
      { op: 'unsetField', collection: 'inventory', id: 2, field: 'items.5' },
    ]);
  });

  test('deleteOne supersedes earlier ops on the same doc', async () => {
    const { inner, calls } = makeMockStore();
    const batcher = new WriteBatcher(inner);

    batcher.beginBatch();
    await batcher.updateFields('builds', 10n, { name: 'old' });
    await batcher.replaceOne('builds', 10n, { _id: 10n, name: 'mid' });
    const deleted = await batcher.deleteOne('builds', 10n);
    expect(deleted).toBe(true);
    await batcher.commit();
    batcher.endBatch();

    expect(calls).toEqual([{ op: 'deleteOne', collection: 'builds', id: 10n }]);
  });

  test('runs distinct (collection, id) buckets concurrently while keeping each bucket sequential', async () => {
    let activeTotal = 0;
    let peakTotal = 0;
    const activeByDoc = new Map<string, number>();
    const peakByDoc = new Map<string, number>();

    const { inner } = makeMockStore({
      async onOp(call) {
        const key = `${call.collection}:${String(call.id)}`;
        activeTotal++;
        peakTotal = Math.max(peakTotal, activeTotal);
        const docActive = (activeByDoc.get(key) ?? 0) + 1;
        activeByDoc.set(key, docActive);
        peakByDoc.set(key, Math.max(peakByDoc.get(key) ?? 0, docActive));

        await Promise.resolve();
        await Promise.resolve();

        activeTotal--;
        activeByDoc.set(key, (activeByDoc.get(key) ?? 1) - 1);
      },
    });

    const batcher = new WriteBatcher(inner);
    batcher.beginBatch();
    await batcher.updateFields('players', 1, { exp: 10 });
    await batcher.updateFields('inventory', 1, { 'items.1': 5 });
    await batcher.unsetField('inventory', 1, 'items.2');
    await batcher.updateFields('inventory', 1, { 'items.3': 7 });
    await batcher.replaceOne('achievements', 1, { _id: 1 });
    await batcher.commit();
    batcher.endBatch();

    expect(peakTotal).toBe(3);
    expect(peakByDoc.get('inventory:1')).toBe(1);
    expect(peakByDoc.get('players:1')).toBe(1);
    expect(peakByDoc.get('achievements:1')).toBe(1);
  });

  test('barrier methods flush buffered writes first and abort if flush throws', async () => {
    const { inner, calls } = makeMockStore();
    const batcher = new WriteBatcher(inner);

    batcher.beginBatch();
    await batcher.updateFields('inventory', 1, { 'items.1': 5 });
    await batcher.deleteMany('items', { playerUid: 1 });
    await batcher.findOne('players', { _id: 1 });
    batcher.endBatch();

    expect(calls.map((c) => c.op)).toEqual(['updateFields', 'deleteMany', 'findOne']);

    const failing = makeMockStore({
      async onOp(call) {
        if (call.op === 'updateFields') throw new Error('flush failed');
      },
    });
    const failingBatcher = new WriteBatcher(failing.inner);
    failingBatcher.beginBatch();
    await failingBatcher.updateFields('inventory', 1, { 'items.1': 5 });
    await expect(failingBatcher.deleteMany('items', { playerUid: 1 })).rejects.toThrow('flush failed');
    failingBatcher.endBatch();

    expect(failing.calls.map((c) => c.op)).toEqual(['updateFields']);
  });

  test('errors from one bucket do not block other buckets and failed writes are not retried', async () => {
    const { inner, calls } = makeMockStore({
      async onOp(call) {
        if (call.collection === 'bad') throw new Error('boom');
      },
    });
    const batcher = new WriteBatcher(inner);

    batcher.beginBatch();
    await batcher.updateFields('bad', 1, { x: 1 });
    await batcher.updateFields('good', 1, { y: 2 });
    const errors = await batcher.commit();
    expect(errors).toHaveLength(1);
    expect((errors[0] as Error).message).toBe('boom');
    expect(calls.map((c) => c.collection)).toContain('good');

    calls.length = 0;
    const errors2 = await batcher.commit();
    batcher.endBatch();
    expect(errors2).toHaveLength(0);
    expect(calls).toHaveLength(0);
  });

  test('outside a batch, calls pass straight through to inner store', async () => {
    const { inner, calls } = makeMockStore();
    const batcher = new WriteBatcher(inner);

    await batcher.updateFields('inventory', 1, { 'items.1': 1 });
    await batcher.updateFields('inventory', 1, { 'items.2': 2 });
    expect(calls).toHaveLength(2);
  });
});
