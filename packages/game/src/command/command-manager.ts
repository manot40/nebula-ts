import type { AccountStore, GameData, GameStore } from '@nebula/model';
import type { AppConfig, Logger } from '@nebula/shared';
import type { BanModule } from '../ban/ban-module';
import type { Player } from '../player/player';
import type { PlayerModule } from '../player/player-module';
import { CommandArgs } from './command-args';
import type { CommandResult } from './command-result';
import { accountCommand } from './commands/account';
import { arenaCommand } from './commands/arena';
import { autoBuildCommand } from './commands/auto-build';
import { banCommand } from './commands/ban';
import { battlePassCommand } from './commands/battle-pass';
import { buildCommand } from './commands/build';
import { characterCommand } from './commands/character';
import { cleanCommand } from './commands/clean';
import { discCommand } from './commands/disc';
import { emblemCommand } from './commands/emblem';
import { finaleCommand } from './commands/finale';
import { giveCommand } from './commands/give';
import { giveAllCommand } from './commands/give-all';
import { helpCommand } from './commands/help';
import { levelCommand } from './commands/level';
import { mailCommand } from './commands/mail';
import { reloadCommand } from './commands/reload';
import { remoteKeyCommand } from './commands/remote-key';
import { statusCommand } from './commands/status';
import { unbanCommand } from './commands/unban';

export interface CommandHttpInfo {
  readonly scheme: string;
  readonly address: string;
  readonly port: number;
}

export interface CommandContext {
  readonly config: AppConfig;
  readonly gameData: GameData;
  readonly gameStore: GameStore;
  readonly accountStore: AccountStore;
  readonly playerModule: PlayerModule;
  readonly banModule: BanModule;
  readonly commandManager?: CommandManager;
  readonly gitHash?: string;
  readonly reloadConfig?: () => void | Promise<void>;
  readonly reloadPatchList?: () => void | Promise<void>;
  readonly getHttpInfo?: () => CommandHttpInfo;
  readonly log?: Logger;
}

export interface CommandHandler {
  readonly label: string;
  readonly aliases: readonly string[];
  readonly desc: string;
  readonly permission: string;
  readonly requireTarget: boolean;
  execute(args: CommandArgs, ctx: CommandContext): string | Promise<string>;
}

export const COMMAND_REGISTRY: readonly CommandHandler[] = [
  accountCommand,
  arenaCommand,
  autoBuildCommand,
  banCommand,
  battlePassCommand,
  buildCommand,
  characterCommand,
  cleanCommand,
  discCommand,
  emblemCommand,
  finaleCommand,
  giveCommand,
  giveAllCommand,
  helpCommand,
  levelCommand,
  mailCommand,
  reloadCommand,
  remoteKeyCommand,
  statusCommand,
  unbanCommand,
];

function permissionMatchesWildcard(wildcard: string, permissionParts: readonly string[]): boolean {
  const wildcardParts = wildcard.split('.');
  if (permissionParts.length < wildcardParts.length) {
    return false;
  }
  for (let i = 0; i < wildcardParts.length; i++) {
    const wp = wildcardParts[i]!;
    if (wp === '**') return true;
    if (wp !== '*' && wp !== permissionParts[i]) return false;
  }
  return wildcardParts.length === permissionParts.length;
}

/** Ported from emu.nebula.command.CommandManager. */
export class CommandManager {
  readonly labels = new Map<string, CommandHandler>();
  readonly commands = new Map<string, CommandHandler>();
  private readonly ctx: CommandContext;

  constructor(ctx: CommandContext, handlers: readonly CommandHandler[] = COMMAND_REGISTRY) {
    this.ctx = { ...ctx, commandManager: this };
    for (const handler of handlers) {
      this.registerCommand(handler);
    }
  }

  registerCommand(handler: CommandHandler): this {
    this.labels.set(handler.label, handler);
    this.commands.set(handler.label, handler);
    for (const alias of handler.aliases) {
      if (alias.length > 0) this.commands.set(alias, handler);
    }
    return this;
  }

  unregisterCommand(label: string): this {
    const handler = this.labels.get(label);
    if (!handler) return this;
    this.labels.delete(handler.label);
    this.commands.delete(handler.label);
    for (const alias of handler.aliases) {
      this.commands.delete(alias);
    }
    return this;
  }

  async checkPermission(sender: Player | null, permission: string): Promise<boolean> {
    if (sender === null || permission.length === 0) {
      return true;
    }

    const defaultPermissions = this.ctx.config.serverOptions.defaultPermissions;
    if (defaultPermissions.includes('*')) {
      return true;
    }

    const accountPermissions = await sender.getAccountPermissions();
    const permissions = [...new Set([...accountPermissions, ...defaultPermissions])];

    if (permissions.includes(permission)) {
      return true;
    }

    const permissionParts = permission.split('.');
    for (const p of permissions) {
      if (p.startsWith('-') && permissionMatchesWildcard(p.slice(1), permissionParts)) {
        return false;
      }
      if (permissionMatchesWildcard(p, permissionParts)) {
        return true;
      }
    }

    return permissions.includes('*');
  }

  private async checkTargetPermission(sender: Player | null, permission: string): Promise<boolean> {
    if (sender === null || permission.length === 0) {
      return true;
    }
    return this.checkPermission(sender, `target.${permission}`);
  }

  async invoke(sender: unknown, message: string): Promise<CommandResult> {
    const senderPlayer = sender ? (sender as Player) : null;
    const parts = message.split(' ');
    let label = (parts.shift() ?? '').toLowerCase();

    if (label.startsWith('/') || label.startsWith('!')) {
      label = label.slice(1);
    }

    const handler = this.commands.get(label);
    if (!handler) {
      return { message: 'Invalid Command!' };
    }

    if (senderPlayer !== null && !(await this.checkPermission(senderPlayer, handler.permission))) {
      return { message: 'Error - You do not have permission to use this command' };
    }

    const cmdArgs = new CommandArgs(senderPlayer, parts, this.ctx.playerModule);

    if (
      senderPlayer !== cmdArgs.target &&
      !(await this.checkTargetPermission(senderPlayer, handler.permission))
    ) {
      return { message: 'Error - You do not have permission to use this command on another player' };
    }

    if (handler.requireTarget && cmdArgs.target === null) {
      return { message: 'Error - Targeted player not found or offline' };
    }

    if (senderPlayer !== null && this.ctx.config.logOptions.commands) {
      this.ctx.log?.info(`[UID: ${senderPlayer.uid}] ${senderPlayer.name} used command: ${message}`);
    }

    try {
      let commandMessage = await handler.execute(cmdArgs, this.ctx);
      if (cmdArgs.target !== null) {
        await cmdArgs.target.flushWrites();
      }
      if (commandMessage.endsWith('\n')) {
        commandMessage = commandMessage.slice(0, -1);
      }
      return { command: handler, message: commandMessage };
    } catch (error) {
      this.ctx.log?.error(`Error executing command '${label}'`, error);
      return {
        command: handler,
        message: `Error - ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }
}
