import type { GameData } from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import { StarTowerBuildInfoSchema } from '@nebula/proto/gen/PublicStarTower_pb';
import {
  CHARACTER_TAG_SUPPORT,
  CHARACTER_TAG_VANGUARD,
  CHARACTER_TAG_VERSATILE,
  ItemParamMap,
  isNumeric,
  parseSafeInt,
  randomChance,
  randomElement,
  randomRange,
} from '@nebula/shared';
import type { GameCharacter } from '../../character/game-character';
import type { GameDisc } from '../../character/game-disc';
import type { CommandHandler } from '../command-manager';
import { StarTowerBuildData } from './build';

const COMMON_SUB_NOTE_SKILLS = [90011, 90012, 90013, 90014, 90015, 90016, 90017] as const;

function shuffle<T>(arr: T[]): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
}

function pickRandomCharacter(builder: StarTowerBuildData): void {
  const candidates = [...builder.player.characters.getCharacterCollection()].filter(
    (c) => !builder.characters.includes(c)
  );
  let list: GameCharacter[] = [];

  if (builder.characters.length === 0) {
    list = candidates.filter((c) => c.data.des?.Tag.includes(CHARACTER_TAG_VANGUARD));
    if (list.length === 0) list = candidates;
  } else {
    const element = builder.characters[0]!.getElementType();
    list = candidates.filter((c) => c.data.elementType === element);
    if (list.length === 0) list = candidates;
    shuffle(list);

    for (const c of list) {
      if (c.data.des?.Tag.includes(CHARACTER_TAG_SUPPORT)) {
        builder.characters.push(c);
        return;
      }
    }
    for (const c of list) {
      if (c.data.des?.Tag.includes(CHARACTER_TAG_VERSATILE)) {
        builder.characters.push(c);
        return;
      }
    }
  }

  const picked = randomElement(list);
  if (picked) builder.characters.push(picked);
}

function pickRandomDisc(builder: StarTowerBuildData, gameData: GameData): void {
  const element = builder.characters[0]!.getElementType();
  const discs = [...builder.player.characters.getDiscCollection()].filter(
    (d) => !builder.discs.includes(d)
  );
  let list: GameDisc[] = discs.filter((d) => d.data.elementType === element);
  if (list.length === 0) list = discs;
  if (list.length === 0) return;

  shuffle(list);
  for (const d of list) {
    if (gameData.itemDataTable.get(d.discId)?.Rarity === 1) {
      builder.discs.push(d);
      return;
    }
  }
  for (const d of list) {
    if (gameData.itemDataTable.get(d.discId)?.Rarity === 2) {
      builder.discs.push(d);
      return;
    }
  }
  builder.discs.push(list[0]!);
}

function generateSubNotes(builder: StarTowerBuildData, subNoteScore: number): void {
  const drops: number[] = [];
  for (const c of builder.characters) {
    const id = c.data.elementType?.subNoteSkillItemId ?? 0;
    if (id !== 0 && !drops.includes(id)) drops.push(id);
  }
  for (const d of builder.discs) {
    const id = d.data.elementType?.subNoteSkillItemId ?? 0;
    if (id !== 0 && !drops.includes(id)) drops.push(id);
  }
  for (const id of COMMON_SUB_NOTE_SKILLS) {
    drops.push(id);
  }

  shuffle(drops);
  let amount = Math.ceil(subNoteScore / 15);
  const totalSubNotes = amount;

  const budget = new ItemParamMap();
  let totalValue = 0;
  for (const subNote of drops) {
    const value = randomRange(1, 10);
    budget.add(subNote, value);
    totalValue += value;
  }

  for (const subNote of drops) {
    const value = budget.get(subNote);
    let count = totalValue > 0 ? Math.ceil((value / totalValue) * totalSubNotes) : 0;
    const cur = builder.build.subNoteSkills.get(subNote);
    const max = Math.max(99 - cur, 0);
    count = Math.min(Math.min(count, amount), max);
    amount -= count;
    builder.build.subNoteSkills.add(subNote, count);
  }

  if (amount > 0) {
    shuffle(drops);
    for (const subNote of drops) {
      if (amount <= 0) break;
      const cur = builder.build.subNoteSkills.get(subNote);
      if (cur >= 99) continue;
      const count = Math.min(99 - cur, amount);
      amount -= count;
      builder.build.subNoteSkills.add(subNote, count);
    }
  }

  builder.toBuild();
}

