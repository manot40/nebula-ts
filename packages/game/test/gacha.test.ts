import { describe, expect, test } from 'bun:test';
import {
  GachaATypeProbDef,
  GachaDef,
  GachaPackageType,
  GachaPkgDef,
  GachaStorageDef,
  ItemType,
} from '@nebula/model';
import { WeightedList } from '@nebula/shared';
import { GachaRollEngine } from '../src/gacha/gacha-roll-engine';
import { GachaManager } from '../src/gacha/gacha-manager';
import { NewbieGachaState } from '../src/gacha/newbie-gacha-state';
import { GachaMode } from '../src/gacha/gacha-mode';
import { GachaRewardResolver } from '../src/gacha/gacha-reward-resolver';
import { ItemAcquireMap } from '../src/inventory/item-acquire-map';

describe('GachaMode', () => {
  test('maps modes to exact pull amounts', () => {
    expect(GachaMode.getAmountByMode(0)).toBe(10);
    expect(GachaMode.getAmountByMode(1)).toBe(1);
    expect(GachaMode.getAmountByMode(2)).toBe(10);
    expect(GachaMode.getAmountByMode(99)).toBeNull();
  });
});

describe('GachaRollEngine', () => {
  function setupFakeGachaData() {
    const storage = new GachaStorageDef();
    storage.Id = 1;
    storage.ATypeGroup = 1;
    storage.AUpGuaranteeTimes = 10;
    storage.BTypeProb = 1000;
    storage.BGuaranteeTimes = 5;

    const banner = new GachaDef();
    banner.Id = 1001;
    banner.StorageId = 1;
    banner.ATypeUpPkg = 901;
    banner.packageA.add(100, { type: GachaPackageType.A_UP, id: 901 });
    banner.packageA.add(100, { type: GachaPackageType.A, id: 902 });
    banner.packageB.add(100, { type: GachaPackageType.B, id: 903 });
    banner.packageC.add(100, { type: GachaPackageType.C, id: 904 });

    const gameData = {
      gachaStorageDataTable: new Map([[1, storage]]),
      gachaTypeDataTable: new Map(),
      gachaNewbieDataTable: new Map(),
      gachaATypeProbByGroupAndTimes: new Map([
        [
          1,
          new Map([
            [0, 200],
            [8, 5000],
            [9, 10000],
          ]),
        ],
      ]),
      gachaPackages: new Map([
        [
          901,
          (() => {
            const w = new WeightedList<number>();
            w.add(1, 5001);
            return w;
          })(),
        ],
        [
          902,
          (() => {
            const w = new WeightedList<number>();
            w.add(1, 5002);
            return w;
          })(),
        ],
        [
          903,
          (() => {
            const w = new WeightedList<number>();
            w.add(1, 4001);
            return w;
          })(),
        ],
        [
          904,
          (() => {
            const w = new WeightedList<number>();
            w.add(1, 3001);
            return w;
          })(),
        ],
      ]),
    };

    // Sanity check GachaATypeProbDef / GachaPkgDef helpers work with this context
    expect(GachaATypeProbDef.getProb(1, 8, 200, gameData as never)).toBe(5000);
    expect(GachaPkgDef.getPackageById(901, gameData as never)?.next()).toBe(5001);

    return { banner, gameData: gameData as never };
  }

  test('applies soft pity ramp, hard pity A_UP guarantee, and B-guarantee debt', () => {
    const { banner, gameData } = setupFakeGachaData();

    // Soft pity at missTimesA=8 -> chanceA=5000; roll 4500 hits A pool (5001 or 5002)
    const softHit = GachaRollEngine.pull(
      banner,
      { missTimesA: 8, missTimesUpA: 0, missTimesB: 0, bGuaranteeDebt: false },
      gameData,
      () => 4500
    )!;
    expect([5001, 5002]).toContain(softHit.itemId);
    expect(softHit.pityDraft.missTimesA).toBe(0);

    // Hard pity at missTimesUpA=9 (aupGuaranteeTimes=10) forces A_UP (5001)
    const hardHit = GachaRollEngine.pull(
      banner,
      { missTimesA: 9, missTimesUpA: 9, missTimesB: 4, bGuaranteeDebt: false },
      gameData,
      () => 9999
    )!;
    expect(hardHit.itemId).toBe(5001);
    expect(hardHit.pityDraft.missTimesA).toBe(0);
    expect(hardHit.pityDraft.missTimesUpA).toBe(0);
    expect(hardHit.pityDraft.bGuaranteeDebt).toBe(true);

    // B-guarantee debt upgrades a C roll (random=9999) into B (4001) and clears debt
    const debtHit = GachaRollEngine.pull(
      banner,
      { missTimesA: 0, missTimesUpA: 0, missTimesB: 0, bGuaranteeDebt: true },
      gameData,
      () => 9999
    )!;
    expect(debtHit.itemId).toBe(4001);
    expect(debtHit.pityDraft.missTimesB).toBe(0);
    expect(debtHit.pityDraft.bGuaranteeDebt).toBe(false);
  });
});

