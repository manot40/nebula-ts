import { randomInt } from 'node:crypto';
import type { CommandHandler } from '../command-manager';

const CHARACTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

/** Ported from emu.nebula.command.commands.RemoteKeyCommand. */
export const remoteKeyCommand: CommandHandler = {
  label: 'remote',
  aliases: [],
  permission: 'player.remote',
  requireTarget: true,
  desc: '!remote = Generates a remote API token for the targeted player, or clears it if remote services are disabled on the server.',
  execute(args, ctx) {
    if (ctx.config.remoteCommand.useRemoteServices) {
      let token = '';
      for (let i = 0; i < 8; i++) {
        token += CHARACTERS[randomInt(CHARACTERS.length)];
      }
      args.target!.setRemoteToken(token);
      return `Key Generated: ${token}`;
    }

    args.target!.setRemoteToken(null);
    return 'Remote Command Disabled on Server';
  },
};
