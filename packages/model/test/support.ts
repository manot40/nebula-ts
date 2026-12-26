import { existsSync } from 'node:fs';
import path from 'node:path';
import { Bitset, IntMap, ItemParamMap, String2IntMap, loadConfig, type AppConfig } from '@nebula/shared';
import {
  createSessionKey,
  isOpaqueBsonId,
  loadGameData,
  type AccountRecord,
  type AccountStore,
  type GameData,
  type GameDoc,
  type GameDocId,
  type GameStore,
} from '../src/index';

function cloneValue(value: unknown): unknown {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (value instanceof Date) {
    return new Date(value.getTime());
  }
  if (value instanceof Uint8Array) {
    return new Uint8Array(value);
  }
  if (isOpaqueBsonId(value)) {
    return value;
  }
  if (value instanceof Bitset) {
    return [...value.getData()];
  }
  if (value instanceof ItemParamMap || value instanceof IntMap) {
    const out: GameDoc = {};
    for (const [k, v] of value.entries()) out[String(k)] = v;
    return out;
  }
  if (value instanceof String2IntMap) {
    const out: GameDoc = {};
    for (const [k, v] of value.entries()) out[k] = v;
    return out;
  }
  if (value instanceof Set) {
    return Array.from(value, (v) => cloneValue(v));
  }
  if (value instanceof Map) {
    const out: GameDoc = {};
    for (const [k, v] of value.entries()) out[String(k)] = cloneValue(v);
    return out;
  }
  if (Array.isArray(value)) {
    return value.map((v) => cloneValue(v));
  }
  const out: GameDoc = {};
  for (const [k, v] of Object.entries(value as GameDoc)) {
    if (v !== undefined) out[k] = cloneValue(v);
  }
  return out;
}

function setDotPath(target: GameDoc, key: string, value: unknown): void {
  const parts = key.split('.');
  let cur = target;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i]!;
    if (typeof cur[p] !== 'object' || cur[p] === null || Array.isArray(cur[p])) {
      cur[p] = {};
    }
    cur = cur[p] as GameDoc;
  }
  cur[parts[parts.length - 1]!] = cloneValue(value);
}

function deleteDotPath(target: GameDoc, key: string): void {
  const parts = key.split('.');
  let cur: GameDoc = target;
  for (let i = 0; i < parts.length - 1; i++) {
    const next = cur[parts[i]!];
    if (typeof next !== 'object' || next === null || Array.isArray(next)) return;
    cur = next as GameDoc;
  }
  delete cur[parts[parts.length - 1]!];
}

export class InMemoryAccountStore implements AccountStore {
  readonly accounts = new Map<string, AccountRecord>();
  private counter = 0;

  async getByUid(uid: string): Promise<AccountRecord | null> {
    return this.accounts.get(uid) ?? null;
  }

  async getByEmail(email: string | null | undefined): Promise<AccountRecord | null> {
    if (!email) return null;
    for (const a of this.accounts.values()) if (a.email === email) return a;
    return null;
  }

  async getByLoginToken(token: string | null | undefined): Promise<AccountRecord | null> {
    if (!token) return null;
    for (const a of this.accounts.values()) if (a.loginToken === token) return a;
    return null;
  }

  async create(email: string, reservedUid = 0): Promise<AccountRecord | null> {
    if ((await this.getByEmail(email)) !== null) return null;
    this.counter++;
    const account: AccountRecord = {
      uid: String(100000 + this.counter),
      email,
      code: null,
      nickname: '',
      picture: '',
      loginToken: null,
      gameToken: null,
      permissions: [],
      reservedPlayerUid: reservedUid,
      createdAt: Math.floor(Date.now() / 1000),
    };
    this.accounts.set(account.uid, account);
    return account;
  }

  async save(account: AccountRecord): Promise<void> {
    this.accounts.set(account.uid, account);
  }

  async generateLoginToken(account: AccountRecord): Promise<string> {
    account.loginToken = createSessionKey(account.uid);
    await this.save(account);
    return account.loginToken;
  }

  async generateGameToken(account: AccountRecord): Promise<string> {
    account.gameToken = createSessionKey(account.uid);
    await this.save(account);
    return account.gameToken;
  }

  async setNickname(account: AccountRecord, nickname: string): Promise<void> {
    account.nickname = nickname;
    await this.save(account);
  }

  async delete(account: AccountRecord): Promise<boolean> {
    return this.accounts.delete(account.uid);
  }

  async list(): Promise<AccountRecord[]> {
    return [...this.accounts.values()];
  }
}

export class InMemoryGameStore implements GameStore {
  private readonly collections = new Map<string, Map<string, GameDoc>>();
  private seq = 10000;

  private col(name: string): Map<string, GameDoc> {
    let m = this.collections.get(name);
    if (!m) {
      m = new Map();
      this.collections.set(name, m);
    }
    return m;
  }

  async findOne(collection: string, filter: GameDoc): Promise<GameDoc | null> {
    for (const doc of this.col(collection).values()) {
      if (Object.entries(filter).every(([k, v]) => doc[k] === v)) {
        return cloneValue(doc) as GameDoc;
      }
    }
    return null;
  }

