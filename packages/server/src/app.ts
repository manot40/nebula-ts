import { getMsgIdName } from '@nebula/proto';
import {
  createAccountStore,
  createDatabaseClient,
  createGameStore,
  loadGameData,
  type AccountStore,
  type DatabaseClient,
} from '@nebula/model';
import { CommandManager, generateHandbook } from '@nebula/game';
import {
  ConsoleLogSink,
  FileLogSink,
  GAME_VERSION,
  configureLogging,
  createLogger,
  loadRegionConfig,
  regionKeys,
  type AppConfig,
  type Logger,
  type LogSink,
} from '@nebula/shared';
import { CleanupStack } from './cleanup';
import type { CliOptions } from './cli';
import { startServerConsole } from './console';
import { serverTypeRunsGame, serverTypeRunsLogin, type AppServices } from './context';
import { loadRedeemCodes } from './handlers/mall';
import { gameRoutes, HEALTHZ, loginRoutes, type HttpRoute } from './http/routes';
import { createHttpServer } from './http/server';
import { createGameModules } from './modules';
import { PatchListManager } from './patchlist';

/** How long in-flight requests may finish before their connections are closed. */
const DRAIN_TIMEOUT_MS = 10_000;

export interface App {
  readonly port: number;
  /** Attaches the command console. Does nothing on login-only servers, which have no commands to run. */
  startConsole(onSigint: () => void): Promise<void>;
  /** Stops everything in reverse boot order. Safe to call repeatedly. */
  stop(reason: string): Promise<void>;
}

export interface AppOverrides {
  readonly createDatabase?: (config: AppConfig) => DatabaseClient;
  readonly log?: Logger;
}

async function createBootLogger(config: AppConfig, writeLine: (line: string) => void): Promise<Logger> {
  const sinks: LogSink[] = [new ConsoleLogSink(writeLine)];
  try {
    const fileSink = new FileLogSink({ dir: './logs', file: 'latest.log' });
    await fileSink.init();
    sinks.push(fileSink);
  } catch {
    // Continue with console logging only if the log file cannot be opened.
  }

  configureLogging({
    level: config.logOptions.level,
    sinks,
    packets: config.logOptions.packets,
    msgIdName: getMsgIdName,
  });
  return createLogger('Nebula');
}

/** Logs a failed boot step under its own scope, then lets it abort the boot. */
async function bootStep<T>(log: Logger, failure: string, step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (error) {
    log.error(failure, error);
    throw error;
  }
}

async function stopHttpServer(server: ReturnType<typeof createHttpServer>): Promise<void> {
  const timer = setTimeout(() => void server.stop(true), DRAIN_TIMEOUT_MS);
  try {
    await server.stop();
  } finally {
    clearTimeout(timer);
  }
}

interface GameServices extends AppServices {
  readonly commandManager: CommandManager;
}

/** Loads game data and starts the modules, tick loop and commands. Login-only servers skip all of it. */
async function startGame(deps: {
  config: AppConfig;
  db: DatabaseClient;
  accountStore: AccountStore;
  patchList: PatchListManager;
  log: Logger;
  cleanup: CleanupStack;
  writeHandbook: boolean;
  getHttpPort: () => number;
}): Promise<GameServices> {
  const { config, db, accountStore, patchList, log, cleanup } = deps;

  const gameDataLog = log.child('GameData');
  const { gameData, counts } = await bootStep(gameDataLog, 'Failed to load game data', () =>
    loadGameData({ resourceDir: config.resourceDir })
  );
  gameDataLog.info(`Loaded ${counts.length} game data tables`);

  if (deps.writeHandbook) {
    try {
      await generateHandbook(gameData, config.resourceDir, config.language);
      gameDataLog.info('Generated Nebula Handbook');
    } catch (error) {
      gameDataLog.error('Failed to generate handbook', error);
    }
  }

  const gameStore = createGameStore(db.gameDb);
  const modules = createGameModules({ config, gameData, gameStore, accountStore, log });
  cleanup.defer('game loop', () => modules.gameContext.stop());
  modules.gameContext.start();

  const commandManager = new CommandManager({
    config,
    gameData,
    gameStore,
    accountStore,
    playerModule: modules.playerModule,
    banModule: modules.banModule,
    reloadPatchList: () => patchList.reload(),
    getHttpInfo: () => ({
      scheme: config.httpServer.useSSL ? 'https' : 'http',
      address: config.httpServer.publicAddress,
      port: config.httpServer.publicPort || deps.getHttpPort(),
    }),
    log: log.child('Command'),
  });

  return {
    ...modules,
    config,
    log,
    gameData,
    gameStore,
    accountStore,
    commandManager,
    redeemCodes: loadRedeemCodes(),
  };
}

