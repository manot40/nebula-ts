import { create, fromBinary } from '@bufbuild/protobuf';
import { JointDrillActivity, type JointDrillModule, type Player } from '@nebula/game';
import { NetMsgId } from '@nebula/proto';
import { JointDrill2ApplyReqSchema, JointDrill2ApplyRespSchema } from '@nebula/proto/gen/JointDrill2Apply_pb';
import { JointDrill2ContinueReqSchema } from '@nebula/proto/gen/JointDrill2Continue_pb';
import { JointDrill2GiveUpReqSchema } from '@nebula/proto/gen/JointDrill2GiveUp_pb';
import { JointDrill2SettleReqSchema } from '@nebula/proto/gen/JointDrill2Settle_pb';
import { JointDrill2SyncReqSchema } from '@nebula/proto/gen/JointDrill2Sync_pb';
import { JointDrillApplyReqSchema, JointDrillApplyRespSchema } from '@nebula/proto/gen/JointDrillApply_pb';
import { JointDrillContinueReqSchema } from '@nebula/proto/gen/JointDrillContinue_pb';
import { JointDrillGiveUpReqSchema } from '@nebula/proto/gen/JointDrillGiveUp_pb';
import { JointDrillRankInfoSchema } from '@nebula/proto/gen/JointDrillRank_pb';
import { JointDrillSettleReqSchema } from '@nebula/proto/gen/JointDrillSettle_pb';
import { JointDrillSweepReqSchema, JointDrillSweepRespSchema } from '@nebula/proto/gen/JointDrillSweep_pb';
import { JointDrillSyncReqSchema } from '@nebula/proto/gen/JointDrillSync_pb';
import { JointDrillSettleSchema } from '@nebula/proto/gen/PublicJointDrill_pb';
import { ChangeInfoSchema, ItemTplSchema, ItemTplsSchema } from '@nebula/proto/gen/Public_pb';
import { getCurrentServerTime, type ItemParamMap } from '@nebula/shared';
import type { HandlerRegistry } from './registry';

export interface JointDrillHandlerDeps {
  readonly jointDrillModule?: JointDrillModule | undefined;
}

