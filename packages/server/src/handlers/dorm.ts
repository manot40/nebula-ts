import { create, fromBinary } from '@bufbuild/protobuf';
import { DormFurniture } from '@nebula/game';
import { NetMsgId } from '@nebula/proto';
import { DormAchievementRewardReceiveReqSchema } from '@nebula/proto/gen/DormAchievementRewardReceive_pb';
import {
  DormAffinityGiftSendReqSchema,
  DormAffinityGiftSendRespSchema,
} from '@nebula/proto/gen/DormAffinityGiftSend_pb';
import { DormFriendLikeReqSchema } from '@nebula/proto/gen/DormFriendLike_pb';
import { DormFriendListRespSchema } from '@nebula/proto/gen/DormFriendList_pb';
import { DormFriendVisitReqSchema, DormFriendVisitRespSchema } from '@nebula/proto/gen/DormFriendVisit_pb';
import { DormBagListRespSchema } from '@nebula/proto/gen/DormFurnitureList_pb';
import { DormFurniturePresetListRespSchema } from '@nebula/proto/gen/DormFurniturePreset_pb';
import { DormFurnitureSaveReqSchema } from '@nebula/proto/gen/DormFurnitureSave_pb';
import { DormChangeDataRespSchema } from '@nebula/proto/gen/DormGetChangeData_pb';
import { DormInfoListRespSchema } from '@nebula/proto/gen/DormInfo_pb';
import { DormInvitationRoleReqSchema } from '@nebula/proto/gen/DormInvitationRole_pb';
import { DormLayoutRewardReceiveReqSchema } from '@nebula/proto/gen/DormLayoutRewardReceive_pb';
import { DormRewardReceiveReqSchema } from '@nebula/proto/gen/DormRewardReceive_pb';
import {
  DormRoleInteractionReqSchema,
  DormRoleInteractionRespSchema,
} from '@nebula/proto/gen/DormRoleInteraction_pb';
import { DormRoomBGMReqSchema } from '@nebula/proto/gen/DormRoomBgm_pb';
import { DormSetDefaultRoomReqSchema } from '@nebula/proto/gen/DormSetDefaultRoom_pb';
import {
  AchievementCompleteSchema,
  AffinityDataSchema,
  DormBagInfoSchema,
  DormChangeDataInfoSchema,
  DormFriendDetailSchema,
  DormFriendInfoSchema,
  DormFurnitureBuildDecInfoSchema,
  DormRoleSkinSchema,
} from '@nebula/proto/gen/PublicDorm_pb';
import {
  ChangeInfoSchema,
  I64Schema,
  ItemTplSchema,
  NewbieInfoSchema,
  NilSchema,
  StringVSchema,
  UI32Schema,
  UI32VSchema,
} from '@nebula/proto/gen/Public_pb';
import { QuestDormRewardReceiveSucceedAckSchema } from '@nebula/proto/gen/QuestDormRewardRecevie_pb';
import { DORM_DEFAULT_PRESET_NUM, DORM_LIKE_LIMIT, ItemParamMap, UNLIMITED_STOCK } from '@nebula/shared';
import { onPlayer, type PacketRoute } from '../packet/route';

const INT32_MAX = UNLIMITED_STOCK;

function itemParamMapFromTemplates(items: readonly { Tid: number; Qty: number }[]): ItemParamMap {
  const map = new ItemParamMap();
  for (const item of items) {
    if (item.Tid > 0 && item.Qty > 0) map.add(item.Tid, item.Qty);
  }
  return map;
}

