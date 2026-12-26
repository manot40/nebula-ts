import { describe, expect, test } from 'bun:test';
import { QuestType } from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import { GuideMissionInfoSchema } from '@nebula/proto/gen/GuideMissionInfoOuterClass_pb';
import { GuideMissionQuestRewardReceiveReqSchema } from '@nebula/proto/gen/GuideMissionQuestRewardReceive_pb';
import { ChangeInfoSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { AssistGroupRewardRespSchema } from '@nebula/proto/gen/QuestAssistGroupRewardReceive_pb';
import { AssistQuestReceiveReqSchema } from '@nebula/proto/gen/QuestAssistRewardReceive_pb';
import { TourGuideQuestRewardRespSchema } from '@nebula/proto/gen/QuestTourGuideRewardReceive_pb';
import { TourGuideQuestGroupRewardRespSchema } from '@nebula/proto/gen/QuestTowerGuideGroupRewardReceive_pb';
import { PacketTestHarness } from './harness';

describe('quest parity tests', () => {
  test('AssistQuestTest: single, batch, preGroup blocked, and relog', async () => {
    const client = await PacketTestHarness.createClient();
    const { gameData } = client.runtime;
    const group1 = gameData.assistQuestGroupDataTable.get(1001)!;
    const group2 = gameData.assistQuestGroupDataTable.get(1002)!;
    const group1Quests = [...gameData.assistQuestDataTable]
      .filter((q) => q.QuestGroup === group1.Id)
      .sort((a, b) => a.Id - b.Id);
    expect(group1Quests.length).toBeGreaterThanOrEqual(2);

    // Group 1 blocked before quests claimed; group 2 blocked because PreGroup 1001 not claimed
    expect(
      (await client.send(NetMsgId.quest_assist_group_reward_receive_req, UI32Schema, { Value: group1.Id }))
        .msgId
    ).toBe(NetMsgId.quest_assist_group_reward_receive_failed_ack);
    expect(
      (await client.send(NetMsgId.quest_assist_group_reward_receive_req, UI32Schema, { Value: group2.Id }))
        .msgId
    ).toBe(NetMsgId.quest_assist_group_reward_receive_failed_ack);

    // Single claim on first quest
    const singleResp = await client.send(
      NetMsgId.quest_assist_reward_receive_req,
      AssistQuestReceiveReqSchema,
      { Group: 0, Quest: group1Quests[0]!.Id }
    );
    expect(singleResp.msgId).toBe(NetMsgId.quest_assist_reward_receive_succeed_ack);
    singleResp.parse(ChangeInfoSchema);

    // Duplicate claim fails
    expect(
      (
        await client.send(NetMsgId.quest_assist_reward_receive_req, AssistQuestReceiveReqSchema, {
          Group: 0,
          Quest: group1Quests[0]!.Id,
        })
      ).msgId
    ).toBe(NetMsgId.quest_assist_reward_receive_failed_ack);

    // Batch claim remaining quests in group 1
    const batchResp = await client.send(
      NetMsgId.quest_assist_reward_receive_req,
      AssistQuestReceiveReqSchema,
      { Group: group1.Id, Quest: 0 }
    );
    expect(batchResp.msgId).toBe(NetMsgId.quest_assist_reward_receive_succeed_ack);
    batchResp.parse(ChangeInfoSchema);

    // Group 1 reward succeeds
    const groupResp = await client.send(NetMsgId.quest_assist_group_reward_receive_req, UI32Schema, {
      Value: group1.Id,
    });
    expect(groupResp.msgId).toBe(NetMsgId.quest_assist_group_reward_receive_succeed_ack);
    groupResp.parse(AssistGroupRewardRespSchema);

    // Duplicate group 1 reward fails
    expect(
      (await client.send(NetMsgId.quest_assist_group_reward_receive_req, UI32Schema, { Value: group1.Id }))
        .msgId
    ).toBe(NetMsgId.quest_assist_group_reward_receive_failed_ack);

    // Persists across relog in PlayerInfo.Assists
    const player = await client.relog();
    let foundAssist = false;
    for (const assist of player.toProto().Assists) {
      if (assist.Attribute === group1.AttributeId) {
        expect(assist.Group).toBe(group1.Id);
        foundAssist = true;
      }
    }
    expect(foundAssist).toBe(true);
    expect(player.questManager.getQuest(QuestType.Assist, group1Quests[0]!.Id)?.claimed).toBe(true);
    expect(player.questManager.getQuest(QuestType.Assist, group1Quests[1]!.Id)?.claimed).toBe(true);
  });

  test('GuideMissionTest: info, progress, single claim, group claim, and relog', async () => {
    const client = await PacketTestHarness.createClient();
    const { gameData } = client.runtime;
    const questManager = client.player.questManager;

    const infoResp = await client.sendEmpty(NetMsgId.guide_mission_info_req);
    expect(infoResp.msgId).toBe(NetMsgId.guide_mission_info_succeed_ack);
    const info = infoResp.parse(GuideMissionInfoSchema);
    let totalQuests = 0;
    for (const chapter of info.Chapters) {
      totalQuests += chapter.Quests?.List.length ?? 0;
    }
    expect(totalQuests).toBeGreaterThan(0);

    const defsByGroup = new Map<
      number,
      typeof gameData.guideMissionQuestDataTable extends Iterable<infer T> ? T[] : never
    >();
    for (const def of gameData.guideMissionQuestDataTable) {
      const list = defsByGroup.get(def.GroupId) ?? [];
      list.push(def);
      defsByGroup.set(def.GroupId, list);
    }

    const targetGroup = [...defsByGroup.entries()]
      .filter(([, list]) => list.length >= 3)
      .sort((a, b) => a[0] - b[0])[0]!;
    const groupDefs = [...targetGroup[1]].sort((a, b) => a.Id - b.Id);

    const singleDef = groupDefs[0]!;
    const groupDefA = groupDefs[1]!;
    const groupDefB = groupDefs[2]!;

    const singleQuest = questManager.getQuest(QuestType.GuideMission, singleDef.Id)!;
    const groupQuestA = questManager.getQuest(QuestType.GuideMission, groupDefA.Id)!;
    const groupQuestB = questManager.getQuest(QuestType.GuideMission, groupDefB.Id)!;

    singleQuest.setProgress(singleQuest.maxProgress);
    questManager.saveQuest(singleQuest);

    const singleClaimResp = await client.send(
      NetMsgId.guide_mission_quest_reward_receive_req,
      GuideMissionQuestRewardReceiveReqSchema,
      { QuestId: singleDef.Id, Group: false }
    );
    expect(singleClaimResp.msgId).toBe(NetMsgId.guide_mission_quest_reward_receive_succeed_ack);
    singleClaimResp.parse(ChangeInfoSchema);
    expect(singleQuest.claimed).toBe(true);

    const dupResp = await client.send(
      NetMsgId.guide_mission_quest_reward_receive_req,
      GuideMissionQuestRewardReceiveReqSchema,
      { QuestId: singleDef.Id, Group: false }
    );
    expect(dupResp.msgId).toBe(NetMsgId.guide_mission_quest_reward_receive_failed_ack);

    groupQuestA.setProgress(groupQuestA.maxProgress);
    groupQuestB.setProgress(groupQuestB.maxProgress);
    questManager.saveQuest(groupQuestA);
    questManager.saveQuest(groupQuestB);

    const groupClaimResp = await client.send(
      NetMsgId.guide_mission_quest_reward_receive_req,
      GuideMissionQuestRewardReceiveReqSchema,
      { QuestId: groupDefA.Id, Group: true }
    );
    expect(groupClaimResp.msgId).toBe(NetMsgId.guide_mission_quest_reward_receive_succeed_ack);
    groupClaimResp.parse(ChangeInfoSchema);
    expect(groupQuestA.claimed).toBe(true);
    expect(groupQuestB.claimed).toBe(true);

    await client.relog();
    const reloadedResp = await client.sendEmpty(NetMsgId.guide_mission_info_req);
    expect(reloadedResp.msgId).toBe(NetMsgId.guide_mission_info_succeed_ack);
    const reloadedInfo = reloadedResp.parse(GuideMissionInfoSchema);
    const claimedIds = new Set<number>();
    for (const chapter of reloadedInfo.Chapters) {
      for (const q of chapter.Quests?.List ?? []) {
        if (q.Status === 2) claimedIds.add(q.Id);
      }
    }
    expect(claimedIds.has(singleDef.Id)).toBe(true);
    expect(claimedIds.has(groupDefA.Id)).toBe(true);
    expect(claimedIds.has(groupDefB.Id)).toBe(true);
  });

  test('TourGuideQuestTest: single, batch, group blocked then claimed, and relog', async () => {
    const client = await PacketTestHarness.createClient();
    const { gameData } = client.runtime;
    const firstGroup = [...gameData.tourGuideQuestGroupDataTable].find((g) => g.Order === 1)!;
    const groupQuests = [...gameData.tourGuideQuestDataTable]
      .filter((q) => q.Order === firstGroup.Id)
      .sort((a, b) => a.Id - b.Id);
    expect(groupQuests.length).toBeGreaterThanOrEqual(2);

    expect((await client.sendEmpty(NetMsgId.quest_tour_guide_group_reward_receive_req)).msgId).toBe(
      NetMsgId.quest_tour_guide_group_reward_receive_failed_ack
    );

    const singleResp = await client.send(NetMsgId.quest_tour_guide_reward_receive_req, UI32Schema, {
      Value: groupQuests[0]!.Id,
    });
    expect(singleResp.msgId).toBe(NetMsgId.quest_tour_guide_reward_receive_succeed_ack);
    expect(singleResp.parse(TourGuideQuestRewardRespSchema).Rewards.length).toBeGreaterThan(0);

    expect(
      (
        await client.send(NetMsgId.quest_tour_guide_reward_receive_req, UI32Schema, {
          Value: groupQuests[0]!.Id,
        })
      ).msgId
    ).toBe(NetMsgId.quest_tour_guide_reward_receive_failed_ack);

    expect((await client.sendEmpty(NetMsgId.quest_tour_guide_group_reward_receive_req)).msgId).toBe(
      NetMsgId.quest_tour_guide_group_reward_receive_failed_ack
    );

    const batchResp = await client.send(NetMsgId.quest_tour_guide_reward_receive_req, UI32Schema, {
      Value: 0,
    });
    expect(batchResp.msgId).toBe(NetMsgId.quest_tour_guide_reward_receive_succeed_ack);
    expect(batchResp.parse(TourGuideQuestRewardRespSchema).Rewards.length).toBeGreaterThan(0);

    const groupResp = await client.sendEmpty(NetMsgId.quest_tour_guide_group_reward_receive_req);
    expect(groupResp.msgId).toBe(NetMsgId.quest_tour_guide_group_reward_receive_succeed_ack);
    expect(groupResp.parse(TourGuideQuestGroupRewardRespSchema).Rewards.length).toBeGreaterThan(0);
    expect(client.player.questManager.tourGuideQuestGroup).toBe(1);

    const player = await client.relog();
    expect(player.questManager.tourGuideQuestGroup).toBe(1);
    expect(player.toProto().TourGuideQuestGroup).toBe(1);
    expect(player.questManager.getQuest(QuestType.TourGuide, groupQuests[0]!.Id)?.claimed).toBe(true);
    expect(player.questManager.getQuest(QuestType.TourGuide, groupQuests[1]!.Id)?.claimed).toBe(true);
  });

  test('TourGuideQuestTest: batch claim (0) unlocks consecutive chapter group rewards including character', async () => {
    const client = await PacketTestHarness.createClient();

    const batchResp = await client.send(NetMsgId.quest_tour_guide_reward_receive_req, UI32Schema, {
      Value: 0,
    });
    expect(batchResp.msgId).toBe(NetMsgId.quest_tour_guide_reward_receive_succeed_ack);

    const group1Resp = await client.sendEmpty(NetMsgId.quest_tour_guide_group_reward_receive_req);
    expect(group1Resp.msgId).toBe(NetMsgId.quest_tour_guide_group_reward_receive_succeed_ack);
    expect(client.player.questManager.tourGuideQuestGroup).toBe(1);

    // Client marks all Status==1 TourGuide quests across chapters claimed on Value=0,
    // so it sends the chapter 2 group reward request immediately without another 4201.
    const group2Resp = await client.sendEmpty(NetMsgId.quest_tour_guide_group_reward_receive_req);
    expect(group2Resp.msgId).toBe(NetMsgId.quest_tour_guide_group_reward_receive_succeed_ack);
    const group2 = group2Resp.parse(TourGuideQuestGroupRewardRespSchema);
    expect(client.player.questManager.tourGuideQuestGroup).toBe(2);
    expect(group2.Rewards.some((r) => r.Tid === 120)).toBe(true);
  });
});
