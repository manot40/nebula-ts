import { create } from '@bufbuild/protobuf';
import type { GameDisc } from '@nebula/game';
import { NetMsgId, decodeMessage } from '@nebula/proto';
import {
  DiscAllLimitBreakRespSchema,
  DiscLimitBreakChangeSchema,
} from '@nebula/proto/gen/DiscAllLimitBreak_pb';
import { DiscLimitBreakReqSchema, DiscLimitBreakRespSchema } from '@nebula/proto/gen/DiscLimitBreak_pb';
import { DiscPromoteReqSchema, DiscPromoteRespSchema } from '@nebula/proto/gen/DiscPromote_pb';
import { DiscPromoteAutoReqSchema, DiscPromoteAutoRespSchema } from '@nebula/proto/gen/DiscPromoteAuto_pb';
import { DiscReadRewardReceiveReqSchema } from '@nebula/proto/gen/DiscReadRewardReceive_pb';
import { DiscStrengthenReqSchema, DiscStrengthenRespSchema } from '@nebula/proto/gen/DiscStrengthen_pb';
import { ChangeInfoSchema } from '@nebula/proto/gen/Public_pb';
import { getPlayer, itemParamsFromTemplates } from './helpers';
import type { NetHandler } from './types';

export function registerDiscHandlers(handlers: Map<number, NetHandler>): void {
  handlers.set(NetMsgId.disc_strengthen_req, {
    handle(session, message) {
      const req = decodeMessage(DiscStrengthenReqSchema, message);
      const disc = getPlayer(session).characters.getDiscById(req.Id);
      if (!disc) return session!.encodeMsg(NetMsgId.disc_strengthen_failed_ack);
      const change = disc.upgrade(itemParamsFromTemplates(req.Items));
      if (!change) return session!.encodeMsg(NetMsgId.disc_strengthen_failed_ack);
      return session!.encodeMessage(
        NetMsgId.disc_strengthen_succeed_ack,
        DiscStrengthenRespSchema,
        create(DiscStrengthenRespSchema, {
          Level: disc.level,
          Exp: disc.exp,
          Change: change.toProto(),
        })
      );
    },
  });

  handlers.set(NetMsgId.disc_promote_req, {
    handle(session, message) {
      const req = decodeMessage(DiscPromoteReqSchema, message);
      const disc = getPlayer(session).characters.getDiscById(req.Id);
      if (!disc) return session!.encodeMsg(NetMsgId.disc_promote_failed_ack);
      const change = disc.promote();
      if (!change) return session!.encodeMsg(NetMsgId.disc_promote_failed_ack);
      return session!.encodeMessage(
        NetMsgId.disc_promote_succeed_ack,
        DiscPromoteRespSchema,
        create(DiscPromoteRespSchema, {
          Phase: disc.phase,
          Change: change.toProto(),
        })
      );
    },
  });

  handlers.set(NetMsgId.disc_promote_auto_req, {
    handle(session, message) {
      const req = decodeMessage(DiscPromoteAutoReqSchema, message);
      const disc = getPlayer(session).characters.getDiscById(req.DiscId);
      if (!disc) return session!.encodeMsg(NetMsgId.disc_promote_auto_failed_ack);
      const change = disc.promoteAuto(itemParamsFromTemplates(req.Items));
      if (!change) return session!.encodeMsg(NetMsgId.disc_promote_auto_failed_ack);
      return session!.encodeMessage(
        NetMsgId.disc_promote_auto_succeed_ack,
        DiscPromoteAutoRespSchema,
        create(DiscPromoteAutoRespSchema, {
          Change: change.toProto(),
          Phase: disc.phase,
          Level: disc.level,
          Exp: disc.exp,
        })
      );
    },
  });

  handlers.set(NetMsgId.disc_limit_break_req, {
    handle(session, message) {
      const req = decodeMessage(DiscLimitBreakReqSchema, message);
      const disc = getPlayer(session).characters.getDiscById(req.Id);
      if (!disc) return session!.encodeMsg(NetMsgId.disc_limit_break_failed_ack);
      const change = disc.limitBreak(req.Qty);
      if (!change) return session!.encodeMsg(NetMsgId.disc_limit_break_failed_ack);
      return session!.encodeMessage(
        NetMsgId.disc_limit_break_succeed_ack,
        DiscLimitBreakRespSchema,
        create(DiscLimitBreakRespSchema, {
          Star: disc.star,
          Change: change.toProto(),
        })
      );
    },
  });

  handlers.set(NetMsgId.disc_all_limit_break_req, {
    handle(session) {
      const change = getPlayer(session).characters.limitBreakAllDiscs();
      const discs = Array.isArray(change.extraData) ? (change.extraData as GameDisc[]) : [];
      return session!.encodeMessage(
        NetMsgId.disc_all_limit_break_succeed_ack,
        DiscAllLimitBreakRespSchema,
        create(DiscAllLimitBreakRespSchema, {
          Change: change.toProto(),
          LimitBreaks: discs.map((d) => create(DiscLimitBreakChangeSchema, { Id: d.discId, Star: d.star })),
        })
      );
    },
  });

  handlers.set(NetMsgId.disc_read_reward_receive_req, {
    handle(session, message) {
      const req = decodeMessage(DiscReadRewardReceiveReqSchema, message);
      const disc = getPlayer(session).characters.getDiscById(req.Id);
      if (!disc) return session!.encodeMsg(NetMsgId.disc_read_reward_receive_failed_ack);
      const change = disc.receiveReadReward(req.ReadType);
      if (!change) return session!.encodeMsg(NetMsgId.disc_read_reward_receive_failed_ack);
      return session!.encodeMessage(
        NetMsgId.disc_read_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });
}
