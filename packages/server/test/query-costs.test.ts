import { expect, spyOn, test } from 'bun:test';
import { AchievementCondition, Friendship } from '@nebula/game';
import type { GameDoc } from '@nebula/model';
import { PacketTestHarness } from './harness';

test('a request writes each whole document once, with its final state', async () => {
  const { runtime, player } = await PacketTestHarness.createClient();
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
  const { runtime, player } = await PacketTestHarness.createClient();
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
