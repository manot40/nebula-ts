import { describe, expect, test } from 'bun:test';
import { create } from '@bufbuild/protobuf';
import { NetMsgId } from '@nebula/proto';
import { DictRewardReqSchema } from '@nebula/proto/gen/DictionaryRewardReceive_pb';
import { ChangeInfoSchema, NewbieInfoSchema } from '@nebula/proto/gen/Public_pb';
import { INTRO_GUIDE_ID } from '@nebula/shared';
import type { Player } from '@nebula/game';
import { PacketTestHarness, resolveResourceDir } from './harness';

const describeIfData = resolveResourceDir() ? describe : describe.skip;

function assertAllGuideGroupsCompleted(
  player: Player,
  gd: { guideGroupDataTable: Iterable<{ Id: number }> }
) {
  const byGroup = new Map<number, number>();
  for (const entry of player.toProto().Acc?.Newbies ?? []) {
    byGroup.set(entry.GroupId, entry.StepId);
  }
  expect(byGroup.get(INTRO_GUIDE_ID)).toBe(-1);
  for (const guide of gd.guideGroupDataTable) {
    expect(byGroup.get(guide.Id)).toBe(-1);
  }
}

describeIfData('PlayerLearnTest, WorldClassAdvanceTest & DictionaryRewardTest (Tier 1)', () => {
  test('playerLearn_persistsNewbieInfoAcrossRelog', async () => {
    const rt = await PacketTestHarness.createRuntime({ NEBULA_SKIP_INTRO: 'true' });
    const client = await PacketTestHarness.createClient(rt);
    const prevSkipIntro = rt.config.serverOptions.skipIntro;
    try {
      rt.config.serverOptions.skipIntro = false;
      await rt.gameStore.updateFields('players', client.player.uid, {
        newbieInfo: { [String(INTRO_GUIDE_ID)]: -1 },
      });
      await client.relog();

      const learnResp = await client.send(
        NetMsgId.player_learn_req,
        NewbieInfoSchema,
        create(NewbieInfoSchema, { GroupId: 101, StepId: 5 })
      );
      expect(learnResp.msgId).toBe(NetMsgId.player_learn_succeed_ack);

      const player = await client.relog();
      const newbies = player.toProto().Acc?.Newbies ?? [];
      expect(newbies.some((e) => e.GroupId === 101 && e.StepId === 5)).toBe(true);
      expect(newbies.some((e) => e.GroupId !== 101 && e.GroupId !== INTRO_GUIDE_ID && e.StepId === -1)).toBe(
        false
      );
    } finally {
      rt.config.serverOptions.skipIntro = prevSkipIntro;
    }
  });

  test('establishedAccounts_seedAllGuideGroupsOnLoad', async () => {
    const rt = await PacketTestHarness.createRuntime({ NEBULA_SKIP_INTRO: 'true' });
    const legacyClient = await PacketTestHarness.createClient(rt);
    const migratedClient = await PacketTestHarness.createClient(rt);
    const prevSkipIntro = rt.config.serverOptions.skipIntro;
    try {
      rt.config.serverOptions.skipIntro = false;
      await rt.gameStore.unsetField('players', legacyClient.player.uid, 'newbieInfo');
      assertAllGuideGroupsCompleted(await legacyClient.relog(), rt.gameData);

      migratedClient.player.setLevel(5);
      await migratedClient.player.afterResponse();
      await rt.gameStore.updateFields('players', migratedClient.player.uid, { newbieInfo: { '2': 3 } });
      assertAllGuideGroupsCompleted(await migratedClient.relog(), rt.gameData);
    } finally {
      rt.config.serverOptions.skipIntro = prevSkipIntro;
    }
  });

  test('skipIntroEnabled_completesAllGuideGroups', async () => {
    const client = await PacketTestHarness.createClient();
    assertAllGuideGroupsCompleted(client.player, client.runtime.gameData);
    assertAllGuideGroupsCompleted(await client.relog(), client.runtime.gameData);
  });

  test('worldClassAdvance_rejectsWhenNoNextStage', async () => {
    const client = await PacketTestHarness.createClient();
    const resp = await client.sendEmpty(NetMsgId.player_world_class_advance_req);
    expect(resp.msgId).toBe(NetMsgId.player_world_class_advance_failed_ack);
  });

  test('claimDictionaryReward_singleBatchDuplicateAndRelog', async () => {
    const client = await PacketTestHarness.createClient();
    let player = client.player;
    const gd = client.runtime.gameData;

    const tab = [...gd.dictionaryTabDataTable.values()].find((t) => t.entries.length >= 2)!;
    const first = tab.entries[0]!;
    const dustBefore = player.inventory.getResourceCount(first.ItemId);

    const singleResp = await client.send(
      NetMsgId.dictionary_reward_receive_req,
      DictRewardReqSchema,
      create(DictRewardReqSchema, { TabId: tab.Id, Index: first.Index })
    );
    expect(singleResp.msgId).toBe(NetMsgId.dictionary_reward_receive_succeed_ack);
    singleResp.parse(ChangeInfoSchema);
    expect(player.inventory.getResourceCount(first.ItemId)).toBe(dustBefore + first.Qty);

    const dupResp = await client.send(
      NetMsgId.dictionary_reward_receive_req,
      DictRewardReqSchema,
      create(DictRewardReqSchema, { TabId: tab.Id, Index: first.Index })
    );
    expect(dupResp.msgId).toBe(NetMsgId.dictionary_reward_receive_failed_ack);

    const expectedRest = tab.entries
      .filter((e) => e.Id !== first.Id && e.ItemId === first.ItemId)
      .reduce((acc, e) => acc + e.Qty, 0);
    const batchResp = await client.send(
      NetMsgId.dictionary_reward_receive_req,
      DictRewardReqSchema,
      create(DictRewardReqSchema, { TabId: tab.Id, Index: 0 })
    );
    expect(batchResp.msgId).toBe(NetMsgId.dictionary_reward_receive_succeed_ack);
    batchResp.parse(ChangeInfoSchema);
    expect(player.inventory.getResourceCount(first.ItemId)).toBe(dustBefore + first.Qty + expectedRest);

    expect(
      (
        await client.send(
          NetMsgId.dictionary_reward_receive_req,
          DictRewardReqSchema,
          create(DictRewardReqSchema, { TabId: tab.Id, Index: 0 })
        )
      ).msgId
    ).toBe(NetMsgId.dictionary_reward_receive_failed_ack);

    player = await client.relog();
    const tabProto = player.toProto().Dictionaries.find((t) => t.TabId === tab.Id)!;
    expect(tabProto.Entries.length).toBeGreaterThanOrEqual(2);
    for (const e of tabProto.Entries) expect(e.Status).toBe(2);
  });
});
