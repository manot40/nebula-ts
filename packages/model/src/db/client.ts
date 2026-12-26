import { MongoClient, MongoServerError, type Db } from 'mongodb';
import type { AppConfig, Logger } from '@nebula/shared';

export interface IndexSpec {
  readonly collection: string;
  readonly key: Record<string, 1 | -1>;
  readonly name?: string;
}

export const ACCOUNT_INDEXES: readonly IndexSpec[] = [
  { collection: 'accounts', key: { email: 1 } },
  { collection: 'accounts', key: { loginToken: 1 } },
  { collection: 'accounts', key: { gameToken: 1 } },
];

export const GAME_INDEXES: readonly IndexSpec[] = [
  { collection: 'players', key: { accountUid: 1 } },
  { collection: 'players', key: { remoteToken: 1 } },
  { collection: 'characters', key: { playerUid: 1 } },
  { collection: 'discs', key: { playerUid: 1 } },
  { collection: 'items', key: { playerUid: 1 } },
  { collection: 'resources', key: { playerUid: 1 } },
  { collection: 'friendships', key: { playerUid: 1 } },
  { collection: 'friendships', key: { friendUid: 1 } },
  { collection: 'presets', key: { playerUid: 1 } },
  { collection: 'builds', key: { playerUid: 1 } },
  { collection: 'joint_drill_rank', key: { activityId: 1 } },
  { collection: 'score_boss_rank', key: { controlId: 1, score: -1 } },
  { collection: 'gacha_history', key: { playerUid: 1 } },
  { collection: 'gacha_history', key: { type: 1 } },
  { collection: 'gacha_history', key: { time: 1 } },
];

function isMongoErrorCode(error: unknown, code: number): boolean {
  return error instanceof MongoServerError && error.code === code;
}

async function createIndexes(db: Db, specs: readonly IndexSpec[]): Promise<void> {
  await Promise.all(
    specs.map((spec) =>
      db.collection(spec.collection).createIndex(spec.key, spec.name ? { name: spec.name } : {})
    )
  );
}

async function ensureDbIndexes(db: Db, specs: readonly IndexSpec[], log?: Logger): Promise<void> {
  try {
    await createIndexes(db, specs);
  } catch (error) {
    if (isMongoErrorCode(error, 85)) {
      log?.warn('MongoDB index conflict (code 85); dropping indexes and retrying');
      const collections = [...new Set(specs.map((spec) => spec.collection))];
      await Promise.all(
        collections.map(async (name) => {
          try {
            await db.collection(name).dropIndexes();
          } catch (dropError) {
            if (!isMongoErrorCode(dropError, 26)) {
              throw dropError;
            }
          }
        })
      );
      await createIndexes(db, specs);
      return;
    }
    throw error;
  }
}

export interface DatabaseClientOptions {
  maxPoolSize?: number;
  serverSelectionTimeoutMS?: number;
}

/**
 * Owns the account and game MongoDB connections. When `useSameDatabase` is
 * true both handles share one MongoClient and one database (Java parity).
 */
export class DatabaseClient {
  readonly accountClient: MongoClient;
  readonly gameClient: MongoClient;
  readonly accountDb: Db;
  readonly gameDb: Db;
  private closed = false;

  constructor(config: AppConfig, options: DatabaseClientOptions = {}) {
    const clientOptions = {
      maxPoolSize: options.maxPoolSize ?? 20,
      minPoolSize: 0,
      maxIdleTimeMS: 30_000,
      serverSelectionTimeoutMS: options.serverSelectionTimeoutMS ?? 5_000,
    };

    this.accountClient = new MongoClient(config.accountDatabase.uri, clientOptions);

    if (config.useSameDatabase) {
      this.gameClient = this.accountClient;
      this.accountDb = this.accountClient.db(config.accountDatabase.collection);
      this.gameDb = this.accountDb;
    } else {
      this.gameClient = new MongoClient(config.gameDatabase.uri, clientOptions);
      this.accountDb = this.accountClient.db(config.accountDatabase.collection);
      this.gameDb = this.gameClient.db(config.gameDatabase.collection);
    }
  }

  async ensureIndexes(log?: Logger): Promise<void> {
    await ensureDbIndexes(this.accountDb, ACCOUNT_INDEXES, log);
    await ensureDbIndexes(this.gameDb, GAME_INDEXES, log);
  }

  async connect(log?: Logger): Promise<void> {
    await this.accountClient.connect();
    if (this.gameClient !== this.accountClient) {
      await this.gameClient.connect();
    }
    await this.ensureIndexes(log);
  }

  async close(): Promise<void> {
    if (this.closed) {
      return;
    }
    this.closed = true;
    if (this.gameClient === this.accountClient) {
      await this.accountClient.close();
    } else {
      await Promise.all([this.accountClient.close(), this.gameClient.close()]);
    }
  }
}

export function createDatabaseClient(config: AppConfig, options?: DatabaseClientOptions): DatabaseClient {
  return new DatabaseClient(config, options);
}
