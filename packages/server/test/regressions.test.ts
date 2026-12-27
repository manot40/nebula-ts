import { expect, spyOn, test } from 'bun:test';
import { QuestType } from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import { PacketTestHarness } from './harness';

test('a new player gets the configured welcome mail once, and it survives a relog', async () => {
  const { runtime, account, player } = await PacketTestHarness.createClient();
  const { welcome } = runtime.config.serverOptions;
  await player.flushWrites();
  runtime.playerModule.removeFromCache(player);

  const loaded = (await runtime.playerModule.loadPlayer(account))!;
  expect(loaded).not.toBe(player);
  expect(loaded.mailbox.list).toHaveLength(1);
  const mail = loaded.mailbox.list[0]!;
  expect([mail.author, mail.subject, mail.desc]).toEqual([welcome.sender, welcome.title, welcome.content]);
  for (const { id, count } of welcome.attachments) expect(mail.attachments?.get(id)).toBe(count);
});

test('a failed write is reported but does not drop the writes queued after it', async () => {
  const { player } = await PacketTestHarness.createClient();
  await player.flushWrites();
  const ran: string[] = [];
  player.queueWrite(async () => {
    throw new Error('db down');
  });
  player.queueWrite(async () => {
    ran.push('same batch');
    player.queueWrite(async () => void ran.push('next batch'));
  });

  await expect(player.flushWrites()).rejects.toThrow('db down');
  expect(ran).toEqual(['same batch', 'next batch']);
  await player.flushWrites();
});

test('player creation can be retried after one of its writes fails', async () => {
  const { gameStore, playerModule } = await PacketTestHarness.createRuntime();
  const account = { uid: 'retry', reservedPlayerUid: 0 };
  const replaceOne = gameStore.replaceOne.bind(gameStore);
  const spy = spyOn(gameStore, 'replaceOne').mockImplementation(async (collection, id, doc) => {
    if (collection === 'inventory') throw new Error('db down');
    return replaceOne(collection, id, doc);
  });
  await expect(playerModule.createPlayer(account, 'Nova', false)).rejects.toThrow('db down');
  spy.mockRestore();
  expect(await playerModule.createPlayer(account, 'Nova', false)).not.toBeNull();
});

test('disc limit break only consumes the materials needed to reach 5 stars', async () => {
  const { player } = await PacketTestHarness.createClient();
  const [a, b] = [...player.characters.discs.values()];
  const have = (disc: typeof a) => player.inventory.getItemCount(disc!.data.TransformItemId);

  player.inventory.addItem(a!.data.TransformItemId, 8);
  a!.star = 3;
  expect(a!.limitBreak(8)?.success).toBe(true);
  expect([a!.star, have(a)]).toEqual([5, 6]);
  expect(a!.limitBreak(1)).toBeNull();
  expect(have(a)).toBe(6);

  player.inventory.addItem(b!.data.TransformItemId, 9);
  player.characters.limitBreakAllDiscs();
  expect([b!.star, have(b)]).toEqual([5, 4]);
});

test('daily and weekly quests claimed by id must be complete', async () => {
  const { player } = await PacketTestHarness.createClient();
  const quests = player.questManager;
  for (const [type, claim] of [
    [QuestType.Daily, (id: number) => quests.receiveDailyQuestReward(id)],
    [QuestType.Weekly, (id: number) => quests.receiveWeeklyQuestReward(id)],
  ] as const) {
    const quest = [...quests.list.values()].find((q) => q.type === type && !q.isComplete())!;
    expect(claim(quest.id)).toBeNull();
    expect(quest.claimed).toBe(false);
    quest.curProgress = quest.maxProgress;
    expect(claim(quest.id)?.success).toBe(true);
    expect(claim(quest.id)).toBeNull();
  }
});

test('commands honour permissions stored on the account', async () => {
  const { runtime, account, player } = await PacketTestHarness.createClient(
    await PacketTestHarness.createRuntime()
  );
  runtime.config.serverOptions.defaultPermissions = [];
  expect((await runtime.commandManager.invoke(player, '!give 1 x5')).message).toContain(
    'do not have permission'
  );
  account.permissions = ['player.give'];
  expect((await runtime.commandManager.invoke(player, '!give 1 x5')).message).toContain('success');
});

test('login data carries saved vampire survivor records, with or without unlocked instances', async () => {
  for (const unlockInstances of [true, false]) {
    const runtime = await PacketTestHarness.createRuntime();
    runtime.config.serverOptions.unlockInstances = unlockInstances;
    const client = await PacketTestHarness.createClient(runtime);
    const id = [...runtime.gameData.vampireSurvivorDataTable][0]!.Id;
    await client.player.flushWrites();
    await runtime.gameStore.updateFields('progress', client.player.uid, {
      vampireLog: { [id]: { id, score: 4321, passed: true, builds: [7] } },
    });
    const player = await client.relog();
    const record = player.toProto().VampireSurvivorRecord?.Records.find((r) => r.Id === id);
    expect(record).toMatchObject({ Score: 4321, Passed: true, BuildIds: [7n] });
  }
});

