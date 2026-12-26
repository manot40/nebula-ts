import type { GameDoc, GameDocId, GameStore } from '@nebula/model';

type BufferedOp =
  | { op: 'updateFields'; collection: string; id: GameDocId; fields: GameDoc }
  | { op: 'replaceOne'; collection: string; id: GameDocId; doc: GameDoc }
  | { op: 'unsetField'; collection: string; id: GameDocId; field: string }
  | { op: 'addToSet'; collection: string; id: GameDocId; field: string; value: unknown }
  | { op: 'deleteOne'; collection: string; id: GameDocId };

function docKey(collection: string, id: GameDocId): string {
  if (typeof id === 'number') return `${collection}\0n:${id}`;
  if (typeof id === 'bigint') return `${collection}\0b:${id}`;
  if (typeof id === 'string') return `${collection}\0s:${id}`;
  return `${collection}\0o:${id._bsontype}:${id.toString()}`;
}

/** MongoDB rejects a $set that holds both a path and one of its ancestors (e.g. `a` and `a.b`). */
function hasPathConflict(existing: GameDoc, incoming: GameDoc): boolean {
  const existingPaths = Object.keys(existing);
  return Object.keys(incoming).some((path) =>
    existingPaths.some((other) => path.startsWith(`${other}.`) || other.startsWith(`${path}.`))
  );
}

/**
 * Buffers write operations during a flush batch, coalescing per-(collection, id)
 * ops and committing distinct documents concurrently via Promise.all.
 * Outside a batch, every call passes straight through to the inner GameStore.
 */
export class WriteBatcher implements GameStore {
  private buffering = false;
  private buckets = new Map<string, BufferedOp[]>();

  constructor(private readonly inner: GameStore) {}

  beginBatch(): void {
    this.buffering = true;
  }

  endBatch(): void {
    this.buffering = false;
  }

  get hasPending(): boolean {
    return this.buckets.size > 0;
  }

  async commit(): Promise<unknown[]> {
    if (this.buckets.size === 0) return [];
    const pending = this.buckets;
    this.buckets = new Map();

    const errors: unknown[] = [];
    await Promise.all(
      [...pending.values()].map(async (ops) => {
        for (const entry of ops) {
          try {
            await this.execute(entry);
          } catch (error) {
            errors.push(error);
          }
        }
      })
    );
    return errors;
  }

  private async commitOrThrow(): Promise<void> {
    const errors = await this.commit();
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) throw new AggregateError(errors, `${errors.length} queued writes failed`);
  }

  private execute(entry: BufferedOp): Promise<unknown> {
    switch (entry.op) {
      case 'updateFields':
        return this.inner.updateFields(entry.collection, entry.id, entry.fields);
      case 'replaceOne':
        return this.inner.replaceOne(entry.collection, entry.id, entry.doc);
      case 'unsetField':
        return this.inner.unsetField(entry.collection, entry.id, entry.field);
      case 'addToSet':
        return this.inner.addToSet(entry.collection, entry.id, entry.field, entry.value);
      case 'deleteOne':
        return this.inner.deleteOne(entry.collection, entry.id);
    }
  }

  private getBucket(key: string): BufferedOp[] {
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = [];
      this.buckets.set(key, bucket);
    }
    return bucket;
  }

  async findOne(collection: string, filter: GameDoc): Promise<GameDoc | null> {
    if (this.buffering) await this.commitOrThrow();
    return this.inner.findOne(collection, filter);
  }

  async findMany(
    collection: string,
    filter: GameDoc,
    limit?: number,
    sort?: Record<string, 1 | -1>
  ): Promise<GameDoc[]> {
    if (this.buffering) await this.commitOrThrow();
    return this.inner.findMany(collection, filter, limit, sort);
  }

  async replaceOne(collection: string, id: GameDocId, doc: GameDoc): Promise<void> {
    if (!this.buffering) return this.inner.replaceOne(collection, id, doc);
    this.buckets.set(docKey(collection, id), [{ op: 'replaceOne', collection, id, doc }]);
  }

  async updateFields(collection: string, id: GameDocId, fields: GameDoc): Promise<void> {
    if (!this.buffering) return this.inner.updateFields(collection, id, fields);
    if (Object.keys(fields).length === 0) return;
    const bucket = this.getBucket(docKey(collection, id));
    const last = bucket[bucket.length - 1];
    if (last?.op === 'updateFields' && !hasPathConflict(last.fields, fields)) {
      Object.assign(last.fields, fields);
      return;
    }
    bucket.push({ op: 'updateFields', collection, id, fields: { ...fields } });
  }

  async unsetField(collection: string, id: GameDocId, field: string): Promise<void> {
    if (!this.buffering) return this.inner.unsetField(collection, id, field);
    const bucket = this.getBucket(docKey(collection, id));
    const last = bucket[bucket.length - 1];
    if (last?.op === 'updateFields' && field in last.fields) {
      delete last.fields[field];
      if (Object.keys(last.fields).length === 0) {
        bucket.pop();
      }
    }
    bucket.push({ op: 'unsetField', collection, id, field });
  }

  async addToSet(collection: string, id: GameDocId, field: string, value: unknown): Promise<void> {
    if (!this.buffering) return this.inner.addToSet(collection, id, field, value);
    this.getBucket(docKey(collection, id)).push({ op: 'addToSet', collection, id, field, value });
  }

  async deleteOne(collection: string, id: GameDocId): Promise<boolean> {
    if (!this.buffering) return this.inner.deleteOne(collection, id);
    this.buckets.set(docKey(collection, id), [{ op: 'deleteOne', collection, id }]);
    return true;
  }

  async deleteMany(collection: string, filter: GameDoc): Promise<number> {
    if (this.buffering) await this.commitOrThrow();
    return this.inner.deleteMany(collection, filter);
  }

  async getNextObjectId(name: string): Promise<number> {
    if (this.buffering) await this.commitOrThrow();
    return this.inner.getNextObjectId(name);
  }

  async deletePlayer(uid: number): Promise<void> {
    if (this.buffering) await this.commitOrThrow();
    return this.inner.deletePlayer(uid);
  }

  async searchPlayersByName(name: string, excludeUid: number, limit: number): Promise<GameDoc[]> {
    if (this.buffering) await this.commitOrThrow();
    return this.inner.searchPlayersByName(name, excludeUid, limit);
  }
}