describe('GachaRewardResolver', () => {
  test('converts duplicate characters to fragments and expert permits', () => {
    const fakeGameData = {
      itemDataTable: new Map([[103, { itemType: ItemType.Char }]]),
      characterDataTable: new Map([[103, { FragmentsId: 50103, TransformQty: 15 }]]),
      discDataTable: new Map(),
    };
    const acquire = new ItemAcquireMap(
      {
        gameData: fakeGameData as never,
        hasCharacter: () => true,
        getDiscStar: () => undefined,
        getItemCount: () => 0,
      },
      [103, 103]
    );
    const plan = GachaRewardResolver.resolve(acquire, null, fakeGameData as never)!;
    expect(plan.characterCount).toBe(2);
    expect(plan.grantItems.get(103)).toBe(0);
    expect(plan.grantItems.get(50103)).toBe(30);
    expect(plan.grantItems.get(24)).toBe(80);
  });
});

describe('NewbieGachaState', () => {
  test('enforces spin, save capacity, and single obtain lock', () => {
    const state = new NewbieGachaState(1, 2, 1);
    expect(state.canSpin()).toBe(true);
    expect(state.applySpinResult([1, 2, 3])).toBe(true);
    expect(state.remainingSpinCount).toBe(1);
    expect(state.canSavePendingResult()).toBe(true);

    // Save into slot 0
    expect(state.savePendingResult(null)).toBe(true);
    expect(state.hasPendingResult()).toBe(false);
    expect(state.savedResults.length).toBe(1);

    // Second spin cannot push past saveCount=1 without index
    expect(state.applySpinResult([4, 5, 6])).toBe(true);
    expect(state.savePendingResult(null)).toBe(false);
    // Replacing index 0 works
    expect(state.savePendingResult(0)).toBe(true);
    expect(state.savedResults[0]).toEqual([4, 5, 6]);

    // Obtain saved slot 1 (index=1 maps to savedResults[0])
    expect(state.canObtain(1)).toBe(true);
    expect(state.markReceived(1)).toBe(true);
    expect(state.canSpin()).toBe(false);
    expect(state.canObtain(1)).toBe(false);
  });
});

