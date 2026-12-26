import { AchievementParamCond, QuestCondition, QuestType } from '@nebula/model';
import type { GameQuest } from './game-quest';

export interface StarTowerQuestMatchData {
  readonly CompleteCond?: number;
  readonly completeCond?: number;
  readonly param1: number;
  readonly param2: number;
  readonly paramCond1: number;
  readonly paramCond2: number;
}

/** Ported from emu.nebula.game.quest.StarTowerQuestHelper. */
export const StarTowerQuestHelper = {
  isUnlocked(
    getQuest: (type: number, questId: number) => GameQuest | undefined,
    preTowerQuestIds: readonly number[]
  ): boolean {
    for (const preId of preTowerQuestIds) {
      const quest = getQuest(QuestType.Tower, preId);
      if (!quest || !quest.claimed) return false;
    }
    return true;
  },

  matches(data: StarTowerQuestMatchData, param1: number, param2: number): boolean {
    const cond = data.completeCond ?? data.CompleteCond ?? 0;
    if (cond === QuestCondition.TowerGrowthWithSpecificNote) {
      const matchesFirst = data.param1 !== 0 && param1 === data.param1;
      const matchesSecond = data.param2 !== 0 && param1 === data.param2;
      return matchesFirst || matchesSecond;
    }
    return (
      matchesParam(data.param1, data.paramCond1, param1) &&
      matchesParam(data.param2, data.paramCond2, param2)
    );
  },
};

function matchesParam(param: number, cond: number, value: number): boolean {
  if (param === 0) return true;
  return AchievementParamCond.getByValue(cond).test(param, value);
}
