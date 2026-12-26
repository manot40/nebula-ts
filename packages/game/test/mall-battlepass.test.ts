import { describe, expect, test } from 'bun:test';
import { create } from '@bufbuild/protobuf';
import { ChangeInfoSchema, ItemSchema } from '@nebula/proto/gen/Public_pb';
import { MallOrderCollectResult } from '../src/mall/mall-order-collect-result';
import { PayModule } from '../src/mall/pay-module';
import { BattlePass } from '../src/battlepass/battle-pass';
import { BattlePassManager } from '../src/battlepass/battle-pass-manager';

describe('MallOrderCollectResult & PayModule', () => {
  test('collect resolves once and rejects duplicate collect or collect after cancel', async () => {
    const pay = new PayModule({ httpBindPort: 8080 });
    let resolved = 0;

    const order = pay.createOrderForTest(10001, 'gem', 'gem_1', () => {
      resolved++;
      const ch = create(ChangeInfoSchema, {
        Props: [],
      });
      return MallOrderCollectResult.of(ch);
    });
    expect(order.Id.startsWith('gem.10001.')).toBe(true);

    // First collect executes settlement
    const first = await pay.consumePendingCollect(10001, {} as never);
    expect(first).not.toBeNull();
    expect(resolved).toBe(1);

    // Duplicate collect returns null without re-executing
    const second = await pay.consumePendingCollect(10001, {} as never);
    expect(second).toBeNull();
    expect(resolved).toBe(1);

    // Cancel clears pending collect
    pay.createOrderForTest(10001, 'gem', 'gem_2', () => {
      resolved++;
      return MallOrderCollectResult.empty();
    });
    pay.clearPendingCollect(10001);
    const afterCancel = await pay.consumePendingCollect(10001, {} as never);
    expect(afterCancel).toBeNull();
    expect(resolved).toBe(1);
  });

  test('MallOrderCollectResult.split keeps stateChange and displayChange independent', () => {
    const state = create(ChangeInfoSchema, {});
    const display = create(ChangeInfoSchema, {});
    const res = MallOrderCollectResult.split(state, display);
    expect(res.hasStateChange()).toBe(false);
    expect(res.hasDisplayChange()).toBe(false);
    expect(ItemSchema.typeName).toBe('Item');
  });
});

describe('BattlePass', () => {
  test('gates free and premium tier reward claims by level and mode', () => {
    const added: number[] = [];
    const manager = new BattlePassManager({
      uid: 10001,
      getLevel: () => 20,
      hasSession: () => true,
      gameData: {
        battlePassDataTable: [],
        battlePassQuestDataTable: [],
        battlePassLevelDataTable: new Map([
          [2, { Exp: 100, Qty: 150 }],
          [3, { Exp: 100, Qty: 150 }],
        ]),
        battlePassRewardDataTable: new Map([
          [
            (1 << 16) + 1,
            {
              basicRewards: new Map([[1, 100]]),
              premiumRewards: new Map([[2, 50]]),
              luxuryRewards: new Map(),
              hasLuxuryRewards: () => false,
            },
          ],
        ]),
      } as never,
      dailyResetHour: 4,
      queueWrite: () => {},
      replaceOne: async () => {},
      updateFields: async () => {},
      addNextPackage: () => {},
      addItem: (id) => {
        added.push(id);
        return { success: true } as never;
      },
      addItems: (items) => {
        for (const id of items.keys()) added.push(id);
        return { success: true } as never;
      },
      getResourceCount: () => 1000,
    });
    const bp = new BattlePass(manager);
    bp.battlePassId = 1;
    bp.level = 1;

    // Level 2 blocked when bp.level === 1
    expect(bp.receiveReward(false, 2)).toBeNull();

    // Premium lane blocked when mode === 0
    expect(bp.receiveReward(true, 1)).toBeNull();

    // Basic level 1 succeeds once
    expect(bp.receiveReward(false, 1)).not.toBeNull();
    expect(bp.basicReward.isSet(1)).toBe(true);
    expect(bp.receiveReward(false, 1)).toBeNull();

    // Upgrading to mode 1 unlocks premium lane level 1
    bp.mode = 1;
    expect(bp.receiveReward(true, 1)).not.toBeNull();
    expect(bp.premiumReward.isSet(1)).toBe(true);
    expect(bp.receiveReward(true, 1)).toBeNull();
  });
});
