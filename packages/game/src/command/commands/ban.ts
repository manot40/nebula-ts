import { formatTimestamp } from '@nebula/shared';
import type { CommandHandler } from '../command-manager';

/** Ported from emu.nebula.command.commands.BanCommand. */
export const banCommand: CommandHandler = {
  label: 'ban',
  aliases: [],
  permission: 'admin.ban',
  requireTarget: false,
  desc: `!ban {all | ip | uid} [player uid | ip] (end timestamp in ms) (reason) = Bans a player or IP address.
- all bans both the player and their IP by UID, so use a UID as the second argument
- uid bans only the UID, so use a UID as the second argument
- ip bans only the IP address, so use an IP as the second argument
- Omit the end timestamp for a permanent ban`,
  async execute(args, ctx) {
    if (args.size() < 2) {
      return 'Invalid amount of args';
    }

    const mode = args.get(0).toLowerCase();
    if (mode !== 'all' && mode !== 'uid' && mode !== 'ip') {
      return 'Unable to parse mode.';
    }

    let bannedUid = 0;
    let bannedIp = '';
    if (mode === 'ip') {
      bannedIp = args.get(1);
    } else {
      const parsed = Number(args.get(1));
      if (!/^[+-]?\d+$/.test(args.get(1)) || !Number.isSafeInteger(parsed)) {
        return 'Unable to parse uid.';
      }
      bannedUid = parsed | 0;
    }

    let banEndTime = 0;
    if (args.size() >= 3) {
      const parsed = Number(args.get(2));
      if (!/^[+-]?\d+$/.test(args.get(2)) || !Number.isSafeInteger(parsed)) {
        return 'Unable to parse timestamp.';
      }
      banEndTime = parsed;
    }

    const reason = args.size() >= 4 ? args.get(3) : null;

    if (banEndTime !== 0 && banEndTime < Date.now()) {
      return 'Failed, the end timestamp must be greater than the current time';
    }

    if (mode !== 'ip') {
      const player = await ctx.playerModule.getPlayer(bannedUid);
      if (!player) {
        return 'Failed, player not found.';
      }
    }

    const bannedBy = args.sender ? String(args.sender.uid) : 'Console';
    const suffix = reason !== null ? ` (${reason})` : '';
    switch (mode) {
      case 'all':
        await ctx.banModule.banPlayer(bannedUid, banEndTime, reason, true, bannedBy);
        return `Banned player all mode ${bannedUid} until ${formatTimestamp(banEndTime)}${suffix}`;
      case 'ip':
        await ctx.banModule.banIp(bannedIp, banEndTime, reason, bannedBy);
        return `Banned ip ${bannedIp} until ${formatTimestamp(banEndTime)}${suffix}`;
      case 'uid':
        await ctx.banModule.banPlayer(bannedUid, banEndTime, reason, false, bannedBy);
        return `Banned player ${bannedUid} until ${formatTimestamp(banEndTime)}${suffix}`;
      default:
        return 'Ban sub command not found';
    }
  },
};
