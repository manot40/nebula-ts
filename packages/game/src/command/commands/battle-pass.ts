import { NetMsgId } from '@nebula/proto';
import { BattlePassInfoSchema } from '@nebula/proto/gen/BattlePassInfoOuterClass_pb';
import type { CommandHandler } from '../command-manager';

/** Ported from emu.nebula.command.commands.BattlePassCommand. */
export const battlePassCommand: CommandHandler = {
  label: 'battlepass',
  aliases: ['bp'],
  permission: 'player.battlepass',
  requireTarget: true,
  desc: "!battlepass [free | premium] lv(level) = Sets the targeted player's battle pass mode and level (maximum level 50).",
  execute(args) {
    const target = args.target!;
    const battlepass = target.battlePassManager.battlePass;
    let changed = false;

    let mode = -1;
    for (const arg of args.list) {
      const lower = arg.toLowerCase();
      if (lower === 'free') mode = 0;
      else if (lower === 'premium') mode = 2;
    }

    if (mode >= 0 && battlepass.mode !== mode) {
      battlepass.mode = mode;
      changed = true;
    }

    const level = Math.min(args.level, 50);
    if (level >= 0 && battlepass.level !== level) {
      battlepass.setLevel(level);
      changed = true;
    }

    if (changed) {
      battlepass.save();
      target.addNextPackage(
        NetMsgId.battle_pass_info_succeed_ack,
        BattlePassInfoSchema,
        battlepass.toProto()
      );
      return 'Changed the battle pass successfully.';
    }

    return 'No changes were made to the battle pass.';
  },
};
