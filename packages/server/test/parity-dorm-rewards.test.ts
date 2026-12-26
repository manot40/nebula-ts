import { describe, expect, test } from 'bun:test';
import { create } from '@bufbuild/protobuf';
import { QuestType } from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import { DormAchievementRewardReceiveReqSchema } from '@nebula/proto/gen/DormAchievementRewardReceive_pb';
import {
  DormAffinityGiftSendReqSchema,
  DormAffinityGiftSendRespSchema,
} from '@nebula/proto/gen/DormAffinityGiftSend_pb';
import { DormLayoutRewardReceiveReqSchema } from '@nebula/proto/gen/DormLayoutRewardReceive_pb';
import { DormRewardReceiveReqSchema } from '@nebula/proto/gen/DormRewardReceive_pb';
import {
  DormRoleInteractionReqSchema,
  DormRoleInteractionRespSchema,
} from '@nebula/proto/gen/DormRoleInteraction_pb';
import { AchievementCompleteSchema, RoleInteractionSchema } from '@nebula/proto/gen/PublicDorm_pb';
import { ItemTplSchema, UI32VSchema } from '@nebula/proto/gen/Public_pb';
import { QuestDormRewardReceiveSucceedAckSchema } from '@nebula/proto/gen/QuestDormRewardRecevie_pb';
import { DormFurniture } from '@nebula/game';
import {
  DORM_BLOCKS_CONVERT_PROP,
  DORM_FURNITURE_COIN_ID,
  STELLANITE_DUST_ITEM_ID,
  UNLIMITED_STOCK,
} from '@nebula/shared';
import { PacketTestHarness } from './harness';

const ROOM_ID = 701001;

function countOf(
  inv: { getResourceCount(id: number): number; getItemCount(id: number): number },
  id: number
): number {
  return inv.getResourceCount(id) + inv.getItemCount(id);
}

