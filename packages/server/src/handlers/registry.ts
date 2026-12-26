import { encodeMsg, NetMsgId } from '@nebula/proto';
import type { AccountStore, GameData } from '@nebula/model';
import type { AppConfig, Logger } from '@nebula/shared';
import type {
  BanModule,
  GachaModule,
  GameContext,
  JointDrillModule,
  PayModule,
  PlayerModule,
  ScoreBossModule,
  TraceHuntModule,
  TutorialModule,
} from '@nebula/game';
import type { CommandManager } from '../context';
import type { GameSession } from '../session';
import { registerAchievementHandlers } from './achievement';
import { registerAgentHandlers } from './agent';
import { registerBattlePassHandlers } from './battlepass';
import { registerCharacterHandlers } from './character';
import { registerDatingPhoneHandlers } from './dating-phone';
import { registerDiscHandlers } from './disc';
import { registerDormHandlers } from './dorm';
import { registerFriendHandlers } from './friends';
import { registerGachaHandlers } from './gacha';
import { createIkeHandler } from './ike';
import { registerInfinityTowerHandlers } from './infinity-tower';
import { registerInstanceHandlers } from './instance';
import { registerInventoryHandlers } from './inventory';
import { registerMailHandlers } from './mail';
import { registerMallHandlers } from './mall';
import { registerPlayerAuthHandlers } from './player-auth';
import { registerPlayerProfileHandlers } from './player-profile';
import { registerQuestHandlers } from './quest';
import { registerScoreBossHandlers } from './score-boss';
import { registerStoryHandlers } from './story';
import { registerTraceHuntHandlers } from './trace-hunt';
import { registerTutorialHandlers } from './tutorial';
import { registerVampireHandlers } from './vampire';
import type { NetHandler } from './types';

export type HandlerRegistry = Map<number, NetHandler>;

export interface HandlerRegistryDependencies {
  readonly gameContext: GameContext<GameSession>;
  readonly log: Logger;
  readonly gameData?: GameData | undefined;
  readonly config?: AppConfig | undefined;
  readonly accountStore?: AccountStore | undefined;
  readonly playerModule?: PlayerModule | undefined;
  readonly banModule?: BanModule | undefined;
  readonly tutorialModule?: TutorialModule | undefined;
  readonly gachaModule?: GachaModule | undefined;
  readonly jointDrillModule?: JointDrillModule | undefined;
  readonly scoreBossModule?: ScoreBossModule | undefined;
  readonly traceHuntModule?: TraceHuntModule | undefined;
  readonly payModule?: PayModule | undefined;
  readonly commandManager?: CommandManager | undefined;
}

function createDummyHandler(failedAckId: number): NetHandler {
  return {
    handle(): Uint8Array {
      return encodeMsg(failedAckId);
    },
  };
}

export function createHandlerRegistry(deps: HandlerRegistryDependencies): HandlerRegistry {
  const handlers: HandlerRegistry = new Map();

  handlers.set(NetMsgId.ike_req, createIkeHandler({ gameContext: deps.gameContext }));
  registerPlayerAuthHandlers(handlers, {
    gameContext: deps.gameContext,
    ...(deps.accountStore ? { accountStore: deps.accountStore } : {}),
    ...(deps.playerModule ? { playerModule: deps.playerModule } : {}),
    ...(deps.banModule ? { banModule: deps.banModule } : {}),
    ...(deps.config ? { config: deps.config } : {}),
  });
  registerPlayerProfileHandlers(handlers, {
    ...(deps.commandManager ? { commandManager: deps.commandManager } : {}),
  });
  registerInventoryHandlers(handlers);
  registerMailHandlers(handlers);
  registerAchievementHandlers(handlers);
  registerQuestHandlers(handlers);
  registerStoryHandlers(handlers, {
    ...(deps.gameData ? { gameData: deps.gameData } : {}),
  });
  registerInstanceHandlers(handlers, {
    ...(deps.gameData ? { gameData: deps.gameData } : {}),
  });
  registerGachaHandlers(handlers, {
    ...(deps.gameData ? { gameData: deps.gameData } : {}),
    ...(deps.gachaModule ? { gachaModule: deps.gachaModule } : {}),
  });
  registerMallHandlers(handlers, {
    ...(deps.gameData ? { gameData: deps.gameData } : {}),
    ...(deps.config ? { config: deps.config } : {}),
    ...(deps.payModule ? { payModule: deps.payModule } : {}),
  });
  registerBattlePassHandlers(handlers, {
    ...(deps.gameData ? { gameData: deps.gameData } : {}),
    ...(deps.payModule ? { payModule: deps.payModule } : {}),
  });
  registerFriendHandlers(handlers, {
    ...(deps.playerModule ? { playerModule: deps.playerModule } : {}),
  });
  registerAgentHandlers(handlers, {
    ...(deps.gameData ? { gameData: deps.gameData } : {}),
  });
  registerCharacterHandlers(handlers, {
    ...(deps.gameData ? { gameData: deps.gameData } : {}),
  });
  registerDiscHandlers(handlers);
  registerDormHandlers(handlers);
  registerInfinityTowerHandlers(handlers);
  registerVampireHandlers(handlers);
  registerScoreBossHandlers(handlers, {
    ...(deps.scoreBossModule ? { scoreBossModule: deps.scoreBossModule } : {}),
  });
  registerTraceHuntHandlers(handlers);
  registerDatingPhoneHandlers(handlers, {
    ...(deps.gameData ? { gameData: deps.gameData } : {}),
  });
  registerTutorialHandlers(handlers, {
    ...(deps.tutorialModule ? { tutorialModule: deps.tutorialModule } : {}),
  });

  const log = deps.log.child('Handlers');
  log.info(`Registered ${handlers.size} handlers`);

  let dummyCount = 0;
  const enumRecord = NetMsgId as unknown as Record<string, unknown>;
  for (const [name, value] of Object.entries(enumRecord)) {
    if (typeof value !== 'number') {
      continue;
    }
    if (!name.endsWith('_req')) {
      continue;
    }
    if (handlers.has(value)) {
      continue;
    }

    const failedAckName = `${name.slice(0, name.length - 3)}failed_ack`;
    const failedAckId = enumRecord[failedAckName];
    if (typeof failedAckId !== 'number') {
      continue;
    }

    handlers.set(value, createDummyHandler(failedAckId));
    dummyCount++;
  }

  log.info(`Registered ${dummyCount} dummy handlers`);
  return handlers;
}
