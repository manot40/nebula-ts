import { create } from '@bufbuild/protobuf';
import { NetMsgId } from '@nebula/proto';
import { FriendAddAgreeReqSchema, FriendAddAgreeRespSchema } from '@nebula/proto/gen/FriendAddAgree_pb';
import { FriendAddReqSchema } from '@nebula/proto/gen/FriendAdd_pb';
import { FriendAllAgreeRespSchema } from '@nebula/proto/gen/FriendAllAgree_pb';
import { FriendDeleteReqSchema } from '@nebula/proto/gen/FriendDelete_pb';
import { FriendInvitesDeleteReqSchema } from '@nebula/proto/gen/FriendInvitesDelete_pb';
import { FriendListGetRespSchema } from '@nebula/proto/gen/FriendListGet_pb';
import { FriendNameSearchReqSchema, FriendNameSearchRespSchema } from '@nebula/proto/gen/FriendNameSearch_pb';
import {
  FriendReceiveEnergyReqSchema,
  FriendReceiveEnergyRespSchema,
} from '@nebula/proto/gen/FriendReceiveEnergy_pb';
import { FriendRecommendationGetRespSchema } from '@nebula/proto/gen/FriendRecommendationGet_pb';
import { FriendSendEnergyReqSchema, FriendSendEnergyRespSchema } from '@nebula/proto/gen/FriendSendEnergy_pb';
import { FriendStarSetReqSchema } from '@nebula/proto/gen/FriendStarSet_pb';
import { FriendUIdSearchReqSchema, FriendUIdSearchRespSchema } from '@nebula/proto/gen/FriendUidSearch_pb';
import type { Friend } from '@nebula/proto/gen/Public_pb';
import type { AppServices } from '../context';
import { onPlayer, type PacketRoute } from '../packet/route';

export function friendRoutes(deps: AppServices): PacketRoute[] {
  return [
    onPlayer(NetMsgId.friend_list_get_req, async ({ session, player }) => {
      const rsp = await player.friendList.toProto();
      return session.encodeMessage(NetMsgId.friend_list_get_succeed_ack, FriendListGetRespSchema, rsp);
    }),

    onPlayer(NetMsgId.friend_add_req, FriendAddReqSchema, async ({ session, player, req }) => {
      const ok = await player.friendList.sendFriendRequest(Number(req.UId));
      return session.encodeMsg(ok ? NetMsgId.friend_add_succeed_ack : NetMsgId.friend_add_failed_ack);
    }),

    onPlayer(NetMsgId.friend_add_agree_req, FriendAddAgreeReqSchema, async ({ session, player, req }) => {
      const target = await player.friendList.handleFriendRequest(Number(req.UId), true);
      const friendProto = target?.getFriendProto?.();
      if (!target || !friendProto) {
        return session.encodeMsg(NetMsgId.friend_add_agree_failed_ack);
      }
      return session.encodeMessage(
        NetMsgId.friend_add_agree_succeed_ack,
        FriendAddAgreeRespSchema,
        create(FriendAddAgreeRespSchema, { Friend: friendProto })
      );
    }),

    onPlayer(NetMsgId.friend_all_agree_req, async ({ session, player }) => {
      const results = await player.friendList.acceptAll();
      const cached = player.friendList.cachedProto;
      const friends: Friend[] = [];
      for (const target of results) {
        const proto = target.getFriendProto?.();
        if (proto) friends.push(proto);
      }
      return session.encodeMessage(
        NetMsgId.friend_all_agree_succeed_ack,
        FriendAllAgreeRespSchema,
        create(FriendAllAgreeRespSchema, {
          Friends: friends,
          Invites: cached ? [...cached.Invites] : [],
        })
      );
    }),

    onPlayer(NetMsgId.friend_delete_req, FriendDeleteReqSchema, async ({ session, player, req }) => {
      const ok = await player.friendList.deleteFriend(Number(req.UId));
      return session.encodeMsg(ok ? NetMsgId.friend_delete_succeed_ack : NetMsgId.friend_delete_failed_ack);
    }),

    onPlayer(
      NetMsgId.friend_invites_delete_req,
      FriendInvitesDeleteReqSchema,
      async ({ session, player, req }) => {
        for (const uid of req.UIds) {
          await player.friendList.handleFriendRequest(Number(uid), false);
        }
        return session.encodeMsg(NetMsgId.friend_invites_delete_succeed_ack);
      }
    ),

    onPlayer(NetMsgId.friend_name_search_req, FriendNameSearchReqSchema, async ({ session, player, req }) => {
      const matches = await deps.playerModule.searchPlayersByName(req.Name, player.uid, 20);
      return session.encodeMessage(
        NetMsgId.friend_name_search_succeed_ack,
        FriendNameSearchRespSchema,
        create(FriendNameSearchRespSchema, { Friends: matches.map((p) => p.getFriendProto()) })
      );
    }),

    onPlayer(NetMsgId.friend_uid_search_req, FriendUIdSearchReqSchema, async ({ session, req }) => {
      const target = await deps.playerModule.getPlayer(Number(req.Id));
      if (!target) {
        return session.encodeMsg(NetMsgId.friend_uid_search_failed_ack);
      }
      return session.encodeMessage(
        NetMsgId.friend_uid_search_succeed_ack,
        FriendUIdSearchRespSchema,
        create(FriendUIdSearchRespSchema, { Friend: target.getFriendProto() })
      );
    }),

    onPlayer(NetMsgId.friend_recommendation_get_req, ({ session, player }) => {
      const players = deps.playerModule.getRandomPlayerList(player);
      return session.encodeMessage(
        NetMsgId.friend_recommendation_get_succeed_ack,
        FriendRecommendationGetRespSchema,
        create(FriendRecommendationGetRespSchema, { Friends: players.map((p) => p.getFriendProto()) })
      );
    }),

    onPlayer(NetMsgId.friend_send_energy_req, FriendSendEnergyReqSchema, ({ session, player, req }) => {
      const sent = player.friendList.sendEnergy(req.UIds);
      return session.encodeMessage(
        NetMsgId.friend_send_energy_succeed_ack,
        FriendSendEnergyRespSchema,
        create(FriendSendEnergyRespSchema, { UIds: sent })
      );
    }),

    onPlayer(NetMsgId.friend_receive_energy_req, FriendReceiveEnergyReqSchema, ({ session, player, req }) => {
      const result = player.friendList.recvEnergy(req.UIds);
      return session.encodeMessage(
        NetMsgId.friend_receive_energy_succeed_ack,
        FriendReceiveEnergyRespSchema,
        create(FriendReceiveEnergyRespSchema, {
          Change: result.change.toProto(),
          ReceiveEnergyCnt: result.energy,
          UIds: result.uids,
        })
      );
    }),

    onPlayer(NetMsgId.friend_star_set_req, FriendStarSetReqSchema, ({ session, player, req }) => {
      player.friendList.setStar(req.UIds, req.Star);
      return session.encodeMsg(NetMsgId.friend_star_set_succeed_ack);
    }),
  ];
}
