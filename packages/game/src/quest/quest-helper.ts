import { QuestCondition, QuestType } from '@nebula/model';

export interface QuestParams {
  readonly completeCond: number;
  readonly completeCondParams: readonly number[];
}

export const DEFAULT_QUEST_PARAMS: QuestParams = { completeCond: 0, completeCondParams: [0] };

/** Ported from emu.nebula.game.quest.QuestHelper. */
export const battlePassQuestParams = new Map<number, QuestParams>([
  [1001, { completeCond: QuestCondition.LoginTotal, completeCondParams: [1] }],
  [1002, { completeCond: QuestCondition.EnergyDeplete, completeCondParams: [160] }],
  [1003, { completeCond: QuestCondition.BattleTotal, completeCondParams: [6] }],
  [1004, { completeCond: QuestCondition.QuestWithSpecificType, completeCondParams: [5, QuestType.Daily] }],
  [2001, { completeCond: QuestCondition.TowerEnterFloor, completeCondParams: [1] }],
  [2002, { completeCond: QuestCondition.WeekBoosClearSpecificDifficultyAndTotal, completeCondParams: [3] }],
  [2003, { completeCond: QuestCondition.BattleTotal, completeCondParams: [20] }],
  [2004, { completeCond: QuestCondition.LoginTotal, completeCondParams: [5] }],
  [2005, { completeCond: QuestCondition.AgentFinishTotal, completeCondParams: [3] }],
  [2006, { completeCond: QuestCondition.ItemsDeplete, completeCondParams: [100000, 1] }],
  [2007, { completeCond: QuestCondition.GiftGiveTotal, completeCondParams: [5] }],
  [2008, { completeCond: QuestCondition.EnergyDeplete, completeCondParams: [1200] }],
]);
