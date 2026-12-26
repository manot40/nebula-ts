import type { CommandHandler } from '../command-manager';

/** Ported from emu.nebula.command.commands.ReloadCommand. */
export const reloadCommand: CommandHandler = {
  label: 'reload',
  aliases: [],
  permission: 'admin.reload',
  requireTarget: false,
  desc: '!reload = Reloads the server config and the game patch list.',
  async execute(_args, ctx) {
    await ctx.reloadConfig?.();
    await ctx.reloadPatchList?.();
    return 'Reloaded the server config';
  },
};
