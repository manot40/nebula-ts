import { create } from '@bufbuild/protobuf';
import { describe, expect, test } from 'bun:test';
import type { GameData, GameDoc } from '@nebula/model';
import { UseBuildSchema } from '@nebula/proto/gen/Public_pb';
import { INFINITY_TOWER_SEASON_PREV_LEVEL_ID, ItemParamMap } from '@nebula/shared';
import { InfinityTowerManager, PlayerChangeInfo, PlayerProgress, VampireSurvivorManager } from '../src';
import { testGameData } from '../../model/test/support';

function makeHarness(gameData: GameData) {
  const updates: Array<{ col: string; id: number; fields: GameDoc }> = [];
  const addedItems = new ItemParamMap();
  const triggers: Array<{ cond: number; prog: number; p1: number; p2: number }> = [];
  const vampireQuestUpdates: Array<{ levelId: number; isWin: boolean; score: number; isSeason: boolean }> =
    [];
  const progress = new PlayerProgress({
    uid: 1001,
    gameData,
    unlockInstances: false,
    queueWrite: (fn) => {
      void fn();
    },
    replaceOne: () => Promise.resolve(),
    updateFields: (col, id, fields) => {
      updates.push({ col, id, fields });
      return Promise.resolve();
    },
    addToSet: () => Promise.resolve(),
  });
  const builds = new Set<number>([101, 102]);
  const level = 60;

  const infinity = new InfinityTowerManager({
    uid: 1001,
    gameData,
    progress,
    queueWrite: (fn) => {
      void fn();
    },
    updateFields: (col, id, fields) => {
      updates.push({ col, id, fields });
      return Promise.resolve();
    },
    addItems: (items, change = new PlayerChangeInfo()) => {
      addedItems.add(items);
      return change;
    },
    trigger: (cond, prog, p1 = 0, p2 = 0) => {
      triggers.push({ cond, prog, p1, p2 });
    },
  });

  const vampire = new VampireSurvivorManager({
    uid: 1001,
    gameData,
    progress,
    getLevel: () => level,
    hasBuild: (id) => builds.has(Number(id)),
    queueWrite: (fn) => {
      void fn();
    },
    updateFields: (col, id, fields) => {
      updates.push({ col, id, fields });
      return Promise.resolve();
    },
    addToSet: () => Promise.resolve(),
    addNextPackage: () => {},
    trigger: (cond, prog, p1 = 0, p2 = 0) => {
      triggers.push({ cond, prog, p1, p2 });
    },
    updateVampireQuests: (levelId, isWin, score, isSeason) => {
      vampireQuestUpdates.push({ levelId, isWin, score, isSeason });
    },
  });

  return { progress, infinity, vampire, updates, addedItems, triggers, vampireQuestUpdates };
}

