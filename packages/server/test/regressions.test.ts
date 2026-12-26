import { expect, spyOn, test } from 'bun:test';
import { QuestType } from '@nebula/model';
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