test('items and resources stored in the old per-item collections move into the inventory once', async () => {
  const client = await PacketTestHarness.createClient(await PacketTestHarness.createRuntime());
  const store = client.runtime.gameStore;
  const playerUid = client.player.uid;
  await client.player.flushWrites();
  await store.unsetField('inventory', playerUid, 'items');
  await store.unsetField('inventory', playerUid, 'resources');
  await store.replaceOne('items', 'i1', { playerUid, itemId: 30003, count: 7 });
  await store.replaceOne('resources', 'r1', { playerUid, resourceId: 1, count: 50 });
  await store.replaceOne('items', 'other', { playerUid: playerUid + 1, itemId: 30003, count: 9 });

  for (let i = 0; i < 2; i++) {
    const { inventory } = await client.relog();
    expect([inventory.getItemCount(30003), inventory.getResourceCount(1)]).toEqual([7, 50]);
  }
  expect(await store.findMany('items', {})).toHaveLength(1);
  expect(await store.findMany('resources', {})).toHaveLength(0);
});

test('monthly card pays its first day on purchase and notifies item changes on later days', async () => {
  const { runtime, player } = await PacketTestHarness.createClient();
  const card = [...runtime.gameData.mallMonthlyCardDataTable][0]!;
  const [itemId, qty] = [...card.getDailyRewards(runtime.gameData).entries()][0]!;
  const instant = card.getProducts().get(itemId);
  const before = player.inventory.getResourceCount(itemId);

  runtime.payModule.createMonthlyCardOrder(player, card);
  await runtime.payModule.consumePendingCollect(player.uid, player);
  expect(player.inventory.getResourceCount(itemId)).toBe(before + instant + qty);
  player.checkResetDailies();
  expect(player.inventory.getResourceCount(itemId)).toBe(before + instant + qty);

  player.monthlyCardLastRewardDays.set(card.IdString, 0);
  player.nextPackages.length = 0;
  player.checkResetDailies();
  expect(player.nextPackages.map((p) => p.msgId)).toEqual([
    NetMsgId.monthly_card_rewards_notify,
    NetMsgId.items_change_notify,
  ]);
});

test('setting a level past the battle pass unlock notifies the client', async () => {
  const { player } = await PacketTestHarness.createClient();
  player.nextPackages.length = 0;
  player.setLevel(30);
  expect(player.nextPackages.map((p) => p.msgId)).toContain(NetMsgId.battle_pass_info_succeed_ack);
});

test('login picks up a new trace hunt season without waiting for the daily reset', async () => {
  const { runtime, player } = await PacketTestHarness.createClient();
  const current = runtime.traceHuntModule.getControlId();
  player.traceHuntManager.controlId = current + 1;
  await player.onLogin();
  await player.flushWrites();
  expect(player.traceHuntManager.controlId).toBe(current);
  expect((await runtime.gameStore.findOne('trace_hunts', { _id: player.uid }))?.controlId).toBe(current);
});

test('player trigger fires quest, battle pass, achievement, then activity only when loaded', async () => {
  const { runtime, player } = await PacketTestHarness.createClient();
  const order: string[] = [];
  spyOn(player.questManager, 'trigger').mockImplementation(() => void order.push('quest'));
  spyOn(player.battlePassManager.battlePass, 'trigger').mockImplementation(
    () => void order.push('battlepass')
  );
  spyOn(player.achievementManager, 'trigger').mockImplementation(() => void order.push('achievement'));
  spyOn(player.activityManager, 'trigger').mockImplementation(() => void order.push('activity'));
  player.trigger(1, 1);
  expect(order).toEqual(['quest', 'battlepass', 'achievement', 'activity']);

  const friend = await PacketTestHarness.createClient(runtime);
  await friend.player.flushWrites();
  friend.session.clearPlayer();
  runtime.playerModule.removeFromCache(friend.player);
  const offline = (await runtime.playerModule.getPlayer(friend.player.uid))!;
  expect(offline.loaded).toBe(false);
  const offlineOrder: string[] = [];
  spyOn(offline.questManager, 'trigger').mockImplementation(() => void offlineOrder.push('quest'));
  spyOn(offline.battlePassManager.battlePass, 'trigger').mockImplementation(
    () => void offlineOrder.push('battlepass')
  );
  spyOn(offline.achievementManager, 'trigger').mockImplementation(
    () => void offlineOrder.push('achievement')
  );
  spyOn(offline.activityManager, 'trigger').mockImplementation(() => void offlineOrder.push('activity'));
  offline.trigger(1, 1);
  expect(offlineOrder).toEqual(['quest', 'battlepass', 'achievement']);
});
