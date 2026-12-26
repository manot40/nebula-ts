import type { CommandHandler } from './command-manager';

/** Ported from emu.nebula.command.CommandResult. */
export interface CommandResult {
  readonly command?: CommandHandler;
  readonly message: string;
}
