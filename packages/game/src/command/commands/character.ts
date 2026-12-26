import { create } from '@bufbuild/protobuf';
import { NetMsgId } from '@nebula/proto';
import { CharsSchema } from '@nebula/proto/gen/PubilcGm_pb';
import { parseSafeInt } from '@nebula/shared';
import type { GameCharacter } from '../../character/game-character';
import type { CommandHandler } from '../command-manager';

/** Ported from emu.nebula.command.commands.CharacterCommand. */
export const characterCommand: CommandHandler = {
  label: 'character',
  aliases: ['c', 'char'],
  permission: 'player.character',
  requireTarget: true,
  desc: "!char [all | character ids...] lv(level) a(ascension) s(skill level) t(talent level) f(affinity level) = Changes the targeted player's characters. Multiple character ids can be given, and 'all' applies the changes to every owned character.",
  execute(args, ctx) {
    const player = args.target!;
    const characters = new Set<GameCharacter>();

    for (const rawArg of args.list) {
      const arg = rawArg.toLowerCase();
      if (arg === 'all') {
        for (const ch of player.characters.getCharacterCollection()) characters.add(ch);
        continue;
      }
      const ch = player.characters.getCharacterById(parseSafeInt(arg));
      if (ch) characters.add(ch);
    }

    if (characters.size === 0) {
      return 'Error: No characters selected';
    }

    const modified: GameCharacter[] = [];
    for (const ch of characters) {
      if (args.setCharacterProperties(ch, ctx.gameData)) {
        ch.save();
        modified.push(ch);
      }
    }

    if (modified.length === 0) {
      return 'No changes applied';
    }

    player.addNextPackage(
      NetMsgId.chars_final_notify,
      CharsSchema,
      create(CharsSchema, { List: modified.map((c) => c.toProto()) })
    );

    if (args.level > 0 && args.level <= 90) {
      for (const ch of modified) {
        player.characters.triggerCharacterAchievements(ch);
      }
    }

    return `Updated ${modified.length} character(s)`;
  },
};
