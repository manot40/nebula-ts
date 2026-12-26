import { describe, expect, test } from 'bun:test';
import { Int32, Long, type Db } from 'mongodb';
import { loadConfig } from '@nebula/shared';
import {
  ACCOUNT_COLLECTIONS,
  DatabaseClient,
  DatabaseCounter,
  MongoAccountStore,
  PLAYER_COLLECTIONS,
  PLAYER_COLLECTION_NAMES,
  createSessionKey,
  deletePlayerCollections,
} from '../src/index';

describe('PLAYER_COLLECTIONS registry', () => {
  test('covers all per-player collections without duplicates', () => {
    expect(new Set(PLAYER_COLLECTION_NAMES).size).toBe(PLAYER_COLLECTIONS.length);
    expect(PLAYER_COLLECTION_NAMES).toEqual([
      'players',
      'inventory',
      'formations',
      'mailbox',
      'progress',
      'gacha',
      'story',
      'quests',
      'agents',
      'trace_hunts',
      'achievements',
      'activity',
      'dorm',
      'soldier',
      'battlepass',
      'joint_drill_rank',
      'score_boss_rank',
      'characters',
      'discs',
      'items',
      'resources',
      'builds',
      'presets',
      'gacha_history',
      'friendships',
    ]);
    expect(ACCOUNT_COLLECTIONS).toEqual({ accounts: 'accounts', counters: 'counters' });
  });

  test('deletePlayerCollections issues Java-equivalent cleanup filters', async () => {
    interface Call {
      collection: string;
      op: 'deleteOne' | 'deleteMany';
      filter: Record<string, unknown>;
    }
    const calls: Call[] = [];
    const fakeDb = {
      collection(name: string) {
        return {
          async deleteOne(filter: Record<string, unknown>) {
            calls.push({ collection: name, op: 'deleteOne', filter });
            return { acknowledged: true, deletedCount: 1 };
          },
          async deleteMany(filter: Record<string, unknown>) {
            calls.push({ collection: name, op: 'deleteMany', filter });
            return { acknowledged: true, deletedCount: 1 };
          },
        };
      },
    } as unknown as Db;

    await deletePlayerCollections(fakeDb, 42);
    expect(calls.length).toBe(PLAYER_COLLECTIONS.length);

    const players = calls.find((call) => call.collection === 'players')!;
    expect(players.op).toBe('deleteOne');
    expect(players.filter._id).toBeInstanceOf(Int32);
    expect((players.filter._id as Int32).value).toBe(42);

    const characters = calls.find((call) => call.collection === 'characters')!;
    expect(characters.op).toBe('deleteMany');
    expect(characters.filter.playerUid).toBeInstanceOf(Int32);
    expect((characters.filter.playerUid as Int32).value).toBe(42);

    const friendships = calls.find((call) => call.collection === 'friendships')!;
    expect(friendships.op).toBe('deleteMany');
    const or = friendships.filter.$or as Record<string, Int32>[];
    expect(or.map((entry) => Object.keys(entry))).toEqual([['playerUid'], ['friendUid']]);
    expect(or.every((entry) => Object.values(entry)[0]!.value === 42)).toBe(true);

    const jointDrill = calls.find((call) => call.collection === 'joint_drill_rank')!;
    expect(jointDrill.op).toBe('deleteOne');
    expect((jointDrill.filter._id as Int32).value).toBe(42);
  });
});

describe('DatabaseCounter', () => {
  test('uses atomic pipeline upsert starting at 10000', async () => {
    let capturedFilter: unknown;
    let capturedUpdate: unknown;
    let capturedOptions: unknown;

    const fakeCollection = {
      async findOneAndUpdate(filter: unknown, update: unknown, options: unknown) {
        capturedFilter = filter;
        capturedUpdate = update;
        capturedOptions = options;
        return { _id: 'Player', count: new Int32(10001) };
      },
    };
    const fakeDb = {
      collection(name: string) {
        expect(name).toBe('counters');
        return fakeCollection;
      },
    } as unknown as Db;

    const counter = new DatabaseCounter(fakeDb);
    expect(await counter.getNextObjectId('Player')).toBe(10001);
    expect(capturedFilter).toEqual({ _id: 'Player' });
    expect(capturedUpdate).toEqual([{ $set: { count: { $add: [{ $ifNull: ['$count', 10000] }, 1] } } }]);
    expect(capturedOptions).toEqual({ upsert: true, returnDocument: 'after' });
  });
});

