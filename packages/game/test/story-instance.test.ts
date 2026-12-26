import { describe, expect, test } from 'bun:test';
import { type InstanceData, QuestCondition } from '@nebula/model';
import { ItemRewardList } from '@nebula/shared';
import { InstanceManager } from '../src/instance/instance-manager';
import { StoryOptionLog } from '../src/story/story-option-log';

function makeFakeInstance(id: number, energy: number, maxStar = 7): InstanceData {
  const first = new ItemRewardList();
  const regular = new ItemRewardList();
  return {
    getId: () => id,
    getNeedWorldClass: () => 0,
    getEnergyConsume: () => energy,
    getMaxStar: () => maxStar,
    getFirstRewards: () => first,
    getRewards: () => regular,
  };
}

describe('StoryOptionLog', () => {
  test('settles major options without duplicates and caps at 5', () => {
    const log = new StoryOptionLog();
    expect(
      log.settleMajor([
        { Group: 1, Choice: 1 },
        { Group: 1, Choice: 1 },
        { Group: 1, Choice: 2 },
      ])
    ).toBe(true);
    expect(log.getMajorOptionSize()).toBe(2);
    expect(log.hasMajorOption(1, 1)).toBe(true);
    expect(log.hasMajorOption(1, 2)).toBe(true);

    // Duplicate returns false
    expect(log.settleMajor([{ Group: 1, Choice: 1 }])).toBe(false);

    // Caps at 5
    log.settleMajor([
      { Group: 2, Choice: 1 },
      { Group: 3, Choice: 1 },
      { Group: 4, Choice: 1 },
      { Group: 5, Choice: 1 },
      { Group: 6, Choice: 1 },
    ]);
    expect(log.getMajorOptionSize()).toBe(5);
  });

  test('settlePersonality replaces existing group value and encodes factor 5', () => {
    const log = new StoryOptionLog();
    log.settlePersonality([
      { Group: 1, Choice: 2 },
      { Group: 1, Choice: 3 },
    ]);
    expect(log.getPersonalityOptionSize()).toBe(1);
    const encoded = log.toPersonalityProtos();
    expect(encoded[0]?.Group).toBe(1);
    expect(encoded[0]?.Value).toBe((3 << 4) + (5 << 8));
  });
});

describe('InstanceManager', () => {
  test('settleInstance deducts energy, records star log, clears curInstanceId, and sweep requires maxStar', () => {
    let energy = 100;
    const triggers: Array<[number, number]> = [];
    const savedLogs = new Map<number, number>();
    const items: Array<{ id: number; count: number }> = [];

    const mgr = new InstanceManager({
      getEnergy: () => energy,
      consumeEnergy: (amount) => {
        energy -= amount;
      },
      addItem: (id, count) => {
        items.push({ id, count });
      },
      addItems: () => {},
      removeItem: () => {},
      getResourceCount: () => 3,
      saveInstanceLog: (_log, _name, id, star) => {
        savedLogs.set(id, star);
      },
      trigger: (cond, prog) => {
        triggers.push([cond, prog]);
      },
      unlockInstances: false,
      getWeekBossLog: () => savedLogs,
    });

    const inst = makeFakeInstance(101, 20, 7);
    mgr.setCurInstanceId(101, 1);
    const settle = mgr.settleInstance(
      inst,
      QuestCondition.DailyInstanceClearTotal,
      savedLogs,
      'dailyInstanceLog',
      3
    );
    expect(settle.success).toBe(true);
    expect(energy).toBe(80);
    expect(savedLogs.get(101)).toBe(3);
    expect(mgr.curInstanceId).toBe(0);
    expect(mgr.rewardType).toBe(0);
    expect(triggers).toContainEqual([QuestCondition.DailyInstanceClearTotal, 1]);
    expect(triggers).toContainEqual([QuestCondition.BattleTotal, 1]);

    // Sweep rejected before maxStar (7)
    expect(mgr.sweepInstance(inst, QuestCondition.DailyInstanceClearTotal, savedLogs, 1, 1)).toBeNull();

    // Once at maxStar, sweep succeeds
    savedLogs.set(101, 7);
    const sweep = mgr.sweepInstance(inst, QuestCondition.DailyInstanceClearTotal, savedLogs, 1, 2);
    expect(sweep?.success).toBe(true);
    expect(energy).toBe(40);
    expect(items.some((i) => i.id === 21 && i.count === 40)).toBe(true);

    // Sweep rejected when insufficient energy
    expect(mgr.sweepInstance(inst, QuestCondition.DailyInstanceClearTotal, savedLogs, 1, 5)).toBeNull();
  });

  test('settleWeekly clears curInstanceId and consumes ticket; sweepWeekly requires prior clear', () => {
    let tickets = 2;
    const weekLog = new Map<number, number>();
    const mgr = new InstanceManager({
      getEnergy: () => 100,
      consumeEnergy: () => {},
      addItem: () => {},
      addItems: () => {},
      removeItem: (_id, count) => {
        tickets -= count;
      },
      getResourceCount: () => tickets,
      saveInstanceLog: (_log, _name, id, star) => {
        weekLog.set(id, star);
      },
      trigger: () => {},
      unlockInstances: false,
      getWeekBossLog: () => weekLog,
    });

    const boss = makeFakeInstance(201, 0, 1);
    // Sweep blocked before clear
    expect(mgr.sweepWeekly(boss, 1)).toBeNull();

    mgr.setCurInstanceId(201);
    const win = mgr.settleWeekly(boss, true);
    expect(win.success).toBe(true);
    expect(tickets).toBe(1);
    expect(mgr.curInstanceId).toBe(0);
    expect(weekLog.get(201)).toBe(1);

    // Sweep succeeds now and consumes last ticket
    const sweep = mgr.sweepWeekly(boss, 1);
    expect(sweep?.success).toBe(true);
    expect(tickets).toBe(0);

    // Sweep fails without tickets
    expect(mgr.sweepWeekly(boss, 1)).toBeNull();
  });
});
