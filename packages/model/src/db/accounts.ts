import { createHash, randomBytes } from 'node:crypto';
import type { Collection, Db } from 'mongodb';
import { newUid } from '@nebula/shared';
import { decodeInt32, decodeInt64Number, encodeInt32, encodeInt64 } from './codecs';

export interface AccountRecord {
  uid: string;
  email: string;
  code: string | null;
  nickname: string;
  picture: string;
  loginToken: string | null;
  gameToken: string | null;
  permissions: string[];
  reservedPlayerUid: number;
  createdAt: number;
}

interface AccountDocument {
  _id: string;
  email?: string;
  code?: string;
  nickname?: string;
  picture?: string;
  loginToken?: string;
  gameToken?: string;
  permissions?: unknown;
  reservedPlayerUid?: unknown;
  createdAt?: unknown;
}

function toMissingString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function toAccountRecord(doc: AccountDocument): AccountRecord {
  const permissions = Array.isArray(doc.permissions)
    ? doc.permissions.filter((permission): permission is string => typeof permission === 'string')
    : [];

  return {
    uid: doc._id,
    email: doc.email ?? '',
    code: typeof doc.code === 'string' ? doc.code : null,
    nickname: doc.nickname ?? '',
    picture: doc.picture ?? '',
    loginToken: toMissingString(doc.loginToken),
    gameToken: toMissingString(doc.gameToken),
    permissions,
    reservedPlayerUid: doc.reservedPlayerUid === undefined ? 0 : decodeInt32(doc.reservedPlayerUid),
    createdAt: doc.createdAt === undefined ? 0 : decodeInt64Number(doc.createdAt),
  };
}

function toAccountDocument(account: AccountRecord): AccountDocument {
  // Field order mirrors Account.java declaration order for readable Morphia diffs.
  const doc: AccountDocument = {
    _id: account.uid,
    email: account.email,
  };
  if (account.code !== null) {
    doc.code = account.code;
  }
  doc.nickname = account.nickname;
  doc.picture = account.picture;
  if (account.loginToken !== null) {
    doc.loginToken = account.loginToken;
  }
  if (account.gameToken !== null) {
    doc.gameToken = account.gameToken;
  }
  doc.permissions = [...account.permissions];
  doc.reservedPlayerUid = encodeInt32(account.reservedPlayerUid);
  doc.createdAt = encodeInt64(account.createdAt);
  return doc;
}

export function createSessionKey(accountUid: string): string {
  const temp = `${accountUid}.${Date.now()}.${randomBytes(64).toString('hex')}`;
  return createHash('sha512').update(temp).digest('base64');
}

/** Account persistence contract; the MongoDB implementation is MongoAccountStore. */
export interface AccountStore {
  getByUid(uid: string): Promise<AccountRecord | null>;
  getByEmail(email: string | null | undefined): Promise<AccountRecord | null>;
  getByLoginToken(token: string | null | undefined): Promise<AccountRecord | null>;
  create(email: string, reservedUid?: number): Promise<AccountRecord | null>;
  save(account: AccountRecord): Promise<void>;
  generateLoginToken(account: AccountRecord): Promise<string>;
  generateGameToken(account: AccountRecord): Promise<string>;
  setNickname(account: AccountRecord, nickname: string): Promise<void>;
  delete(account: AccountRecord): Promise<boolean>;
  list(): Promise<AccountRecord[]>;
}

/** MongoDB access for the account database `accounts` collection. */
export class MongoAccountStore implements AccountStore {
  constructor(private readonly db: Db) {}

  private get collection(): Collection<AccountDocument> {
    return this.db.collection<AccountDocument>('accounts');
  }

  async getByUid(uid: string): Promise<AccountRecord | null> {
    const doc = await this.collection.findOne({ _id: uid });
    return doc ? toAccountRecord(doc) : null;
  }

  async getByEmail(email: string | null | undefined): Promise<AccountRecord | null> {
    if (!email) {
      return null;
    }
    const doc = await this.collection.findOne({ email });
    return doc ? toAccountRecord(doc) : null;
  }

  async getByLoginToken(token: string | null | undefined): Promise<AccountRecord | null> {
    if (!token) {
      return null;
    }
    const doc = await this.collection.findOne({ loginToken: token });
    return doc ? toAccountRecord(doc) : null;
  }

  async create(email: string, reservedUid = 0): Promise<AccountRecord | null> {
    const existing = await this.getByEmail(email);
    if (existing) {
      return null;
    }

    const account: AccountRecord = {
      uid: newUid().toString(),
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
    await this.save(account);
    return account;
  }

  async save(account: AccountRecord): Promise<void> {
    await this.collection.replaceOne({ _id: account.uid }, toAccountDocument(account), { upsert: true });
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
    const result = await this.collection.deleteOne({ _id: account.uid });
    return result.deletedCount > 0;
  }

  async list(): Promise<AccountRecord[]> {
    const docs = await this.collection.find({}).toArray();
    return docs.map(toAccountRecord);
  }
}

export function createAccountStore(db: Db): AccountStore {
  return new MongoAccountStore(db);
}
