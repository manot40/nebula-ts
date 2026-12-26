import type { CommandHandler } from '../command-manager';

/** Ported from emu.nebula.command.commands.HelpCommand. */
export const helpCommand: CommandHandler = {
  label: 'help',
  aliases: [],
  permission: 'player.help',
  requireTarget: false,
  desc: '!help = Displays a list of every command available to you. (Very spammy in-game)',
  async execute(args, ctx) {
    const manager = ctx.commandManager;
    if (!manager) return 'Displaying list of commands:\n';

    const lines = ['Displaying list of commands:'];
    const labels = [...manager.labels.keys()].sort();
    for (const label of labels) {
      const handler = manager.labels.get(label);
      if (!handler) continue;
      if (await manager.checkPermission(args.sender, handler.permission)) {
        lines.push(handler.desc);
      }
    }
    return `${lines.join('\n')}\n`;
  },
};
