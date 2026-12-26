import { describe, expect, test } from 'bun:test';
import { NetMsgId } from '@nebula/proto';
import { ActivityRespSchema } from '@nebula/proto/gen/ActivityDetail_pb';
import { ActivityPenguinCardEndlessLevelSaveReqSchema } from '@nebula/proto/gen/ActivityPenguinCardEndlessLevelSave_pb';
import { ActivityPenguinCardSettleReqSchema } from '@nebula/proto/gen/ActivityPenguinCardLevelSettle_pb';
import { ActivityPenguinCardQuestReceiveReqSchema } from '@nebula/proto/gen/ActivityPenguinCardQuestRewardReceive_pb';
import { ActivityShareRewardReqSchema } from '@nebula/proto/gen/ActivityShareRewardReceive_pb';
import { ActivityTowerDefenseLevelSettleReqSchema } from '@nebula/proto/gen/ActivityTowerDefenseLevelSettle_pb';
import { ActivityTowerDefenseQuestReceiveReqSchema } from '@nebula/proto/gen/ActivityTowerDefenseQuestRewardReceive_pb';
import { ChangeInfoSchema } from '@nebula/proto/gen/Public_pb';
import { PacketTestHarness } from './harness';

async function activateActivities(
  client: Awaited<ReturnType<typeof PacketTestHarness.createClient>>,
  ids: number[]
) {
  for (const id of ids) {
    if (!client.runtime.activityModule.activities.includes(id)) {
      client.runtime.activityModule.activities.push(id);
    }
  }
  client.player.activityManager.init();
}

