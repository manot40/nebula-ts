import { create } from '@bufbuild/protobuf';
import { NetMsgId } from '@nebula/proto';
import { GmWorldClassSchema } from '@nebula/proto/gen/NotifyGm_pb';
import { parseSafeInt } from '@nebula/shared';
import type { CommandHandler } from '../command-manager';

/** Ported from emu.nebula.command.commands.LevelCommand. */
export const levelCommand: CommandHandler = {
  label: 'setlevel',
  aliases: ['level', 'l'],
  permission: 'player.level',
  requireTarget: true,
  desc: "!level [level] = Sets the targeted player's level.",
  execute(args, ctx) {
    const target = args.target!;
    const level = parseSafeInt(args.get(0));

    if (!ctx.gameData.worldClassDataTable.get(level)) {
      return `The game does not support level ${level}`;
    }

    target.setLevel(level);
    target.setExp(0);

    target.addNextPackage(
      NetMsgId.world_class_number_notify,
      GmWorldClassSchema,
      create(GmWorldClassSchema, { FinalClass: target.level, LastExp: target.exp })
    );

    return `Level set to ${level}`;
  },
};