describe('GachaManager legacy pity migration', () => {
  test('derives storage pityStates from legacy banner-embedded counters via updateFields', async () => {
    const ops: Array<{ op: string; col: string; id: number | string; payload?: unknown }> = [];
    const bannerA = new GachaDef();
    bannerA.Id = 1001;
    bannerA.StorageId = 10;
    const bannerB = new GachaDef();
    bannerB.Id = 1002;
    bannerB.StorageId = 10;
    const fakeGameData = {
      gachaDataTable: new Map([
        [1001, bannerA],
        [1002, bannerB],
      ]),
    };

    const manager = new GachaManager({
      uid: 10001,
      queueWrite: (fn) => {
        void fn();
      },
      replaceOne: async (col, id, doc) => {
        ops.push({ op: 'replaceOne', col, id, payload: doc });
      },
      updateFields: async (col, id, fields) => {
        ops.push({ op: 'updateFields', col, id, payload: fields });
      },
      unsetField: async (col, id, field) => {
        ops.push({ op: 'unsetField', col, id, payload: field });
      },
    });

    manager.loadFromDocument(
      {
        _id: 10001,
        banners: {
          '1001': { id: 1001, total: 35, missTimesA: 22, missTimesUpA: 35, missTimesB: 4 },
          '1002': { id: 1002, total: 10, missTimesA: 30, missTimesUpA: 12, missTimesB: 7 },
        },
        histories: {
          '10': [
            { type: 10, gid: 1001, time: 1700000000, ids: [5001, 3001] },
            { type: 10, gid: 1001, time: 1700000001 }, // missing ids -> skipped
          ],
        },
      },
      fakeGameData as never
    );

    const pity = manager.findPityState(10);
    expect(pity).toBeDefined();
    expect(pity?.missTimesA).toBe(30);
    expect(pity?.missTimesUpA).toBe(35);
    expect(pity?.missTimesB).toBe(7);

    // Must NOT use replaceOne on gacha (would drop histories / unknown legacy fields)
    expect(ops.some((o) => o.op === 'replaceOne' && o.col === 'gacha')).toBe(false);
    expect(ops[0]).toEqual({
      op: 'updateFields',
      col: 'gacha',
      id: 10001,
      payload: {
        pityStates: {
          '10': { missTimesA: 30, missTimesUpA: 35, missTimesB: 7 },
        },
      },
    });
    expect(ops[1]).toEqual({
      op: 'replaceOne',
      col: 'gacha_history',
      id: 'legacy_10001_10_1001_1700000000_5001,3001',
      payload: {
        _id: 'legacy_10001_10_1001_1700000000_5001,3001',
        playerUid: 10001,
        type: 10,
        gid: 1001,
        time: 1700000000,
        ids: [5001, 3001],
      },
    });
    // unsetField MUST come after all gacha_history writes
    expect(ops[2]).toEqual({
      op: 'unsetField',
      col: 'gacha',
      id: 10001,
      payload: 'histories',
    });
    expect(ops.length).toBe(3);
  });

  test('migrates legacy histories even when pityStates already exists', () => {
    const ops: Array<{ op: string; col: string; id: number | string; payload?: unknown }> = [];
    const manager = new GachaManager({
      uid: 10002,
      queueWrite: (fn) => {
        void fn();
      },
      replaceOne: async (col, id, doc) => {
        ops.push({ op: 'replaceOne', col, id, payload: doc });
      },
      updateFields: async (col, id, fields) => {
        ops.push({ op: 'updateFields', col, id, payload: fields });
      },
      unsetField: async (col, id, field) => {
        ops.push({ op: 'unsetField', col, id, payload: field });
      },
    });

    manager.loadFromDocument({
      _id: 10002,
      pityStates: {
        '10': { missTimesA: 5, missTimesUpA: 5, missTimesB: 1 },
      },
      histories: {
        '10': [{ type: 10, gid: 1001, time: 1700000010, ids: [4001] }],
      },
    });

    expect(ops).toEqual([
      {
        op: 'replaceOne',
        col: 'gacha_history',
        id: 'legacy_10002_10_1001_1700000010_4001',
        payload: {
          _id: 'legacy_10002_10_1001_1700000010_4001',
          playerUid: 10002,
          type: 10,
          gid: 1001,
          time: 1700000010,
          ids: [4001],
        },
      },
      {
        op: 'unsetField',
        col: 'gacha',
        id: 10002,
        payload: 'histories',
      },
    ]);
  });

  test('does not re-derive pityStates when pityStates key is present even if empty', () => {
    const ops: Array<{ op: string; col: string }> = [];
    const bannerA = new GachaDef();
    bannerA.Id = 1001;
    bannerA.StorageId = 10;
    const fakeGameData = { gachaDataTable: new Map([[1001, bannerA]]) };

    const manager = new GachaManager({
      uid: 10003,
      queueWrite: (fn) => {
        void fn();
      },
      replaceOne: async (col) => {
        ops.push({ op: 'replaceOne', col });
      },
      updateFields: async (col) => {
        ops.push({ op: 'updateFields', col });
      },
      unsetField: async (col) => {
        ops.push({ op: 'unsetField', col });
      },
    });

    manager.loadFromDocument(
      {
        _id: 10003,
        pityStates: {},
        banners: {
          '1001': { id: 1001, total: 10, missTimesA: 9, missTimesUpA: 9, missTimesB: 2 },
        },
      },
      fakeGameData as never
    );

    expect(manager.findPityState(10)).toBeUndefined();
    expect(ops).toEqual([]);
  });
});
