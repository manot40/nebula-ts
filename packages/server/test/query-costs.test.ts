import { expect, spyOn, test } from 'bun:test';
import { AchievementCondition, Friendship, PlayerChangeInfo } from '@nebula/game';
import { ItemType, QuestCondition, type GameDoc } from '@nebula/model';
import { ItemParamMap } from '@nebula/shared';
import { PacketTestHarness } from './harness';

test('a request writes each whole document once, with its final state', async () => {
  const { runtime, player } = await PacketTestHarness.createClient(await PacketTestHarness.createRuntime());
  await player.flushWrites();
  const replaceOne = spyOn(runtime.gameStore, 'replaceOne');

  const ch = player.characters.getCharacterById(103)!;
  for (let i = 0; i < 3; i++) {
    player.trigger(AchievementCondition.GachaTotal, 1);
    ch.incrementDatingCount();
    player.questManager.save();
  }
  player.questManager.dailyShopReward = true;
  await player.flushWrites();

  const written = replaceOne.mock.calls.map(([collection, id]) => `${collection}:${id}`);
  expect(written).toContain('achievements:' + player.uid);
  expect(written).toHaveLength(new Set(written).size);
  expect((await runtime.gameStore.findOne('characters', { _id: ch.uid }))?.datingCount).toBe(3);
  expect((await runtime.gameStore.findOne('quests', { _id: player.uid }))?.dailyShopReward).toBe(true);
});

test('friend list loads offline friends concurrently and energy sends skip the lookup', async () => {
  const runtime = await PacketTestHarness.createRuntime();
  const { player } = await PacketTestHarness.createClient(runtime);
  const uids: number[] = [];
  for (let i = 0; i < 3; i++) {
    const { player: friend } = await PacketTestHarness.createClient(runtime);
    uids.push(friend.uid);
    for (const [a, b] of [
      [player.uid, friend.uid],
      [friend.uid, player.uid],
    ] as const) {
      const f = new Friendship(a, b, a, () => player.lastEpochDay);
      f.isFriend = true;
      if (a === player.uid) player.friendList.friends.set(b, f);
      await runtime.gameStore.replaceOne('friendships', f.key, f.toDocument());
    }
    await friend.flushWrites();
    runtime.playerModule.removeFromCache(friend);
  }

  let active = 0;
  let peak = 0;
  const read = runtime.gameStore.findOne.bind(runtime.gameStore);
  const findOne = spyOn(runtime.gameStore, 'findOne').mockImplementation(async (col: string, f: GameDoc) => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    return read(col, f);
  });

  const list = await player.friendList.toProto();
  expect(list.Friends.map((f) => Number(f.Base?.Id))).toEqual(uids);
  expect(peak).toBe(3);

  findOne.mockClear();
  expect(await player.friendList.sendEnergy([])).toEqual(uids.map(BigInt));
  await player.flushWrites();
  expect(findOne).not.toHaveBeenCalled();
  const theirs = await read('friendships', { _id: Friendship.generateUniqueKey(uids[0]!, player.uid) });
  expect(theirs?.energy).toBe(1);
});

test('gacha history returns the newest pulls oldest-first and bounds the read', async () => {
  const { runtime, player } = await PacketTestHarness.createClient(await PacketTestHarness.createRuntime());
  const storageId = [...runtime.gameData.gachaStorageDataTable][0]!.Id;
  const now = Math.floor(Date.now() / 1000);
  for (const time of [now - 5, now - 1, now - 9, now - 400 * 86400]) {
    const _id = `h${time}`;
    const doc = { _id, playerUid: player.uid, type: storageId, gid: 1, time, ids: [] };
    await runtime.gameStore.replaceOne('gacha_history', _id, doc);
  }
  const findMany = spyOn(runtime.gameStore, 'findMany');
  const logs = await runtime.gachaModule.getHistories(player.uid, storageId);
  expect(logs?.map((l) => l.time)).toEqual([now - 9, now - 5, now - 1]);
  expect(findMany.mock.calls[0]?.slice(2)).toEqual([2000, { time: -1 }]);
});

test('multi-item sweep coalesces per-document updates and flushes distinct collections concurrently', async () => {
  const { runtime, player } = await PacketTestHarness.createClient(await PacketTestHarness.createRuntime());
  await player.flushWrites();

  let active = 0;
  let peak = 0;
  const origUpdate = runtime.gameStore.updateFields.bind(runtime.gameStore);
  const origReplace = runtime.gameStore.replaceOne.bind(runtime.gameStore);

  const updateFields = spyOn(runtime.gameStore, 'updateFields').mockImplementation(
    async (col: string, id, fields: GameDoc) => {
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      await Promise.resolve();
      active--;
      return origUpdate(col, id, fields);
    }
  );
  const replaceOne = spyOn(runtime.gameStore, 'replaceOne').mockImplementation(
    async (col: string, id, doc: GameDoc) => {
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      await Promise.resolve();
      active--;
      return origReplace(col, id, doc);
    }
  );

  const items = new ItemParamMap();
  let picked = 0;
  for (const def of runtime.gameData.itemDataTable) {
    if (def.itemType === ItemType.Item) {
      items.add(def.Id, 4);
      if (++picked === 4) break;
    }
  }
  expect(picked).toBe(4);

  const change = new PlayerChangeInfo();
  player.consumeEnergy(20, change);
  player.addExp(20, change);
  player.inventory.addItems(items, change);
  player.trigger(QuestCondition.DailyInstanceClearTotal, 1);
  player.trigger(QuestCondition.BattleTotal, 1);
  await player.flushWrites();

  const invUpdates = updateFields.mock.calls.filter(([col]) => col === 'inventory');
  const playerUpdates = updateFields.mock.calls.filter(([col]) => col === 'players');
  const questUpdates = updateFields.mock.calls.filter(([col]) => col === 'quests');

  expect(invUpdates).toHaveLength(1);
  expect(playerUpdates).toHaveLength(1);
  expect(questUpdates.length).toBeLessThanOrEqual(1);
  expect(peak).toBeGreaterThan(1);

  updateFields.mockRestore();
  replaceOne.mockRestore();
});

test('a direct save during a flush commit reaches the store before the flush ends', async () => {
  const { runtime, player } = await PacketTestHarness.createClient(await PacketTestHarness.createRuntime());
  await player.flushWrites();

  const update = runtime.gameStore.updateFields.bind(runtime.gameStore);
  let saved = false;
  spyOn(runtime.gameStore, 'updateFields').mockImplementation(async (col, id, fields) => {
    if (!saved) {
      saved = true;
      await player.dormManager.saveNow();
    }
    await update(col, id, fields);
  });
  const replaceOne = spyOn(runtime.gameStore, 'replaceOne');

  player.queueWrite(() => player['store'].updateFields('players', player.uid, { level: 7 }));
  await player.flushWrites();

  expect(saved).toBe(true);
  expect(replaceOne.mock.calls.map(([col]) => col)).toContain('dorm');
});

test('overlapping flushes run one at a time and a failed flush does not block the next', async () => {
  const { player } = await PacketTestHarness.createClient(await PacketTestHarness.createRuntime());
  await player.flushWrites();

  const order: string[] = [];
  player.queueWrite(async () => {
    order.push('first start');
    await Bun.sleep(5);
    order.push('first end');
    throw new Error('boom');
  });
  const first = player.flushWrites().catch((error: Error) => error.message);
  await Bun.sleep(1);
  player.queueWrite(async () => {
    order.push('second');
  });
  const second = player.flushWrites();

  expect(await first).toBe('boom');
  await second;
  expect(order).toEqual(['first start', 'first end', 'second']);
});
