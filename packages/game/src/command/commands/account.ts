import { parseSafeInt } from '@nebula/shared';
import type { CommandHandler } from '../command-manager';

/** Ported from emu.nebula.command.commands.AccountCommand. */
export const accountCommand: CommandHandler = {
  label: 'account',
  aliases: [],
  permission: 'admin.account',
  requireTarget: false,
  desc: '!account create [email] (reserved player uid) | !account delete [email] | !account list = Creates an account, deletes an account, or lists all accounts.',
  async execute(args, ctx) {
    if (args.size() < 1) {
      return 'Invalid amount of args';
    }

    const command = args.get(0).toLowerCase();
    switch (command) {
      case 'create': {
        if (args.size() < 2) {
          return 'Invalid amount of args';
        }
        const username = args.get(1);
        const reservedUid = args.size() >= 3 ? parseSafeInt(args.get(2)) : 0;
        const created = await ctx.accountStore.create(username, reservedUid);
        return created !== null ? 'Account created' : 'Account already exists';
      }
      case 'delete': {
        if (args.size() < 2) {
          return 'Invalid amount of args';
        }
        const username = args.get(1);
        const account = await ctx.accountStore.getByEmail(username);
        if (!account) {
          return 'Account doesnt exist';
        }
        return (await ctx.accountStore.delete(account)) ? 'Account deleted' : 'Account doesnt exist';
      }
      case 'list': {
        const list = await ctx.accountStore.list();
        const lines = ['Listing all accounts:'];
        for (const account of list) {
          lines.push(`${account.uid} : ${account.email}`);
        }
        return `${lines.join('\n')}\n`;
      }
      default:
        return 'Account sub command not found';
    }
  },
};
