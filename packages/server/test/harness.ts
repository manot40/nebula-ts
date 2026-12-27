import {
  create,
  fromBinary,
  toBinary,
  type DescMessage,
  type MessageInitShape,
  type MessageShape,
} from '@bufbuild/protobuf';
import type { AccountRecord } from '@nebula/model';
import { CommandManager, type Player } from '@nebula/game';
import { createLogger, type LogEntry } from '@nebula/shared';
import type { RedeemCodeEntry } from '../src/handlers/mall';
import { createHandlerRegistry, type HandlerRegistry } from '../src/handlers/registry';
import type { AppServices } from '../src/context';
import { createGameModules } from '../src/modules';
import { createPacketDispatcher, type PacketDispatcher } from '../src/packet/dispatcher';
import { GameSession } from '../src/session';
import { InMemoryAccountStore, InMemoryGameStore, testConfig, testGameData } from '../../model/test/support';

export interface PacketResponse {
  readonly msgId: number;
  readonly payload: Uint8Array;
  parse<Desc extends DescMessage>(schema: Desc): MessageShape<Desc>;
}

export interface HarnessRuntime extends AppServices {
  readonly accountStore: InMemoryAccountStore;
  readonly gameStore: InMemoryGameStore;
  readonly commandManager: CommandManager;
  readonly redeemCodes: Map<string, RedeemCodeEntry>;
  readonly handlers: HandlerRegistry;
  readonly dispatcher: PacketDispatcher;
  /** Errors the dispatcher swallowed; `send` rethrows them so tests still fail loudly. */
  readonly dispatchErrors: string[];
}

let accountSeq = 0;
let defaultRuntime: Promise<HarnessRuntime> | undefined;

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
    message?: MessageInitShape<Desc>
  ): Promise<PacketResponse> {
    const body = schema && message ? toBinary(schema, create(schema, message)) : new Uint8Array(0);
    const raw = await this.runtime.dispatcher.dispatch(this.session, reqMsgId, body);
    const errors = this.runtime.dispatchErrors.splice(0);
    if (errors.length > 0) {
      throw new Error(errors.join('\n'));
    }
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
    const gameData = await testGameData();
    const config = testConfig({ NEBULA_LOG_PACKETS: 'false', ...overrides }, { game: { skipIntro } });
    const log = createLogger('Test', { sinks: [], level: 'error' });
    const accountStore = new InMemoryAccountStore();
    const gameStore = new InMemoryGameStore();
    const modules = createGameModules({ config, gameData, gameStore, accountStore, log });
    const commandManager = new CommandManager({
      config,
      gameData,
      gameStore,
      accountStore,
      playerModule: modules.playerModule,
      banModule: modules.banModule,
      log,
    });

    const redeemCodes = new Map<string, RedeemCodeEntry>();
    const services = {
      ...modules,
      config,
      gameData,
      gameStore,
      accountStore,
      commandManager,
      redeemCodes,
      log,
    };
    const handlers = createHandlerRegistry(services);
    const dispatchErrors: string[] = [];
    const dispatchLog = createLogger('Dispatch', {
      level: 'warn',
      sinks: [{ write: (entry: LogEntry) => void dispatchErrors.push(entry.message) }],
    });
    const dispatcher = createPacketDispatcher(handlers, dispatchLog);

    return { ...services, handlers, dispatcher, dispatchErrors };
  },

  async createClient(runtime?: HarnessRuntime): Promise<PacketTestClient> {
    // Share one runtime across default createClient() calls; tests mutating runtime state pass createRuntime().
    const rt = runtime ?? (await (defaultRuntime ??= PacketTestHarness.createRuntime()));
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
