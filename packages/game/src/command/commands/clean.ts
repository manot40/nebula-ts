import { ItemType } from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import { ChangeInfoSchema } from '@nebula/proto/gen/Public_pb';
import { ItemParamMap, parseSafeInt } from '@nebula/shared';
import { PlayerChangeInfo } from '../../player/player-change-info';
import type { CommandHandler } from '../command-manager';

/** Ported from emu.nebula.command.commands.CleanCommand. */
export const cleanCommand: CommandHandler = {
  label: 'clean',
  aliases: ['cl', 'clear'],
  permission: 'player.inventory',
  requireTarget: true,
  desc: "!clean [all | item ids...] [items | resources] = Removes items and/or resources from the targeted player. Use 'all' to remove everything, or add 'items' or 'resources' to limit the cleanup to one type.",
  execute(args, ctx) {
    const player = args.target!;
    const inv = player.inventory;

    let doItems = true;
    let doResources = true;
    let all = false;
    const ids = new Set<number>();

    for (const rawArg of args.list) {
      const arg = rawArg.toLowerCase();
      if (arg === 'items') {
        doResources = false;
        continue;
      }
      if (arg === 'resources' || arg === 'res') {
        doItems = false;
        continue;
      }
      if (arg === 'all') {
        all = true;
        continue;
      }
      const id = parseSafeInt(arg);
      if (id > 0) ids.add(id);
    }

    let change = new PlayerChangeInfo();
    const removeMap = new ItemParamMap();

    if (all) {
      if (doItems) {
        for (const [k, v] of inv.items.entries()) removeMap.add(k, v);
      }
      if (doResources) {
        for (const [k, v] of inv.resources.entries()) removeMap.add(k, v);
      }
    } else {
      for (const id of ids) {
        const data = ctx.gameData.itemDataTable.get(id);
        if (!data) continue;
        switch (data.Type) {
          case ItemType.Res:
            if (doResources) {
              const count = inv.getResourceCount(id);
              if (count > 0) removeMap.add(id, count);
            }
            break;
          case ItemType.Item:
            if (doItems) {
              const count = inv.getItemCount(id);
              if (count > 0) removeMap.add(id, count);
            }
            break;
          case ItemType.Disc:
          case ItemType.Char:
          case ItemType.CharacterSkin:
          case ItemType.Title:
          case ItemType.Honor:
            break;
          default:
            if (doItems) {
              const count = inv.getItemCount(id);
              if (count > 0) {
                removeMap.add(id, count);
                break;
              }
            }
            if (doResources) {
              const count = inv.getResourceCount(id);
              if (count > 0) removeMap.add(id, count);
            }
            break;
        }
      }
    }

    if (removeMap.size > 0) {
      change = inv.removeItems(removeMap, change);
    }

    if (change.isEmpty()) {
      return 'No items/resources removed';
    }

    player.addNextPackage(NetMsgId.items_change_notify, ChangeInfoSchema, change.toProto());
    return 'Inventory cleaned';
  },
};