describe('ActivityParityTest', () => {
  test('towerDefense quests evaluate from stage stars, replay updates stars, and claims persist', async () => {
    const client = await PacketTestHarness.createClient();
    await activateActivities(client, [102001]);

    const getTd = async () =>
      (await client.send(NetMsgId.activity_detail_req))
        .parse(ActivityRespSchema)
        .List.find((a) => a.Id === 102001)?.TowerDefense;

    // Initial state: quests exist with Status 0 (not derived as Status 2 from completedStages)
    const initial = await getTd();
    expect(initial).toBeDefined();
    expect(initial!.Quests.find((q) => q.Id === 1)?.Status).toBe(0);
    expect(initial!.Quests.find((q) => q.Id === 2)?.Status).toBe(0);

    // Early claim fails
    const earlyClaim = await client.send(
      NetMsgId.activity_tower_defense_quest_reward_receive_req,
      ActivityTowerDefenseQuestReceiveReqSchema,
      { ActivityId: 102001, QuestId: 1, GroupId: 0 }
    );
    expect(earlyClaim.msgId).toBe(NetMsgId.activity_tower_defense_quest_reward_receive_failed_ack);

    const beforeStageItem1 = client.player.inventory.getResourceCount(2);
    const beforeStageItem2 = client.player.inventory.getItemCount(30);

    // First clear 1101 with 1 star: grants first-clear reward, completes quest 1 (clear) only
    const settle1 = await client.send(
      NetMsgId.activity_tower_defense_level_settle_req,
      ActivityTowerDefenseLevelSettleReqSchema,
      { LevelId: 1101, Star: 1 }
    );
    expect(settle1.msgId).toBe(NetMsgId.activity_tower_defense_level_settle_succeed_ack);
    expect(client.player.inventory.getResourceCount(2)).toBe(beforeStageItem1 + 50);
    expect(client.player.inventory.getItemCount(30)).toBe(beforeStageItem2 + 2);

    const after1 = await getTd();
    expect(after1!.Levels.find((l) => l.Id === 1101)?.Star).toBe(1);
    expect(after1!.Quests.find((q) => q.Id === 1)?.Status).toBe(1);
    expect(after1!.Quests.find((q) => q.Id === 2)?.Status).toBe(0);

    // Replay 1101 with 2 stars: updates star, no duplicate first-clear reward, completes quest 2
    const settle2 = await client.send(
      NetMsgId.activity_tower_defense_level_settle_req,
      ActivityTowerDefenseLevelSettleReqSchema,
      { LevelId: 1101, Star: 2 }
    );
    expect(settle2.msgId).toBe(NetMsgId.activity_tower_defense_level_settle_succeed_ack);
    expect(client.player.inventory.getResourceCount(2)).toBe(beforeStageItem1 + 50);
    expect(client.player.inventory.getItemCount(30)).toBe(beforeStageItem2 + 2);

    // Fail/0-star replay must not downgrade stored star
    const settle0 = await client.send(
      NetMsgId.activity_tower_defense_level_settle_req,
      ActivityTowerDefenseLevelSettleReqSchema,
      { LevelId: 1101, Star: 0 }
    );
    expect(settle0.msgId).toBe(NetMsgId.activity_tower_defense_level_settle_succeed_ack);

    const after2 = await getTd();
    expect(after2!.Levels.find((l) => l.Id === 1101)?.Star).toBe(2);
    expect(after2!.Quests.find((q) => q.Id === 2)?.Status).toBe(1);

    // Claim single quest 1 (Item1=32000, Qty1=40)
    const beforeQ1 = client.player.inventory.getItemCount(32000);
    const claim1 = await client.send(
      NetMsgId.activity_tower_defense_quest_reward_receive_req,
      ActivityTowerDefenseQuestReceiveReqSchema,
      { ActivityId: 102001, QuestId: 1, GroupId: 0 }
    );
    expect(claim1.msgId).toBe(NetMsgId.activity_tower_defense_quest_reward_receive_succeed_ack);
    expect(client.player.inventory.getItemCount(32000)).toBe(beforeQ1 + 40);

    // Re-claim fails
    const reclaim1 = await client.send(
      NetMsgId.activity_tower_defense_quest_reward_receive_req,
      ActivityTowerDefenseQuestReceiveReqSchema,
      { ActivityId: 102001, QuestId: 1, GroupId: 0 }
    );
    expect(reclaim1.msgId).toBe(NetMsgId.activity_tower_defense_quest_reward_receive_failed_ack);

    // Claim group 1 (QuestId: 0) grants quest 2 (item 33912 is an auto-use drop box)
    const claimGroup = await client.send(
      NetMsgId.activity_tower_defense_quest_reward_receive_req,
      ActivityTowerDefenseQuestReceiveReqSchema,
      { ActivityId: 102001, QuestId: 0, GroupId: 1 }
    );
    expect(claimGroup.msgId).toBe(NetMsgId.activity_tower_defense_quest_reward_receive_succeed_ack);
    const groupChange = claimGroup.parse(ChangeInfoSchema);
    expect(groupChange.Props.length).toBeGreaterThan(0);

    // Re-claiming group 1 fails when nothing remains unclaimed
    const reclaimGroup = await client.send(
      NetMsgId.activity_tower_defense_quest_reward_receive_req,
      ActivityTowerDefenseQuestReceiveReqSchema,
      { ActivityId: 102001, QuestId: 0, GroupId: 1 }
    );
    expect(reclaimGroup.msgId).toBe(NetMsgId.activity_tower_defense_quest_reward_receive_failed_ack);

    await client.relog();
    const afterRelog = await getTd();
    expect(afterRelog!.Levels.find((l) => l.Id === 1101)?.Star).toBe(2);
    expect(afterRelog!.Quests.find((q) => q.Id === 1)?.Status).toBe(2);
    expect(afterRelog!.Quests.find((q) => q.Id === 2)?.Status).toBe(2);
  });

  test('penguinCard endless save, multi-activity settle, quest evaluation and claims persist', async () => {
    const client = await PacketTestHarness.createClient();
    await activateActivities(client, [800001, 800003, 800005]);

    const getPc = async (actId: number) =>
      (await client.send(NetMsgId.activity_detail_req))
        .parse(ActivityRespSchema)
        .List.find((a) => a.Id === actId)?.PenguinCard;

    // Save endless progress on 800005 level 1055 (Type=2)
    const saveEndless = await client.send(
      NetMsgId.activity_penguin_card_endless_level_save_req,
      ActivityPenguinCardEndlessLevelSaveReqSchema,
      { LevelId: 1055, Score: 12345, Data: 'saved-blob' }
    );
    expect(saveEndless.msgId).toBe(NetMsgId.activity_penguin_card_endless_level_save_succeed_ack);

    // Invalid endless level fails
    const badSave = await client.send(
      NetMsgId.activity_penguin_card_endless_level_save_req,
      ActivityPenguinCardEndlessLevelSaveReqSchema,
      { LevelId: 999999, Score: 1, Data: 'x' }
    );
    expect(badSave.msgId).toBe(NetMsgId.activity_penguin_card_endless_level_save_failed_ack);

    await client.relog();
    const endlessAfterRelog = (await getPc(800005))?.Levels.find((l) => l.Id === 1055);
    expect(endlessAfterRelog?.Data).toBe('saved-blob');
    expect(endlessAfterRelog?.Score).toBe(12345);

    // Settle clears saved Data on 1055
    const settleEndless = await client.send(
      NetMsgId.activity_penguin_card_level_settle_req,
      ActivityPenguinCardSettleReqSchema,
      { LevelId: 1055, Star: 2, Score: 20000, Difficulty: 1 }
    );
    expect(settleEndless.msgId).toBe(NetMsgId.activity_penguin_card_level_settle_succeed_ack);
    const endlessCleared = (await getPc(800005))?.Levels.find((l) => l.Id === 1055);
    expect(endlessCleared?.Data).toBe('');
    expect(endlessCleared?.Score).toBe(20000);
    expect(endlessCleared?.Star).toBe(2);
    expect(endlessCleared?.Difficulty).toBe(1);

    // Settle 800001 level 1011 -> completes FinishType 134 (101001) and 133 (201001)
    const settle1011 = await client.send(
      NetMsgId.activity_penguin_card_level_settle_req,
      ActivityPenguinCardSettleReqSchema,
      { LevelId: 1011, Star: 1, Score: 100000, Difficulty: 1 }
    );
    expect(settle1011.msgId).toBe(NetMsgId.activity_penguin_card_level_settle_succeed_ack);

    const pc1 = await getPc(800001);
    expect(pc1!.Quests.find((q) => q.Id === 101001)?.Status).toBe(1);
    expect(pc1!.Quests.find((q) => q.Id === 201001)?.Status).toBe(1);

    // Claim single quest 101001 (Item1=35001, Qty1=100)
    const before35001 = client.player.inventory.getItemCount(35001);
    const claim101001 = await client.send(
      NetMsgId.activity_penguin_card_quest_reward_receive_req,
      ActivityPenguinCardQuestReceiveReqSchema,
      { ActivityId: 800001, QuestId: 101001, GroupId: 101 }
    );
    expect(claim101001.msgId).toBe(NetMsgId.activity_penguin_card_quest_reward_receive_succeed_ack);
    expect(client.player.inventory.getItemCount(35001)).toBe(before35001 + 100);

    // Re-claim fails
    const reclaim101001 = await client.send(
      NetMsgId.activity_penguin_card_quest_reward_receive_req,
      ActivityPenguinCardQuestReceiveReqSchema,
      { ActivityId: 800001, QuestId: 101001, GroupId: 101 }
    );
    expect(reclaim101001.msgId).toBe(NetMsgId.activity_penguin_card_quest_reward_receive_failed_ack);

    // Claim group 102 (QuestId=0) grants 201001 (Item1=1, Qty1=600000)
    const beforeGold = client.player.inventory.getResourceCount(1);
    const claim102 = await client.send(
      NetMsgId.activity_penguin_card_quest_reward_receive_req,
      ActivityPenguinCardQuestReceiveReqSchema,
      { ActivityId: 800001, QuestId: 0, GroupId: 102 }
    );
    expect(claim102.msgId).toBe(NetMsgId.activity_penguin_card_quest_reward_receive_succeed_ack);
    expect(client.player.inventory.getResourceCount(1)).toBeGreaterThanOrEqual(beforeGold + 600000);

    // Second activity 800003: FinishType 151 (quest 203001 needs total 300000 across runs)
    await client.send(NetMsgId.activity_penguin_card_level_settle_req, ActivityPenguinCardSettleReqSchema, {
      LevelId: 1031,
      Star: 1,
      Score: 160000,
      Difficulty: 1,
    });
    expect((await getPc(800003))!.Quests.find((q) => q.Id === 203001)?.Status).toBe(0);

    await client.send(NetMsgId.activity_penguin_card_level_settle_req, ActivityPenguinCardSettleReqSchema, {
      LevelId: 1031,
      Star: 1,
      Score: 150000,
      Difficulty: 1,
    });
    expect((await getPc(800003))!.Quests.find((q) => q.Id === 203001)?.Status).toBe(1);

    await client.relog();
    const pc1After = await getPc(800001);
    expect(pc1After!.Levels.find((l) => l.Id === 1011)?.Score).toBe(100000);
    expect(pc1After!.Levels.find((l) => l.Id === 1011)?.Star).toBe(1);
    expect(pc1After!.Levels.find((l) => l.Id === 1011)?.Difficulty).toBe(1);
    expect(pc1After!.Quests.find((q) => q.Id === 101001)?.Status).toBe(2);
    expect(pc1After!.Quests.find((q) => q.Id === 201001)?.Status).toBe(2);
  });

  test('followSocialMedia share reward encodes reverse-byte bitmask and persists', async () => {
    const client = await PacketTestHarness.createClient();
    await activateActivities(client, [211001]);

    const beforeGem = client.player.inventory.getResourceCount(2);

    const claim1 = await client.send(
      NetMsgId.activity_share_reward_receive_req,
      ActivityShareRewardReqSchema,
      { ActivityId: 211001, ChannelId: 1 }
    );
    expect(claim1.msgId).toBe(NetMsgId.activity_share_reward_receive_succeed_ack);
    expect(client.player.inventory.getResourceCount(2)).toBe(beforeGem + 50);

    // Duplicate & invalid channel fail
    const dup1 = await client.send(
      NetMsgId.activity_share_reward_receive_req,
      ActivityShareRewardReqSchema,
      { ActivityId: 211001, ChannelId: 1 }
    );
    expect(dup1.msgId).toBe(NetMsgId.activity_share_reward_receive_failed_ack);

    const bad = await client.send(
      NetMsgId.activity_share_reward_receive_req,
      ActivityShareRewardReqSchema,
      { ActivityId: 211001, ChannelId: 99 }
    );
    expect(bad.msgId).toBe(NetMsgId.activity_share_reward_receive_failed_ack);

    const getShareState = async () =>
      (await client.send(NetMsgId.activity_detail_req))
        .parse(ActivityRespSchema)
        .List.find((a) => a.Id === 211001)?.Share?.State;

    const state = await getShareState();
    expect(state).toBeDefined();
    expect(state!.length).toBeGreaterThanOrEqual(1);
    expect((state![state!.length - 1]! & 1) !== 0).toBe(true);

    await client.relog();
    const stateAfter = await getShareState();
    expect(stateAfter).toBeDefined();
    expect((stateAfter![stateAfter!.length - 1]! & 1) !== 0).toBe(true);
    const dupAfter = await client.send(
      NetMsgId.activity_share_reward_receive_req,
      ActivityShareRewardReqSchema,
      { ActivityId: 211001, ChannelId: 1 }
    );
    expect(dupAfter.msgId).toBe(NetMsgId.activity_share_reward_receive_failed_ack);
  });
});
