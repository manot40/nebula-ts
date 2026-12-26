import { NetMsgId } from '@nebula/proto';
import { ChangeInfoSchema } from '@nebula/proto/gen/Public_pb';
import { JOINT_DRILL_TICKET_ID, parseSafeInt } from '@nebula/shared';
import { JointDrillActivity } from '../../activity/type/joint-drill-activity';
import type { Player } from '../../player/player';
import type { CommandHandler } from '../command-manager';

const DEFAULT_TICKETS = 999;
const TICKET_TOPUP_BELOW = 50;
const RELOG_HINT = ' Restart the game to see the change.';

function unlockAll(target: Player): string {
  const activity = target.activityManager.getFirstActivity(JointDrillActivity);
  if (!activity) {
    return 'No A Finale Echoing season is registered. Check serverOptions.finaleEchoingSeasonId and the JointDrillControl table.';
  }

  const levels = activity.getLevelIds();
  if (levels.length === 0) {
    return `Season ${activity.id} has no levels in the loaded tables.`;
  }

  let newly = 0;
  for (const levelId of levels) {
    if (!activity.passedLevels.has(levelId)) {
      activity.passedLevels.set(levelId, 0);
      newly++;
    }
  }
  activity.save();

  let held = target.inventory.getResourceCount(JOINT_DRILL_TICKET_ID);
  let added = 0;
  if (held < TICKET_TOPUP_BELOW) {
    const change = target.inventory.addItem(JOINT_DRILL_TICKET_ID, DEFAULT_TICKETS);
    target.addNextPackage(NetMsgId.items_change_notify, ChangeInfoSchema, change.toProto());
    added = DEFAULT_TICKETS;
    held = target.inventory.getResourceCount(JOINT_DRILL_TICKET_ID);
  }

  let msg = `Unlocked all ${levels.length} levels of season ${activity.id} for ${target.name} (${newly} newly cleared),`;
  if (added > 0) {
    msg += ` and added ${added} finale echoing tickets. Now holding ${held}.`;
  } else {
    msg += ` finale echoing tickets left untouched, already holding ${held}.`;
  }
  return msg + RELOG_HINT;
}

function addTickets(target: Player, amountArg: string): string {
  let amount = DEFAULT_TICKETS;
  if (amountArg.length > 0) {
    amount = parseSafeInt(amountArg);
    if (amount <= 0) {
      return `'${amountArg}' is not a valid amount. Use !finale for the list.`;
    }
  }
  const change = target.inventory.addItem(JOINT_DRILL_TICKET_ID, amount);
  target.addNextPackage(NetMsgId.items_change_notify, ChangeInfoSchema, change.toProto());
  const held = target.inventory.getResourceCount(JOINT_DRILL_TICKET_ID);
  return `Added ${amount} finale echoing tickets to ${target.name}. Now holding ${held}.`;
}

/** Ported from emu.nebula.command.commands.FinaleCommand. */
export const finaleCommand: CommandHandler = {
  label: 'finale',
  aliases: [],
  permission: 'player.jointdrill',
  requireTarget: false,
  desc: '!finale | lists the A Finale Echoing helpers. !finale unlockall [@uid]. !finale tickets [amount] [@uid].',
  execute(args) {
    if (args.size() === 0) {
      return [
        'A Finale Echoing helpers:',
        '  !finale unlockall [@uid]         clears every level of the running season and',
        '                                   tops up finale echoing tickets',
        '  !finale tickets [amount] [@uid]  gives finale echoing tickets',
      ].join('\n');
    }

    const sub = args.get(0).toLowerCase();
    if (sub !== 'unlockall' && sub !== 'tickets') {
      return `Unknown subcommand '${args.get(0)}'. Use !finale for the list.`;
    }

    const target = args.target;
    if (!target && args.targetUid !== 0) {
      return `Player @${args.targetUid} not found or offline.`;
    }
    if (!target) {
      return 'No @id specified. Run in-game or add @UID to target someone from console.';
    }

    return sub === 'unlockall' ? unlockAll(target) : addTickets(target, args.size() > 1 ? args.get(1) : '');
  },
};
