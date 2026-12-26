import { existsSync } from 'node:fs';
import path from 'node:path';
import { create } from '@bufbuild/protobuf';
import { describe, expect, test } from 'bun:test';
import { loadGameData, type GameData, type GameDoc } from '@nebula/model';
import { UseBuildSchema } from '@nebula/proto/gen/Public_pb';
import { INFINITY_TOWER_SEASON_PREV_LEVEL_ID, ItemParamMap } from '@nebula/shared';
import { InfinityTowerManager, PlayerChangeInfo, PlayerProgress, VampireSurvivorManager } from '../src';

let cachedGameData: GameData | null = null;
async function getGameData(): Promise<GameData> {
  if (cachedGameData) return cachedGameData;
  const candidates = [
    process.env.NEBULA_RESOURCE_DIR,
    path.resolve(import.meta.dir, '../../../../resources'),
    path.resolve(import.meta.dir, '../../../../Nebula/resources'),
  ];
  const dir = candidates.find((c) => c && existsSync(path.join(c, 'bin')));
  if (!dir) throw new Error('resources/bin not found');
  const loaded = await loadGameData({
    resourceDir: dir,
    defsDir: path.resolve(import.meta.dir, '../../../defs'),
  });
  cachedGameData = loaded.gameData;
  return cachedGameData;
}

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
    const gameData = await getGameData();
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
    const gameData = await getGameData();
    const { infinity, progress } = makeHarness(gameData);

    const control = [...gameData.infinityTowerSeasonControlDataTable][0];
    if (!control) return;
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
    const gameData = await getGameData();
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

    // Talents: find root talent (no prev)
    const rootTalent = [...gameData.vampireTalentDataTable].find((t) => t.Prev.length === 0 && t.Point <= 5);
    if (rootTalent) {
      expect(vampire.unlockTalent(rootTalent.Id)).toBe(true);
      expect(vampire.unlockTalent(rootTalent.Id)).toBe(false);
      expect(vampire.getUsedTalentPoints()).toBe(rootTalent.Point);
      vampire.resetTalents();
      expect(vampire.getUsedTalentPoints()).toBe(0);
    }
  });
});
