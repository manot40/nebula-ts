import type { AppConfig, Logger, RegionCryptoKeys } from '@nebula/shared';
import type { AccountStore, DatabaseClient, GameData, GameStore } from '@nebula/model';
import type { RedeemCodeEntry } from './handlers/mall';
import type { GameModules } from './modules';
import type { PatchListService } from './patchlist';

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

/** Everything a packet handler may depend on. All members are required so wiring mistakes fail to compile. */
export interface AppServices extends GameModules {
  readonly config: AppConfig;
  readonly log: Logger;
  readonly gameData: GameData;
  readonly gameStore: GameStore;
  readonly accountStore: AccountStore;
  readonly commandManager: CommandManager;
  readonly redeemCodes: ReadonlyMap<string, RedeemCodeEntry>;
}

/** What the login/SDK endpoints need. Deliberately excludes game data and player state. */
export interface LoginContext {
  readonly config: AppConfig;
  readonly accountStore: AccountStore;
  readonly patchList: PatchListService;
  readonly crypto: RegionCryptoKeys;
}

/** What the game endpoints need on top of the packet handlers' services. */
export interface GameHttpContext extends AppServices {
  readonly db: DatabaseClient;
  readonly crypto: RegionCryptoKeys;
}