describe('dorm quests & rewards parity', () => {
  test('dorm quests initialize, progress every condition, claim quests, and advance groups', async () => {
    const client = await PacketTestHarness.createClient();
    const dorm = client.player.dormManager;
    const qm = client.player.questManager;
    const { gameData } = client.runtime;
    const quest = (id: number) => qm.getQuest(QuestType.Dorm, id)!;

    expect(dorm.questGroup).toBe(50001);
    expect(dorm.questGroupState).toBe(0);
    for (const id of [500010, 500011, 500012, 500013, 500014, 500015]) {
      expect(quest(id)).toBeDefined();
    }
    // Room 701001 is unlocked by default, so the unlock-room quest starts complete.
    expect(quest(500010).curProgress).toBe(1);

    // Cond 164 place furniture + cond 177 save room
    expect(dorm.saveFurnitureLayout(ROOM_ID, [new DormFurniture(700003, 0, 0, 0, 0)], 0)).toBe(0);
    expect(quest(500011).curProgress).toBe(1);
    expect(quest(500014).curProgress).toBe(1);

    // Cond 166 collect 8 distinct furniture
    const furnitureIds: number[] = [];
    for (const def of gameData.dormFurnitureDataTable) {
      furnitureIds.push(def.getId());
      if (furnitureIds.length >= 8) break;
    }
    for (const id of furnitureIds) dorm.addFurniture(id, 1);
    expect(quest(500015).curProgress).toBe(8);

    // Cond 165 role interaction
    expect(dorm.updateInvitationRoles(ROOM_ID, [103])).toBe(true);
    expect(
      dorm.interactRoles([create(RoleInteractionSchema, { DormRoomId: ROOM_ID, RoleId: 103 })])
    ).not.toBeNull();
    expect(quest(500013).curProgress).toBe(1);

    // Cond 171 daily receive reward
    const rewardResp = await client.send(NetMsgId.dorm_reward_receive_req, DormRewardReceiveReqSchema, {
      rewardIds: [1],
    });
    expect(rewardResp.msgId).toBe(NetMsgId.dorm_reward_receive_succeed_ack);
    expect(quest(500012).curProgress).toBe(1);

    for (const id of [500010, 500011, 500012, 500013, 500014, 500015]) {
      expect(quest(id).canClaim()).toBe(true);
    }

    // Claim one specific quest, then claim the rest in one request.
    const one = await client.send(NetMsgId.quest_dorm_reward_receive_req, UI32VSchema, {
      Version: 0,
      Value: 500010,
    });
    expect(one.msgId).toBe(NetMsgId.quest_dorm_reward_receive_succeed_ack);
    expect(quest(500010).claimed).toBe(true);

    const rest = await client.send(NetMsgId.quest_dorm_reward_receive_req, UI32VSchema, {
      Version: 0,
      Value: 0,
    });
    expect(rest.msgId).toBe(NetMsgId.quest_dorm_reward_receive_succeed_ack);
    for (const id of [500011, 500012, 500013, 500014, 500015]) {
      expect(quest(id).claimed).toBe(true);
    }
    expect(
      (
        await client.send(NetMsgId.quest_dorm_reward_receive_req, UI32VSchema, {
          Version: 0,
          Value: 0,
        })
      ).msgId
    ).toBe(NetMsgId.quest_dorm_reward_receive_failed_ack);

    // Group reward: pays once, advances to 50002.
    const beforeDust = client.player.inventory.getResourceCount(2);
    const group = await client.send(NetMsgId.quest_dorm_reward_receive_req, UI32VSchema, {
      Version: 1,
      Value: 50001,
    });
    expect(group.msgId).toBe(NetMsgId.quest_dorm_reward_receive_succeed_ack);
    const groupAck = group.parse(QuestDormRewardReceiveSucceedAckSchema);
    expect(groupAck.TaskGroup?.Version).toBe(50002);
    expect(groupAck.TaskGroup?.Value).toBe(0);
    expect(client.player.inventory.getResourceCount(2)).toBe(beforeDust + 100);
    expect(dorm.questGroup).toBe(50002);
    expect(dorm.questGroupState).toBe(0);
    expect(quest(500016)).toBeDefined();
    expect(
      (
        await client.send(NetMsgId.quest_dorm_reward_receive_req, UI32VSchema, {
          Version: 1,
          Value: 50002,
        })
      ).msgId
    ).toBe(NetMsgId.quest_dorm_reward_receive_failed_ack);

    // Advance through the remaining groups to the terminal state.
    for (const [groupId, ids] of [
      [50002, [500016, 500017, 500018, 500019, 500020]],
      [50003, [500021, 500022, 500023, 500024, 500025, 500026]],
      [50004, [500027, 500028, 500029, 500030, 500031]],
    ] as const) {
      for (const id of ids) {
        const q = qm.getQuest(QuestType.Dorm, id);
        if (q) q.claimed = true;
      }
      expect(dorm.receiveQuestRewards(1, groupId)).not.toBeNull();
    }
    expect(dorm.questGroup).toBe(0);
    expect(dorm.questGroupState).toBe(1);
    expect(dorm.receiveQuestRewards(1, 50004)).toBeNull();
  });

  test('dorm daily reward drops soda, rejects duplicates, and resets daily', async () => {
    const client = await PacketTestHarness.createClient();
    const dorm = client.player.dormManager;
    const beforeSoda = countOf(client.player.inventory, 81002);

    const first = await client.send(NetMsgId.dorm_reward_receive_req, DormRewardReceiveReqSchema, {
      rewardIds: [1],
    });
    expect(first.msgId).toBe(NetMsgId.dorm_reward_receive_succeed_ack);
    expect(dorm.receivedRewardIds.has(1)).toBe(true);
    expect(countOf(client.player.inventory, 81002)).toBe(beforeSoda + 1);

    expect(
      (
        await client.send(NetMsgId.dorm_reward_receive_req, DormRewardReceiveReqSchema, {
          rewardIds: [1],
        })
      ).msgId
    ).toBe(NetMsgId.dorm_reward_receive_failed_ack);

    const relogged = await client.relog();
    expect(relogged.dormManager.receivedRewardIds.has(1)).toBe(true);
    relogged.dormManager.lastResetDay = 0;
    relogged.dormManager.resetDailies();
    expect(relogged.dormManager.receivedRewardIds.size).toBe(0);
  });

  test('dorm layout rewards count placed furniture and reject duplicates/invalid layouts', async () => {
    const client = await PacketTestHarness.createClient();
    const dorm = client.player.dormManager;
    const { gameData } = client.runtime;
    const layoutId = 731001;
    const rewardDef = gameData.dormLayoutRewardDataTable.get(layoutId)!;
    expect(rewardDef.RewardId1).toBeGreaterThan(0);

    const room = dorm.getOrCreateRoom(ROOM_ID)!;
    room.furnitureList = [];
    for (let i = 1; i <= rewardDef.FurnitureCount; i++) {
      const layout = gameData.dormRoomLayoutDataTable.get(layoutId * 100 + i);
      if (layout) room.furnitureList.push(new DormFurniture(layout.FurnitureId, 0, 0, 0, 0));
    }
    const beforeLayoutReward = countOf(client.player.inventory, rewardDef.RewardId1);

    const ok = await client.send(NetMsgId.dorm_layout_reward_receive_req, DormLayoutRewardReceiveReqSchema, {
      LayoutIds: [layoutId],
    });
    expect(ok.msgId).toBe(NetMsgId.dorm_layout_reward_receive_succeed_ack);
    expect(dorm.receivedLayoutRewardIds.has(layoutId)).toBe(true);
    expect(countOf(client.player.inventory, rewardDef.RewardId1)).toBe(beforeLayoutReward + rewardDef.Qty1);

    expect(
      (
        await client.send(NetMsgId.dorm_layout_reward_receive_req, DormLayoutRewardReceiveReqSchema, {
          LayoutIds: [layoutId],
        })
      ).msgId
    ).toBe(NetMsgId.dorm_layout_reward_receive_failed_ack);
    // 730001 has no reward configured.
    expect(
      (
        await client.send(NetMsgId.dorm_layout_reward_receive_req, DormLayoutRewardReceiveReqSchema, {
          LayoutIds: [730001],
        })
      ).msgId
    ).toBe(NetMsgId.dorm_layout_reward_receive_failed_ack);
  });

  test('dorm achievements pay once when collection value meets the condition', async () => {
    const client = await PacketTestHarness.createClient();
    const dorm = client.player.dormManager;
    const { gameData } = client.runtime;

    for (const def of gameData.dormFurnitureDataTable) {
      if (dorm.getCollectionValue() >= 200) break;
      dorm.addFurniture(def.getId(), 1);
    }
    expect(dorm.getCollectionValue()).toBeGreaterThanOrEqual(200);

    const resp = await client.send(
      NetMsgId.dorm_achievement_reward_receive_req,
      DormAchievementRewardReceiveReqSchema,
      { AchievementIds: [100] }
    );
    expect(resp.msgId).toBe(NetMsgId.dorm_achievement_reward_receive_succeed_ack);
    const ack = resp.parse(AchievementCompleteSchema);
    expect(ack.AchievementList.map((a) => a.AchievementId)).toContain(100);
    expect(dorm.completedAchievements.has(100)).toBe(true);

    expect(
      (
        await client.send(
          NetMsgId.dorm_achievement_reward_receive_req,
          DormAchievementRewardReceiveReqSchema,
          { AchievementIds: [100] }
        )
      ).msgId
    ).toBe(NetMsgId.dorm_achievement_reward_receive_failed_ack);

    const tooHigh = [...gameData.dormAchievementDataTable].find(
      (a) => (a.CompleteParams[0] ?? 0) > dorm.getCollectionValue()
    );
    if (tooHigh) {
      expect(dorm.receiveAchievements([tooHigh.getId()])).toBeNull();
    }
  });

  test('dorm role interactions respect invitation membership, daily cap, and affinity gain', async () => {
    const client = await PacketTestHarness.createClient();
    const dorm = client.player.dormManager;
    const ch103 = client.player.characters.getCharacterById(103)!;
    const ch112 = client.player.characters.getCharacterById(112)!;

    expect(dorm.updateInvitationRoles(ROOM_ID, [103, 112])).toBe(true);
    const before112 = ch112.affinityLevel + ch112.affinityExp;

    const resp = await client.send(NetMsgId.dorm_role_interaction_req, DormRoleInteractionReqSchema, {
      RoleInteractions: [
        create(RoleInteractionSchema, { DormRoomId: ROOM_ID, RoleId: 103 }),
        create(RoleInteractionSchema, { DormRoomId: ROOM_ID, RoleId: 103 }),
        create(RoleInteractionSchema, { DormRoomId: ROOM_ID, RoleId: 9999 }),
      ],
    });
    expect(resp.msgId).toBe(NetMsgId.dorm_role_interaction_succeed_ack);
    const ack = resp.parse(DormRoleInteractionRespSchema);
    expect(ack.InfoList.length).toBe(1);
    expect(dorm.dailyInteractionRoleIds.has(103)).toBe(true);
    expect(dorm.interactionTotal).toBe(1);
    // 300 affinity from level 0: 100 (->1) + 200 (->2) leaves level 2 with 0 exp.
    expect(ch103.affinityLevel).toBe(2);
    expect(ch103.affinityExp).toBe(0);
    expect(ch112.affinityLevel + ch112.affinityExp).toBe(before112);

    expect(
      (
        await client.send(NetMsgId.dorm_role_interaction_req, DormRoleInteractionReqSchema, {
          RoleInteractions: [create(RoleInteractionSchema, { DormRoomId: ROOM_ID, RoleId: 103 })],
        })
      ).msgId
    ).toBe(NetMsgId.dorm_role_interaction_failed_ack);

    // Fill the daily interaction cap, then 112 can no longer interact.
    for (const id of [1, 2, 3, 4]) dorm.addInteractionRole(id);
    expect(
      (
        await client.send(NetMsgId.dorm_role_interaction_req, DormRoleInteractionReqSchema, {
          RoleInteractions: [create(RoleInteractionSchema, { DormRoomId: ROOM_ID, RoleId: 112 })],
        })
      ).msgId
    ).toBe(NetMsgId.dorm_role_interaction_failed_ack);
  });

  test('dorm affinity gift limits one gift per character per day and persists', async () => {
    const client = await PacketTestHarness.createClient();
    const dorm = client.player.dormManager;
    client.player.inventory.addItem(33011, 20);

    const first = await client.send(NetMsgId.dorm_affinity_gift_send_req, DormAffinityGiftSendReqSchema, {
      CharId: 103,
      DormRoomId: ROOM_ID,
      Items: [create(ItemTplSchema, { Tid: 33011, Qty: 1 })],
    });
    expect(first.msgId).toBe(NetMsgId.dorm_affinity_gift_send_succeed_ack);
    const ack = first.parse(DormAffinityGiftSendRespSchema);
    expect(ack.SendGiftCnt).toBe(1);
    expect(dorm.getDailyGiftCount(103)).toBe(1);

    expect(
      (
        await client.send(NetMsgId.dorm_affinity_gift_send_req, DormAffinityGiftSendReqSchema, {
          CharId: 103,
          DormRoomId: ROOM_ID,
          Items: [create(ItemTplSchema, { Tid: 33011, Qty: 1 })],
        })
      ).msgId
    ).toBe(NetMsgId.dorm_affinity_gift_send_failed_ack);

    // At most 5 gifts per request.
    expect(
      (
        await client.send(NetMsgId.dorm_affinity_gift_send_req, DormAffinityGiftSendReqSchema, {
          CharId: 112,
          DormRoomId: ROOM_ID,
          Items: [create(ItemTplSchema, { Tid: 33011, Qty: 6 })],
        })
      ).msgId
    ).toBe(NetMsgId.dorm_affinity_gift_send_failed_ack);

    const relogged = await client.relog();
    expect(relogged.dormManager.getDailyGiftCount(103)).toBe(1);
    expect(relogged.dormManager.getDailyGiftTotal()).toBe(1);
  });

  test('dorm settings enforce rename cooldown, presets, scenes, BGM, blocks, and invitation limits', async () => {
    const client = await PacketTestHarness.createClient();
    const dorm = client.player.dormManager;
    const { gameData } = client.runtime;
    const inv = client.player.inventory;

    expect(dorm.renameRoom(0, 'Cozy')).toBe(true);
    expect(dorm.renameRoom(0, 'Again')).toBe(false);
    expect(dorm.renameRoom(0, 'x'.repeat(21))).toBe(false);
    expect(dorm.renameRoom(ROOM_ID, 'Study')).toBe(true);
    expect(dorm.renameRoom(ROOM_ID, 'Library')).toBe(false);
    expect(dorm.renameRoom(999999, 'Nope')).toBe(false);

    expect(dorm.saveFurnitureLayout(ROOM_ID, [], 1)).not.toBeNull();
    expect(dorm.renamePreset(1, 'Build A')).toBe(true);
    expect(dorm.renamePreset(1, 'x'.repeat(21))).toBe(false);
    expect(dorm.renamePreset(2, 'Missing')).toBe(false);
    expect(dorm.deletePreset(1)).toBe(true);
    expect(dorm.deletePreset(1)).toBe(false);

    expect(dorm.setRoomBgm(ROOM_ID, 5)).toBe(true);
    expect(dorm.setRoomBgm(ROOM_ID, -1)).toBe(false);
    expect(dorm.setRoomBgm(999999, 5)).toBe(false);

    const roomData = gameData.dormRoomDataTable.get(ROOM_ID)!;
    expect(dorm.setRoomScene(ROOM_ID, roomData.SceneRes)).toBe(true);
    expect(dorm.setRoomScene(ROOM_ID, 999999)).toBe(false);
    const otherScene = [...gameData.dormRoomSceneDataTable].find((s) => s.getId() !== roomData.SceneRes);
    if (otherScene) {
      expect(dorm.setRoomScene(ROOM_ID, otherScene.getId())).toBe(false);
      inv.items.set(otherScene.getId(), 1);
      expect(dorm.setRoomScene(ROOM_ID, otherScene.getId())).toBe(true);
    }

    inv.addItem(STELLANITE_DUST_ITEM_ID, 10);
    const beforeCoins = inv.getResourceCount(DORM_FURNITURE_COIN_ID);
    expect(dorm.convertBlocks(10)).not.toBeNull();
    expect(inv.getResourceCount(DORM_FURNITURE_COIN_ID)).toBe(beforeCoins + 10 * DORM_BLOCKS_CONVERT_PROP);
    expect(dorm.convertBlocks(0)).toBeNull();
    expect(dorm.convertBlocks(Math.trunc(UNLIMITED_STOCK / DORM_BLOCKS_CONVERT_PROP) + 1)).toBeNull();

    // Invitation roles: non-owned character, unknown role, and room capacity.
    expect(dorm.updateInvitationRoles(ROOM_ID, [110])).toBe(false);
    expect(dorm.unlockRoom(701002)).toBe(true);
    expect(dorm.updateInvitationRoles(701002, [999999])).toBe(false);
    expect(dorm.updateInvitationRoles(701002, [103, 112, 113, 9100, 9101])).toBe(false);
    expect(dorm.updateInvitationRoles(701002, [103, 112])).toBe(true);
  });

  test('offline friend dorm loads with quests disabled until the friend is initialized', async () => {
    const rt = await PacketTestHarness.createRuntime();
    const friend = await PacketTestHarness.createClient(rt);
    const uid = friend.player.uid;
    const storedDorm = await rt.gameStore.findOne('dorm', { _id: uid });
    friend.session.clearPlayer();
    rt.playerModule.removeFromCache(friend.player);

    const offline = await rt.playerModule.getPlayer(uid);
    expect(offline).not.toBeNull();
    expect(offline!.questsLoaded).toBe(false);
    offline!.dormManager.loadFromDocument(storedDorm);
    expect(offline!.questManager.getQuest(QuestType.Dorm, 500010)).toBeUndefined();
    expect(offline!.questManager.getQuest(QuestType.Dorm, 500015)).toBeUndefined();
  });
});
