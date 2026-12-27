import { fromBinary } from '@bufbuild/protobuf';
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
import { onPlayer, type PacketRoute } from '../packet/route';

/** Registers all 15 Soldier packet handlers. */
export const soldierRoutes: readonly PacketRoute[] = [
  onPlayer(NetMsgId.soldier_apply_req, SoldierApplyReqSchema, ({ session, player, req }) => {
    const rsp = player.soldierManager.apply(req.SeasonId, req.GradeChallengeId);
    if (!rsp) return session.encodeMsg(NetMsgId.soldier_apply_failed_ack);
    return session.encodeMessage(NetMsgId.soldier_apply_succeed_ack, SoldierApplyRespSchema, rsp);
  }),

  onPlayer(NetMsgId.soldier_battle_report_favorite_list_req, ({ session, player, body }) => {
    const seasonId = body.length > 0 ? fromBinary(UI32Schema, body).Value : 1;
    const rsp = player.soldierManager.getFavoriteReportsProto(seasonId);
    return session.encodeMessage(
      NetMsgId.soldier_battle_report_favorite_list_succeed_ack,
      SoldierBattleReportFavoriteListSchema,
      rsp
    );
  }),

  onPlayer(NetMsgId.soldier_battle_report_favorite_req, StringSchema, ({ session, player, req }) => {
    const ok = player.soldierManager.favoriteReport(req.Value);
    return session.encodeMsg(
      ok
        ? NetMsgId.soldier_battle_report_favorite_succeed_ack
        : NetMsgId.soldier_battle_report_favorite_failed_ack
    );
  }),

  onPlayer(NetMsgId.soldier_battle_report_recent_list_req, ({ session, player, body }) => {
    const seasonId = body.length > 0 ? fromBinary(UI32Schema, body).Value : 1;
    const rsp = player.soldierManager.getRecentReportsProto(seasonId);
    return session.encodeMessage(
      NetMsgId.soldier_battle_report_recent_list_succeed_ack,
      SoldierBattleReportRecentListSchema,
      rsp
    );
  }),

  onPlayer(NetMsgId.soldier_battle_report_unfavorite_req, StringSchema, ({ session, player, req }) => {
    const ok = player.soldierManager.unfavoriteReport(req.Value);
    return session.encodeMsg(
      ok
        ? NetMsgId.soldier_battle_report_unfavorite_succeed_ack
        : NetMsgId.soldier_battle_report_unfavorite_failed_ack
    );
  }),

  onPlayer(NetMsgId.soldier_give_up_req, ({ session, player }) => {
    const rsp = player.soldierManager.giveUp();
    if (!rsp) return session.encodeMsg(NetMsgId.soldier_give_up_failed_ack);
    return session.encodeMessage(NetMsgId.soldier_give_up_succeed_ack, SoldierSettleDataRespSchema, rsp);
  }),

  onPlayer(NetMsgId.soldier_info_req, ({ session, player }) => {
    const info = player.soldierManager.getInfoProto();
    if (!info) return session.encodeMsg(NetMsgId.soldier_info_failed_ack);
    return session.encodeMessage(NetMsgId.soldier_info_succeed_ack, SoldierInfoSchema, info);
  }),

  onPlayer(NetMsgId.soldier_interact_req, SoldierInteractReqSchema, ({ session, player, req }) => {
    const rsp = player.soldierManager.interact(req);
    if (!rsp) return session.encodeMsg(NetMsgId.soldier_interact_failed_ack);
    return session.encodeMessage(NetMsgId.soldier_interact_succeed_ack, SoldierInteractRespSchema, rsp);
  }),

  onPlayer(NetMsgId.soldier_learn_req, SoldierLearnReqSchema, ({ session, player, req }) => {
    player.soldierManager.learn(req.Season, req.GroupId, req.StepId);
    return session.encodeMsg(NetMsgId.soldier_learn_succeed_ack);
  }),

  onPlayer(NetMsgId.soldier_partner_trace_req, SoldierPartnerTraceReqSchema, ({ session, player, req }) => {
    const ok = player.soldierManager.setPartnerTrace(req.PartnerType, req.Trace);
    return session.encodeMsg(
      ok ? NetMsgId.soldier_partner_trace_succeed_ack : NetMsgId.soldier_partner_trace_failed_ack
    );
  }),

  onPlayer(NetMsgId.soldier_season_info_req, ({ session, player, body }) => {
    const seasonId = body.length > 0 ? fromBinary(UI32Schema, body).Value : 1;
    const rsp = player.soldierManager.getSeasonInfoProto(seasonId);
    return session.encodeMessage(NetMsgId.soldier_season_info_succeed_ack, SoldierSeasonInfoSchema, rsp);
  }),

  onPlayer(NetMsgId.soldier_season_reward_receive_req, ({ session, player, body }) => {
    const seasonId = body.length > 0 ? fromBinary(UI32Schema, body).Value : 1;
    const rsp = player.soldierManager.receiveSeasonReward(seasonId);
    if (!rsp) return session.encodeMsg(NetMsgId.soldier_season_reward_receive_failed_ack);
    return session.encodeMessage(
      NetMsgId.soldier_season_reward_receive_succeed_ack,
      SoldierSeasonRewardReceiveRespSchema,
      rsp
    );
  }),

  onPlayer(NetMsgId.soldier_step_out_req, ({ session, player }) => {
    const ok = player.soldierManager.stepOut();
    return session.encodeMsg(
      ok ? NetMsgId.soldier_step_out_succeed_ack : NetMsgId.soldier_step_out_failed_ack
    );
  }),

  onPlayer(NetMsgId.soldier_technology_info_req, ({ session, player, body }) => {
    const seasonId = body.length > 0 ? fromBinary(UI32Schema, body).Value : 1;
    const bytes = player.soldierManager.getTechInfoBytes(seasonId);
    return session.encodeMessage(
      NetMsgId.soldier_technology_info_succeed_ack,
      BytesSchema,
      create(BytesSchema, { Value: bytes })
    );
  }),

  onPlayer(NetMsgId.soldier_technology_node_unlock_req, UI32Schema, ({ session, player, req }) => {
    const change = player.soldierManager.unlockTechNode(req.Value);
    if (!change) return session.encodeMsg(NetMsgId.soldier_technology_node_unlock_failed_ack);
    return session.encodeMessage(
      NetMsgId.soldier_technology_node_unlock_succeed_ack,
      ChangeInfoSchema,
      change.toProto()
    );
  }),
];
