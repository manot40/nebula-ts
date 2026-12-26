import { create } from '@bufbuild/protobuf';
import type { PlayerModule } from '@nebula/game';
import { NetMsgId, decodeMessage } from '@nebula/proto';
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
import { getPlayer } from './helpers';
import type { NetHandler } from './types';

export interface FriendHandlerDeps {
  readonly playerModule?: PlayerModule;
}

export function registerFriendHandlers(handlers: Map<number, NetHandler>, deps: FriendHandlerDeps): void {
  handlers.set(NetMsgId.friend_list_get_req, {
    async handle(session) {
      const rsp = await getPlayer(session).friendList.toProto();
      return session!.encodeMessage(NetMsgId.friend_list_get_succeed_ack, FriendListGetRespSchema, rsp);
    },
  });

  handlers.set(NetMsgId.friend_add_req, {
    async handle(session, message) {
      const req = decodeMessage(FriendAddReqSchema, message);
      const ok = await getPlayer(session).friendList.sendFriendRequest(Number(req.UId));
      return session!.encodeMsg(ok ? NetMsgId.friend_add_succeed_ack : NetMsgId.friend_add_failed_ack);
    },
  });

  handlers.set(NetMsgId.friend_add_agree_req, {
    async handle(session, message) {
      const req = decodeMessage(FriendAddAgreeReqSchema, message);
      const target = await getPlayer(session).friendList.handleFriendRequest(Number(req.UId), true);
      const friendProto = target?.getFriendProto?.();
      if (!target || !friendProto) {
        return session!.encodeMsg(NetMsgId.friend_add_agree_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.friend_add_agree_succeed_ack,
        FriendAddAgreeRespSchema,
        create(FriendAddAgreeRespSchema, { Friend: friendProto })
      );
    },
  });

  handlers.set(NetMsgId.friend_all_agree_req, {
    async handle(session) {
      const player = getPlayer(session);
      const results = await player.friendList.acceptAll();
      const cached = player.friendList.cachedProto;
      const friends: Friend[] = [];
      for (const target of results) {
        const proto = target.getFriendProto?.();
        if (proto) friends.push(proto);
      }
      return session!.encodeMessage(
        NetMsgId.friend_all_agree_succeed_ack,
        FriendAllAgreeRespSchema,
        create(FriendAllAgreeRespSchema, {
          Friends: friends,
          Invites: cached ? [...cached.Invites] : [],
        })
      );
    },
  });

  handlers.set(NetMsgId.friend_delete_req, {
    async handle(session, message) {
      const req = decodeMessage(FriendDeleteReqSchema, message);
      const ok = await getPlayer(session).friendList.deleteFriend(Number(req.UId));
      return session!.encodeMsg(
        ok ? NetMsgId.friend_delete_succeed_ack : NetMsgId.friend_delete_failed_ack
      );
    },
  });

  handlers.set(NetMsgId.friend_invites_delete_req, {
    async handle(session, message) {
      const req = decodeMessage(FriendInvitesDeleteReqSchema, message);
      for (const uid of req.UIds) {
        await getPlayer(session).friendList.handleFriendRequest(Number(uid), false);
      }
      return session!.encodeMsg(NetMsgId.friend_invites_delete_succeed_ack);
    },
  });

  handlers.set(NetMsgId.friend_name_search_req, {
    async handle(session, message) {
      const req = decodeMessage(FriendNameSearchReqSchema, message);
      const matches = deps.playerModule
        ? await deps.playerModule.searchPlayersByName(req.Name, getPlayer(session).uid, 20)
        : [];
      return session!.encodeMessage(
        NetMsgId.friend_name_search_succeed_ack,
        FriendNameSearchRespSchema,
        create(FriendNameSearchRespSchema, { Friends: matches.map((p) => p.getFriendProto()) })
      );
    },
  });

  handlers.set(NetMsgId.friend_uid_search_req, {
    async handle(session, message) {
      const req = decodeMessage(FriendUIdSearchReqSchema, message);
      const target = deps.playerModule ? await deps.playerModule.getPlayer(Number(req.Id)) : null;
      if (!target) {
        return session!.encodeMsg(NetMsgId.friend_uid_search_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.friend_uid_search_succeed_ack,
        FriendUIdSearchRespSchema,
        create(FriendUIdSearchRespSchema, { Friend: target.getFriendProto() })
      );
    },
  });

  handlers.set(NetMsgId.friend_recommendation_get_req, {
    handle(session) {
      const players = deps.playerModule ? deps.playerModule.getRandomPlayerList(getPlayer(session)) : [];
      return session!.encodeMessage(
        NetMsgId.friend_recommendation_get_succeed_ack,
        FriendRecommendationGetRespSchema,
        create(FriendRecommendationGetRespSchema, { Friends: players.map((p) => p.getFriendProto()) })
      );
    },
  });

  handlers.set(NetMsgId.friend_send_energy_req, {
    async handle(session, message) {
      const req = decodeMessage(FriendSendEnergyReqSchema, message);
      const sent = await getPlayer(session).friendList.sendEnergy(req.UIds);
      return session!.encodeMessage(
        NetMsgId.friend_send_energy_succeed_ack,
        FriendSendEnergyRespSchema,
        create(FriendSendEnergyRespSchema, { UIds: sent })
      );
    },
  });

  handlers.set(NetMsgId.friend_receive_energy_req, {
    handle(session, message) {
      const req = decodeMessage(FriendReceiveEnergyReqSchema, message);
      const result = getPlayer(session).friendList.recvEnergy(req.UIds);
      return session!.encodeMessage(
        NetMsgId.friend_receive_energy_succeed_ack,
        FriendReceiveEnergyRespSchema,
        create(FriendReceiveEnergyRespSchema, {
          Change: result.change.toProto(),
          ReceiveEnergyCnt: result.energy,
          UIds: result.uids,
        })
      );
    },
  });

  handlers.set(NetMsgId.friend_star_set_req, {
    handle(session, message) {
      const req = decodeMessage(FriendStarSetReqSchema, message);
      getPlayer(session).friendList.setStar(req.UIds, req.Star);
      return session!.encodeMsg(NetMsgId.friend_star_set_succeed_ack);
    },
  });
}
