import { describe, expect, test } from 'bun:test';
import type { GameDoc } from '@nebula/model';
import { ItemParamMap } from '@nebula/shared';
import {
  ActivityManager,
  ActivityModule,
  GingerbreadActivity,
  JointDrillActivity,
  JointDrillModule,
  LoginRewardActivity,
  MallLoginActivity,
  PlayerChangeInfo,
  ShopActivity,
  TaskActivity,
  TrekkerVersusActivity,
  TrialActivity,
} from '../src';
import { InMemoryGameStore, testConfig, testGameData } from '../../model/test/support';

describe('ActivityModule & ActivityManager', () => {
  test('ActivityModule requires JointDrillModule and registers resolved drill season', async () => {
    const gameData = await testGameData();
    const config = testConfig();
    const jointDrillModule = new JointDrillModule({
      gameData,
      gameStore: new InMemoryGameStore(),
      config,
    });
    const module = new ActivityModule({ jointDrillModule });
    const season = jointDrillModule.resolveSeason();
    if (season > 0) {
      expect(module.activities).toContain(season);
    }
    expect(module.activities).toContain(2010501);
    expect(module.activities).toContain(400021);
    expect(module.activities).toContain(600005);
    expect(module.activities).toContain(700136);
  });

  test('ActivityManager creates sub-activities and runs core flows', async () => {
    const gameData = await testGameData();
    const config = testConfig();
    const store = new InMemoryGameStore();
    const jointDrillModule = new JointDrillModule({ gameData, gameStore: store, config });
    const activityModule = new ActivityModule({ jointDrillModule });
    activityModule.activities.push(302001, 301011);

    const bag = new ItemParamMap();
    const manager = new ActivityManager({
      uid: 1001,
      gameData,
      gameStore: store,
      config,
      activityModule,
      jointDrillModule,
      hasSession: () => false,
      getLastEpochDay: () => 20000,
      getEnergy: () => 240,
      consumeEnergy: () => new PlayerChangeInfo(),
      queueWrite: (fn) => {
        void fn();
      },
      addNextPackage: () => {},
      trigger: () => {},
      hasItem: (id, qty) => bag.get(id) >= qty,
      hasItems: (items) => [...items.entries()].every(([id, qty]) => bag.get(id) >= qty),
      getResourceCount: (id) => bag.get(id),
      getItemCount: (id) => bag.get(id),
      addItem: (id, qty, change = new PlayerChangeInfo()) => {
        if (qty > 0) bag.add(id, qty);
        return change;
      },
      addItems: (items, change = new PlayerChangeInfo()) => {
        bag.add(items);
        return change;
      },
      removeItem: (id, qty, change = new PlayerChangeInfo()) => {
        bag.add(id, -qty);
        return change;
      },
      removeItems: (items, change = new PlayerChangeInfo()) => {
        for (const [id, qty] of items.entries()) bag.add(id, -qty);
        return change;
      },
      buyItem: (currencyId, price, items, count) => {
        const total = price * count;
        if (bag.get(currencyId) < total) return null;
        bag.add(currencyId, -total);
        for (const [id, qty] of items.entries()) bag.add(id, qty * count);
        return new PlayerChangeInfo();
      },
      getBuildById: () => null,
      getRankPlayerView: () => ({
        uid: 1001,
        name: 'Test',
        level: 10,
        headIcon: 101,
        avatarFrame: 0,
        titlePrefix: 1,
        titleSuffix: 2,
        honor: [],
        getCharacterLevel: () => undefined,
        getCharacterAffinityLevel: () => undefined,
      }),
      sendMail: () => {},
      hasArchiveStory: () => false,
    });

    manager.init();

    const trial = manager.getActivity(TrialActivity, 700136);
    expect(trial).not.toBeNull();

    const gb = manager.getActivity(GingerbreadActivity, 400021);
    expect(gb).not.toBeNull();
    const gbCtrl = gameData.gingerbreadControlDataTable.get(400021);
    if (gb && gbCtrl) {
      bag.add(gbCtrl.ItemId, 5);
      const made = gb.make(1, 1);
      expect(made).not.toBeNull();
      expect(gb.make(1, 1)).toBeNull();
      const taken = gb.take(1, [1]);
      expect(taken).not.toBeNull();
      expect(taken!.TotalScore).toBe(10);
    }

    const mallLogin = manager.getActivity(MallLoginActivity, 302001);
    expect(mallLogin).not.toBeNull();
    if (mallLogin) {
      mallLogin.onLogin();
      expect(mallLogin.loginDays).toBe(1);
      mallLogin.claim();
      expect(mallLogin.received).toBe(0);
      mallLogin.activate();
      mallLogin.claim();
      expect(mallLogin.received).toBe(1);
    }

    const loginReward = manager.getActivity(LoginRewardActivity, 301011);
    if (loginReward) {
      loginReward.onLogin();
      expect(loginReward.receive).toBe(1);
      loginReward.claim();
      expect(loginReward.actual).toBe(1);
    }

    expect(manager.getFirstActivity(ShopActivity)).not.toBeNull();
    expect(manager.getFirstActivity(TaskActivity)).not.toBeNull();
    expect(manager.getFirstActivity(TrekkerVersusActivity)).not.toBeNull();
    expect(manager.getFirstActivity(JointDrillActivity)).not.toBeNull();

    const doc: GameDoc = manager.toDocument();
    expect(doc._id).toBe(1001);
  });
});
