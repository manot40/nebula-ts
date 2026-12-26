import { createInterface } from 'node:readline/promises';
import { getMsgIdName } from '@nebula/proto';
import {
  createAccountStore,
  createDatabaseClient,
  createGameStore,
  loadGameData,
  type DatabaseClient,
} from '@nebula/model';
import {
  ActivityModule,
  BanModule,
  CommandManager as GameCommandManager,
  GachaModule,
  GameContext,
  JointDrillModule,
  MallLoginActivity,
  PayModule,
  PlayerModule,
  ScoreBossModule,
  TraceHuntModule,
  TutorialModule,
} from '@nebula/game';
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
import { ServerType, serverTypeRunsGame, type HttpContext } from './context';
import { createHttpServer } from './http';
import { PatchListManager } from './patchlist';
import { GameSession } from './session';

export function parseServerType(args: readonly string[]): ServerType {
  let serverType = ServerType.BOTH;
  for (const arg of args) {
    if (arg === '-login') {
      serverType = ServerType.LOGIN;
    } else if (arg === '-game') {
      serverType = ServerType.GAME;
    }
  }
  return serverType;
}

async function createBootLogger(config: AppConfig): Promise<Logger> {
  const sinks: LogSink[] = [new ConsoleLogSink()];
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
  let config: AppConfig;
  try {
    config = loadConfig();
  } catch (error) {
    createLogger('Config').error('Invalid configuration', error);
    process.exit(1);
  }
  const log = await createBootLogger(config);

  log.info(`Starting Nebula ${GAME_VERSION}`);

  const region = await loadRegionConfig(config.region);
  const dataVersion = config.customDataVersion > 0 ? config.customDataVersion : region.dataVersion;
  log.info(`Game version: ${GAME_VERSION}.${dataVersion} (${region.name.toUpperCase()})`);

  const serverType = parseServerType(args);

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

  const gameContext = new GameContext<GameSession>({
    dailyResetHour: config.serverOptions.dailyResetHour,
    sessionTimeoutSeconds: config.serverOptions.sessionTimeout,
  });
  const accountStore = createAccountStore(db.accountDb);
  let jointDrillModuleRef: JointDrillModule | undefined;
  let activityModuleRef: ActivityModule | undefined;
  let scoreBossModuleRef: ScoreBossModule | undefined;
  let traceHuntModuleRef: TraceHuntModule | undefined;
  const playerModule = new PlayerModule({
    gameStore,
    gameData,
    config,
    getScoreBossControlId: () => scoreBossModuleRef?.getControlId() ?? 1,
    getTraceHuntControlId: () => traceHuntModuleRef?.getControlId() ?? 1,
    getJointDrillModule: () => jointDrillModuleRef,
    getActivityModule: () => activityModuleRef,
  });
  const gachaModule = new GachaModule(gameData, gameStore);
  const tutorialModule = new TutorialModule({ gameData });
  const jointDrillModule = new JointDrillModule({
    gameData,
    gameStore,
    config,
    log: log.child('JointDrillModule'),
  });
  const activityModule = new ActivityModule({ jointDrillModule, log: log.child('ActivityModule') });
  const scoreBossModule = new ScoreBossModule({ gameData, gameStore, config });
  const traceHuntModule = new TraceHuntModule({ gameData });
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
    log: log.child('BanModule'),
  });
  const payModule = new PayModule({
    httpBindPort: config.httpServer.bindPort,
    getMallLoginActivity: (player, activityId) =>
      player.activityManager.getActivity(MallLoginActivity, activityId) ?? undefined,
  });
  gameContext.start();

  let httpPort = config.httpServer.bindPort;
  const commandManager = new GameCommandManager({
    config,
    gameData,
    gameStore,
    accountStore,
    playerModule,
    banModule,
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
    gameContext,
    commandManager,
    patchList,
    log,
    crypto,
    gameData,
    gameStore,
    playerModule,
    banModule,
    tutorialModule,
    gachaModule,
    jointDrillModule,
    activityModule,
    scoreBossModule,
    traceHuntModule,
    payModule,
  };

  const server = createHttpServer(ctx);
  httpPort = server.port ?? httpPort;
  httpLog.info(`Http Server started on ${server.port}`);

  if (serverTypeRunsGame(serverType)) {
    log.info('Nebula PS is free server software.');
  }

  let shuttingDown = false;
  let rl: ReturnType<typeof createInterface> | null = null;
  if (process.stdin.isTTY) {
    rl = createInterface({ input: process.stdin, output: process.stdout });
    void (async () => {
      try {
        while (!shuttingDown && rl) {
          const line = (await rl.question('')).trim();
          if (!line) continue;
          const result = await commandManager.invoke(null, line);
          log.info(result.message);
        }
      } catch {
        // Readline closed during shutdown.
      }
    })();
  }

  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    rl?.close();
    log.info(`Shutting down (${signal})`);
    gameContext.stop();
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

  process.on('SIGINT', () => {
    void shutdown('SIGINT').then(() => process.exit(0));
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM').then(() => process.exit(0));
  });
}

if (import.meta.main) {
  await main();
}
