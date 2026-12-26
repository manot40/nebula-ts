import { getMsgIdName } from '@nebula/proto';
import {
  createAccountStore,
  createDatabaseClient,
  createGameStore,
  loadGameData,
  type DatabaseClient,
} from '@nebula/model';
import { CommandManager as GameCommandManager, generateHandbook } from '@nebula/game';
import {
  ConsoleLogSink,
  FileLogSink,
  GAME_VERSION,
  configureLogging,
  createLogger,
  loadConfig,
  loadRegionConfig,
  regionKeys,
  type AppConfig,
  type Logger,
  type LogSink,
} from '@nebula/shared';
import { startServerConsole, type ServerConsole } from './console';
import { ServerType, serverTypeRunsGame, type HttpContext } from './context';
import { createHttpServer } from './http';
import { createGameModules } from './modules';
import { PatchListManager } from './patchlist';

export interface CliOptions {
  readonly serverType: ServerType;
  readonly noHandbook: boolean;
}

export interface ConsoleGateOptions {
  readonly stdinIsTTY: boolean;
  readonly stdoutIsTTY: boolean;
  readonly noHandbook: boolean;
  readonly env?: Readonly<Record<string, string | undefined>>;
}

export function parseCliArgs(args: readonly string[]): CliOptions {
  let serverType = ServerType.BOTH;
  let noHandbook = false;
  for (const arg of args) {
    if (arg === '--login') {
      serverType = ServerType.LOGIN;
    } else if (arg === '--game') {
      serverType = ServerType.GAME;
    } else if (arg === '--nohandbook' || arg === '--skiphandbook') {
      noHandbook = true;
    }
  }
  return { serverType, noHandbook };
}

export function parseServerType(args: readonly string[]): ServerType {
  return parseCliArgs(args).serverType;
}

export function shouldStartConsole(options: ConsoleGateOptions): boolean {
  if (!options.stdinIsTTY || !options.stdoutIsTTY) {
    return false;
  }
  if (options.noHandbook) {
    return false;
  }
  const env = options.env;
  if (env?.['TERM'] === 'dumb') {
    return false;
  }
  if (env?.['CI'] === 'true' || env?.['CI'] === '1') {
    return false;
  }
  return true;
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

export async function main(args: readonly string[] = process.argv.slice(2)): Promise<void> {
  let writeConsoleLine = (line: string): void => {
    process.stdout.write(`${line}\n`);
  };

  let config: AppConfig;
  try {
    config = loadConfig();
  } catch (error) {
    createLogger('Config').error('Invalid configuration', error);
    process.exit(1);
  }
  const log = await createBootLogger(config, (line) => {
    writeConsoleLine(line);
  });

  log.info(`Starting Nebula ${GAME_VERSION}`);

  const region = await loadRegionConfig(config.region);
  const dataVersion = config.customDataVersion > 0 ? config.customDataVersion : region.dataVersion;
  log.info(`Game version: ${GAME_VERSION}.${dataVersion} (${region.name.toUpperCase()})`);

  const { serverType, noHandbook } = parseCliArgs(args);

  const crypto = regionKeys(config.region);
  const dbLog = log.child('Database');
  const httpLog = log.child('Server');
  const db: DatabaseClient = createDatabaseClient(config);
  try {
    await db.connect(dbLog);
  } catch (error) {
    dbLog.error('Unable to start the database(s).', error);
    await log.flush();
    await log.close();
    throw error;
  }

  const patchList = new PatchListManager(config.patchListPath, dataVersion, log.child('PatchList'));
  await patchList.reload();

  const gameStore = createGameStore(db.gameDb);
  const gameDataLog = log.child('GameData');
  let loadedGameData: Awaited<ReturnType<typeof loadGameData>>;
  try {
    loadedGameData = await loadGameData({
      resourceDir: config.resourceDir,
    });
  } catch (error) {
    gameDataLog.error('Failed to load game data', error);
    await log.flush();
    await log.close();
    process.exit(1);
  }
  const { gameData, counts } = loadedGameData;
  gameDataLog.info(`Loaded ${counts.length} game data tables`);

  if (serverTypeRunsGame(serverType) && !noHandbook) {
    try {
      await generateHandbook(gameData, config.resourceDir, config.language);
      gameDataLog.info('Generated Nebula Handbook');
    } catch (error) {
      gameDataLog.error('Failed to generate handbook', error);
    }
  }

  const accountStore = createAccountStore(db.accountDb);
  const modules = createGameModules({ config, gameData, gameStore, accountStore, log });
  modules.gameContext.start();

  let httpPort = config.httpServer.bindPort;
  const commandManager = new GameCommandManager({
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
      port: config.httpServer.publicPort || httpPort,
    }),
    log: log.child('Command'),
  });

  const ctx: HttpContext = {
    serverType,
    config,
    db,
    accountStore,
    commandManager,
    patchList,
    log,
    crypto,
    gameData,
    gameStore,
    ...modules,
  };

  const server = createHttpServer(ctx);
  httpPort = server.port ?? httpPort;
  httpLog.info(`Http Server started on ${server.port}`);

  if (serverTypeRunsGame(serverType)) {
    log.info('Nebula is a free server software.');
  }

  let shuttingDown = false;
  let serverConsole: ServerConsole | null = null;

  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    await serverConsole?.close();
    log.info(`Shutting down (${signal})`);
    modules.gameContext.stop();
    try {
      await server.stop();
    } catch (error) {
      httpLog.error('Failed to stop HTTP server', error);
    }
    try {
      await db.close();
    } catch (error) {
      dbLog.error('Failed to close database', error);
    }
    await log.flush();
    await log.close();
  };

  const triggerShutdown = (signal: string): void => {
    void shutdown(signal).then(() => process.exit(0));
  };

  if (
    shouldStartConsole({
      stdinIsTTY: process.stdin.isTTY,
      stdoutIsTTY: process.stdout.isTTY,
      noHandbook,
      env: process.env,
    })
  ) {
    serverConsole = await startServerConsole({
      commandManager,
      log,
      onSigint: () => triggerShutdown('SIGINT'),
      getOnlineUids: () => [...modules.playerModule.getCachedPlayers().keys()],
    });
    writeConsoleLine = (line) => {
      serverConsole?.writeLine(line);
    };
  }

  process.on('SIGINT', () => triggerShutdown('SIGINT'));
  process.on('SIGTERM', () => triggerShutdown('SIGTERM'));
}

if (import.meta.main) {
  await main();
}
