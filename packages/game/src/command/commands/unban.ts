import type { CommandHandler } from '../command-manager';

/** Ported from emu.nebula.command.commands.UnbanCommand. */
export const unbanCommand: CommandHandler = {
  label: 'unban',
  aliases: [],
  permission: 'admin.ban',
  requireTarget: false,
  desc: `!unban {all | ip | uid} [player uid | ip] = Unbans a player or IP address.
- all unbans both the player and their IP by UID, so use a UID as the second argument
- uid unbans only the UID, so use a UID as the second argument
- ip unbans only the IP address, so use an IP as the second argument`,
  async execute(args, ctx) {
    if (args.size() < 2) {
      return 'Invalid amount of args';
    }

    const mode = args.get(0).toLowerCase();
    if (mode !== 'all' && mode !== 'uid' && mode !== 'ip') {
      return 'Unable to parse mode.';
    }

    let unbannedUid = 0;
    let unbannedIp: string | null = null;
    if (mode === 'ip') {
      unbannedIp = args.get(1);
    } else {
      const parsed = Number(args.get(1));
      if (!/^[+-]?\d+$/.test(args.get(1)) || !Number.isSafeInteger(parsed)) {
        return 'Unable to parse uid.';
      }
      unbannedUid = parsed | 0;
    }

    let playerUid = unbannedUid;
    if (mode !== 'ip') {
      const player = await ctx.playerModule.getPlayer(unbannedUid);
      if (!player) {
        return 'Failed, player not found.';
      }
      playerUid = player.uid;
    }

    switch (mode) {
      case 'all': {
        const banInfo = await ctx.banModule.getPlayerBanInfo(playerUid);
        await ctx.banModule.unbanPlayer(playerUid);
        if (banInfo?.ipAddress) {
          await ctx.banModule.unbanIp(banInfo.ipAddress);
        }
        return `Unban a player all mode ${unbannedUid}`;
      }
      case 'uid':
        await ctx.banModule.unbanPlayer(playerUid);
        return `Unban a player ${unbannedUid}`;
      case 'ip':
        if (unbannedIp !== null) await ctx.banModule.unbanIp(unbannedIp);
        return `Unban a ip ${unbannedIp}`;
      default:
        return 'Unban sub command not found';
    }
  },
};
