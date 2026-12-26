import path from 'node:path';
import { getMsgIdName } from '@nebula/proto';
import {
  createAccountStore,
  createDatabaseClient,
  createGameStore,
  loadGameData,
  type DatabaseClient,
} from '@nebula/model';
import { BanModule, GachaModule, GameContext, PayModule, PlayerModule, TutorialModule } from '@nebula/game';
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
import { ServerType, serverTypeRunsGame, type CommandManager, type HttpContext } from './context';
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

function createStubCommandManager(): CommandManager {
  return {
    invoke(_sender, command) {
      return { message: `Unknown command: ${command}` };
    },
  };
}

export async function main(args: readonly string[] = process.argv.slice(2)): Promise<void> {
  const config = loadConfig();
  const log = await createBootLogger(config);

  log.info(`Starting Nebula ${GAME_VERSION}`);

  const region = await loadRegionConfig(config.region);
  const dataVersion = config.customDataVersion > 0 ? config.customDataVersion : region.dataVersion;
  log.info(`Game version: ${GAME_VERSION}.${dataVersion} (${region.name.toUpperCase()})`);

  const serverType = parseServerType(args);

  const crypto = regionKeys(config.region);
  const db: DatabaseClient = createDatabaseClient(config);
  try {
    await db.connect(log);
  } catch (error) {
    log.error('Unable to start the database(s).', error);
    await log.flush();
    await log.close();
    throw error;
  }

  const patchList = new PatchListManager(config.patchListPath, dataVersion, log);
  await patchList.reload();

  const gameStore = createGameStore(db.gameDb);
  const { gameData, counts } = await loadGameData({
    resourceDir: config.resourceDir,
    defsDir: path.resolve(import.meta.dir, '../../../defs'),
  });
  log.info(`Loaded ${counts.length} game data tables`);

  const gameContext = new GameContext<GameSession>({
    dailyResetHour: config.serverOptions.dailyResetHour,
    sessionTimeoutSeconds: config.serverOptions.sessionTimeout,
  });
  const accountStore = createAccountStore(db.accountDb);
  const playerModule = new PlayerModule({
    gameStore,
    gameData,
    config,
  });
  const gachaModule = new GachaModule(gameData, gameStore);
  const banModule = new BanModule({
    gameStore,
    getPlayer: (uid) => playerModule.getPlayer(uid),
    getOnlinePlayers: () => playerModule.getCachedPlayers().values(),
    log,
  });
  const tutorialModule = new TutorialModule({ gameData });
  const payModule = new PayModule({ httpBindPort: config.httpServer.bindPort });
  gameContext.start();

  const ctx: HttpContext = {
    serverType,
    config,
    db,
    accountStore,
    gameContext,
    commandManager: createStubCommandManager(),
    patchList,
    log,
    crypto,
    gameData,
    gameStore,
    playerModule,
    banModule,
    tutorialModule,
    gachaModule,
    payModule,
  };

  const server = createHttpServer(ctx);
  log.info(`Http Server started on ${server.port}`);

  if (serverTypeRunsGame(serverType)) {
    log.info('Nebula PS is free server software.');
    log.info('Github: https://github.com/Melledy/Nebula');
    log.info('Discord: https://discord.gg/cskCWBqdJk');
  }

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    log.info(`Shutting down (${signal})`);
    gameContext.stop();
    try {
      await server.stop();
    } catch (error) {
      log.error('Failed to stop HTTP server', error);
    }
    try {
      await db.close();
    } catch (error) {
      log.error('Failed to close database', error);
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