/** Registers all 17 Joint Drill packet handlers (10 v1 + 7 v2). */
export function registerJointDrillHandlers(
  handlers: HandlerRegistry,
  deps: JointDrillHandlerDeps = {}
): void {
  // v2 handlers
  handlers.set(NetMsgId.joint_drill_2_apply_req, {
    handle(session, message) {
      const activity = (session!.player as Player).activityManager.getFirstActivity(JointDrillActivity);
      if (!activity) return session!.encodeMsg(NetMsgId.joint_drill_2_apply_failed_ack);
      const req = fromBinary(JointDrill2ApplyReqSchema, message);
      const change = activity.applyMode2(
        req.LevelId,
        req.BuildId,
        req.Simulate,
        req.BossHps,
        req.BossHpMaxes
      );
      if (!change) return session!.encodeMsg(NetMsgId.joint_drill_2_apply_failed_ack);
      return session!.encodeMessage(
        NetMsgId.joint_drill_2_apply_succeed_ack,
        JointDrill2ApplyRespSchema,
        create(JointDrill2ApplyRespSchema, {
          StarTime: BigInt(activity.runStartTime),
          Change: change.toProto(),
        })
      );
    },
  });

  handlers.set(NetMsgId.joint_drill_2_continue_req, {
    handle(session, message) {
      const activity = (session!.player as Player).activityManager.getFirstActivity(JointDrillActivity);
      if (!activity) return session!.encodeMsg(NetMsgId.joint_drill_2_continue_failed_ack);
      const req = fromBinary(JointDrill2ContinueReqSchema, message);
      return session!.encodeMsg(
        activity.continueDrill(req.BuildId)
          ? NetMsgId.joint_drill_2_continue_succeed_ack
          : NetMsgId.joint_drill_2_continue_failed_ack
      );
    },
  });

  handlers.set(NetMsgId.joint_drill_2_game_over_req, {
    async handle(session) {
      const activity = (session!.player as Player).activityManager.getFirstActivity(JointDrillActivity);
      if (!activity) return session!.encodeMsg(NetMsgId.joint_drill_2_game_over_failed_ack);
      const score = await activity.settleLoss();
      if (!score) return session!.encodeMsg(NetMsgId.joint_drill_2_game_over_failed_ack);
      return session!.encodeMessage(
        NetMsgId.joint_drill_2_game_over_succeed_ack,
        JointDrillSettleSchema,
        score.toProto()
      );
    },
  });

  handlers.set(NetMsgId.joint_drill_2_give_up_req, {
    handle(session, message) {
      const activity = (session!.player as Player).activityManager.getFirstActivity(JointDrillActivity);
      if (!activity) return session!.encodeMsg(NetMsgId.joint_drill_2_give_up_failed_ack);
      const req = fromBinary(JointDrill2GiveUpReqSchema, message);
      activity.syncGiveUpState(req.Floor, req.BossHps, req.Time, req.Damage, req.Record);
      const score = activity.giveup(req.Time, req.Damage);
      if (!score) return session!.encodeMsg(NetMsgId.joint_drill_2_give_up_failed_ack);
      return session!.encodeMessage(
        NetMsgId.joint_drill_2_give_up_succeed_ack,
        JointDrillSettleSchema,
        score.toProto()
      );
    },
  });

  handlers.set(NetMsgId.joint_drill_2_retreat_req, {
    handle(session) {
      const activity = (session!.player as Player).activityManager.getFirstActivity(JointDrillActivity);
      return session!.encodeMsg(
        activity?.retreat()
          ? NetMsgId.joint_drill_2_retreat_succeed_ack
          : NetMsgId.joint_drill_2_retreat_failed_ack
      );
    },
  });

  handlers.set(NetMsgId.joint_drill_2_settle_req, {
    async handle(session, message) {
      const player = session!.player as Player;
      const activity = player.activityManager.getFirstActivity(JointDrillActivity);
      if (!activity) return session!.encodeMsg(NetMsgId.joint_drill_2_settle_failed_ack);
      const req = fromBinary(JointDrill2SettleReqSchema, message);
      const score = await activity.settle(req.Time, req.Damage, true);
      if (!score) return session!.encodeMsg(NetMsgId.joint_drill_2_settle_failed_ack);
      if (req.Events) player.achievementManager.handleClientEvents(req.Events);
      const rsp = score.toProto();
      rsp.Items = [...score.rewards.entries()].map(([Tid, Qty]) => create(ItemTplSchema, { Tid, Qty }));
      return session!.encodeMessage(NetMsgId.joint_drill_2_settle_succeed_ack, JointDrillSettleSchema, rsp);
    },
  });

  handlers.set(NetMsgId.joint_drill_2_sync_req, {
    handle(session, message) {
      const activity = (session!.player as Player).activityManager.getFirstActivity(JointDrillActivity);
      if (!activity) return session!.encodeMsg(NetMsgId.joint_drill_2_sync_failed_ack);
      const req = fromBinary(JointDrill2SyncReqSchema, message);
      return session!.encodeMsg(
        activity.syncStateMode2(req.Floor, req.BossHps, req.BossHpMaxes, req.Time, req.Damage, req.Record)
          ? NetMsgId.joint_drill_2_sync_succeed_ack
          : NetMsgId.joint_drill_2_sync_failed_ack
      );
    },
  });

  // v1 handlers
  handlers.set(NetMsgId.joint_drill_apply_req, {
    handle(session, message) {
      const activity = (session!.player as Player).activityManager.getFirstActivity(JointDrillActivity);
      if (!activity) return session!.encodeMsg(NetMsgId.joint_drill_apply_failed_ack);
      const req = fromBinary(JointDrillApplyReqSchema, message);
      const change = activity.apply(req.LevelId, req.BuildId, req.Simulate, req.BossHp, req.BossHpMax);
      if (!change) return session!.encodeMsg(NetMsgId.joint_drill_apply_failed_ack);
      return session!.encodeMessage(
        NetMsgId.joint_drill_apply_succeed_ack,
        JointDrillApplyRespSchema,
        create(JointDrillApplyRespSchema, {
          StarTime: BigInt(activity.runStartTime),
          Change: change.toProto(),
        })
      );
    },
  });

  handlers.set(NetMsgId.joint_drill_continue_req, {
    handle(session, message) {
      const activity = (session!.player as Player).activityManager.getFirstActivity(JointDrillActivity);
      if (!activity) return session!.encodeMsg(NetMsgId.joint_drill_continue_failed_ack);
      const req = fromBinary(JointDrillContinueReqSchema, message);
      return session!.encodeMsg(
        activity.continueDrill(req.BuildId)
          ? NetMsgId.joint_drill_continue_succeed_ack
          : NetMsgId.joint_drill_continue_failed_ack
      );
    },
  });

  handlers.set(NetMsgId.joint_drill_game_over_req, {
    async handle(session) {
      const activity = (session!.player as Player).activityManager.getFirstActivity(JointDrillActivity);
      if (!activity) return session!.encodeMsg(NetMsgId.joint_drill_game_over_failed_ack);
      const score = await activity.settleLoss();
      if (!score) return session!.encodeMsg(NetMsgId.joint_drill_game_over_failed_ack);
      return session!.encodeMessage(
        NetMsgId.joint_drill_game_over_succeed_ack,
        JointDrillSettleSchema,
        score.toProto()
      );
    },
  });

  handlers.set(NetMsgId.joint_drill_give_up_req, {
    handle(session, message) {
      const activity = (session!.player as Player).activityManager.getFirstActivity(JointDrillActivity);
      if (!activity) return session!.encodeMsg(NetMsgId.joint_drill_give_up_failed_ack);
      const req = fromBinary(JointDrillGiveUpReqSchema, message);
      activity.syncState(req.Floor, req.BossHp, 0n, req.Time, req.Damage, req.Record);
      const score = activity.giveup(req.Time, req.Damage);
      if (!score) return session!.encodeMsg(NetMsgId.joint_drill_give_up_failed_ack);
      return session!.encodeMessage(
        NetMsgId.joint_drill_give_up_succeed_ack,
        JointDrillSettleSchema,
        score.toProto()
      );
    },
  });

  handlers.set(NetMsgId.joint_drill_quest_reward_receive_req, {
    handle(session) {
      const activity = (session!.player as Player).activityManager.getFirstActivity(JointDrillActivity);
      if (!activity) return session!.encodeMsg(NetMsgId.joint_drill_quest_reward_receive_failed_ack);
      const change = activity.claimQuests();
      if (!change) return session!.encodeMsg(NetMsgId.joint_drill_quest_reward_receive_failed_ack);
      return session!.encodeMessage(
        NetMsgId.joint_drill_quest_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.joint_drill_rank_req, {
    async handle(session) {
      const activity = (session!.player as Player).activityManager.getFirstActivity(JointDrillActivity);
      const module = deps.jointDrillModule;
      if (!activity || !module) return session!.encodeMsg(NetMsgId.joint_drill_rank_failed_ack);

      const ranking = await module.getRanking(activity.id);
      const self = await activity.loadRankEntry();
      const hasSelfRank = self !== null && self.activityId === activity.id && self.score > 0;
      let selfRank = 0;

      for (const entry of ranking) {
        if (hasSelfRank && self && BigInt(self.playerUid) === entry.Id) {
          selfRank = entry.Rank;
        }
      }

      let selfProto;
      if (hasSelfRank && self) {
        if (selfRank === 0) {
          selfRank = (await module.getRankPosition(self.playerUid, activity.id)).rank;
        }
        selfProto = self.toProto();
        selfProto.Rank = selfRank;
      }

      return session!.encodeMessage(
        NetMsgId.joint_drill_rank_succeed_ack,
        JointDrillRankInfoSchema,
        create(JointDrillRankInfoSchema, {
          LastRefreshTime: BigInt(getCurrentServerTime()),
          Rank: ranking,
          ...(selfProto ? { Self: selfProto } : {}),
          Total: await module.getTotalRanked(activity.id),
        })
      );
    },
  });

  handlers.set(NetMsgId.joint_drill_retreat_req, {
    handle(session) {
      const activity = (session!.player as Player).activityManager.getFirstActivity(JointDrillActivity);
      return session!.encodeMsg(
        activity?.retreat()
          ? NetMsgId.joint_drill_retreat_succeed_ack
          : NetMsgId.joint_drill_retreat_failed_ack
      );
    },
  });

  handlers.set(NetMsgId.joint_drill_settle_req, {
    async handle(session, message) {
      const player = session!.player as Player;
      const activity = player.activityManager.getFirstActivity(JointDrillActivity);
      if (!activity) return session!.encodeMsg(NetMsgId.joint_drill_settle_failed_ack);
      const req = fromBinary(JointDrillSettleReqSchema, message);
      const score = await activity.settle(req.Time, req.Damage, true);
      if (!score) return session!.encodeMsg(NetMsgId.joint_drill_settle_failed_ack);
      if (req.Events) player.achievementManager.handleClientEvents(req.Events);
      const rsp = score.toProto();
      rsp.Items = [...score.rewards.entries()].map(([Tid, Qty]) => create(ItemTplSchema, { Tid, Qty }));
      return session!.encodeMessage(NetMsgId.joint_drill_settle_succeed_ack, JointDrillSettleSchema, rsp);
    },
  });

  handlers.set(NetMsgId.joint_drill_sweep_req, {
    handle(session, message) {
      const activity = (session!.player as Player).activityManager.getFirstActivity(JointDrillActivity);
      if (!activity) return session!.encodeMsg(NetMsgId.joint_drill_sweep_failed_ack);
      const req = fromBinary(JointDrillSweepReqSchema, message);
      const change = activity.sweep(req.LevelId, req.Count);
      if (!change) return session!.encodeMsg(NetMsgId.joint_drill_sweep_failed_ack);

      const list = Array.isArray(change.extraData) ? (change.extraData as ItemParamMap[]) : [];
      return session!.encodeMessage(
        NetMsgId.joint_drill_sweep_succeed_ack,
        JointDrillSweepRespSchema,
        create(JointDrillSweepRespSchema, {
          Score: activity.totalScore,
          Change: change.toProto(),
          Rewards: list.map((rewards) =>
            create(ItemTplsSchema, {
              Items: [...rewards.entries()].map(([Tid, Qty]) => create(ItemTplSchema, { Tid, Qty })),
            })
          ),
        })
      );
    },
  });

  handlers.set(NetMsgId.joint_drill_sync_req, {
    handle(session, message) {
      const activity = (session!.player as Player).activityManager.getFirstActivity(JointDrillActivity);
      if (!activity) return session!.encodeMsg(NetMsgId.joint_drill_sync_failed_ack);
      const req = fromBinary(JointDrillSyncReqSchema, message);
      return session!.encodeMsg(
        activity.syncState(req.Floor, req.BossHp, req.BossHpMax, req.Time, req.Damage, req.Record)
          ? NetMsgId.joint_drill_sync_succeed_ack
          : NetMsgId.joint_drill_sync_failed_ack
      );
    },
  });
}