/** Registers all 26 dorm packet handlers (25 dorm_* + quest_dorm_reward_receive_req). */
export const dormRoutes: readonly PacketRoute[] = [
  onPlayer(
    NetMsgId.dorm_achievement_reward_receive_req,
    DormAchievementRewardReceiveReqSchema,
    ({ session, player, req }) => {
      const rsp = player.dormManager.receiveAchievements(req.AchievementIds);
      if (!rsp) return session.encodeMsg(NetMsgId.dorm_achievement_reward_receive_failed_ack);
      return session.encodeMessage(
        NetMsgId.dorm_achievement_reward_receive_succeed_ack,
        AchievementCompleteSchema,
        rsp
      );
    }
  ),

  onPlayer(
    NetMsgId.dorm_affinity_gift_send_req,
    DormAffinityGiftSendReqSchema,
    ({ session, player, req }) => {
      const manager = player.dormManager;
      const character = player.characters.getCharacterById(req.CharId);
      if (!character) return session.encodeMsg(NetMsgId.dorm_affinity_gift_send_failed_ack);

      const items = itemParamMapFromTemplates(req.Items);
      const change = manager.sendAffinityGift(character, req.DormRoomId, items);
      if (!change) return session.encodeMsg(NetMsgId.dorm_affinity_gift_send_failed_ack);

      return session.encodeMessage(
        NetMsgId.dorm_affinity_gift_send_succeed_ack,
        DormAffinityGiftSendRespSchema,
        create(DormAffinityGiftSendRespSchema, {
          Info: character.getAffinityProto(),
          Change: change.toProto(),
          SendGiftCnt: manager.getDailyGiftCount(character.charId),
        })
      );
    }
  ),

  onPlayer(NetMsgId.dorm_blocks_convert_req, UI32Schema, ({ session, player, req }) => {
    const change = player.dormManager.convertBlocks(req.Value);
    if (!change) return session.encodeMsg(NetMsgId.dorm_blocks_convert_failed_ack);
    return session.encodeMessage(
      NetMsgId.dorm_blocks_convert_succeed_ack,
      ChangeInfoSchema,
      change.toProto()
    );
  }),

  onPlayer(NetMsgId.dorm_friend_like_req, DormFriendLikeReqSchema, async ({ session, player, req }) => {
    const manager = player.dormManager;
    const friendId = req.FriendId;
    if (friendId <= 0n || friendId > BigInt(INT32_MAX)) {
      return session.encodeMsg(NetMsgId.dorm_friend_like_failed_ack);
    }

    const uid = Number(friendId);
    if (!player.friendList.friends.has(uid)) {
      return session.encodeMsg(NetMsgId.dorm_friend_like_failed_ack);
    }
    if (manager.hasLikedFriend(uid) || manager.likedFriendUids.size >= DORM_LIKE_LIMIT) {
      return session.encodeMsg(NetMsgId.dorm_friend_like_failed_ack);
    }

    manager.addLikedFriend(uid);
    const friendDorm = await manager.getFriendDorm(uid);
    if (friendDorm) {
      friendDorm.addLike();
      await friendDorm.saveNow();
    }
    return session.encodeMsg(NetMsgId.dorm_friend_like_succeed_ack);
  }),

  onPlayer(NetMsgId.dorm_friend_list_req, async ({ session, player }) => {
    const manager = player.dormManager;
    const friends = await Promise.all(
      [...player.friendList.friends.values()].map(async ({ friendUid: uid }) => {
        const dorm = await manager.getFriendDorm(uid);
        return create(DormFriendDetailSchema, {
          uid: BigInt(uid),
          LikeNum: dorm ? dorm.likeNum : 0,
          CollectionValue: dorm ? dorm.getCollectionValue() : 0,
          IsLike: manager.hasLikedFriend(uid),
          ...(dorm ? { DormName: dorm.dormName } : {}),
        });
      })
    );

    return session.encodeMessage(
      NetMsgId.dorm_friend_list_succeed_ack,
      DormFriendListRespSchema,
      create(DormFriendListRespSchema, { Friends: friends })
    );
  }),

  onPlayer(NetMsgId.dorm_friend_visit_req, DormFriendVisitReqSchema, async ({ session, player, req }) => {
    const friendId = req.FriendId;
    if (friendId <= 0n || friendId > BigInt(INT32_MAX)) {
      return session.encodeMsg(NetMsgId.dorm_friend_visit_failed_ack);
    }

    const uid = Number(friendId);
    if (!player.friendList.friends.has(uid)) {
      return session.encodeMsg(NetMsgId.dorm_friend_visit_failed_ack);
    }

    const dorm = await player.dormManager.getFriendDorm(uid);
    if (!dorm) return session.encodeMsg(NetMsgId.dorm_friend_visit_failed_ack);

    const sortedRoomIds = [...dorm.getUnlockedRoomIds()].sort((a, b) => a - b);
    const dormList = [];
    for (const roomId of sortedRoomIds) {
      const room = dorm.getRoomSnapshot(roomId);
      if (room) dormList.push(room.toProto());
    }

    const roleSkinList = [...dorm.roleSkins.entries()].map(([RoleId, SkinId]) =>
      create(DormRoleSkinSchema, { RoleId, SkinId })
    );

    dorm.recordVisit(player.uid);
    await dorm.saveNow();

    return session.encodeMessage(
      NetMsgId.dorm_friend_visit_succeed_ack,
      DormFriendVisitRespSchema,
      create(DormFriendVisitRespSchema, {
        DormList: dormList,
        DormInfo: create(DormFriendInfoSchema, { DormName: dorm.dormName }),
        ...(dorm.defaultRoomId > 0 ? { DefaultRoomId: dorm.defaultRoomId } : {}),
        RoleSkinList: roleSkinList,
      })
    );
  }),

  onPlayer(
    NetMsgId.dorm_furniture_build_dec_req,
    DormFurnitureBuildDecInfoSchema,
    ({ session, player, req }) => {
      const change = player.dormManager.buildOrDecomposeFurniture(req);
      if (!change) return session.encodeMsg(NetMsgId.dorm_furniture_build_dec_failed_ack);
      return session.encodeMessage(
        NetMsgId.dorm_furniture_build_dec_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    }
  ),

  onPlayer(NetMsgId.dorm_bag_list_req, ({ session, player }) => {
    const dorm = player.dormManager;
    const list = [];
    for (const [tid, qty] of dorm.furnitureCollection.entries()) {
      if (qty <= 0) continue;
      list.push(create(DormBagInfoSchema, { ItemTplInfo: create(ItemTplSchema, { Tid: tid, Qty: qty }) }));
    }
    return session.encodeMessage(
      NetMsgId.dorm_bag_list_succeed_ack,
      DormBagListRespSchema,
      create(DormBagListRespSchema, { DormBagList: list })
    );
  }),

  onPlayer(NetMsgId.dorm_furniture_preset_delete_req, ({ session, player, body }) => {
    let buildId = 0;
    if (body.length > 0) {
      try {
        buildId = fromBinary(UI32Schema, body).Value;
      } catch {
        buildId = 0;
      }
    }
    if (buildId > 0) {
      player.dormManager.deletePreset(buildId);
    }
    return session.encodeMsg(NetMsgId.dorm_furniture_preset_delete_succeed_ack);
  }),

  onPlayer(NetMsgId.dorm_furniture_preset_list_req, ({ session, player }) => {
    const dorm = player.dormManager;
    const presets = [...dorm.presets.values()].sort((a, b) => a.buildId - b.buildId);
    return session.encodeMessage(
      NetMsgId.dorm_furniture_preset_list_succeed_ack,
      DormFurniturePresetListRespSchema,
      create(DormFurniturePresetListRespSchema, {
        Num: DORM_DEFAULT_PRESET_NUM,
        PresetList: presets.map((p) => p.toProto()),
      })
    );
  }),

  onPlayer(NetMsgId.dorm_furniture_save_req, DormFurnitureSaveReqSchema, ({ session, player, req }) => {
    const list = req.FurniturePosInfoList.map((info) => DormFurniture.fromProto(info));
    const createTime = player.dormManager.saveFurnitureLayout(req.DormRoomId, list, req.BuildId);
    if (createTime === null) return session.encodeMsg(NetMsgId.dorm_furniture_save_failed_ack);
    return session.encodeMessage(
      NetMsgId.dorm_furniture_save_succeed_ack,
      I64Schema,
      create(I64Schema, { Value: BigInt(createTime) })
    );
  }),

  onPlayer(NetMsgId.dorm_get_change_data_req, ({ session, player }) => {
    const dorm = player.dormManager;
    return session.encodeMessage(
      NetMsgId.dorm_get_change_data_succeed_ack,
      DormChangeDataRespSchema,
      create(DormChangeDataRespSchema, {
        DormChangeData: create(DormChangeDataInfoSchema, {
          DormName: dorm.dormName,
          LikeNum: dorm.likeNum,
          DayVisitNum: dorm.dayVisitNum,
          VisitTotalNum: dorm.visitTotalNum,
        }),
      })
    );
  }),

  onPlayer(NetMsgId.dorm_get_furniture_num_req, UI32Schema, ({ session, player, req }) => {
    const qty = player.dormManager.getFurnitureCount(req.Value);
    return session.encodeMessage(
      NetMsgId.dorm_get_furniture_num_succeed_ack,
      ItemTplSchema,
      create(ItemTplSchema, { Tid: req.Value, Qty: qty })
    );
  }),

  onPlayer(NetMsgId.dorm_info_list_req, ({ session, player }) => {
    const rsp = player.dormManager.toProto();
    return session.encodeMessage(NetMsgId.dorm_info_list_succeed_ack, DormInfoListRespSchema, rsp);
  }),

  onPlayer(NetMsgId.dorm_info_update_name_req, StringVSchema, ({ session, player, req }) => {
    if (!player.dormManager.renameRoom(req.Version, req.Value)) {
      return session.encodeMsg(NetMsgId.dorm_info_update_name_failed_ack);
    }
    return session.encodeMsg(NetMsgId.dorm_info_update_name_succeed_ack);
  }),

  onPlayer(NetMsgId.dorm_invitation_role_req, DormInvitationRoleReqSchema, ({ session, player, req }) => {
    const roleIds = req.InvitationRoleList.map((info) => info.RoleId);
    if (!player.dormManager.updateInvitationRoles(req.DormRoomId, roleIds)) {
      return session.encodeMsg(NetMsgId.dorm_invitation_role_failed_ack);
    }
    return session.encodeMessage(NetMsgId.dorm_invitation_role_succeed_ack, NilSchema, create(NilSchema));
  }),

  onPlayer(
    NetMsgId.dorm_layout_reward_receive_req,
    DormLayoutRewardReceiveReqSchema,
    ({ session, player, req }) => {
      const change = player.dormManager.receiveLayoutRewards(req.LayoutIds);
      if (!change) return session.encodeMsg(NetMsgId.dorm_layout_reward_receive_failed_ack);
      return session.encodeMessage(
        NetMsgId.dorm_layout_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    }
  ),

  onPlayer(NetMsgId.dorm_learn_req, NewbieInfoSchema, ({ session, player, req }) => {
    player.dormManager.setNewbieInfo(req.GroupId, req.StepId);
    return session.encodeMsg(NetMsgId.dorm_learn_succeed_ack);
  }),

  onPlayer(NetMsgId.dorm_reward_receive_req, DormRewardReceiveReqSchema, ({ session, player, req }) => {
    const change = player.dormManager.receiveRewards(req.rewardIds);
    if (!change) return session.encodeMsg(NetMsgId.dorm_reward_receive_failed_ack);
    return session.encodeMessage(
      NetMsgId.dorm_reward_receive_succeed_ack,
      ChangeInfoSchema,
      change.toProto()
    );
  }),

  onPlayer(NetMsgId.dorm_role_interaction_req, DormRoleInteractionReqSchema, ({ session, player, req }) => {
    const result = player.dormManager.interactRoles(req.RoleInteractions);
    if (!result) return session.encodeMsg(NetMsgId.dorm_role_interaction_failed_ack);

    const infoList = result.interactions.map((interaction) =>
      create(AffinityDataSchema, {
        AffinityInfo: interaction.character.getAffinityProto(),
        ItemInfo: create(ItemTplSchema, {
          Tid: Math.max(interaction.itemId, 0),
          Qty: interaction.itemId > 0 ? 1 : 0,
        }),
      })
    );

    return session.encodeMessage(
      NetMsgId.dorm_role_interaction_succeed_ack,
      DormRoleInteractionRespSchema,
      create(DormRoleInteractionRespSchema, {
        Change: result.change.toProto(),
        InfoList: infoList,
      })
    );
  }),

  onPlayer(NetMsgId.dorm_role_skin_wear_req, DormRoleSkinSchema, ({ session, player, req }) => {
    if (!player.dormManager.setRoleSkin(req.RoleId, req.SkinId)) {
      return session.encodeMsg(NetMsgId.dorm_role_skin_wear_failed_ack);
    }
    return session.encodeMsg(NetMsgId.dorm_role_skin_wear_succeed_ack);
  }),

  onPlayer(NetMsgId.dorm_room_bgm_req, DormRoomBGMReqSchema, ({ session, player, req }) => {
    const manager = player.dormManager;
    for (const bgm of req.BGMList) {
      if (!manager.isRoomUnlocked(bgm.DormRoomId) || bgm.DiscId < 0) {
        return session.encodeMsg(NetMsgId.dorm_room_bgm_failed_ack);
      }
    }
    for (const bgm of req.BGMList) {
      manager.setRoomBgm(bgm.DormRoomId, bgm.DiscId);
    }
    return session.encodeMsg(NetMsgId.dorm_room_bgm_succeed_ack);
  }),

  onPlayer(NetMsgId.dorm_set_default_room_req, DormSetDefaultRoomReqSchema, ({ session, player, req }) => {
    if (!player.dormManager.setDefaultRoomId(req.RoomId)) {
      return session.encodeMsg(NetMsgId.dorm_set_default_room_failed_ack);
    }
    return session.encodeMsg(NetMsgId.dorm_set_default_room_succeed_ack);
  }),

  onPlayer(NetMsgId.dorm_set_room_scene_req, UI32VSchema, ({ session, player, req }) => {
    if (!player.dormManager.setRoomScene(req.Version, req.Value)) {
      return session.encodeMsg(NetMsgId.dorm_set_room_scene_failed_ack);
    }
    return session.encodeMsg(NetMsgId.dorm_set_room_scene_succeed_ack);
  }),

  onPlayer(NetMsgId.dorm_update_preset_name_req, StringVSchema, ({ session, player, req }) => {
    if (!player.dormManager.renamePreset(req.Version, req.Value)) {
      return session.encodeMsg(NetMsgId.dorm_update_preset_name_failed_ack);
    }
    return session.encodeMsg(NetMsgId.dorm_update_preset_name_succeed_ack);
  }),

  onPlayer(NetMsgId.quest_dorm_reward_receive_req, UI32VSchema, ({ session, player, req }) => {
    const dorm = player.dormManager;
    const change = dorm.receiveQuestRewards(req.Version, req.Value);
    if (!change) return session.encodeMsg(NetMsgId.quest_dorm_reward_receive_failed_ack);

    return session.encodeMessage(
      NetMsgId.quest_dorm_reward_receive_succeed_ack,
      QuestDormRewardReceiveSucceedAckSchema,
      create(QuestDormRewardReceiveSucceedAckSchema, {
        changeInfo: change.toProto(),
        TaskGroup: create(UI32VSchema, {
          Value: dorm.questGroupState,
          Version: dorm.questGroup,
        }),
      })
    );
  }),
];
