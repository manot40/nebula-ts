import { create } from '@bufbuild/protobuf';
import { ItemSubType } from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import { CharSchema, ChangeInfoSchema, DiscSchema, ItemSchema } from '@nebula/proto/gen/Public_pb';
import { GOLD_ITEM_ID, ItemParamMap } from '@nebula/shared';
import { PlayerChangeInfo } from '../../player/player-change-info';
import type { CommandHandler } from '../command-manager';

const MATERIAL_ITEM_SUBTYPES = new Set<number>([
  ItemSubType.DiscStrengthen,
  ItemSubType.DiscPromote,
  ItemSubType.SkillStrengthen,
  ItemSubType.CharacterLimitBreak,
  ItemSubType.Equipment,
]);

/** Ported from emu.nebula.command.commands.GiveAllCommand. */
export const giveAllCommand: CommandHandler = {
  label: 'giveall',
  aliases: ['ga'],
  permission: 'player.give',
  requireTarget: true,
  desc: '!giveall [materials | discs | characters | skins] lv(level) a(ascension) s(skill level) t(talent/crescendo level) = Gives the targeted player all materials, discs, characters, or paid skins. The level, ascension, skill, and talent values are applied to newly added characters and discs.',
  execute(args, ctx) {
    const target = args.target!;
    const type = args.get(0).toLowerCase();
    const change = new PlayerChangeInfo();
    let message = '';

    switch (type) {
      case 'm':
      case 'materials':
      case 'mats': {
        const items = new ItemParamMap();
        for (const data of ctx.gameData.itemDataTable) {
          if (!MATERIAL_ITEM_SUBTYPES.has(data.Stype)) continue;
          items.add(data.Id, 10_000);
        }
        items.add(30001, 10_000);
        items.add(30002, 10_000);
        items.add(30003, 10_000);
        items.add(30004, 10_000);
        items.add(GOLD_ITEM_ID, 50_000_000);
        target.inventory.addItems(items, change);
        message = `Giving ${target.name} ${items.size} items.\n`;
        break;
      }
      case 'd':
      case 'disc':
      case 'discs': {
        for (const data of ctx.gameData.discDataTable) {
          if (!data.Available || !data.Visible) continue;
          if (target.characters.hasDisc(data.Id)) continue;
          const disc = target.characters.addDisc(data.Id);
          if (!disc) continue;
          if (args.setDiscProperties(disc)) disc.save();
          change.add(DiscSchema, disc.toProto());
        }
        message = `Giving ${target.name} all discs.\n`;
        break;
      }
      case 'c':
      case 'char':
      case 'characters':
      case 'trekkers':
      case 't': {
        for (const data of ctx.gameData.characterDataTable) {
          if (!data.Available || !data.Visible) continue;
          if (target.characters.hasCharacter(data.Id)) continue;
          const ch = target.characters.addCharacter(data.Id);
          if (!ch) continue;
          if (args.setCharacterProperties(ch, ctx.gameData)) ch.save();
          change.add(CharSchema, ch.toProto());
        }
        message = `Giving ${target.name} all characters.\n`;
        break;
      }
      case 'skin':
      case 'skins': {
        let count = 0;
        for (const data of ctx.gameData.characterSkinDataTable) {
          if (data.Type !== 3) continue;
          if (!target.characters.hasCharacter(data.CharId)) continue;
          if (!data.released) continue;
          if (target.inventory.addSkin(data.Id)) {
            count++;
            change.add(ItemSchema, create(ItemSchema, { Id: BigInt(data.Id), Qty: 1 }));
          }
        }
        message = `Giving ${count} skins.\n`;
        break;
      }
      default:
        break;
    }

    if (change.isEmpty()) {
      return 'No items given to the player';
    }

    target.addNextPackage(NetMsgId.items_change_notify, ChangeInfoSchema, change.toProto());
    return message;
  },
};