  async findMany(
    collection: string,
    filter: GameDoc,
    limit?: number,
    sort?: Record<string, 1 | -1>
  ): Promise<GameDoc[]> {
    const out: GameDoc[] = [];
    for (const doc of this.col(collection).values()) {
      if (Object.entries(filter).every(([k, v]) => doc[k] === v)) {
        out.push(cloneValue(doc) as GameDoc);
      }
    }
    for (const [key, dir] of Object.entries(sort ?? {}).reverse()) {
      out.sort((a, b) => dir * (Number(a[key]) - Number(b[key])));
    }
    return out.slice(0, limit);
  }

  async replaceOne(collection: string, id: GameDocId, doc: GameDoc): Promise<void> {
    const cloned = cloneValue(doc) as GameDoc;
    cloned._id = id;
    this.col(collection).set(String(id), cloned);
  }

  async updateFields(collection: string, id: GameDocId, fields: GameDoc): Promise<void> {
    const m = this.col(collection);
    const key = String(id);
    const doc = m.get(key);
    if (!doc) return; // MongoGameStore does not upsert here either
    for (const [k, v] of Object.entries(fields)) {
      if (v !== undefined) setDotPath(doc, k, v);
    }
    m.set(key, doc);
  }

  async unsetField(collection: string, id: GameDocId, field: string): Promise<void> {
    const doc = this.col(collection).get(String(id));
    if (doc) deleteDotPath(doc, field);
  }

  async addToSet(collection: string, id: GameDocId, field: string, value: unknown): Promise<void> {
    const m = this.col(collection);
    const key = String(id);
    const doc = m.get(key);
    if (!doc) return; // MongoGameStore does not upsert here either
    const existing = Array.isArray(doc[field]) ? (doc[field] as unknown[]) : [];
    const items = Array.isArray(value) ? value : [value];
    for (const item of items) {
      if (!existing.includes(item)) existing.push(cloneValue(item));
    }
    doc[field] = existing;
    m.set(key, doc);
  }

  async deleteOne(collection: string, id: GameDocId): Promise<boolean> {
    return this.col(collection).delete(String(id));
  }

  async deleteMany(collection: string, filter: GameDoc): Promise<number> {
    const m = this.col(collection);
    let count = 0;
    for (const [k, doc] of m.entries()) {
      if (Object.entries(filter).every(([fk, fv]) => doc[fk] === fv)) {
        m.delete(k);
        count++;
      }
    }
    return count;
  }

  async getNextObjectId(_name: string): Promise<number> {
    return ++this.seq;
  }

  async deletePlayer(uid: number): Promise<void> {
    for (const [name, m] of this.collections.entries()) {
      m.delete(String(uid));
      for (const [k, doc] of m.entries()) {
        if (doc.playerUid === uid || (name === 'friendships' && doc.friendUid === uid)) {
          m.delete(k);
        }
      }
    }
  }

  async searchPlayersByName(name: string, excludeUid: number, limit: number): Promise<GameDoc[]> {
    const trimmed = name.trim();
    if (!trimmed || limit <= 0) return [];
    const re = new RegExp(trimmed.replace(/([\\.^$|?*+()[\]{}])/g, '\\$1'), 'i');
    const out: GameDoc[] = [];
    for (const doc of this.col('players').values()) {
      if (doc._id !== excludeUid && typeof doc.name === 'string' && re.test(doc.name)) {
        out.push(cloneValue(doc) as GameDoc);
        if (out.length >= limit) break;
      }
    }
    return out;
  }
}

export function resolveResourceDir(): string | null {
  const candidates = [
    process.env.NEBULA_RESOURCE_DIR,
    path.resolve(import.meta.dir, '../../../../resources'),
    path.resolve(import.meta.dir, '../../../../Nebula/resources'),
  ];
  for (const candidate of candidates) {
    if (candidate && existsSync(path.join(candidate, 'bin'))) {
      return candidate;
    }
  }
  return null;
}

let loaded: ReturnType<typeof loadGameData> | undefined;

/** Real client data, loaded once per test run and shared: treat as read-only. */
export function testLoad(): ReturnType<typeof loadGameData> {
  const resourceDir = resolveResourceDir();
  if (!resourceDir) throw new Error('resources/bin not found; set NEBULA_RESOURCE_DIR');
  return (loaded ??= loadGameData({ resourceDir, defsDir: path.resolve(import.meta.dir, '../../../defs') }));
}

export const testGameData = async (): Promise<GameData> => (await testLoad()).gameData;

export function testConfig(
  env: Record<string, string> = {},
  file: Parameters<typeof loadConfig>[1] = {}
): AppConfig {
  return loadConfig(
    {
      NEBULA_DB_ACCOUNT_URL: 'mongodb://localhost:27017/nebula',
      NEBULA_DB_GAME_URL: 'mongodb://localhost:27017/nebula',
      NEBULA_LOG_LEVEL: 'error',
      ...env,
    },
    file
  );
}
