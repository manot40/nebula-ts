import type { AppConfig, Logger, RegionCryptoKeys } from '@nebula/shared';
import type { AccountStore, DatabaseClient, GameData, GameStore } from '@nebula/model';
import type {
  ActivityModule,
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
import type { PatchListService } from './patchlist';
import type { GameSession } from './session';

export enum ServerType {
  LOGIN = 'LOGIN',
  GAME = 'GAME',
  BOTH = 'BOTH',
}

export function serverTypeRunsLogin(type: ServerType): boolean {
  return type === ServerType.LOGIN || type === ServerType.BOTH;
}

export function serverTypeRunsGame(type: ServerType): boolean {
  return type === ServerType.GAME || type === ServerType.BOTH;
}

export interface CommandResult {
  message: string;
}

export interface CommandManager {
  invoke(sender: unknown, command: string): CommandResult | Promise<CommandResult>;
}

export interface HttpContext {
  readonly serverType: ServerType;
  readonly config: AppConfig;
  readonly db: DatabaseClient;
  readonly accountStore: AccountStore;
  readonly gameContext: GameContext<GameSession>;
  readonly commandManager: CommandManager;
  readonly patchList: PatchListService;
  readonly log: Logger;
  readonly crypto: RegionCryptoKeys;
  readonly gameData?: GameData;
  readonly gameStore?: GameStore;
  readonly playerModule?: PlayerModule;
  readonly banModule?: BanModule;
  readonly tutorialModule?: TutorialModule;
  readonly gachaModule?: GachaModule;
  readonly jointDrillModule?: JointDrillModule;
  readonly activityModule?: ActivityModule;
  readonly scoreBossModule?: ScoreBossModule;
  readonly traceHuntModule?: TraceHuntModule;
  readonly payModule?: PayModule;
}
