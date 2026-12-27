import { beforeAll, describe, expect, test } from 'bun:test';
import { StarTowerBuild } from '@nebula/game';
import { fromBinary } from '@bufbuild/protobuf';
import { decodeMsg, NetMsgId } from '@nebula/proto';
import {
  ActivityMiningApplyReqSchema,
  ActivityMiningApplyRespSchema,
} from '@nebula/proto/gen/ActivityMiningApply_pb';
import {
  ActivityMiningDigReqSchema,
  ActivityMiningDigRespSchema,
} from '@nebula/proto/gen/ActivityMiningDig_pb';
import { ActivityMiningMoveToNextLayerReqSchema } from '@nebula/proto/gen/ActivityMiningMoveToNextLayer_pb';
import { ActivityMiningQuestRewardReceiveReqSchema } from '@nebula/proto/gen/ActivityMiningQuestRewardReceive_pb';
import { ActivityMiningStoryRewardReceiveReqSchema } from '@nebula/proto/gen/ActivityMiningStoryRewardReceive_pb';
import { ActivityMiningEnterLayerNotifySchema } from '@nebula/proto/gen/Notify_pb';
import { ActivityAvgRewardReceiveReqSchema } from '@nebula/proto/gen/ActivityAvgRewardReceive_pb';
import { ActivityCookieSettleReqSchema } from '@nebula/proto/gen/ActivityCookieSettle_pb';
import { ActivityRespSchema } from '@nebula/proto/gen/ActivityDetail_pb';
import { ActivityDoubleQuestRewardReqSchema } from '@nebula/proto/gen/ActivityDoubleQuestRewardReceive_pb';
import { ActivityPenguinCardEndlessLevelSaveReqSchema } from '@nebula/proto/gen/ActivityPenguinCardEndlessLevelSave_pb';
import { ActivityPenguinCardSettleReqSchema } from '@nebula/proto/gen/ActivityPenguinCardLevelSettle_pb';
import { ActivityPenguinCardQuestReceiveReqSchema } from '@nebula/proto/gen/ActivityPenguinCardQuestRewardReceive_pb';
import { ActivityPeriodicRewardReqSchema } from '@nebula/proto/gen/ActivityPeriodicRewardReceive_pb';
import { ActivityShareRewardReqSchema } from '@nebula/proto/gen/ActivityShareRewardReceive_pb';
import { ActivityTowerDefenseLevelSettleReqSchema } from '@nebula/proto/gen/ActivityTowerDefenseLevelSettle_pb';
import { ActivityTowerDefenseQuestReceiveReqSchema } from '@nebula/proto/gen/ActivityTowerDefenseQuestRewardReceive_pb';
import { BuildConvertDetailListGetRespSchema } from '@nebula/proto/gen/BuildConvertDetailListGet_pb';
import { BuildConvertGroupRewardReceiveRespSchema } from '@nebula/proto/gen/BuildConvertGroupRewardReceive_pb';
import {
  BuildConvertSubmitReqSchema,
  BuildConvertSubmitRespSchema,
} from '@nebula/proto/gen/BuildConvertSubmit_pb';
import { ActivityQuestSchema, ChangeInfoSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { PacketTestHarness, type HarnessRuntime } from './harness';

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

let rt: HarnessRuntime;
beforeAll(async () => {
  rt = await PacketTestHarness.createRuntime();
});

describe('ActivityParityTest', () => {
  test('towerDefense quests evaluate from stage stars, replay updates stars, and claims persist', async () => {
    const client = await PacketTestHarness.createClient(rt);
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
    const client = await PacketTestHarness.createClient(rt);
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
    const client = await PacketTestHarness.createClient(rt);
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
    const dup1 = await client.send(NetMsgId.activity_share_reward_receive_req, ActivityShareRewardReqSchema, {
      ActivityId: 211001,
      ChannelId: 1,
    });
    expect(dup1.msgId).toBe(NetMsgId.activity_share_reward_receive_failed_ack);

    const bad = await client.send(NetMsgId.activity_share_reward_receive_req, ActivityShareRewardReqSchema, {
      ActivityId: 211001,
      ChannelId: 99,
    });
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

  test('periodicQuest claims single, claim-all, final reward and persists', async () => {
    const client = await PacketTestHarness.createClient(rt);
    await activateActivities(client, [101002]);

    const getPeriodic = async () =>
      (await client.send(NetMsgId.activity_detail_req))
        .parse(ActivityRespSchema)
        .List.find((a) => a.Id === 101002)?.Periodic;

    const initial = await getPeriodic();
    expect(initial).toBeDefined();
    expect(initial!.FinalStatus).toBe(false);
    expect(initial!.Quests.length).toBeGreaterThan(0);

    // Final reward rejected before all quests are claimed
    expect(
      (await client.send(NetMsgId.activity_periodic_final_reward_receive_req, UI32Schema, { Value: 101002 }))
        .msgId
    ).toBe(NetMsgId.activity_periodic_final_reward_receive_failed_ack);

    // Claim single quest
    expect(
      (
        await client.send(NetMsgId.activity_periodic_reward_receive_req, ActivityPeriodicRewardReqSchema, {
          ActivityId: 101002,
          QuestId: 10100201,
        })
      ).msgId
    ).toBe(NetMsgId.activity_periodic_reward_receive_succeed_ack);

    // Re-claim fails
    expect(
      (
        await client.send(NetMsgId.activity_periodic_reward_receive_req, ActivityPeriodicRewardReqSchema, {
          ActivityId: 101002,
          QuestId: 10100201,
        })
      ).msgId
    ).toBe(NetMsgId.activity_periodic_reward_receive_failed_ack);

    // Claim all remaining quests
    expect(
      (
        await client.send(NetMsgId.activity_periodic_reward_receive_req, ActivityPeriodicRewardReqSchema, {
          ActivityId: 101002,
          QuestId: 0,
        })
      ).msgId
    ).toBe(NetMsgId.activity_periodic_reward_receive_succeed_ack);

    // Re-claim all fails
    expect(
      (
        await client.send(NetMsgId.activity_periodic_reward_receive_req, ActivityPeriodicRewardReqSchema, {
          ActivityId: 101002,
          QuestId: 0,
        })
      ).msgId
    ).toBe(NetMsgId.activity_periodic_reward_receive_failed_ack);

    // Claim final reward succeeds once, then fails
    expect(
      (await client.send(NetMsgId.activity_periodic_final_reward_receive_req, UI32Schema, { Value: 101002 }))
        .msgId
    ).toBe(NetMsgId.activity_periodic_final_reward_receive_succeed_ack);
    expect(
      (await client.send(NetMsgId.activity_periodic_final_reward_receive_req, UI32Schema, { Value: 101002 }))
        .msgId
    ).toBe(NetMsgId.activity_periodic_final_reward_receive_failed_ack);

    await client.relog();
    const afterRelog = await getPeriodic();
    expect(afterRelog!.FinalStatus).toBe(true);
    expect(afterRelog!.Quests.find((q) => q.Id === 10100201)?.Status).toBe(2);
  });

  test('avg activity claims level reward once and persists', async () => {
    const client = await PacketTestHarness.createClient(rt);
    await activateActivities(client, [1010002]);

    const beforeGem = client.player.inventory.getResourceCount(2);
    expect(
      (
        await client.send(NetMsgId.activity_avg_reward_receive_req, ActivityAvgRewardReceiveReqSchema, {
          ActivityId: 1010002,
          LevelId: 10001,
        })
      ).msgId
    ).toBe(NetMsgId.activity_avg_reward_receive_succeed_ack);
    expect(client.player.inventory.getResourceCount(2)).toBe(beforeGem + 30);

    // Duplicate & invalid fail
    expect(
      (
        await client.send(NetMsgId.activity_avg_reward_receive_req, ActivityAvgRewardReceiveReqSchema, {
          ActivityId: 1010002,
          LevelId: 10001,
        })
      ).msgId
    ).toBe(NetMsgId.activity_avg_reward_receive_failed_ack);
    expect(
      (
        await client.send(NetMsgId.activity_avg_reward_receive_req, ActivityAvgRewardReceiveReqSchema, {
          ActivityId: 1010002,
          LevelId: 999999,
        })
      ).msgId
    ).toBe(NetMsgId.activity_avg_reward_receive_failed_ack);

    await client.relog();
    const avg = (await client.send(NetMsgId.activity_detail_req))
      .parse(ActivityRespSchema)
      .List.find((a) => a.Id === 1010002)?.Avg;
    expect(avg?.RewardIds).toContain(10001);
  });

  test('double activity tracks energy quests, supports single and claim-all, and persists', async () => {
    const client = await PacketTestHarness.createClient(rt);
    await activateActivities(client, [103001]);

    const getDouble = async () =>
      (await client.send(NetMsgId.activity_detail_req))
        .parse(ActivityRespSchema)
        .List.find((a) => a.Id === 103001)?.Double;

    // Early claim fails
    expect(
      (
        await client.send(
          NetMsgId.activity_double_quest_reward_receive_req,
          ActivityDoubleQuestRewardReqSchema,
          { ActivityId: 103001, QuestId: 101001 }
        )
      ).msgId
    ).toBe(NetMsgId.activity_double_quest_reward_receive_failed_ack);

    // Trigger 200 energy consumed (cond 39 = EnergyDeplete)
    client.player.activityManager.trigger(39, 200, 0, 0);
    const mid = await getDouble();
    expect(mid?.Quests.find((q) => q.Id === 101001)?.Status).toBe(1);
    const q2 = mid?.Quests.find((q) => q.Id === 101002);
    expect(q2?.Status).toBe(0);
    expect(q2?.Progress[0]?.Cur).toBe(200);
    expect(q2?.Progress[0]?.Max).toBe(300);

    const beforeGold = client.player.inventory.getResourceCount(1);
    expect(
      (
        await client.send(
          NetMsgId.activity_double_quest_reward_receive_req,
          ActivityDoubleQuestRewardReqSchema,
          { ActivityId: 103001, QuestId: 101001 }
        )
      ).msgId
    ).toBe(NetMsgId.activity_double_quest_reward_receive_succeed_ack);
    expect(client.player.inventory.getResourceCount(1)).toBe(beforeGold + 60000);

    // Re-claim fails
    expect(
      (
        await client.send(
          NetMsgId.activity_double_quest_reward_receive_req,
          ActivityDoubleQuestRewardReqSchema,
          { ActivityId: 103001, QuestId: 101001 }
        )
      ).msgId
    ).toBe(NetMsgId.activity_double_quest_reward_receive_failed_ack);

    // Trigger another 100 energy -> quest 101002 completes; claim-all (QuestId: 0)
    client.player.activityManager.trigger(39, 100, 0, 0);
    const before32000 = client.player.inventory.getItemCount(32000);
    expect(
      (
        await client.send(
          NetMsgId.activity_double_quest_reward_receive_req,
          ActivityDoubleQuestRewardReqSchema,
          { ActivityId: 103001, QuestId: 0 }
        )
      ).msgId
    ).toBe(NetMsgId.activity_double_quest_reward_receive_succeed_ack);
    expect(client.player.inventory.getItemCount(32000)).toBe(before32000 + 25);

    await client.relog();
    const afterRelog = await getDouble();
    expect(afterRelog?.Quests.find((q) => q.Id === 101001)?.Status).toBe(2);
    expect(afterRelog?.Quests.find((q) => q.Id === 101002)?.Status).toBe(2);
    expect(afterRelog?.Quests.find((q) => q.Id === 101002)?.Progress[0]?.Cur).toBeGreaterThanOrEqual(300);
  });

  test('mailBind claims once and persists', async () => {
    const client = await PacketTestHarness.createClient(rt);
    await activateActivities(client, [211002]);

    const getMailBind = async () =>
      (await client.send(NetMsgId.activity_detail_req))
        .parse(ActivityRespSchema)
        .List.find((a) => a.Id === 211002)?.MailBind;

    expect((await getMailBind())?.Bind).toBe(false);
    const beforeGem = client.player.inventory.getResourceCount(2);

    expect(
      (await client.send(NetMsgId.activity_mail_bind_reward_receive_req, UI32Schema, { Value: 211002 })).msgId
    ).toBe(NetMsgId.activity_mail_bind_reward_receive_succeed_ack);
    expect(client.player.inventory.getResourceCount(2)).toBe(beforeGem + 100);

    expect(
      (await client.send(NetMsgId.activity_mail_bind_reward_receive_req, UI32Schema, { Value: 211002 })).msgId
    ).toBe(NetMsgId.activity_mail_bind_reward_receive_failed_ack);

    await client.relog();
    expect((await getMailBind())?.Bind).toBe(true);
    expect(
      (await client.send(NetMsgId.activity_mail_bind_reward_receive_req, UI32Schema, { Value: 211002 })).msgId
    ).toBe(NetMsgId.activity_mail_bind_reward_receive_failed_ack);
  });

  test('advertise and historyStory entries are emitted in activity detail', async () => {
    const client = await PacketTestHarness.createClient(rt);
    await activateActivities(client, [201001, 1110002]);

    const list = (await client.send(NetMsgId.activity_detail_req)).parse(ActivityRespSchema).List;
    expect(list.some((a) => a.Id === 201001)).toBe(true);
    const hs = list.find((a) => a.Id === 1110002);
    expect(hs).toBeDefined();
    expect(hs!.HistoryStoryChapter).toBeDefined();
  });

  test('cookie settle grants first-clear reward on threshold, tracks maxScore, and persists', async () => {
    const client = await PacketTestHarness.createClient(rt);
    await activateActivities(client, [400001]);

    const getCookie = async () =>
      (await client.send(NetMsgId.activity_detail_req))
        .parse(ActivityRespSchema)
        .List.find((a) => a.Id === 400001)?.Cookie;

    const beforeItem = client.player.inventory.getItemCount(73102);
    const beforeGem = client.player.inventory.getResourceCount(2);

    // Below FirstCompletionScore (40): updates MaxScore only, no reward
    expect(
      (
        await client.send(NetMsgId.activity_cookie_settle_req, ActivityCookieSettleReqSchema, {
          ActivityId: 400001,
          LevelId: 1001,
          Score: 20,
        })
      ).msgId
    ).toBe(NetMsgId.activity_cookie_settle_succeed_ack);
    expect(client.player.inventory.getItemCount(73102)).toBe(beforeItem);
    expect(client.player.inventory.getResourceCount(2)).toBe(beforeGem);
    expect((await getCookie())?.Levels.find((l) => l.LevelId === 1001)?.FirstComplete).toBe(false);
    expect((await getCookie())?.Levels.find((l) => l.LevelId === 1001)?.MaxScore).toBe(20);

    // Meets threshold (60 >= 40): grants first-clear reward once
    expect(
      (
        await client.send(NetMsgId.activity_cookie_settle_req, ActivityCookieSettleReqSchema, {
          ActivityId: 400001,
          LevelId: 1001,
          Score: 60,
        })
      ).msgId
    ).toBe(NetMsgId.activity_cookie_settle_succeed_ack);
    expect(client.player.inventory.getItemCount(73102)).toBe(beforeItem + 300);
    expect(client.player.inventory.getResourceCount(2)).toBe(beforeGem + 50);

    // Replay with higher score: updates MaxScore, no duplicate reward
    expect(
      (
        await client.send(NetMsgId.activity_cookie_settle_req, ActivityCookieSettleReqSchema, {
          ActivityId: 400001,
          LevelId: 1001,
          Score: 80,
        })
      ).msgId
    ).toBe(NetMsgId.activity_cookie_settle_succeed_ack);
    expect(client.player.inventory.getItemCount(73102)).toBe(beforeItem + 300);
    expect(client.player.inventory.getResourceCount(2)).toBe(beforeGem + 50);

    // Invalid level fails
    expect(
      (
        await client.send(NetMsgId.activity_cookie_settle_req, ActivityCookieSettleReqSchema, {
          ActivityId: 400001,
          LevelId: 999999,
          Score: 100,
        })
      ).msgId
    ).toBe(NetMsgId.activity_cookie_settle_failed_ack);

    await client.relog();
    const lv = (await getCookie())?.Levels.find((l) => l.LevelId === 1001);
    expect(lv?.MaxScore).toBe(80);
    expect(lv?.FirstComplete).toBe(true);
  });

  test('bdConvert lists builds, submits builds up to MaxSub, claims group rewards, and persists', async () => {
    const client = await PacketTestHarness.createClient(rt);
    await activateActivities(client, [500001]);

    const b1 = new StarTowerBuild(client.player.starTowerManager);
    const b2 = new StarTowerBuild(client.player.starTowerManager);
    client.player.starTowerManager.addBuild(b1);
    client.player.starTowerManager.addBuild(b2);

    const detailList = await client.send(NetMsgId.build_convert_detail_list_get_req);
    expect(detailList.msgId).toBe(NetMsgId.build_convert_detail_list_get_succeed_ack);
    const detailIds = detailList.parse(BuildConvertDetailListGetRespSchema).Details.map((d) => d.Brief?.Id);
    expect(detailIds).toContain(b1.uid);
    expect(detailIds).toContain(b2.uid);

    // Early group reward claim fails (0 score)
    expect(
      (await client.send(NetMsgId.build_convert_group_reward_receive_req, UI32Schema, { Value: 500001 }))
        .msgId
    ).toBe(NetMsgId.build_convert_group_reward_receive_failed_ack);

    const beforeScore = client.player.inventory.getItemCount(73201);
    const submitResp = await client.send(NetMsgId.build_convert_submit_req, BuildConvertSubmitReqSchema, {
      ActivityId: 500001,
      ContentId: 101,
      BuildIds: [b1.uid],
    });
    expect(submitResp.msgId).toBe(NetMsgId.build_convert_submit_succeed_ack);
    const submitted = submitResp.parse(BuildConvertSubmitRespSchema);
    expect(submitted.Number).toBe(1);
    expect(submitted.AwardItems.length).toBeGreaterThan(0);
    expect(client.player.starTowerManager.getBuildById(b1.uid)).toBeUndefined();
    expect(client.player.inventory.getItemCount(73201)).toBe(beforeScore + 600);

    // Exceeding MaxSub (1) fails
    expect(
      (
        await client.send(NetMsgId.build_convert_submit_req, BuildConvertSubmitReqSchema, {
          ActivityId: 500001,
          ContentId: 101,
          BuildIds: [b2.uid],
        })
      ).msgId
    ).toBe(NetMsgId.build_convert_submit_failed_ack);

    // Claim group rewards for score 600 -> 101 (200), 102 (400), 103 (600)
    const claimGroup = await client.send(NetMsgId.build_convert_group_reward_receive_req, UI32Schema, {
      Value: 500001,
    });
    expect(claimGroup.msgId).toBe(NetMsgId.build_convert_group_reward_receive_succeed_ack);
    const claimed = claimGroup.parse(BuildConvertGroupRewardReceiveRespSchema);
    expect(claimed.Ids).toContain(101);
    expect(claimed.Ids).toContain(102);
    expect(claimed.Ids).toContain(103);
    expect(claimed.AwardItems.length).toBeGreaterThan(0);

    // Re-claim fails
    expect(
      (await client.send(NetMsgId.build_convert_group_reward_receive_req, UI32Schema, { Value: 500001 }))
        .msgId
    ).toBe(NetMsgId.build_convert_group_reward_receive_failed_ack);

    await client.relog();
    const bd = (await client.send(NetMsgId.activity_detail_req))
      .parse(ActivityRespSchema)
      .List.find((a) => a.Id === 500001)?.BdConvert;
    expect(bd?.Contents.find((c) => c.Id === 101)?.Num).toBe(1);
    expect(bd?.Quests.find((q) => q.Id === 101)?.Status).toBe(2);
    expect(bd?.Quests.find((q) => q.Id === 102)?.Status).toBe(2);
    expect(client.player.starTowerManager.getBuildById(b1.uid)).toBeUndefined();
  });
});

describe('MiningActivity', () => {
  test('detail, apply, dig, treasure auto-advance, moveToNextLayer, story, quests, and relog persistence', async () => {
    const client = await PacketTestHarness.createClient(rt);
    await activateActivities(client, [400014, 400000]);

    const getMining = async (actId: number) =>
      (await client.send(NetMsgId.activity_detail_req))
        .parse(ActivityRespSchema)
        .List.find((a) => a.Id === actId)?.Mining;

    // 1. activity_detail_req includes Mining entries
    const detail400014 = await getMining(400014);
    expect(detail400014).toBeDefined();
    expect(detail400014!.Layer).toBeGreaterThanOrEqual(1);
    expect(detail400014!.Score).toBe(0);
    expect(detail400014!.Quests.length).toBe(21);

    const detail400000 = await getMining(400000);
    expect(detail400000).toBeDefined();
    expect(detail400000!.Layer).toBeGreaterThanOrEqual(1);

    // 2. activity_mining_apply_req returns layer 1 with 21 grids and 3 treasures
    const applyResp = await client.send(NetMsgId.activity_mining_apply_req, ActivityMiningApplyReqSchema, {
      ActivityId: 400014,
    });
    expect(applyResp.msgId).toBe(NetMsgId.activity_mining_apply_succeed_ack);
    const applied = applyResp.parse(ActivityMiningApplyRespSchema);
    expect(applied.Layer?.Layer).toBe(1);
    const grids = applied.Layer!.Map!.Grids;
    const treasures = applied.Layer!.Map!.Treasures;
    expect(grids.length).toBe(21);
    expect(grids.map((g) => g.PosIndex)).toEqual([...Array(21).keys()]);
    expect(grids.map((g) => g.Id)).toEqual([...Array(21).keys()].map((i) => i + 1));
    expect(treasures.length).toBe(3);

    // 3. Dig fails with 0 shovels (120006)
    expect(
      (
        await client.send(NetMsgId.activity_mining_dig_req, ActivityMiningDigReqSchema, {
          ActivityId: 400014,
          GridId: 1,
        })
      ).msgId
    ).toBe(NetMsgId.activity_mining_dig_failed_ack);

    // Grant plenty of shovels
    client.player.inventory.addItem(120006, 200);
    const startShovels = client.player.inventory.getItemCount(120006);

    // Pick a non-treasure grid cell to verify 0 score before uncovering a treasure
    const treasurePosSet = new Set(treasures.flatMap((t) => t.PosIndex));
    const gridMap = new Map(grids.map((g) => [g.PosIndex, { id: g.Id, gridType: g.GridType as number }]));
    const emptyGrid = grids.find((g) => !treasurePosSet.has(g.PosIndex) && g.GridType > 0)!;
    const prevType = emptyGrid.GridType;

    const digEmptyResp = await client.send(NetMsgId.activity_mining_dig_req, ActivityMiningDigReqSchema, {
      ActivityId: 400014,
      GridId: emptyGrid.Id,
    });
    expect(digEmptyResp.msgId).toBe(NetMsgId.activity_mining_dig_succeed_ack);
    const digEmpty = digEmptyResp.parse(ActivityMiningDigRespSchema);
    expect(client.player.inventory.getItemCount(120006)).toBe(startShovels - 1);
    expect(digEmpty.MiningChangeInfo?.Score).toBe(0);
    expect(digEmpty.MiningChangeInfo?.Processes[0]?.EffectType).toBe(1);
    expect(digEmpty.MiningChangeInfo?.Processes[0]?.EffectedGrids[0]?.GridType).toBe(prevType - 1);
    gridMap.get(emptyGrid.PosIndex)!.gridType = prevType - 1;

    // Destroy the empty grid completely, then verify digging a Destroyed grid fails
    while (gridMap.get(emptyGrid.PosIndex)!.gridType > 0) {
      const r = await client.send(NetMsgId.activity_mining_dig_req, ActivityMiningDigReqSchema, {
        ActivityId: 400014,
        GridId: emptyGrid.Id,
      });
      expect(r.msgId).toBe(NetMsgId.activity_mining_dig_succeed_ack);
      gridMap.get(emptyGrid.PosIndex)!.gridType =
        r.parse(ActivityMiningDigRespSchema).MiningChangeInfo?.Processes[0]?.EffectedGrids[0]?.GridType ?? 0;
    }
    expect(
      (
        await client.send(NetMsgId.activity_mining_dig_req, ActivityMiningDigReqSchema, {
          ActivityId: 400014,
          GridId: emptyGrid.Id,
        })
      ).msgId
    ).toBe(NetMsgId.activity_mining_dig_failed_ack);

    // Uncover first treasure and verify ReceivedTreasures + Score
    const firstTreasure = treasures[0]!;
    const firstTreasureDef = client.runtime.gameData.miningTreasureDataTable.get(firstTreasure.Id)!;
    let totalScore = 0;
    let sawFirstTreasure = false;
    for (const pos of firstTreasure.PosIndex) {
      const state = gridMap.get(pos)!;
      while (state.gridType > 0) {
        const r = await client.send(NetMsgId.activity_mining_dig_req, ActivityMiningDigReqSchema, {
          ActivityId: 400014,
          GridId: state.id,
        });
        expect(r.msgId).toBe(NetMsgId.activity_mining_dig_succeed_ack);
        const parsed = r.parse(ActivityMiningDigRespSchema);
        state.gridType = parsed.MiningChangeInfo?.Processes[0]?.EffectedGrids[0]?.GridType ?? 0;
        if (parsed.MiningChangeInfo?.ReceivedTreasures.includes(firstTreasure.Id)) {
          sawFirstTreasure = true;
          expect(parsed.MiningChangeInfo.Score).toBe(firstTreasureDef.Score);
          totalScore += parsed.MiningChangeInfo.Score;
        }
      }
    }
    expect(sawFirstTreasure).toBe(true);
    expect(totalScore).toBe(firstTreasureDef.Score);

    // Uncover remaining treasures on layer 1 -> auto-advances to layer 2 with enter_layer_notify in NextPackage
    let enterLayerNotify: ReturnType<typeof decodeMsg> | null = null;
    for (const treasure of treasures.slice(1)) {
      const tDef = client.runtime.gameData.miningTreasureDataTable.get(treasure.Id)!;
      for (const pos of treasure.PosIndex) {
        const state = gridMap.get(pos)!;
        while (state.gridType > 0) {
          const r = await client.send(NetMsgId.activity_mining_dig_req, ActivityMiningDigReqSchema, {
            ActivityId: 400014,
            GridId: state.id,
          });
          expect(r.msgId).toBe(NetMsgId.activity_mining_dig_succeed_ack);
          const parsed = r.parse(ActivityMiningDigRespSchema);
          state.gridType = parsed.MiningChangeInfo?.Processes[0]?.EffectedGrids[0]?.GridType ?? 0;
          if (parsed.MiningChangeInfo?.ReceivedTreasures.includes(treasure.Id)) {
            totalScore += parsed.MiningChangeInfo.Score;
            expect(parsed.MiningChangeInfo.Score).toBe(tDef.Score);
          }
          let cur: Uint8Array = parsed.NextPackage;
          while (cur.length >= 2) {
            const next = decodeMsg(cur);
            if (next.msgId === NetMsgId.activity_mining_enter_layer_notify) {
              enterLayerNotify = next;
              break;
            }
            if (next.msgId === NetMsgId.activity_quest_change_notify) {
              cur = fromBinary(ActivityQuestSchema, next.payload).NextPackage;
              continue;
            }
            break;
          }
        }
      }
    }
    expect(enterLayerNotify).not.toBeNull();
    const notifyMsg = fromBinary(ActivityMiningEnterLayerNotifySchema, enterLayerNotify!.payload);
    expect(notifyMsg.Layer?.Layer).toBe(2);

    // 4. move_to_next_layer fails on layer 2 while treasures remain uncollected
    expect(
      (
        await client.send(
          NetMsgId.activity_mining_move_to_next_layer_req,
          ActivityMiningMoveToNextLayerReqSchema,
          { ActivityId: 400014 }
        )
      ).msgId
    ).toBe(NetMsgId.activity_mining_move_to_next_layer_failed_ack);

    // 5. Story rewards on 400000
    // Story 2 requires UnlockLayer 3 > current layer 1
    expect(
      (
        await client.send(
          NetMsgId.activity_mining_story_reward_receive_req,
          ActivityMiningStoryRewardReceiveReqSchema,
          { ActivityId: 400000, StoryId: 2 }
        )
      ).msgId
    ).toBe(NetMsgId.activity_mining_story_reward_receive_failed_ack);

    const beforeGem = client.player.inventory.getResourceCount(2);
    const story1 = await client.send(
      NetMsgId.activity_mining_story_reward_receive_req,
      ActivityMiningStoryRewardReceiveReqSchema,
      { ActivityId: 400000, StoryId: 1 }
    );
    expect(story1.msgId).toBe(NetMsgId.activity_mining_story_reward_receive_succeed_ack);
    expect(client.player.inventory.getResourceCount(2)).toBe(beforeGem + 10);

    // Duplicate story claim fails
    expect(
      (
        await client.send(
          NetMsgId.activity_mining_story_reward_receive_req,
          ActivityMiningStoryRewardReceiveReqSchema,
          { ActivityId: 400000, StoryId: 1 }
        )
      ).msgId
    ).toBe(NetMsgId.activity_mining_story_reward_receive_failed_ack);

    // 6. Quest rewards on 400014
    // Single LoginTotal quest 101 (CompleteCond=51, target 1) -> 120006 x 30
    const beforeQ101 = client.player.inventory.getItemCount(120006);
    const claimQ101 = await client.send(
      NetMsgId.activity_mining_quest_reward_receive_req,
      ActivityMiningQuestRewardReceiveReqSchema,
      { ActivityId: 400014, QuestId: 101, GroupId: 101 }
    );
    expect(claimQ101.msgId).toBe(NetMsgId.activity_mining_quest_reward_receive_succeed_ack);
    expect(client.player.inventory.getItemCount(120006)).toBe(beforeQ101 + 30);

    // Duplicate fails
    expect(
      (
        await client.send(
          NetMsgId.activity_mining_quest_reward_receive_req,
          ActivityMiningQuestRewardReceiveReqSchema,
          { ActivityId: 400014, QuestId: 101, GroupId: 101 }
        )
      ).msgId
    ).toBe(NetMsgId.activity_mining_quest_reward_receive_failed_ack);

    // Trigger EnergyDeplete (39) = 300 and batch-claim group 102 (111: 10 + 112: 10 = 20 shovels)
    client.player.activityManager.trigger(39, 300, 0, 0);
    const beforeG102 = client.player.inventory.getItemCount(120006);
    const claimG102 = await client.send(
      NetMsgId.activity_mining_quest_reward_receive_req,
      ActivityMiningQuestRewardReceiveReqSchema,
      { ActivityId: 400014, QuestId: 0, GroupId: 102 }
    );
    expect(claimG102.msgId).toBe(NetMsgId.activity_mining_quest_reward_receive_succeed_ack);
    expect(client.player.inventory.getItemCount(120006)).toBe(beforeG102 + 20);

    // Ensure score >= 500 by clearing layer 2 treasures if needed, then claim quest 121 (ActivityScore 500 -> gold 1)
    while (totalScore < 500) {
      const curApply = (
        await client.send(NetMsgId.activity_mining_apply_req, ActivityMiningApplyReqSchema, {
          ActivityId: 400014,
        })
      ).parse(ActivityMiningApplyRespSchema);
      const curGrids = new Map(
        curApply.Layer!.Map!.Grids.map((g) => [g.PosIndex, { id: g.Id, gridType: g.GridType as number }])
      );
      for (const t of curApply.Layer!.Map!.Treasures) {
        if (t.Received) continue;
        for (const pos of t.PosIndex) {
          const st = curGrids.get(pos)!;
          while (st.gridType > 0) {
            const r = await client.send(NetMsgId.activity_mining_dig_req, ActivityMiningDigReqSchema, {
              ActivityId: 400014,
              GridId: st.id,
            });
            expect(r.msgId).toBe(NetMsgId.activity_mining_dig_succeed_ack);
            const p = r.parse(ActivityMiningDigRespSchema);
            st.gridType = p.MiningChangeInfo?.Processes[0]?.EffectedGrids[0]?.GridType ?? 0;
            totalScore += p.MiningChangeInfo?.Score ?? 0;
          }
        }
      }
    }
    expect(totalScore).toBeGreaterThanOrEqual(500);

    const beforeGold = client.player.inventory.getResourceCount(1);
    const claimQ121 = await client.send(
      NetMsgId.activity_mining_quest_reward_receive_req,
      ActivityMiningQuestRewardReceiveReqSchema,
      { ActivityId: 400014, QuestId: 121, GroupId: 103 }
    );
    expect(claimQ121.msgId).toBe(NetMsgId.activity_mining_quest_reward_receive_succeed_ack);
    expect(client.player.inventory.getResourceCount(1)).toBeGreaterThanOrEqual(beforeGold + 2000000);

    // 7. Persistence across relog
    const expectedLayer = (await getMining(400014))!.Layer;
    await client.relog();
    const afterRelog = await getMining(400014);
    expect(afterRelog?.Layer).toBe(expectedLayer);
    expect(afterRelog?.Score).toBe(totalScore);
    expect(afterRelog?.Quests.find((q) => q.Id === 101)?.Status).toBe(2);
    expect(afterRelog?.Quests.find((q) => q.Id === 111)?.Status).toBe(2);
    expect(afterRelog?.Quests.find((q) => q.Id === 112)?.Status).toBe(2);
    expect(afterRelog?.Quests.find((q) => q.Id === 121)?.Status).toBe(2);

    // Claimed story stays claimed after relog
    expect(
      (
        await client.send(
          NetMsgId.activity_mining_story_reward_receive_req,
          ActivityMiningStoryRewardReceiveReqSchema,
          { ActivityId: 400000, StoryId: 1 }
        )
      ).msgId
    ).toBe(NetMsgId.activity_mining_story_reward_receive_failed_ack);
  });
});
