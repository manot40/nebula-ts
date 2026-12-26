import { parseSafeInt } from '@nebula/shared';
import { GameMail } from '../../mail/game-mail';
import type { CommandHandler } from '../command-manager';

/** Ported from emu.nebula.command.commands.GiveCommand. */
export const giveCommand: CommandHandler = {
  label: 'give',
  aliases: ['g', 'item'],
  permission: 'player.give',
  requireTarget: true,
  desc: '!give [item ids...] x(amount) = Sends the targeted player the specified items through the mail. Defaults to 1 of each item.',
  execute(args, ctx) {
    const mail = new GameMail('System', 'Give Command Result', '');
    const amount = Math.max(args.amount, 1);

    for (const arg of args.list) {
      const itemId = parseSafeInt(arg);
      if (!ctx.gameData.itemDataTable.get(itemId)) continue;
      mail.addAttachment(itemId, amount);
    }

    args.target!.mailbox.sendMail(mail);
    return 'Give command success, check your mail';
  },
};
