import { fromBinary } from '@bufbuild/protobuf';
import type { Player } from '@nebula/game';
import { NetMsgId } from '@nebula/proto';
import {
  SoldierInfoSchema,
  SoldierSeasonInfoSchema,
  SoldierSettleDataRespSchema,
} from '@nebula/proto/gen/PublicSoldier_pb';
import { BytesSchema, ChangeInfoSchema, StringSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { SoldierApplyReqSchema, SoldierApplyRespSchema } from '@nebula/proto/gen/SoldierApply_pb';
import { SoldierBattleReportFavoriteListSchema } from '@nebula/proto/gen/SoldierBattleReportFavoriteListOuterClass_pb';
import { SoldierBattleReportRecentListSchema } from '@nebula/proto/gen/SoldierBattleReportRecentListOuterClass_pb';
import { SoldierInteractReqSchema, SoldierInteractRespSchema } from '@nebula/proto/gen/SoldierInteract_pb';
import { SoldierLearnReqSchema } from '@nebula/proto/gen/SoldierLearn_pb';
import { SoldierPartnerTraceReqSchema } from '@nebula/proto/gen/SoldierPartnerTrace_pb';
import { SoldierSeasonRewardReceiveRespSchema } from '@nebula/proto/gen/SoldierSeasonRewardReceive_pb';
import { create } from '@bufbuild/protobuf';
import type { HandlerRegistry } from './registry';

/** Registers all 15 Soldier packet handlers. */
export function registerSoldierHandlers(handlers: HandlerRegistry): void {
  handlers.set(NetMsgId.soldier_apply_req, {
    handle(session, message) {
      const req = fromBinary(SoldierApplyReqSchema, message);
      const rsp = (session!.player as Player).soldierManager.apply(req.SeasonId, req.GradeChallengeId);
      if (!rsp) return session!.encodeMsg(NetMsgId.soldier_apply_failed_ack);
      return session!.encodeMessage(NetMsgId.soldier_apply_succeed_ack, SoldierApplyRespSchema, rsp);
    },
  });

  handlers.set(NetMsgId.soldier_battle_report_favorite_list_req, {
    handle(session, message) {
      const seasonId = message.length > 0 ? fromBinary(UI32Schema, message).Value : 1;
      const rsp = (session!.player as Player).soldierManager.getFavoriteReportsProto(seasonId);
      return session!.encodeMessage(
        NetMsgId.soldier_battle_report_favorite_list_succeed_ack,
        SoldierBattleReportFavoriteListSchema,
        rsp
      );
    },
  });

  handlers.set(NetMsgId.soldier_battle_report_favorite_req, {
    handle(session, message) {
      const req = fromBinary(StringSchema, message);
      const ok = (session!.player as Player).soldierManager.favoriteReport(req.Value);
      return session!.encodeMsg(
        ok
          ? NetMsgId.soldier_battle_report_favorite_succeed_ack
          : NetMsgId.soldier_battle_report_favorite_failed_ack
      );
    },
  });

  handlers.set(NetMsgId.soldier_battle_report_recent_list_req, {
    handle(session, message) {
      const seasonId = message.length > 0 ? fromBinary(UI32Schema, message).Value : 1;
      const rsp = (session!.player as Player).soldierManager.getRecentReportsProto(seasonId);
      return session!.encodeMessage(
        NetMsgId.soldier_battle_report_recent_list_succeed_ack,
        SoldierBattleReportRecentListSchema,
        rsp
      );
    },
  });

  handlers.set(NetMsgId.soldier_battle_report_unfavorite_req, {
    handle(session, message) {
      const req = fromBinary(StringSchema, message);
      const ok = (session!.player as Player).soldierManager.unfavoriteReport(req.Value);
      return session!.encodeMsg(
        ok
          ? NetMsgId.soldier_battle_report_unfavorite_succeed_ack
          : NetMsgId.soldier_battle_report_unfavorite_failed_ack
      );
    },
  });

  handlers.set(NetMsgId.soldier_give_up_req, {
    handle(session) {
      const rsp = (session!.player as Player).soldierManager.giveUp();
      if (!rsp) return session!.encodeMsg(NetMsgId.soldier_give_up_failed_ack);
      return session!.encodeMessage(NetMsgId.soldier_give_up_succeed_ack, SoldierSettleDataRespSchema, rsp);
    },
  });

  handlers.set(NetMsgId.soldier_info_req, {
    handle(session) {
      const info = (session!.player as Player).soldierManager.getInfoProto();
      if (!info) return session!.encodeMsg(NetMsgId.soldier_info_failed_ack);
      return session!.encodeMessage(NetMsgId.soldier_info_succeed_ack, SoldierInfoSchema, info);
    },
  });

  handlers.set(NetMsgId.soldier_interact_req, {
    handle(session, message) {
      const req = fromBinary(SoldierInteractReqSchema, message);
      const rsp = (session!.player as Player).soldierManager.interact(req);
      if (!rsp) return session!.encodeMsg(NetMsgId.soldier_interact_failed_ack);
      return session!.encodeMessage(NetMsgId.soldier_interact_succeed_ack, SoldierInteractRespSchema, rsp);
    },
  });

  handlers.set(NetMsgId.soldier_learn_req, {
    handle(session, message) {
      const req = fromBinary(SoldierLearnReqSchema, message);
      (session!.player as Player).soldierManager.learn(req.Season, req.GroupId, req.StepId);
      return session!.encodeMsg(NetMsgId.soldier_learn_succeed_ack);
    },
  });

  handlers.set(NetMsgId.soldier_partner_trace_req, {
    handle(session, message) {
      const req = fromBinary(SoldierPartnerTraceReqSchema, message);
      const ok = (session!.player as Player).soldierManager.setPartnerTrace(req.PartnerType, req.Trace);
      return session!.encodeMsg(
        ok ? NetMsgId.soldier_partner_trace_succeed_ack : NetMsgId.soldier_partner_trace_failed_ack
      );
    },
  });

  handlers.set(NetMsgId.soldier_season_info_req, {
    handle(session, message) {
      const seasonId = message.length > 0 ? fromBinary(UI32Schema, message).Value : 1;
      const rsp = (session!.player as Player).soldierManager.getSeasonInfoProto(seasonId);
      return session!.encodeMessage(NetMsgId.soldier_season_info_succeed_ack, SoldierSeasonInfoSchema, rsp);
    },
  });

  handlers.set(NetMsgId.soldier_season_reward_receive_req, {
    handle(session, message) {
      const seasonId = message.length > 0 ? fromBinary(UI32Schema, message).Value : 1;
      const rsp = (session!.player as Player).soldierManager.receiveSeasonReward(seasonId);
      if (!rsp) return session!.encodeMsg(NetMsgId.soldier_season_reward_receive_failed_ack);
      return session!.encodeMessage(
        NetMsgId.soldier_season_reward_receive_succeed_ack,
        SoldierSeasonRewardReceiveRespSchema,
        rsp
      );
    },
  });

  handlers.set(NetMsgId.soldier_step_out_req, {
    handle(session) {
      const ok = (session!.player as Player).soldierManager.stepOut();
      return session!.encodeMsg(
        ok ? NetMsgId.soldier_step_out_succeed_ack : NetMsgId.soldier_step_out_failed_ack
      );
    },
  });

  handlers.set(NetMsgId.soldier_technology_info_req, {
    handle(session, message) {
      const seasonId = message.length > 0 ? fromBinary(UI32Schema, message).Value : 1;
      const bytes = (session!.player as Player).soldierManager.getTechInfoBytes(seasonId);
      return session!.encodeMessage(
        NetMsgId.soldier_technology_info_succeed_ack,
        BytesSchema,
        create(BytesSchema, { Value: bytes })
      );
    },
  });

  handlers.set(NetMsgId.soldier_technology_node_unlock_req, {
    handle(session, message) {
      const req = fromBinary(UI32Schema, message);
      const change = (session!.player as Player).soldierManager.unlockTechNode(req.Value);
      if (!change) return session!.encodeMsg(NetMsgId.soldier_technology_node_unlock_failed_ack);
      return session!.encodeMessage(
        NetMsgId.soldier_technology_node_unlock_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });
}