function generatePotentials(builder: StarTowerBuildData, gameData: GameData, initialScore: number): void {
  let potentialScore = initialScore;
  const characters: GameCharacter[] = [
    builder.characters[0]!,
    builder.characters[0]!,
    builder.characters[1]!,
    builder.characters[2]!,
  ];
  shuffle(characters);

  const specialCounter = new ItemParamMap();
  for (const [id] of builder.build.potentials.entries()) {
    const p = gameData.potentialDataTable.get(id);
    if (p?.isSpecial()) specialCounter.add(p.CharId, 1);
  }

  const main = builder.characters[0]!;
  while (potentialScore > 0 && characters.length > 0) {
    const character = randomElement(characters)!;
    const data = gameData.charPotentialDataTable.get(character.charId);
    if (!data) break;

    const sp = specialCounter.get(character.charId);
    const special = sp < 2 && potentialScore >= 180 ? randomChance(0.25) : false;
    if (special) specialCounter.add(character.charId, 1);

    const list = data.getPotentialList(main === character, special);
    const potentials: number[] = [];
    for (const id of list) {
      const p = gameData.potentialDataTable.get(id);
      if (!p) continue;
      if (builder.build.potentials.get(id) >= p.MaxLevel) continue;
      potentials.push(id);
    }

    if (potentials.length === 0) {
      for (let i = characters.length - 1; i >= 0; i--) {
        if (characters[i] === character) characters.splice(i, 1);
      }
      continue;
    }

    const id = randomElement(potentials)!;
    const potential = gameData.potentialDataTable.get(id)!;
    builder.build.potentials.add(id, 1);
    potentialScore -= potential.getBuildScore(1);
  }
}

/** Ported from emu.nebula.command.commands.AutoBuildCommand. */
export const autoBuildCommand: CommandHandler = {
  label: 'autobuild',
  aliases: ['ab'],
  permission: 'player.build',
  requireTarget: true,
  desc: '!autobuild [character/disc/potential/sub-note skill ids...] lv(record level) s(record score) [-nn] [-np] = Generates a record for the targeted player, auto-filling random characters, discs, potentials, and sub-note skills to reach the target record level (default 40) or score. -nn skips sub-note skills and -np skips potentials.',
  execute(args, ctx) {
    const target = args.target!;
    const builder = new StarTowerBuildData(target, ctx.gameData);

    for (const arg of args.list) {
      const id = parseSafeInt(arg);
      if (id !== 0) {
        builder.parseItem(id, 1);
      } else if (!isNumeric(arg)) {
        const items = args.parsePresetCode(arg, ctx.gameData);
        if (items !== null) builder.parseItems(items);
      }
    }

    if (args.map !== null) {
      builder.parseItems(args.map);
    }

    while (builder.characters.length > 3) builder.characters.pop();
    while (builder.discs.length > 6) builder.discs.pop();

    if (builder.characters.length < 3) {
      const need = 3 - builder.characters.length;
      for (let i = 0; i < need; i++) pickRandomCharacter(builder);
      if (builder.characters.length < 3) {
        return 'Error: Not enough trekkers in the record';
      }
    }

    if (builder.discs.length < 6) {
      const need = 6 - builder.discs.length;
      for (let i = 0; i < need; i++) pickRandomDisc(builder, ctx.gameData);
    }

    let targetLevel = 0;
    let targetScore = 0;
    if (args.skill < 0) {
      targetLevel = 40;
    } else {
      targetScore = args.skill;
    }
    if (args.level > 0) {
      targetLevel = args.level;
    }
    if (targetLevel > 0) {
      const data = ctx.gameData.starTowerBuildRankDataTable.get(targetLevel);
      if (data) targetScore = data.MinGrade;
    }

    builder.toBuild();

    const shouldGenerateNotes = !args.hasFlag('-nn') && !args.hasFlag('-nonotes');
    const shouldGeneratePotentials = !args.hasFlag('-np') && !args.hasFlag('-nopotentials');

    if (shouldGenerateNotes) {
      let score = Math.max(targetScore - builder.build.score, 0);
      if (shouldGeneratePotentials) score = Math.trunc(score * 0.4);
      generateSubNotes(builder, score);
    }
    if (shouldGeneratePotentials) {
      const score = Math.max(targetScore - builder.build.score, 0);
      generatePotentials(builder, ctx.gameData, score);
    }

    const build = builder.toBuild();
    target.starTowerManager.addBuild(build);
    target.addNextPackage(NetMsgId.st_import_build_notify, StarTowerBuildInfoSchema, build.toProto());

    let result = `Generated record for ${target.name}`;
    if (args.sender === null) {
      result += ' (This command may take time to update on the client)';
    }
    return result;
  },
};
