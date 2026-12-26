import { create } from '@bufbuild/protobuf';
import { NetMsgId } from '@nebula/proto';
import { CharsSchema } from '@nebula/proto/gen/PubilcGm_pb';
import { parseSafeInt } from '@nebula/shared';
import { CharacterGem } from '../../character/character-gem';
import type { CommandHandler } from '../command-manager';

/** Ported from emu.nebula.command.commands.EmblemCommand. */
export const emblemCommand: CommandHandler = {
  label: 'emblem',
  aliases: ['e', 'gem'],
  permission: 'player.emblem',
  requireTarget: true,
  desc: "!emblem [character id] [emblem slot] [attribute value id 1] [attribute value id 2] [attribute value id 3] [attribute value id 4] = Sets the four attribute values of an emblem in the targeted player's character emblem slot, creating or replacing the gem as needed.",
  execute(args, ctx) {
    const player = args.target!;
    if (args.list.length < 6) {
      return 'Error: Not enough args';
    }

    const charId = parseSafeInt(args.list[0]);
    const slotId = parseSafeInt(args.list[1]);
    const attributes: number[] = [];

    for (let i = 2; i < 6; i++) {
      const attr = parseSafeInt(args.list[i]);
      if (!ctx.gameData.charGemAttrValueDataTable.get(attr)) {
        return `Error: Invalid attribute value id in position ${i - 2}`;
      }
      attributes.push(attr);
    }

    const character = player.characters.getCharacterById(charId);
    if (!character) {
      return 'Error: No trekker selected';
    }

    const slot = character.getGemSlot(slotId);
    if (!slot) {
      return 'Error: Invalid slot selected';
    }

    const preset = character.getCurrentGemPreset();
    let gem = slot.getGem(preset.getGemIndex(slotId));
    if (!gem) {
      if (slot.isFull()) {
        preset.setGemIndex(slotId, 0);
        gem = slot.getGem(preset.getGemIndex(slotId));
      } else {
        gem = new CharacterGem(attributes);
        slot.gems.push(gem);
        preset.setGemIndex(slotId, slot.gems.length - 1);
      }
      if (!gem) {
        return 'An unknown error has occured';
      }
    }

    gem.attributes = [...attributes];
    character.save();

    player.addNextPackage(
      NetMsgId.chars_final_notify,
      CharsSchema,
      create(CharsSchema, { List: [character.toProto()] })
    );

    return 'Updated emblem for character';
  },
};