/** Boots the server. If any step fails, whatever was already opened is released before rejecting. */
export async function createApp(
  options: CliOptions,
  config: AppConfig,
  overrides: AppOverrides = {}
): Promise<App> {
  let writeConsoleLine = (line: string): void => {
    process.stdout.write(`${line}\n`);
  };
  const log = overrides.log ?? (await createBootLogger(config, (line) => writeConsoleLine(line)));
  const cleanup = new CleanupStack(log);
  cleanup.defer('logger', async () => {
    await log.flush();
    await log.close();
  });

  try {
    log.info(`Starting Nebula ${GAME_VERSION}`);

    const { serverType, noHandbook } = options;
    const runsGame = serverTypeRunsGame(serverType);
    const region = await loadRegionConfig(config.region);
    const dataVersion = config.customDataVersion > 0 ? config.customDataVersion : region.dataVersion;
    log.info(`Game version: ${GAME_VERSION}.${dataVersion} (${region.name.toUpperCase()})`);

    const db = (overrides.createDatabase ?? createDatabaseClient)(config);
    cleanup.defer('database', () => db.close());
    const dbLog = log.child('Database');
    await bootStep(dbLog, 'Unable to start the database(s).', () => db.connect(dbLog));

    const patchList = new PatchListManager(config.patchListPath, dataVersion, log.child('PatchList'));
    await patchList.reload();

    const accountStore = createAccountStore(db.accountDb);
    const crypto = regionKeys(config.region);
    const routes: HttpRoute[] = [HEALTHZ];
    if (serverTypeRunsLogin(serverType))
      routes.push(...loginRoutes({ config, accountStore, patchList, crypto }));

    let httpPort = config.httpServer.bindPort;
    let game: GameServices | null = null;
    if (runsGame) {
      game = await startGame({
        config,
        db,
        accountStore,
        patchList,
        log,
        cleanup,
        writeHandbook: !noHandbook,
        getHttpPort: () => httpPort,
      });
      routes.push(...gameRoutes({ ...game, db, crypto }));
    }

    const httpLog = log.child('Server');
    const server = await bootStep(httpLog, 'Failed to start HTTP server', async () =>
      createHttpServer({ config, log, routes })
    );
    cleanup.defer('HTTP server', () => stopHttpServer(server));
    httpPort = server.port ?? httpPort;
    httpLog.info(`Http Server started on ${httpPort}`);

    if (runsGame) {
      log.info('Nebula is a free server software.');
    }

    let stopping: Promise<void> | null = null;
    return {
      port: httpPort,
      async startConsole(onSigint) {
        if (game === null) {
          return;
        }
        const { commandManager, playerModule } = game;
        const serverConsole = await startServerConsole({
          commandManager,
          log,
          onSigint,
          getOnlineUids: () => [...playerModule.getCachedPlayers().keys()],
        });
        cleanup.defer('console', () => serverConsole.close());
        writeConsoleLine = (line) => serverConsole.writeLine(line);
      },
      stop(reason) {
        if (stopping === null) {
          log.info(`Shutting down (${reason})`);
          stopping = cleanup.run();
        }
        return stopping;
      },
    };
  } catch (error) {
    await cleanup.run();
    throw error;
  }
}
