import { AchievementCondition } from './achievement-condition';

const INCREMENTAL_SET: ReadonlySet<number> = (() => {
  const set = new Set<number>();
  for (const [name, value] of Object.entries(AchievementCondition)) {
    if (typeof value === 'number' && (name.endsWith('Total') || name.endsWith('Times'))) {
      set.add(value);
    }
  }
  set.delete(AchievementCondition.AchievementTotal);
  set.add(AchievementCondition.ItemsAdd);
  set.add(AchievementCondition.ItemsDeplete);
  set.add(AchievementCondition.TowerItemsGet);
  set.add(AchievementCondition.TowerEnterRoom);
  return set;
})();

/** Ported from emu.nebula.game.achievement.AchievementHelper. */
export const AchievementHelper = {
  isIncrementalAchievement(condition: number): boolean {
    return INCREMENTAL_SET.has(condition);
  },
};
