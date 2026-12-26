import { create, fromBinary } from '@bufbuild/protobuf';
import { DormFurniture, type Player } from '@nebula/game';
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
import type { HandlerRegistry } from './registry';

const INT32_MAX = UNLIMITED_STOCK;

function itemParamMapFromTemplates(items: readonly { Tid: number; Qty: number }[]): ItemParamMap {
  const map = new ItemParamMap();
  for (const item of items) {
    if (item.Tid > 0 && item.Qty > 0) map.add(item.Tid, item.Qty);
  }
  return map;
}

/** Registers all 26 dorm packet handlers (25 dorm_* + quest_dorm_reward_receive_req). */
export function registerDormHandlers(handlers: HandlerRegistry): void {
  handlers.set(NetMsgId.dorm_achievement_reward_receive_req, {
    handle(session, message) {
      const player = session!.player as Player;
      const req = fromBinary(DormAchievementRewardReceiveReqSchema, message);
      const rsp = player.dormManager.receiveAchievements(req.AchievementIds);
      if (!rsp) return session!.encodeMsg(NetMsgId.dorm_achievement_reward_receive_failed_ack);
      return session!.encodeMessage(
        NetMsgId.dorm_achievement_reward_receive_succeed_ack,
        AchievementCompleteSchema,
        rsp
      );
    },
  });

  handlers.set(NetMsgId.dorm_affinity_gift_send_req, {
    handle(session, message) {
      const player = session!.player as Player;
      const manager = player.dormManager;
      const req = fromBinary(DormAffinityGiftSendReqSchema, message);
      const character = player.characters.getCharacterById(req.CharId);
      if (!character) return session!.encodeMsg(NetMsgId.dorm_affinity_gift_send_failed_ack);

      const items = itemParamMapFromTemplates(req.Items);
      const change = manager.sendAffinityGift(character, req.DormRoomId, items);
      if (!change) return session!.encodeMsg(NetMsgId.dorm_affinity_gift_send_failed_ack);

      return session!.encodeMessage(
        NetMsgId.dorm_affinity_gift_send_succeed_ack,
        DormAffinityGiftSendRespSchema,
        create(DormAffinityGiftSendRespSchema, {
          Info: character.getAffinityProto(),
          Change: change.toProto(),
          SendGiftCnt: manager.getDailyGiftCount(character.charId),
        })
      );
    },
  });

  handlers.set(NetMsgId.dorm_blocks_convert_req, {
    handle(session, message) {
      const player = session!.player as Player;
      const req = fromBinary(UI32Schema, message);
      const change = player.dormManager.convertBlocks(req.Value);
      if (!change) return session!.encodeMsg(NetMsgId.dorm_blocks_convert_failed_ack);
      return session!.encodeMessage(
        NetMsgId.dorm_blocks_convert_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.dorm_friend_like_req, {
    async handle(session, message) {
      const player = session!.player as Player;
      const manager = player.dormManager;
      const req = fromBinary(DormFriendLikeReqSchema, message);
      const friendId = req.FriendId;
      if (friendId <= 0n || friendId > BigInt(INT32_MAX)) {
        return session!.encodeMsg(NetMsgId.dorm_friend_like_failed_ack);
      }

      const uid = Number(friendId);
      if (!player.friendList.friends.has(uid)) {
        return session!.encodeMsg(NetMsgId.dorm_friend_like_failed_ack);
      }
      if (manager.hasLikedFriend(uid) || manager.likedFriendUids.size >= DORM_LIKE_LIMIT) {
        return session!.encodeMsg(NetMsgId.dorm_friend_like_failed_ack);
      }

      manager.addLikedFriend(uid);
      const friendDorm = await manager.getFriendDorm(uid);
      if (friendDorm) {
        friendDorm.addLike();
        await friendDorm.saveNow();
      }
      return session!.encodeMsg(NetMsgId.dorm_friend_like_succeed_ack);
    },
  });

  handlers.set(NetMsgId.dorm_friend_list_req, {
    async handle(session) {
      const player = session!.player as Player;
      const manager = player.dormManager;
      const friends = [];

      for (const friendship of player.friendList.friends.values()) {
        const uid = friendship.friendUid;
        const dorm = await manager.getFriendDorm(uid);
        friends.push(
          create(DormFriendDetailSchema, {
            uid: BigInt(uid),
            LikeNum: dorm ? dorm.likeNum : 0,
            CollectionValue: dorm ? dorm.getCollectionValue() : 0,
            IsLike: manager.hasLikedFriend(uid),
            ...(dorm ? { DormName: dorm.dormName } : {}),
          })
        );
      }

      return session!.encodeMessage(
        NetMsgId.dorm_friend_list_succeed_ack,
        DormFriendListRespSchema,
        create(DormFriendListRespSchema, { Friends: friends })
      );
    },
  });

  handlers.set(NetMsgId.dorm_friend_visit_req, {
    async handle(session, message) {
      const player = session!.player as Player;
      const req = fromBinary(DormFriendVisitReqSchema, message);
      const friendId = req.FriendId;
      if (friendId <= 0n || friendId > BigInt(INT32_MAX)) {
        return session!.encodeMsg(NetMsgId.dorm_friend_visit_failed_ack);
      }

      const uid = Number(friendId);
      if (!player.friendList.friends.has(uid)) {
        return session!.encodeMsg(NetMsgId.dorm_friend_visit_failed_ack);
      }

      const dorm = await player.dormManager.getFriendDorm(uid);
      if (!dorm) return session!.encodeMsg(NetMsgId.dorm_friend_visit_failed_ack);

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

      return session!.encodeMessage(
        NetMsgId.dorm_friend_visit_succeed_ack,
        DormFriendVisitRespSchema,
        create(DormFriendVisitRespSchema, {
          DormList: dormList,
          DormInfo: create(DormFriendInfoSchema, { DormName: dorm.dormName }),
          ...(dorm.defaultRoomId > 0 ? { DefaultRoomId: dorm.defaultRoomId } : {}),
          RoleSkinList: roleSkinList,
        })
      );
    },
  });

  handlers.set(NetMsgId.dorm_furniture_build_dec_req, {
    handle(session, message) {
      const player = session!.player as Player;
      const req = fromBinary(DormFurnitureBuildDecInfoSchema, message);
      const change = player.dormManager.buildOrDecomposeFurniture(req);
      if (!change) return session!.encodeMsg(NetMsgId.dorm_furniture_build_dec_failed_ack);
      return session!.encodeMessage(
        NetMsgId.dorm_furniture_build_dec_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.dorm_bag_list_req, {
    handle(session) {
      const dorm = (session!.player as Player).dormManager;
      const list = [];
      for (const [tid, qty] of dorm.furnitureCollection.entries()) {
        if (qty <= 0) continue;
        list.push(create(DormBagInfoSchema, { ItemTplInfo: create(ItemTplSchema, { Tid: tid, Qty: qty }) }));
      }
      return session!.encodeMessage(
        NetMsgId.dorm_bag_list_succeed_ack,
        DormBagListRespSchema,
        create(DormBagListRespSchema, { DormBagList: list })
      );
    },
  });

  handlers.set(NetMsgId.dorm_furniture_preset_delete_req, {
    handle(session, message) {
      let buildId = 0;
      if (message.length > 0) {
        try {
          buildId = fromBinary(UI32Schema, message).Value;
        } catch {
          buildId = 0;
        }
      }
      if (buildId > 0) {
        (session!.player as Player).dormManager.deletePreset(buildId);
      }
      return session!.encodeMsg(NetMsgId.dorm_furniture_preset_delete_succeed_ack);
    },
  });

  handlers.set(NetMsgId.dorm_furniture_preset_list_req, {
    handle(session) {
      const dorm = (session!.player as Player).dormManager;
      const presets = [...dorm.presets.values()].sort((a, b) => a.buildId - b.buildId);
      return session!.encodeMessage(
        NetMsgId.dorm_furniture_preset_list_succeed_ack,
        DormFurniturePresetListRespSchema,
        create(DormFurniturePresetListRespSchema, {
          Num: DORM_DEFAULT_PRESET_NUM,
          PresetList: presets.map((p) => p.toProto()),
        })
      );
    },
  });

  handlers.set(NetMsgId.dorm_furniture_save_req, {
    handle(session, message) {
      const req = fromBinary(DormFurnitureSaveReqSchema, message);
      const list = req.FurniturePosInfoList.map((info) => DormFurniture.fromProto(info));
      const createTime = (session!.player as Player).dormManager.saveFurnitureLayout(
        req.DormRoomId,
        list,
        req.BuildId
      );
      if (createTime === null) return session!.encodeMsg(NetMsgId.dorm_furniture_save_failed_ack);
      return session!.encodeMessage(
        NetMsgId.dorm_furniture_save_succeed_ack,
        I64Schema,
        create(I64Schema, { Value: BigInt(createTime) })
      );
    },
  });

  handlers.set(NetMsgId.dorm_get_change_data_req, {
    handle(session) {
      const dorm = (session!.player as Player).dormManager;
      return session!.encodeMessage(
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
    },
  });

  handlers.set(NetMsgId.dorm_get_furniture_num_req, {
    handle(session, message) {
      const req = fromBinary(UI32Schema, message);
      const qty = (session!.player as Player).dormManager.getFurnitureCount(req.Value);
      return session!.encodeMessage(
        NetMsgId.dorm_get_furniture_num_succeed_ack,
        ItemTplSchema,
        create(ItemTplSchema, { Tid: req.Value, Qty: qty })
      );
    },
  });

  handlers.set(NetMsgId.dorm_info_list_req, {
    handle(session) {
      const rsp = (session!.player as Player).dormManager.toProto();
      return session!.encodeMessage(NetMsgId.dorm_info_list_succeed_ack, DormInfoListRespSchema, rsp);
    },
  });

  handlers.set(NetMsgId.dorm_info_update_name_req, {
    handle(session, message) {
      const req = fromBinary(StringVSchema, message);
      if (!(session!.player as Player).dormManager.renameRoom(req.Version, req.Value)) {
        return session!.encodeMsg(NetMsgId.dorm_info_update_name_failed_ack);
      }
      return session!.encodeMsg(NetMsgId.dorm_info_update_name_succeed_ack);
    },
  });

  handlers.set(NetMsgId.dorm_invitation_role_req, {
    handle(session, message) {
      const req = fromBinary(DormInvitationRoleReqSchema, message);
      const roleIds = req.InvitationRoleList.map((info) => info.RoleId);
      if (!(session!.player as Player).dormManager.updateInvitationRoles(req.DormRoomId, roleIds)) {
        return session!.encodeMsg(NetMsgId.dorm_invitation_role_failed_ack);
      }
      return session!.encodeMessage(NetMsgId.dorm_invitation_role_succeed_ack, NilSchema, create(NilSchema));
    },
  });

  handlers.set(NetMsgId.dorm_layout_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(DormLayoutRewardReceiveReqSchema, message);
      const change = (session!.player as Player).dormManager.receiveLayoutRewards(req.LayoutIds);
      if (!change) return session!.encodeMsg(NetMsgId.dorm_layout_reward_receive_failed_ack);
      return session!.encodeMessage(
        NetMsgId.dorm_layout_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.dorm_learn_req, {
    handle(session, message) {
      const req = fromBinary(NewbieInfoSchema, message);
      (session!.player as Player).dormManager.setNewbieInfo(req.GroupId, req.StepId);
      return session!.encodeMsg(NetMsgId.dorm_learn_succeed_ack);
    },
  });

  handlers.set(NetMsgId.dorm_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(DormRewardReceiveReqSchema, message);
      const change = (session!.player as Player).dormManager.receiveRewards(req.rewardIds);
      if (!change) return session!.encodeMsg(NetMsgId.dorm_reward_receive_failed_ack);
      return session!.encodeMessage(
        NetMsgId.dorm_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.dorm_role_interaction_req, {
    handle(session, message) {
      const req = fromBinary(DormRoleInteractionReqSchema, message);
      const result = (session!.player as Player).dormManager.interactRoles(req.RoleInteractions);
      if (!result) return session!.encodeMsg(NetMsgId.dorm_role_interaction_failed_ack);

      const infoList = result.interactions.map((interaction) =>
        create(AffinityDataSchema, {
          AffinityInfo: interaction.character.getAffinityProto(),
          ItemInfo: create(ItemTplSchema, {
            Tid: Math.max(interaction.itemId, 0),
            Qty: interaction.itemId > 0 ? 1 : 0,
          }),
        })
      );

      return session!.encodeMessage(
        NetMsgId.dorm_role_interaction_succeed_ack,
        DormRoleInteractionRespSchema,
        create(DormRoleInteractionRespSchema, {
          Change: result.change.toProto(),
          InfoList: infoList,
        })
      );
    },
  });

  handlers.set(NetMsgId.dorm_role_skin_wear_req, {
    handle(session, message) {
      const req = fromBinary(DormRoleSkinSchema, message);
      if (!(session!.player as Player).dormManager.setRoleSkin(req.RoleId, req.SkinId)) {
        return session!.encodeMsg(NetMsgId.dorm_role_skin_wear_failed_ack);
      }
      return session!.encodeMsg(NetMsgId.dorm_role_skin_wear_succeed_ack);
    },
  });

  handlers.set(NetMsgId.dorm_room_bgm_req, {
    handle(session, message) {
      const req = fromBinary(DormRoomBGMReqSchema, message);
      const manager = (session!.player as Player).dormManager;
      for (const bgm of req.BGMList) {
        if (!manager.isRoomUnlocked(bgm.DormRoomId) || bgm.DiscId < 0) {
          return session!.encodeMsg(NetMsgId.dorm_room_bgm_failed_ack);
        }
      }
      for (const bgm of req.BGMList) {
        manager.setRoomBgm(bgm.DormRoomId, bgm.DiscId);
      }
      return session!.encodeMsg(NetMsgId.dorm_room_bgm_succeed_ack);
    },
  });

  handlers.set(NetMsgId.dorm_set_default_room_req, {
    handle(session, message) {
      const req = fromBinary(DormSetDefaultRoomReqSchema, message);
      if (!(session!.player as Player).dormManager.setDefaultRoomId(req.RoomId)) {
        return session!.encodeMsg(NetMsgId.dorm_set_default_room_failed_ack);
      }
      return session!.encodeMsg(NetMsgId.dorm_set_default_room_succeed_ack);
    },
  });

  handlers.set(NetMsgId.dorm_set_room_scene_req, {
    handle(session, message) {
      const req = fromBinary(UI32VSchema, message);
      if (!(session!.player as Player).dormManager.setRoomScene(req.Version, req.Value)) {
        return session!.encodeMsg(NetMsgId.dorm_set_room_scene_failed_ack);
      }
      return session!.encodeMsg(NetMsgId.dorm_set_room_scene_succeed_ack);
    },
  });

  handlers.set(NetMsgId.dorm_update_preset_name_req, {
    handle(session, message) {
      const req = fromBinary(StringVSchema, message);
      if (!(session!.player as Player).dormManager.renamePreset(req.Version, req.Value)) {
        return session!.encodeMsg(NetMsgId.dorm_update_preset_name_failed_ack);
      }
      return session!.encodeMsg(NetMsgId.dorm_update_preset_name_succeed_ack);
    },
  });

  handlers.set(NetMsgId.quest_dorm_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(UI32VSchema, message);
      const dorm = (session!.player as Player).dormManager;
      const change = dorm.receiveQuestRewards(req.Version, req.Value);
      if (!change) return session!.encodeMsg(NetMsgId.quest_dorm_reward_receive_failed_ack);

      return session!.encodeMessage(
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
    },
  });
}
