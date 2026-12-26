import type { AccountStore, GameData, GameStore } from '@nebula/model';
import {
  ActivityModule,
  BanModule,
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
import type { AppConfig, Logger } from '@nebula/shared';
import type { GameSession } from './session';

/** Builds and wires the global game modules. Shared by the server entry point and the test harness. */
export function createGameModules(deps: {
  config: AppConfig;
  gameData: GameData;
  gameStore: GameStore;
  accountStore: AccountStore;
  log: Logger;
}) {
  const { config, gameData, gameStore, accountStore, log } = deps;

  const gameContext = new GameContext<GameSession>({
    dailyResetHour: config.serverOptions.dailyResetHour,
    sessionTimeoutSeconds: config.serverOptions.sessionTimeout,
  });
  const jointDrillModule = new JointDrillModule({
    gameData,
    gameStore,
    config,
    log: log.child('JointDrillModule'),
  });
  const activityModule = new ActivityModule({ jointDrillModule, log: log.child('ActivityModule') });
  const scoreBossModule = new ScoreBossModule({ gameData, gameStore, config });
  const traceHuntModule = new TraceHuntModule({ gameData });
  gameContext.onDayRollover = () => {
    scoreBossModule.updateSeason();
    traceHuntModule.updateControl();
  };
  const playerModule = new PlayerModule({
    gameStore,
    gameData,
    config,
    getAccountByUid: (uid) => accountStore.getByUid(uid),
    getScoreBossControlId: () => scoreBossModule.getControlId(),
    getTraceHuntControlId: () => traceHuntModule.getControlId(),
    getJointDrillModule: () => jointDrillModule,
    getActivityModule: () => activityModule,
  });

  return {
    gameContext,
    playerModule,
    jointDrillModule,
    activityModule,
    scoreBossModule,
    traceHuntModule,
    gachaModule: new GachaModule(gameData, gameStore),
    tutorialModule: new TutorialModule({ gameData }),
    banModule: new BanModule({
      gameStore,
      getPlayer: (uid) => playerModule.getPlayer(uid),
      getOnlinePlayers: () => playerModule.getCachedPlayers().values(),
      log: log.child('BanModule'),
    }),
    payModule: new PayModule({
      httpBindPort: config.httpServer.bindPort,
      getMallLoginActivity: (player, activityId) =>
        player.activityManager.getActivity(MallLoginActivity, activityId) ?? undefined,
    }),
  };
}

export type GameModules = ReturnType<typeof createGameModules>;
