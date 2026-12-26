import type { GameData } from '@nebula/model';
import { parseSafeInt } from '@nebula/shared';
import type { CommandHandler } from '../command-manager';

const RELOG_HINT = ' Restart the game to see the change.';

interface ElementEntry {
  readonly towerId: number;
  readonly name: string;
  readonly aliases: readonly string[];
}

const ELEMENTS: readonly ElementEntry[] = [
  { towerId: 1, name: 'generic', aliases: ['none'] },
  { towerId: 2, name: 'ignis', aliases: ['fire'] },
  { towerId: 3, name: 'ventus', aliases: ['wind'] },
  { towerId: 4, name: 'lux', aliases: ['light'] },
  { towerId: 5, name: 'aqua', aliases: ['water'] },
  { towerId: 6, name: 'terra', aliases: ['earth'] },
  { towerId: 7, name: 'umbra', aliases: ['dark'] },
];

function elementName(towerId: number): string {
  return ELEMENTS[towerId - 1]?.name ?? `tower${towerId}`;
}

function parseTowerId(element: string): number {
  const id = parseSafeInt(element);
  if (id >= 1 && id <= 7) return id;
  const lower = element.toLowerCase();
  for (const e of ELEMENTS) {
    if (e.name === lower || e.aliases.includes(lower)) return e.towerId;
  }
  return 0;
}

function describeLevel(gameData: GameData, towerId: number, levelId: number): string {
  const level = gameData.infinityTowerLevelDataTable.get(levelId);
  if (!level) return `${elementName(towerId)} ?`;
  const diffs = [...gameData.infinityTowerDifficultyDataTable.values()]
    .filter((d) => d.TowerId === towerId)
    .sort((a, b) => a.Id - b.Id);
  const levels = [...gameData.infinityTowerLevelDataTable.values()]
    .filter((l) => l.DifficultyId === level.DifficultyId)
    .sort((a, b) => a.Id - b.Id);
  const section = diffs.findIndex((d) => d.Id === level.DifficultyId) + 1;
  const position = levels.indexOf(level) + 1;
  return `${elementName(towerId)} ${section} ${position}`;
}

/** Ported from emu.nebula.command.commands.ArenaCommand. */
export const arenaCommand: CommandHandler = {
  label: 'arena',
  aliases: ['setarena'],
  permission: 'player.arena',
  requireTarget: false,
  desc: '!arena [element] [floor] [level] [@uid] | !arena clear = Sets the Menace Arena floor and level for the targeted player, or clears their progress. Elements: generic, ignis, ventus, lux, aqua, terra, umbra (or 1-7). Run without args to view progress. Requires a relog.',
  async execute(args, ctx) {
    const target = args.target;

    if (!target && args.targetUid !== 0) {
      return `Player @${args.targetUid} not found or offline.`;
    }

    if (!target) {
      return [
        'No @id specified. Run in-game or add @UID to target someone from console.',
        'Usage: !arena [element] [floor] [level] [@id] | !arena clear',
        'Elements: generic, ignis, ventus, lux, aqua, terra, umbra',
      ].join('\n');
    }

    if (args.size() === 0) {
      const logMap = target.progress.infinityTowerLog;
      const header =
        logMap.size === 0
          ? `No infinity tower progress for ${target.name}.`
          : `Infinity tower progress for ${target.name}:${[...logMap.entries()]
              .map(([k, v]) => ` [${describeLevel(ctx.gameData, k, v)}]`)
              .join('')}`;
      return [
        header,
        'Usage: !arena [element] [floor] [level] [@id] | !arena clear',
        'Elements: generic, ignis, ventus, lux, aqua, terra, umbra',
      ].join('\n');
    }

    const progress = target.progress;
    if (args.get(0).toLowerCase() === 'clear') {
      progress.infinityTowerLog.clear();
      progress.save();
      return `Infinity tower progress cleared for ${target.name}.${RELOG_HINT}`;
    }

    const towerId = parseTowerId(args.get(0));
    if (towerId <= 0) {
      return `Unknown element '${args.get(0)}'. Use [generic, ignis, ventus, lux, aqua, terra, umbra].`;
    }

    let floorArg = args.get(1);
    let levelArg = args.get(2);
    if (floorArg.includes('-')) {
      const idx = floorArg.indexOf('-');
      const left = floorArg.slice(0, idx);
      const right = floorArg.slice(idx + 1);
      floorArg = left;
      if (right.length > 0) levelArg = right;
    }

    const section = parseSafeInt(floorArg);
    const position = parseSafeInt(levelArg);
    if (section < 1 || section > 20) {
      return `Invalid floor ${floorArg}. Floor must be 1-20. Usage: !arena [element] [floor] [level] [@id]`;
    }
    if (position < 1 || position > 10) {
      return `Invalid level ${levelArg}. Level must be 1-10. Usage: !arena [element] [floor] [level] [@id]`;
    }

    const diffs = [...ctx.gameData.infinityTowerDifficultyDataTable.values()]
      .filter((d) => d.TowerId === towerId)
      .sort((a, b) => a.Id - b.Id);
    if (section > diffs.length) {
      return `Tower ${elementName(towerId)} only has ${diffs.length} sections.`;
    }
    const difficultyId = diffs[section - 1]!.Id;

    const levels = [...ctx.gameData.infinityTowerLevelDataTable.values()]
      .filter((l) => l.DifficultyId === difficultyId)
      .sort((a, b) => a.Id - b.Id);
    if (position > levels.length) {
      return `Section ${section} only has ${levels.length} levels.`;
    }
    let selected = levels[position - 1]!;

    const towerLevels = [...ctx.gameData.infinityTowerLevelDataTable.values()]
      .filter((l) => l.getTowerId(ctx.gameData) === towerId)
      .sort((a, b) => (a.DifficultyId !== b.DifficultyId ? a.DifficultyId - b.DifficultyId : a.Id - b.Id));
    const index = towerLevels.indexOf(selected);
    if (index <= 0) {
      progress.infinityTowerLog.delete(towerId);
      progress.save();
      return `Cleared ${elementName(towerId)} progress for ${target.name}.${RELOG_HINT}`;
    }
    selected = towerLevels[index - 1]!;

    const levelId = selected.Id;
    progress.infinityTowerLog.set(towerId, levelId);
    await ctx.gameStore.updateFields('progress', target.uid, { [`infinityTowerLog.${towerId}`]: levelId });

    return `Set ${elementName(towerId)} ${section} ${position} (level ${levelId}) for ${target.name}.${RELOG_HINT}`;
  },
};
