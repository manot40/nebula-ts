import { create } from '@bufbuild/protobuf';
import type { TraceHuntLog } from '@nebula/game';
import { NetMsgId } from '@nebula/proto';
import { I32Schema } from '@nebula/proto/gen/Public_pb';
import { TraceHuntApplyReqSchema } from '@nebula/proto/gen/TraceHuntApply_pb';
import { TraceHuntBossRewardReceiveRespSchema } from '@nebula/proto/gen/TraceHuntBossRewardReceive_pb';
import { TraceHuntInfoSchema } from '@nebula/proto/gen/TraceHuntInfoOuterClass_pb';
import {
  TraceHuntNpcSettleReqSchema,
  TraceHuntNpcSettleRespSchema,
} from '@nebula/proto/gen/TraceHuntNpcSettle_pb';
import { TraceHuntRecommendRespSchema } from '@nebula/proto/gen/TraceHuntRecommend_pb';
import { TraceHuntSettleReqSchema, TraceHuntSettleRespSchema } from '@nebula/proto/gen/TraceHuntSettle_pb';
import { TraceHuntSweepReqSchema, TraceHuntSweepRespSchema } from '@nebula/proto/gen/TraceHuntSweep_pb';
import { TraceHuntTraceRespSchema } from '@nebula/proto/gen/TraceHuntTrace_pb';
import { onPlayer, type PacketRoute } from '../packet/route';

/** Registers all 8 Trace Hunt packet handlers. */
export const traceHuntRoutes: readonly PacketRoute[] = [
  onPlayer(NetMsgId.trace_hunt_apply_req, TraceHuntApplyReqSchema, ({ session, player, req }) => {
    const ok = player.traceHuntManager.apply(
      Number(req.OwnerUID),
      req.BossID,
      req.Build?.BuildId ?? 0n,
      req.Difficulty
    );
    return session.encodeMsg(
      ok ? NetMsgId.trace_hunt_apply_succeed_ack : NetMsgId.trace_hunt_apply_failed_ack
    );
  }),

  onPlayer(NetMsgId.trace_hunt_boss_reward_receive_req, ({ session, player }) => {
    const manager = player.traceHuntManager;
    const change = manager.claimReward();
    if (!change) return session.encodeMsg(NetMsgId.trace_hunt_boss_reward_receive_failed_ack);
    return session.encodeMessage(
      NetMsgId.trace_hunt_boss_reward_receive_succeed_ack,
      TraceHuntBossRewardReceiveRespSchema,
      create(TraceHuntBossRewardReceiveRespSchema, {
        Level: manager.level,
        Exp: manager.exp,
        ChangeInfo: change.toProto(),
      })
    );
  }),

  onPlayer(NetMsgId.trace_hunt_info_req, ({ session, player }) =>
    session.encodeMessage(
      NetMsgId.trace_hunt_info_succeed_ack,
      TraceHuntInfoSchema,
      player.traceHuntManager.toProto()
    )
  ),

  onPlayer(NetMsgId.trace_hunt_npc_settle_req, TraceHuntNpcSettleReqSchema, ({ session, player, req }) => {
    const manager = player.traceHuntManager;
    const change = manager.settleNpc(req.BossID, req.Difficulty, req.Score, req.Star);
    if (!change) return session.encodeMsg(NetMsgId.trace_hunt_npc_settle_failed_ack);

    if (req.Events) player.achievementManager.handleClientEvents(req.Events);
    return session.encodeMessage(
      NetMsgId.trace_hunt_npc_settle_succeed_ack,
      TraceHuntNpcSettleRespSchema,
      create(TraceHuntNpcSettleRespSchema, {
        ChangeInfo: change.toProto(),
        Level: manager.level,
        Exp: manager.exp,
      })
    );
  }),

  onPlayer(NetMsgId.trace_hunt_recommend_req, ({ session, player }) =>
    session.encodeMessage(
      NetMsgId.trace_hunt_recommend_succeed_ack,
      TraceHuntRecommendRespSchema,
      create(TraceHuntRecommendRespSchema, {
        Recommendations: player.traceHuntManager.getRecommendations(),
      })
    )
  ),

  onPlayer(NetMsgId.trace_hunt_settle_req, TraceHuntSettleReqSchema, ({ session, player, req }) => {
    const manager = player.traceHuntManager;
    const change = manager.settle(req.Score, req.Star);
    if (!change) return session.encodeMsg(NetMsgId.trace_hunt_settle_failed_ack);

    if (req.Events) player.achievementManager.handleClientEvents(req.Events);
    const logs = Array.isArray(change.extraData) ? (change.extraData as TraceHuntLog[]) : [];
    return session.encodeMessage(
      NetMsgId.trace_hunt_settle_succeed_ack,
      TraceHuntSettleRespSchema,
      create(TraceHuntSettleRespSchema, {
        Level: manager.level,
        Exp: manager.exp,
        ChangeInfo: change.toProto(),
        SelfHuntTimes: manager.huntCount,
        BossCreateTime: BigInt(manager.bossCreateTime),
        HuntLog: logs.map((l) => l.toProto()),
      })
    );
  }),

  onPlayer(NetMsgId.trace_hunt_sweep_req, TraceHuntSweepReqSchema, ({ session, player, req }) => {
    const manager = player.traceHuntManager;
    const change = manager.sweep(Number(req.OwnerUID), req.BossID, req.BossCreateTime, req.Difficulty);
    if (!change) return session.encodeMsg(NetMsgId.trace_hunt_sweep_failed_ack);
    return session.encodeMessage(
      NetMsgId.trace_hunt_sweep_succeed_ack,
      TraceHuntSweepRespSchema,
      create(TraceHuntSweepRespSchema, {
        ChangeInfo: change.toProto(),
        Level: manager.level,
        Exp: manager.exp,
      })
    );
  }),

  onPlayer(NetMsgId.trace_hunt_trace_req, I32Schema, ({ session, player, req }) => {
    const manager = player.traceHuntManager;
    const change = manager.trace(req.Value);
    if (!change) return session.encodeMsg(NetMsgId.trace_hunt_trace_failed_ack);

    const logs = Array.isArray(change.extraData) ? (change.extraData as TraceHuntLog[]) : [];
    return session.encodeMessage(
      NetMsgId.trace_hunt_trace_succeed_ack,
      TraceHuntTraceRespSchema,
      create(TraceHuntTraceRespSchema, {
        BossID: manager.bossId,
        ChangeInfo: change.toProto(),
        TraceLog: logs.map((l) => l.toProto()),
      })
    );
  }),
];
