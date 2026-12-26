import { existsSync } from 'node:fs';
import path from 'node:path';
import { create, fromBinary, toBinary, type DescMessage, type MessageShape } from '@bufbuild/protobuf';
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
} from '@nebula/model';
import {
  ActivityModule,
  BanModule,
  CommandManager,
  GachaModule,
  GameContext,
  JointDrillModule,
  MallLoginActivity,
  PayModule,
  PlayerModule,
  ScoreBossModule,
  TraceHuntModule,
  TutorialModule,
  type Player,
} from '@nebula/game';
import {
  Bitset,
  IntMap,
  ItemParamMap,
  String2IntMap,
  createLogger,
  loadConfig,
  type AppConfig,
} from '@nebula/shared';
import { createHandlerRegistry, type HandlerRegistry } from '../src/handlers/registry';
import { GameSession } from '../src/session';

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

  async findMany(collection: string, filter: GameDoc, limit?: number): Promise<GameDoc[]> {
    const out: GameDoc[] = [];
    for (const doc of this.col(collection).values()) {
      if (Object.entries(filter).every(([k, v]) => doc[k] === v)) {
        out.push(cloneValue(doc) as GameDoc);
        if (limit !== undefined && out.length >= limit) break;
      }
    }
    return out;
  }

  async replaceOne(collection: string, id: GameDocId, doc: GameDoc): Promise<void> {
    const cloned = cloneValue(doc) as GameDoc;
    cloned._id = id;
    this.col(collection).set(String(id), cloned);
  }

  async updateFields(collection: string, id: GameDocId, fields: GameDoc): Promise<void> {
    const m = this.col(collection);
    const key = String(id);
    const doc = m.get(key) ?? { _id: id };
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
    const doc = m.get(key) ?? { _id: id };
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

export interface PacketResponse {
  readonly msgId: number;
  readonly payload: Uint8Array;
  parse<Desc extends DescMessage>(schema: Desc): MessageShape<Desc>;
}

export interface HarnessRuntime {
  readonly config: AppConfig;
  readonly gameData: GameData;
  readonly accountStore: InMemoryAccountStore;
  readonly gameStore: InMemoryGameStore;
  readonly gameContext: GameContext<GameSession>;
  readonly playerModule: PlayerModule;
  readonly banModule: BanModule;
  readonly tutorialModule: TutorialModule;
  readonly gachaModule: GachaModule;
  readonly jointDrillModule: JointDrillModule;
  readonly activityModule: ActivityModule;
  readonly scoreBossModule: ScoreBossModule;
  readonly traceHuntModule: TraceHuntModule;
  readonly payModule: PayModule;
  readonly commandManager: CommandManager;
  readonly handlers: HandlerRegistry;
}

let cachedGameData: GameData | null = null;
let accountSeq = 0;

export class PacketTestClient {
  constructor(
    readonly runtime: HarnessRuntime,
    readonly account: AccountRecord,
    public session: GameSession,
    public player: Player
  ) {}

  async send<Desc extends DescMessage>(
    reqMsgId: number,
    schema?: Desc,
    message?: MessageShape<Desc>
  ): Promise<PacketResponse> {
    const body = schema && message ? toBinary(schema, message) : new Uint8Array(0);
    const handler = this.runtime.handlers.get(reqMsgId);
    if (!handler) {
      throw new Error(`No handler registered for msgId=${reqMsgId}`);
    }
    const raw = await handler.handle(this.session, body);
    await this.session.afterResponse();
    if (!raw || raw.length < 2) {
      throw new Error(`Empty/short packet for msgId=${reqMsgId}`);
    }
    const msgId = ((raw[0]! << 8) | raw[1]!) & 0xffff;
    const payload = raw.subarray(2);
    return {
      msgId,
      payload,
      parse<S extends DescMessage>(respSchema: S): MessageShape<S> {
        return fromBinary(respSchema, payload);
      },
    };
  }

  async sendEmpty(reqMsgId: number): Promise<PacketResponse> {
    return this.send(reqMsgId);
  }

  async relog(): Promise<Player> {
    await this.player.afterResponse();
    this.session.clearPlayer();
    this.runtime.playerModule.removeFromCache(this.player);

    const next = new GameSession();
    const ok = await next.login(this.account.loginToken ?? '', {
      accountStore: this.runtime.accountStore,
      playerModule: this.runtime.playerModule,
      config: this.runtime.config,
    });
    if (!ok || !next.player) {
      throw new Error(`Failed to relog ${this.account.email}`);
    }
    this.session = next;
    this.player = next.player as Player;
    return this.player;
  }
}

export const PacketTestHarness = {
  async createRuntime(overrides: Record<string, string> = {}, skipIntro = true): Promise<HarnessRuntime> {
    const resourceDir = resolveResourceDir();
    if (!resourceDir) {
      throw new Error('resources/bin not found; set NEBULA_RESOURCE_DIR');
    }
    if (!cachedGameData) {
      const loaded = await loadGameData({
        resourceDir,
        defsDir: path.resolve(import.meta.dir, '../../../defs'),
      });
      cachedGameData = loaded.gameData;
    }

    const config = loadConfig(
      {
        NEBULA_DB_ACCOUNT_URL: 'mongodb://localhost:27017/nebula',
        NEBULA_DB_GAME_URL: 'mongodb://localhost:27017/nebula',
        NEBULA_LOG_PACKETS: 'false',
        NEBULA_LOG_LEVEL: 'error',
        ...overrides,
      },
      { game: { skipIntro } }
    );
    const log = createLogger('Test', { sinks: [], level: 'error' });
    const accountStore = new InMemoryAccountStore();
    const gameStore = new InMemoryGameStore();
    const gameContext = new GameContext<GameSession>({
      dailyResetHour: config.serverOptions.dailyResetHour,
      sessionTimeoutSeconds: config.serverOptions.sessionTimeout,
    });
    let jointDrillModuleRef: JointDrillModule | undefined;
    let activityModuleRef: ActivityModule | undefined;
    let scoreBossModuleRef: ScoreBossModule | undefined;
    let traceHuntModuleRef: TraceHuntModule | undefined;
    const playerModule = new PlayerModule({
      gameStore,
      gameData: cachedGameData,
      config,
      getAccountByUid: (uid) => Promise.resolve(accountStore.accounts.get(uid) ?? null),
      getScoreBossControlId: () => scoreBossModuleRef?.getControlId() ?? 1,
      getTraceHuntControlId: () => traceHuntModuleRef?.getControlId() ?? 1,
      getJointDrillModule: () => jointDrillModuleRef,
      getActivityModule: () => activityModuleRef,
    });
    const gachaModule = new GachaModule(cachedGameData, gameStore);
    const tutorialModule = new TutorialModule({ gameData: cachedGameData });
    const jointDrillModule = new JointDrillModule({ gameData: cachedGameData, gameStore, config, log });
    const activityModule = new ActivityModule({ jointDrillModule, log });
    const scoreBossModule = new ScoreBossModule({ gameData: cachedGameData, gameStore, config });
    const traceHuntModule = new TraceHuntModule({ gameData: cachedGameData });
    jointDrillModuleRef = jointDrillModule;
    activityModuleRef = activityModule;
    scoreBossModuleRef = scoreBossModule;
    traceHuntModuleRef = traceHuntModule;
    gameContext.onDayRollover = () => {
      scoreBossModule.updateSeason();
      traceHuntModule.updateControl();
    };
    const banModule = new BanModule({
      gameStore,
      getPlayer: (uid) => playerModule.getPlayer(uid),
      getOnlinePlayers: () => playerModule.getCachedPlayers().values(),
      log,
    });
    const payModule = new PayModule({
      httpBindPort: config.httpServer.bindPort,
      getMallLoginActivity: (player, activityId) =>
        player.activityManager.getActivity(MallLoginActivity, activityId) ?? undefined,
    });

    const commandManager = new CommandManager({
      config,
      gameData: cachedGameData,
      gameStore,
      accountStore,
      playerModule,
      banModule,
      log,
    });

    const handlers = createHandlerRegistry({
      gameContext,
      gameData: cachedGameData,
      config,
      accountStore,
      playerModule,
      banModule,
      tutorialModule,
      gachaModule,
      jointDrillModule,
      activityModule,
      scoreBossModule,
      traceHuntModule,
      payModule,
      commandManager,
      log,
    } as never);

    return {
      config,
      gameData: cachedGameData,
      accountStore,
      gameStore,
      gameContext,
      playerModule,
      banModule,
      tutorialModule,
      gachaModule,
      jointDrillModule,
      activityModule,
      scoreBossModule,
      traceHuntModule,
      payModule,
      commandManager,
      handlers,
    };
  },

  async createClient(runtime?: HarnessRuntime): Promise<PacketTestClient> {
    const rt = runtime ?? (await PacketTestHarness.createRuntime());
    const email = `test-${++accountSeq}@nebula.test`;
    const account = await rt.accountStore.create(email);
    if (!account) throw new Error(`Failed to create account ${email}`);
    const token = await rt.accountStore.generateLoginToken(account);

    const session = new GameSession();
    const ok = await session.login(token, {
      accountStore: rt.accountStore,
      playerModule: rt.playerModule,
      config: rt.config,
    });
    if (!ok || !session.player) {
      throw new Error(`Failed to login test session for ${email}`);
    }
    return new PacketTestClient(rt, account, session, session.player as Player);
  },
};

export { create };
