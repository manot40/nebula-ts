import { NetMsgId } from '@nebula/proto';
import { DiscSchema } from '@nebula/proto/gen/Public_pb';
import { parseSafeInt } from '@nebula/shared';
import type { GameDisc } from '../../character/game-disc';
import type { CommandHandler } from '../command-manager';

/** Ported from emu.nebula.command.commands.DiscCommand. */
export const discCommand: CommandHandler = {
  label: 'disc',
  aliases: ['d'],
  permission: 'player.character',
  requireTarget: true,
  desc: "!disc [all | disc ids...] lv(level) a(ascension) c(crescendo level) = Changes the targeted player's discs. Multiple disc ids can be given, and 'all' applies the changes to every owned disc.",
  execute(args) {
    const player = args.target!;
    const discs = new Set<GameDisc>();

    for (const rawArg of args.list) {
      const arg = rawArg.toLowerCase();
      if (arg === 'all') {
        for (const d of player.characters.getDiscCollection()) discs.add(d);
        continue;
      }
      const disc = player.characters.getDiscById(parseSafeInt(arg));
      if (disc) discs.add(disc);
    }

    if (discs.size === 0) {
      return 'No discs selected';
    }

    const modified: GameDisc[] = [];
    for (const disc of discs) {
      if (args.setDiscProperties(disc)) {
        disc.save();
        modified.push(disc);
      }
    }

    if (modified.length === 0) {
      return 'No discs changed';
    }

    for (const disc of modified) {
      player.addNextPackage(NetMsgId.disc_reset_notify, DiscSchema, disc.toProto());
    }

    return `Changed ${modified.length} discs`;
  },
};
