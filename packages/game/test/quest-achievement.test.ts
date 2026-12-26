import { describe, expect, test } from 'bun:test';
import { AchievementDef, AchievementParamCond, QuestCondition, QuestType } from '@nebula/model';
import { PlayerChangeInfo } from '../src/player/player-change-info';
import { AchievementCondition } from '../src/achievement/achievement-condition';
import { AchievementHelper } from '../src/achievement/achievement-helper';
import { GameAchievement } from '../src/achievement/game-achievement';
import { AchievementManager } from '../src/achievement/achievement-manager';
import { GameQuest } from '../src/quest/game-quest';
import { StarTowerQuestHelper } from '../src/quest/star-tower-quest-helper';

function makeAchievementDef(
  id: number,
  cond: number,
  aim: number,
  param1 = 0,
  cond1 = AchievementParamCond.EQUALS,
  param2 = 0,
  cond2 = AchievementParamCond.EQUALS
): AchievementDef {
  const def = new AchievementDef();
  def.Id = id;
  def.CompleteCond = cond;
  def.AimNumShow = aim;
  def.Tid1 = 1;
  def.Qty1 = 50;
  def.param1 = param1;
  def.paramCond1 = cond1;
  def.param2 = param2;
  def.paramCond2 = cond2;
  return def;
}

describe('AchievementHelper & GameAchievement', () => {
  test('isIncrementalAchievement matches Java rule (Total/Times minus AchievementTotal + explicit adds)', () => {
    expect(AchievementHelper.isIncrementalAchievement(AchievementCondition.BattleTotal)).toBe(true);
    expect(AchievementHelper.isIncrementalAchievement(AchievementCondition.TowerBattleTimes)).toBe(true);
    expect(AchievementHelper.isIncrementalAchievement(AchievementCondition.ItemsAdd)).toBe(true);
    expect(AchievementHelper.isIncrementalAchievement(AchievementCondition.ItemsDeplete)).toBe(true);
    expect(AchievementHelper.isIncrementalAchievement(AchievementCondition.TowerItemsGet)).toBe(true);
    expect(AchievementHelper.isIncrementalAchievement(AchievementCondition.TowerEnterRoom)).toBe(true);
    expect(AchievementHelper.isIncrementalAchievement(AchievementCondition.AchievementTotal)).toBe(false);
    expect(AchievementHelper.isIncrementalAchievement(AchievementCondition.WorldClassSpecific)).toBe(false);
  });

  test('GameAchievement matches params and refuses to mutate after completion', () => {
    const def = makeAchievementDef(
      100,
      AchievementCondition.CharacterSpecific,
      3,
      103,
      AchievementParamCond.EQUALS,
      2,
      AchievementParamCond.GREATER_THAN_OR_EQ
    );
    const ach = new GameAchievement(def);

    // Wrong param1 or param2 rejected
    expect(ach.trigger(true, 1, 104, 2)).toBe(false);
    expect(ach.trigger(true, 1, 103, 1)).toBe(false);
    expect(ach.curProgress).toBe(0);

    // Matching increments and caps at AimNumShow
    expect(ach.trigger(true, 2, 103, 2)).toBe(true);
    expect(ach.curProgress).toBe(2);
    expect(ach.isComplete()).toBe(false);

    expect(ach.trigger(true, 5, 103, 3)).toBe(true);
    expect(ach.curProgress).toBe(3);
    expect(ach.isComplete()).toBe(true);
    expect(ach.getStatus()).toBe(1);

    // Completed achievement never mutates again
    expect(ach.trigger(true, 10, 103, 5)).toBe(false);
    expect(ach.curProgress).toBe(3);

    ach.claimed = true;
    expect(ach.getStatus()).toBe(2);
    expect(ach.isClaimable()).toBe(false);
    expect(ach.trigger(false, 1, 103, 5)).toBe(false);
  });

  test('AchievementManager ignores ClientReport in server trigger and chains AchievementTotal on completion', () => {
    const battleAch = makeAchievementDef(1, AchievementCondition.BattleTotal, 1);
    const clientAch = makeAchievementDef(2, AchievementCondition.ClientReport, 1);
    const totalAch = makeAchievementDef(3, AchievementCondition.AchievementTotal, 1);
    const byCond = new Map<number, AchievementDef[]>([
      [AchievementCondition.BattleTotal, [battleAch]],
      [AchievementCondition.ClientReport, [clientAch]],
      [AchievementCondition.AchievementTotal, [totalAch]],
    ]);
    const triggers: Array<[number, number]> = [];
    const manager = new AchievementManager({
      uid: 10001,
      hasSession: () => true,
      getAchievementDef: (id) => [battleAch, clientAch, totalAch].find((d) => d.Id === id),
      getAchievementsByCondition: (cond) => byCond.get(cond),
      queueWrite: () => {},
      replaceOne: async () => {},
      addNextPackage: () => {},
      addItems: () => new PlayerChangeInfo().setSuccess(true),
      trigger: (cond, prog) => {
        triggers.push([cond, prog]);
        manager.trigger(cond, prog, 0, 0);
      },
    });

    manager.trigger(AchievementCondition.ClientReport, 5, 0, 0);
    expect(manager.achievements.has(2)).toBe(false);

    manager.trigger(AchievementCondition.BattleTotal, 1, 0, 0);
    expect(manager.achievements.get(1)?.isComplete()).toBe(true);
    expect(manager.achievements.get(3)?.isComplete()).toBe(true);
    expect(triggers).toContainEqual([AchievementCondition.AchievementTotal, 1]);
  });
});

describe('GameQuest & StarTowerQuestHelper', () => {
  test('GameQuest trigger matches cond/param, caps progress, and skips completed quests', () => {
    const q = new GameQuest({
      getId: () => 10,
      getQuestType: () => QuestType.Daily,
      getCompleteCond: () => QuestCondition.QuestWithSpecificType,
      getCompleteCondParams: () => [2, QuestType.Daily],
      getQuestKey: () => (BigInt(QuestType.Daily) << 32n) + 10n,
    });

    expect(q.trigger(QuestCondition.BattleTotal, 1, QuestType.Daily, 0)).toBe(false);
    expect(q.trigger(QuestCondition.QuestWithSpecificType, 1, QuestType.Weekly, 0)).toBe(false);
    expect(q.trigger(QuestCondition.QuestWithSpecificType, 1, QuestType.Daily, 0)).toBe(true);
    expect(q.curProgress).toBe(1);
    expect(q.trigger(QuestCondition.QuestWithSpecificType, 5, QuestType.Daily, 0)).toBe(true);
    expect(q.curProgress).toBe(2);
    expect(q.isComplete()).toBe(true);
    expect(q.trigger(QuestCondition.QuestWithSpecificType, 1, QuestType.Daily, 0)).toBe(false);
  });

  test('StarTowerQuestHelper.matches handles TowerGrowthWithSpecificNote OR semantics', () => {
    const fakeDef = {
      CompleteCond: QuestCondition.TowerGrowthWithSpecificNote,
      param1: 101,
      param2: 202,
      paramCond1: 0,
      paramCond2: 0,
    };
    expect(StarTowerQuestHelper.matches(fakeDef, 101, 0)).toBe(true);
    expect(StarTowerQuestHelper.matches(fakeDef, 202, 0)).toBe(true);
    expect(StarTowerQuestHelper.matches(fakeDef, 303, 0)).toBe(false);
  });
});