describe('InfinityTowerManager & VampireSurvivorManager', () => {
  test('normal apply/settle progresses once and rejects duplicate clear', async () => {
    const gameData = await testGameData();
    const { infinity, progress, addedItems } = makeHarness(gameData);
    const [firstLevel] = [...gameData.infinityTowerLevelDataTable];
    expect(firstLevel).toBeDefined();

    expect(infinity.apply(999999, 1)).toBe(false);
    expect(infinity.apply(firstLevel!.Id, 101)).toBe(true);
    expect(infinity.settle(0)?.success).toBe(false);

    const win = infinity.settle(1);
    expect(win?.success).toBe(true);
    const towerId = firstLevel!.getTowerId(gameData);
    expect(progress.infinityTowerLog.get(towerId)).toBe(firstLevel!.Id);
    const countAfterFirst = [...addedItems.values()].reduce((a, b) => a + b, 0);

    // Re-applying and clearing the same level gives no duplicate rewards
    expect(infinity.apply(firstLevel!.Id, 101)).toBe(true);
    const dup = infinity.settle(1);
    expect(dup?.success).toBe(false);
    expect([...addedItems.values()].reduce((a, b) => a + b, 0)).toBe(countAfterFirst);
  });

  test('season apply/settle keeps best score and claims star rewards once only', async () => {
    const gameData = await testGameData();
    const { infinity, progress } = makeHarness(gameData);

    const control = [...gameData.infinityTowerSeasonControlDataTable][0];
    if (!control) throw new Error('No infinity tower season in the resource data');
    const stage = [...gameData.infinityTowerSeasonStageDataTable].find(
      (s) => s.GroupId === control.StageGroupId && s.PrevStageId === 0
    );
    expect(stage).toBeDefined();
    const floor = [...gameData.infinityTowerSeasonFloorDataTable].find((f) => f.GroupId === stage!.Id);
    expect(floor).toBeDefined();

    // Locked before clearing required normal floor
    const reqLevel = gameData.infinityTowerLevelDataTable.get(INFINITY_TOWER_SEASON_PREV_LEVEL_ID);
    if (reqLevel) {
      expect(infinity.applySeason(control.Id, stage!.Id, floor!.Id, 101, 1)).toBe(false);
      progress.addInfinityTowerLog(reqLevel);
    }

    expect(infinity.applySeason(control.Id, stage!.Id, floor!.Id, 101, 1)).toBe(true);
    const scoreHigh = Math.max(floor!.StarScore4, floor!.StarScore1, 1000);
    const res1 = infinity.settleSeason(control.Id, scoreHigh, 50);
    expect(res1?.success).toBe(true);

    // Lower score does not overwrite best
    expect(infinity.applySeason(control.Id, stage!.Id, floor!.Id, 101, 1)).toBe(true);
    const scoreLow = Math.max(floor!.StarScore1, 1);
    infinity.settleSeason(control.Id, scoreLow, 10);
    expect(
      infinity.getSeasonLogs().get(control.Id)?.stages.get(stage!.Id)?.levels.get(floor!.Id)?.score
    ).toBe(scoreHigh);

    // Claim stage star reward once
    const claim1 = infinity.claimStageStarRewards(control.Id, stage!.Id);
    expect(claim1?.success).toBe(true);
    expect(infinity.claimStageStarRewards(control.Id, stage!.Id)).toBeNull();
  });

  test('vampire apply/select/extra/chest/area/restart/settle and talent unlock/reset', async () => {
    const gameData = await testGameData();
    const { vampire, progress, vampireQuestUpdates } = makeHarness(gameData);
    const vs = [...gameData.vampireSurvivorDataTable].find(
      (d) => d.Mode === 1 && d.FateCardBundle.length > 0
    );
    expect(vs).toBeDefined();

    // Missing build rejected
    expect(vampire.apply(vs!.Id, [create(UseBuildSchema, { BuildId: 999n })])).toBeNull();

    const game = vampire.apply(vs!.Id, [create(UseBuildSchema, { BuildId: 101n })]);
    expect(game).not.toBeNull();
    expect(game!.rewards.length).toBeGreaterThan(0);

    const picked = game!.selectReward(0, false);
    expect(picked).toBeGreaterThan(0);
    expect(game!.cards.has(picked)).toBe(true);

    expect(game!.selectExtraReward(0, true)).toBe(0);
    const extra = game!.selectExtraReward(0, false);
    expect(extra).toBeGreaterThan(0);
    expect(game!.cards.has(extra)).toBe(true);

    const chest = game!.calcRewardChest(1, 1);
    expect(chest.length).toBeGreaterThan(0);

    const area = game!.settleArea(30, [10, 2, 1, 1, 0, 0, 0, 0, 0, 0]);
    expect(area.score).toBeGreaterThan(0);

    game!.restart();
    expect(game!.cards.size).toBe(0);
    expect(game!.areas.length).toBe(0);

    const chest2 = game!.calcRewardChest(1, 1);
    expect(chest2.length).toBeGreaterThan(0);
    game!.settleArea(20, [5, 1, 0, 1, 0, 0, 0, 0, 0, 0]);
    vampire.settle(true, game!.getTotalScore());
    expect(vampire.game).toBeNull();
    expect(progress.fateCards.size).toBeGreaterThan(0);
    expect(vampireQuestUpdates.length).toBe(1);

    // Talents: remove dead <= 5 filter (all VampireTalent rows cost >= 10)
    const rootTalent = [...gameData.vampireTalentDataTable].find((t) => t.Prev.length === 0);
    expect(rootTalent).toBeDefined();
    const childTalent = [...gameData.vampireTalentDataTable].find((t) => t.Prev.includes(rootTalent!.Id));
    const neededPoints = rootTalent!.Point + (childTalent?.Point ?? 0);
    const neededCards = Math.ceil(neededPoints / 5);
    for (let i = 0; i < neededCards; i++) progress.fateCards.add(800000 + i);

    if (childTalent) {
      expect(vampire.unlockTalent(childTalent.Id)).toBe(false);
    }
    expect(vampire.unlockTalent(rootTalent!.Id)).toBe(true);
    expect(vampire.unlockTalent(rootTalent!.Id)).toBe(false);
    expect(vampire.getUsedTalentPoints()).toBe(rootTalent!.Point);
    if (childTalent) {
      expect(vampire.unlockTalent(childTalent.Id)).toBe(true);
      expect(vampire.getUsedTalentPoints()).toBe(rootTalent!.Point + childTalent.Point);
    }
    vampire.resetTalents();
    expect(vampire.getUsedTalentPoints()).toBe(0);
  });

  test('vampire apply rejections, defeat settle, keep-best log and node notify byte order', async () => {
    const gameData = await testGameData();
    const { vampire, progress } = makeHarness(gameData);
    const notified: Array<{ msgId: number; nodes: Uint8Array }> = [];
    let level = 1;
    const notifiedVampire = new VampireSurvivorManager({
      uid: 1001,
      gameData,
      progress,
      getLevel: () => level,
      hasBuild: (id) => id === 101n || id === 102n,
      queueWrite: (fn) => {
        void fn();
      },
      updateFields: () => Promise.resolve(),
      addToSet: () => Promise.resolve(),
      addNextPackage: (msgId, _schema, message) => {
        const msg = message as { Nodes?: Uint8Array };
        if (msg.Nodes) notified.push({ msgId, nodes: msg.Nodes });
      },
      trigger: () => {},
      updateVampireQuests: () => {},
    });

    const highLv = [...gameData.vampireSurvivorDataTable].find((d) => d.NeedWorldClass > 1);
    if (highLv) {
      expect(
        notifiedVampire.apply(
          highLv.Id,
          Array.from({ length: highLv.Mode }, () => create(UseBuildSchema, { BuildId: 101n }))
        )
      ).toBeNull();
    }

    const vs = [...gameData.vampireSurvivorDataTable].find(
      (d) => d.Mode === 1 && d.FateCardBundle.length > 0
    );
    expect(vs).toBeDefined();
    level = vs!.NeedWorldClass;
    // Mode mismatch rejected
    expect(notifiedVampire.apply(vs!.Id, [])).toBeNull();
    expect(
      notifiedVampire.apply(vs!.Id, [
        create(UseBuildSchema, { BuildId: 101n }),
        create(UseBuildSchema, { BuildId: 102n }),
      ])
    ).toBeNull();

    // Seed and unlock root talent so notify carries non-zero Nodes
    const rootTalent = [...gameData.vampireTalentDataTable].find((t) => t.Prev.length === 0);
    expect(rootTalent).toBeDefined();
    for (let i = 0; i < Math.ceil(rootTalent!.Point / 5); i++) progress.fateCards.add(850000 + i);
    expect(notifiedVampire.unlockTalent(rootTalent!.Id)).toBe(true);

    // Defeat saves new fateCards, emits notify with toByteArray(), does not mark log passed
    const g1 = notifiedVampire.apply(vs!.Id, [create(UseBuildSchema, { BuildId: 101n })])!;
    g1.selectReward(0, false);
    const cardsBefore = progress.fateCards.size;
    notifiedVampire.settle(false, 500);
    expect(progress.fateCards.size).toBeGreaterThan(cardsBefore);
    expect(progress.vampireLog.get(vs!.Id)?.passed ?? false).toBe(false);
    expect(notified.length).toBeGreaterThan(0);
    expect(notified[notified.length - 1]!.nodes).toEqual(notifiedVampire.talents.toByteArray());

    // Keep-best / overwrite rule on victory
    expect(vampire.apply(vs!.Id, [create(UseBuildSchema, { BuildId: 101n })])).not.toBeNull();
    vampire.settle(true, 1000);
    expect(progress.vampireLog.get(vs!.Id)?.passed).toBe(true);
    expect(progress.vampireLog.get(vs!.Id)?.score).toBe(1000);

    expect(vampire.apply(vs!.Id, [create(UseBuildSchema, { BuildId: 101n })])).not.toBeNull();
    vampire.settle(true, 400);
    expect(progress.vampireLog.get(vs!.Id)?.score).toBe(1000);

    expect(vampire.apply(vs!.Id, [create(UseBuildSchema, { BuildId: 101n })])).not.toBeNull();
    vampire.settle(true, 1500);
    expect(progress.vampireLog.get(vs!.Id)?.score).toBe(1500);
  });
});
