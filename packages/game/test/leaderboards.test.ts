import { describe, expect, test } from 'bun:test';
import type { GameData, GameDoc, GameStore } from '@nebula/model';
import type { AppConfig } from '@nebula/shared';
import { JointDrillModule, ScoreBossModule } from '../src';

const config = { serverOptions: { leaderboardRefreshTime: 60 } } as unknown as AppConfig;

function storeOf(docs: GameDoc[]): GameStore {
  return { findMany: async () => docs } as unknown as GameStore;
}

describe('leaderboards', () => {
  test('concurrent refreshes do not duplicate entries', async () => {
    const gameStore = storeOf([
      { _id: 1, controlId: 1, activityId: 7, score: 10 },
      { _id: 2, controlId: 1, activityId: 7, score: 20 },
    ]);
    const boss = new ScoreBossModule({
      gameData: { scoreBossControlDataTable: [] } as unknown as GameData,
      gameStore,
      config,
    });
    await Promise.all([boss.getRanking(), boss.getRanking()]);
    expect((await boss.getRanking()).map((e) => [e.Id, e.Rank])).toHaveLength(2);

    const drill = new JointDrillModule({ gameData: {} as GameData, gameStore, config });
    await Promise.all([drill.getRanking(7), drill.getRanking(7)]);
    expect((await drill.getRanking(7)).map((e) => [e.Id, e.Rank])).toEqual([
      [2n, 1],
      [1n, 2],
    ]);
  });

  test('getRankChange ranks the old and new score, ignoring unscored and own entries', async () => {
    const drill = new JointDrillModule({
      gameData: {} as GameData,
      gameStore: storeOf([
        { _id: 1, score: 10 },
        { _id: 2, score: 20 },
        { _id: 3, score: 30 },
        { _id: 4, score: 0 },
      ]),
      config,
    });
    expect(await drill.getRankChange(1, 7, 25)).toEqual({ oldRank: 3, newRank: 2 });
    expect(await drill.getRankChange(1, 7, 30)).toEqual({ oldRank: 3, newRank: 1 });
    expect(await drill.getRankChange(4, 7, 5)).toEqual({ oldRank: 0, newRank: 4 });
  });
});
