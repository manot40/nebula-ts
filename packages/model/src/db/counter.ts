import type { Db } from 'mongodb';
import { decodeInt32 } from './codecs';

export interface CounterDocument {
  _id: string;
  count: number;
}

/** Atomic replacement for Java's synchronized DatabaseCounter.getNextObjectId(). */
export class DatabaseCounter {
  constructor(private readonly db: Db) {}

  async getNextObjectId(name: string): Promise<number> {
    const collection = this.db.collection<CounterDocument>('counters');
    const result = await collection.findOneAndUpdate(
      { _id: name },
      [
        {
          $set: {
            count: { $add: [{ $ifNull: ['$count', 10000] }, 1] },
          },
        },
      ],
      { upsert: true, returnDocument: 'after' }
    );

    if (!result) {
      throw new Error(`Failed to allocate MongoDB counter '${name}'`);
    }

    return decodeInt32(result.count);
  }
}
