import { describe, expect, test } from 'bun:test';
import { NetMsgId } from '@nebula/proto';
import { DormFriendLikeReqSchema } from '@nebula/proto/gen/DormFriendLike_pb';
import { DormFriendListRespSchema } from '@nebula/proto/gen/DormFriendList_pb';
import { DormFriendVisitReqSchema, DormFriendVisitRespSchema } from '@nebula/proto/gen/DormFriendVisit_pb';
import { DormFurnitureSaveReqSchema } from '@nebula/proto/gen/DormFurnitureSave_pb';
import { DormInfoListRespSchema } from '@nebula/proto/gen/DormInfo_pb';
import { DormSetDefaultRoomReqSchema } from '@nebula/proto/gen/DormSetDefaultRoom_pb';
import { PlayerInfoSchema } from '@nebula/proto/gen/PlayerData_pb';
import {
  DormFurnitureBuildDecInfoSchema,
  DormRoleSkinSchema,
  FurnitureInfoSchema,
} from '@nebula/proto/gen/PublicDorm_pb';
import { ItemTplSchema, NewbieInfoSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { DORM_FURNITURE_COIN_ID } from '@nebula/shared';
import { PacketTestHarness, create } from './harness';

const FURNITURE_ID = 720001; // BuildPrice=50, DisPrice=46

describe('DormParityTest', () => {
  test('dormGetFurnitureNum returns owned count', async () => {
    const client = await PacketTestHarness.createClient();
    const dorm = client.player.dormManager;
    dorm.addFurniture(FURNITURE_ID, 3);
    dorm.save();
    await client.player.afterResponse();

    const ownedResp = await client.send(
      NetMsgId.dorm_get_furniture_num_req,
      UI32Schema,
      create(UI32Schema, { Value: FURNITURE_ID })
    );
    expect(ownedResp.msgId).toBe(NetMsgId.dorm_get_furniture_num_succeed_ack);
    const ownedItem = ownedResp.parse(ItemTplSchema);
    expect(ownedItem.Tid).toBe(FURNITURE_ID);
    expect(ownedItem.Qty).toBe(3);

    const unownedResp = await client.send(
      NetMsgId.dorm_get_furniture_num_req,
      UI32Schema,
      create(UI32Schema, { Value: 720002 })
    );
    expect(unownedResp.msgId).toBe(NetMsgId.dorm_get_furniture_num_succeed_ack);
    const unownedItem = unownedResp.parse(ItemTplSchema);
    expect(unownedItem.Tid).toBe(720002);
    expect(unownedItem.Qty).toBe(0);
  });

  test('dormFurnitureBuildAndDecompose updates coins, furniture, and persists', async () => {
    const client = await PacketTestHarness.createClient();
    const inv = client.player.inventory;
    const initialCoins = inv.resources.get(DORM_FURNITURE_COIN_ID);
    inv.addItem(DORM_FURNITURE_COIN_ID, 100 - initialCoins);

    const buildReq = create(DormFurnitureBuildDecInfoSchema, {
      OperationType: 0,
      ItemInfo: [create(ItemTplSchema, { Tid: FURNITURE_ID, Qty: 2 })],
    });
    const buildResp = await client.send(
      NetMsgId.dorm_furniture_build_dec_req,
      DormFurnitureBuildDecInfoSchema,
      buildReq
    );
    expect(buildResp.msgId).toBe(NetMsgId.dorm_furniture_build_dec_succeed_ack);
    expect(client.player.inventory.resources.get(DORM_FURNITURE_COIN_ID)).toBe(0);
    expect(client.player.dormManager.getFurnitureCount(FURNITURE_ID)).toBe(2);

    const poorResp = await client.send(
      NetMsgId.dorm_furniture_build_dec_req,
      DormFurnitureBuildDecInfoSchema,
      buildReq
    );
    expect(poorResp.msgId).toBe(NetMsgId.dorm_furniture_build_dec_failed_ack);

    const decReq = create(DormFurnitureBuildDecInfoSchema, {
      OperationType: 1,
      ItemInfo: [create(ItemTplSchema, { Tid: FURNITURE_ID, Qty: 1 })],
    });
    const decResp = await client.send(
      NetMsgId.dorm_furniture_build_dec_req,
      DormFurnitureBuildDecInfoSchema,
      decReq
    );
    expect(decResp.msgId).toBe(NetMsgId.dorm_furniture_build_dec_succeed_ack);
    expect(client.player.inventory.resources.get(DORM_FURNITURE_COIN_ID)).toBe(46);
    expect(client.player.dormManager.getFurnitureCount(FURNITURE_ID)).toBe(1);

    const tooManyDecReq = create(DormFurnitureBuildDecInfoSchema, {
      OperationType: 1,
      ItemInfo: [create(ItemTplSchema, { Tid: FURNITURE_ID, Qty: 5 })],
    });
    const tooManyResp = await client.send(
      NetMsgId.dorm_furniture_build_dec_req,
      DormFurnitureBuildDecInfoSchema,
      tooManyDecReq
    );
    expect(tooManyResp.msgId).toBe(NetMsgId.dorm_furniture_build_dec_failed_ack);

    const relogged = await client.relog();
    expect(relogged.dormManager.getFurnitureCount(FURNITURE_ID)).toBe(1);
    expect(relogged.inventory.resources.get(DORM_FURNITURE_COIN_ID)).toBe(46);
  });

  test('dormRoleSkinWear persists and mirrors boss skin', async () => {
    const client = await PacketTestHarness.createClient();

    const wearResp = await client.send(
      NetMsgId.dorm_role_skin_wear_req,
      DormRoleSkinSchema,
      create(DormRoleSkinSchema, { RoleId: 9100, SkinId: 910002 })
    );
    expect(wearResp.msgId).toBe(NetMsgId.dorm_role_skin_wear_succeed_ack);

    const mismatchResp = await client.send(
      NetMsgId.dorm_role_skin_wear_req,
      DormRoleSkinSchema,
      create(DormRoleSkinSchema, { RoleId: 9100, SkinId: 10301 })
    );
    expect(mismatchResp.msgId).toBe(NetMsgId.dorm_role_skin_wear_failed_ack);

    await client.relog();

    const infoResp = await client.sendEmpty(NetMsgId.dorm_info_list_req);
    expect(infoResp.msgId).toBe(NetMsgId.dorm_info_list_succeed_ack);
    const info = infoResp.parse(DormInfoListRespSchema);
    const hasFemale = info.DormInfo?.RoleSkinList.some((s) => s.RoleId === 9100 && s.SkinId === 910002);
    const hasMale = info.DormInfo?.RoleSkinList.some((s) => s.RoleId === 9101 && s.SkinId === 910102);
    expect(hasFemale).toBe(true);
    expect(hasMale).toBe(true);
  });

  test('dormSetDefaultRoom persists across relog', async () => {
    const client = await PacketTestHarness.createClient();
    const [roomId] = [...client.player.dormManager.getUnlockedRoomIds()];
    expect(roomId).toBeDefined();

    const setResp = await client.send(
      NetMsgId.dorm_set_default_room_req,
      DormSetDefaultRoomReqSchema,
      create(DormSetDefaultRoomReqSchema, { RoomId: roomId! })
    );
    expect(setResp.msgId).toBe(NetMsgId.dorm_set_default_room_succeed_ack);

    const invalidResp = await client.send(
      NetMsgId.dorm_set_default_room_req,
      DormSetDefaultRoomReqSchema,
      create(DormSetDefaultRoomReqSchema, { RoomId: 999999 })
    );
    expect(invalidResp.msgId).toBe(NetMsgId.dorm_set_default_room_failed_ack);

    await client.relog();

    const infoResp = await client.sendEmpty(NetMsgId.dorm_info_list_req);
    expect(infoResp.msgId).toBe(NetMsgId.dorm_info_list_succeed_ack);
    const info = infoResp.parse(DormInfoListRespSchema);
    expect(info.DormInfo?.DefaultRoomId).toBe(roomId);
  });

  test('dormLearn persists in DormHot across relog', async () => {
    const client = await PacketTestHarness.createClient();

    const learnResp = await client.send(
      NetMsgId.dorm_learn_req,
      NewbieInfoSchema,
      create(NewbieInfoSchema, { GroupId: 521, StepId: -1 })
    );
    expect(learnResp.msgId).toBe(NetMsgId.dorm_learn_succeed_ack);

    await client.relog();

    const dataResp = await client.sendEmpty(NetMsgId.player_data_req);
    expect(dataResp.msgId).toBe(NetMsgId.player_data_succeed_ack);
    const playerInfo = dataResp.parse(PlayerInfoSchema);
    const match = playerInfo.Dorm?.Newbies.find((n) => n.GroupId === 521);
    expect(match?.StepId).toBe(-1);
  });

  test('enforces furniture placement cap, build cap, and preset bounds', async () => {
    const client = await PacketTestHarness.createClient();
    const [roomId] = [...client.player.dormManager.getUnlockedRoomIds()];
    expect(roomId).toBeDefined();

    // Build cap > 99 rejected
    client.player.inventory.addItem(DORM_FURNITURE_COIN_ID, 100000);
    const overCapResp = await client.send(
      NetMsgId.dorm_furniture_build_dec_req,
      DormFurnitureBuildDecInfoSchema,
      create(DormFurnitureBuildDecInfoSchema, {
        OperationType: 0,
        ItemInfo: [create(ItemTplSchema, { Tid: FURNITURE_ID, Qty: 100 })],
      })
    );
    expect(overCapResp.msgId).toBe(NetMsgId.dorm_furniture_build_dec_failed_ack);

    // Placement list > 1000 rejected
    const tooMany = Array.from({ length: 1001 }, () =>
      create(FurnitureInfoSchema, { FurnitureId: FURNITURE_ID, X: 0, Y: 0, Z: 0, Rotation: 0 })
    );
    const saveCapResp = await client.send(
      NetMsgId.dorm_furniture_save_req,
      DormFurnitureSaveReqSchema,
      create(DormFurnitureSaveReqSchema, {
        DormRoomId: roomId!,
        BuildId: 0,
        FurniturePosInfoList: tooMany,
      })
    );
    expect(saveCapResp.msgId).toBe(NetMsgId.dorm_furniture_save_failed_ack);

    // Preset buildId > DORM_DEFAULT_PRESET_NUM (10) rejected
    const badPresetResp = await client.send(
      NetMsgId.dorm_furniture_save_req,
      DormFurnitureSaveReqSchema,
      create(DormFurnitureSaveReqSchema, {
        DormRoomId: roomId!,
        BuildId: 11,
        FurniturePosInfoList: [
          create(FurnitureInfoSchema, { FurnitureId: FURNITURE_ID, X: 1, Y: 2, Z: 3, Rotation: 0 }),
        ],
      })
    );
    expect(badPresetResp.msgId).toBe(NetMsgId.dorm_furniture_save_failed_ack);
  });

  test('visiting, liking, and listing an offline friend keeps their saved dorm', async () => {
    const rt = await PacketTestHarness.createRuntime();
    const visitor = await PacketTestHarness.createClient(rt);
    const friend = await PacketTestHarness.createClient(rt);
    const uid = friend.player.uid;
    await visitor.player.friendList.sendFriendRequest(uid);
    await friend.player.friendList.handleFriendRequest(visitor.player.uid, true);
    friend.player.dormManager.addFurniture(FURNITURE_ID, 2);
    friend.player.dormManager.dormName = 'Cozy';
    await friend.player.afterResponse();
    friend.session.clearPlayer();
    rt.playerModule.removeFromCache(friend.player);

    await visitor.send(
      NetMsgId.dorm_friend_visit_req,
      DormFriendVisitReqSchema,
      create(DormFriendVisitReqSchema, { FriendId: BigInt(uid) })
    );
    await visitor.send(
      NetMsgId.dorm_friend_like_req,
      DormFriendLikeReqSchema,
      create(DormFriendLikeReqSchema, { FriendId: BigInt(uid) })
    );

    const saved = await rt.gameStore.findOne('dorm', { _id: uid });
    expect(saved?.furnitureCollection).toEqual({ [FURNITURE_ID]: 2 });
    expect(saved?.dormName).toBe('Cozy');
    expect(saved?.visitTotalNum).toBe(1);
    expect(saved?.likeNum).toBe(1);

    const list = (await visitor.sendEmpty(NetMsgId.dorm_friend_list_req)).parse(DormFriendListRespSchema);
    expect(list.Friends.map((f) => [f.uid, f.LikeNum, f.DormName])).toEqual([[BigInt(uid), 1, 'Cozy']]);
  });

  test('friend visit is rejected for non-friends and stays read-only on friend rooms', async () => {
    const rt = await PacketTestHarness.createRuntime();
    const visitor = await PacketTestHarness.createClient(rt);
    const friend = await PacketTestHarness.createClient(rt);

    // Non-friend rejected
    const nonFriendResp = await visitor.send(
      NetMsgId.dorm_friend_visit_req,
      DormFriendVisitReqSchema,
      create(DormFriendVisitReqSchema, { FriendId: BigInt(friend.player.uid) })
    );
    expect(nonFriendResp.msgId).toBe(NetMsgId.dorm_friend_visit_failed_ack);

    // Establish friendship
    await visitor.player.friendList.sendFriendRequest(friend.player.uid);
    await friend.player.friendList.handleFriendRequest(visitor.player.uid, true);
    friend.player.dormManager.addFurniture(FURNITURE_ID, 2);
    friend.player.dormManager.save();
    await friend.player.afterResponse();
    const friendRoomCountBefore = friend.player.dormManager.rooms.size;
    const friendFurnitureBefore = friend.player.dormManager.getFurnitureCount(FURNITURE_ID);

    const visitResp = await visitor.send(
      NetMsgId.dorm_friend_visit_req,
      DormFriendVisitReqSchema,
      create(DormFriendVisitReqSchema, { FriendId: BigInt(friend.player.uid) })
    );
    expect(visitResp.msgId).toBe(NetMsgId.dorm_friend_visit_succeed_ack);
    const visit = visitResp.parse(DormFriendVisitRespSchema);
    expect(visit.DormList.length).toBeGreaterThan(0);

    // Visiting must not mutate friend's room map or furniture inventory
    expect(friend.player.dormManager.rooms.size).toBe(friendRoomCountBefore);
    expect(friend.player.dormManager.getFurnitureCount(FURNITURE_ID)).toBe(friendFurnitureBefore);
    // Visiting must not leak friend's furniture into visitor
    expect(visitor.player.dormManager.getFurnitureCount(FURNITURE_ID)).toBe(0);
    // Visit stat recorded once per day
    expect(friend.player.dormManager.visitTotalNum).toBe(1);
    expect(friend.player.dormManager.dayVisitNum).toBe(1);
    // Visit must be flushed to friend's persisted dorm document even without friend's afterResponse()
    const savedFriendDorm = await rt.gameStore.findOne('dorm', { _id: friend.player.uid });
    expect(savedFriendDorm?.visitTotalNum).toBe(1);
  });
});