describe('DatabaseClient wiring', () => {
  test('shares handles when DB URLs match and splits them otherwise', async () => {
    const sameConfig = loadConfig(
      {
        NEBULA_DB_ACCOUNT_URL: 'mongodb://localhost:27017/nebula',
        NEBULA_DB_GAME_URL: 'mongodb://localhost:27017/nebula',
      },
      {}
    );
    const same = new DatabaseClient(sameConfig);
    expect(same.accountClient).toBe(same.gameClient);
    expect(same.accountDb).toBe(same.gameDb);
    expect(same.accountDb.databaseName).toBe('nebula');
    await same.close();

    const splitConfig = loadConfig(
      {
        NEBULA_DB_ACCOUNT_URL: 'mongodb://localhost:27017/accounts',
        NEBULA_DB_GAME_URL: 'mongodb://localhost:27017/game',
      },
      {}
    );
    const split = new DatabaseClient(splitConfig);
    expect(split.accountClient).not.toBe(split.gameClient);
    expect(split.accountDb).not.toBe(split.gameDb);
    expect(split.accountDb.databaseName).toBe('accounts');
    expect(split.gameDb.databaseName).toBe('game');
    await split.close();
  });
});

class FakeCollection {
  docs: Record<string, unknown>[] = [];

  constructor(private readonly name: string) {}

  checkName(): void {
    expect(this.name).toBe('accounts');
  }

  async findOne(filter: Record<string, unknown>): Promise<Record<string, unknown> | null> {
    this.checkName();
    return (
      this.docs.find((doc) => Object.entries(filter).every(([key, value]) => doc[key] === value)) ?? null
    );
  }

  async replaceOne(
    filter: Record<string, unknown>,
    doc: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    this.checkName();
    const index = this.docs.findIndex((existing) => existing._id === filter._id);
    if (index >= 0) {
      this.docs[index] = doc;
    } else {
      this.docs.push(doc);
    }
    return { acknowledged: true, matchedCount: index >= 0 ? 1 : 0, modifiedCount: index >= 0 ? 1 : 0 };
  }

  async deleteOne(filter: Record<string, unknown>): Promise<{ acknowledged: boolean; deletedCount: number }> {
    this.checkName();
    const before = this.docs.length;
    this.docs = this.docs.filter((doc) => doc._id !== filter._id);
    return { acknowledged: true, deletedCount: before - this.docs.length };
  }

  find(): { toArray(): Promise<Record<string, unknown>[]> } {
    this.checkName();
    return { toArray: async () => [...this.docs] };
  }
}

describe('MongoAccountStore / Morphia document parity', () => {
  test('maps Java account documents and persists Morphia-compatible BSON field types', async () => {
    const collection = new FakeCollection('accounts');
    collection.docs.push({
      _id: '9001',
      email: 'java@example.com',
      nickname: '',
      picture: '',
      permissions: ['player.*'],
      reservedPlayerUid: new Int32(7),
      createdAt: Long.fromNumber(1700000000),
    });
    const fakeDb = { collection: () => collection } as unknown as Db;
    const store = new MongoAccountStore(fakeDb);

    const account = await store.getByEmail('java@example.com');
    expect(account).toEqual({
      uid: '9001',
      email: 'java@example.com',
      code: null,
      nickname: '',
      picture: '',
      loginToken: null,
      gameToken: null,
      permissions: ['player.*'],
      reservedPlayerUid: 7,
      createdAt: 1700000000,
    });

    const token = await store.generateLoginToken(account!);
    expect(token.length).toBe(88);
    expect(account!.loginToken).toBe(token);
    expect(collection.docs[0]!.loginToken).toBe(token);

    const byToken = await store.getByLoginToken(token);
    expect(byToken?.uid).toBe('9001');

    await store.setNickname(account!, 'Renamed');
    expect((await store.getByEmail('java@example.com'))?.nickname).toBe('Renamed');

    const created = await store.create('new@example.com');
    expect(created).not.toBeNull();
    expect(created!.email).toBe('new@example.com');
    expect(created!.uid).toMatch(/^\d+$/);
    expect(await store.create('new@example.com')).toBeNull();

    const createdDoc = collection.docs.find((doc) => doc.email === 'new@example.com')!;
    expect(createdDoc.reservedPlayerUid).toBeInstanceOf(Int32);
    expect((createdDoc.reservedPlayerUid as Int32).value).toBe(0);
    expect(createdDoc.createdAt).toBeInstanceOf(Long);
    expect(createdDoc.permissions).toEqual([]);
    expect('code' in createdDoc).toBe(false);
    expect('loginToken' in createdDoc).toBe(false);
    expect('gameToken' in createdDoc).toBe(false);

    expect((await store.list()).length).toBe(2);
    expect(await store.delete(created!)).toBe(true);
    expect((await store.list()).length).toBe(1);
    expect(await store.getByEmail('missing@example.com')).toBeNull();
    expect(await store.getByEmail('')).toBeNull();
    expect(await store.getByLoginToken('')).toBeNull();
  });

  test('createSessionKey generates unique SHA-512 base64 tokens', () => {
    const first = createSessionKey('123');
    const second = createSessionKey('123');
    expect(first).not.toBe(second);
    expect(first.length).toBe(88);
    expect(Buffer.from(first, 'base64').length).toBe(64);
  });
});
