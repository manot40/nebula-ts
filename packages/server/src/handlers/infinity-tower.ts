import { create, fromBinary } from '@bufbuild/protobuf';
import type { Player } from '@nebula/game';
import { NetMsgId } from '@nebula/proto';
import { InfinityTowerApplyReqSchema } from '@nebula/proto/gen/InfinityTowerApply_pb';
import { InfinityTowerInfoRespSchema } from '@nebula/proto/gen/InfinityTowerInfo_pb';
import { InfinityTowerSeasonInfoRespSchema } from '@nebula/proto/gen/InfinityTowerSeasonInfo_pb';
import { InfinityTowerSeasonLevelApplyReqSchema } from '@nebula/proto/gen/InfinityTowerSeasonLevelApply_pb';
import {
  InfinityTowerSeasonLevelSettleReqSchema,
  InfinityTowerSeasonLevelSettleRespSchema,
} from '@nebula/proto/gen/InfinityTowerSeasonLevelSettle_pb';
import { InfinityTowerSeasonStageStarRewardReceiveReqSchema } from '@nebula/proto/gen/InfinityTowerSeasonStageStarRewardReceive_pb';
import { InfinityTowerSeasonStarRewardReceiveReqSchema } from '@nebula/proto/gen/InfinityTowerSeasonStarRewardReceive_pb';
import {
  InfinityTowerSettleReqSchema,
  InfinityTowerSettleRespSchema,
} from '@nebula/proto/gen/InfinityTowerSettle_pb';
import { ChangeInfoSchema, InfinityTowerLevelInfoSchema, ItemTplSchema } from '@nebula/proto/gen/Public_pb';
import { ItemParamMap } from '@nebula/shared';
import type { HandlerRegistry } from './registry';

/** Registers all 8 Infinity Tower packet handlers. */
export function registerInfinityTowerHandlers(handlers: HandlerRegistry): void {
  handlers.set(NetMsgId.infinity_tower_apply_req, {
    handle(session, message) {
      const req = fromBinary(InfinityTowerApplyReqSchema, message);
      const ok = (session!.player as Player).infinityTowerManager.apply(
        req.LevelId,
        req.Build?.BuildId ?? 0n
      );
      return session!.encodeMsg(
        ok ? NetMsgId.infinity_tower_apply_succeed_ack : NetMsgId.infinity_tower_apply_failed_ack
      );
    },
  });

  handlers.set(NetMsgId.infinity_tower_info_req, {
    handle(session) {
      const player = session!.player as Player;
      const infos = [];
      for (const [id, levelId] of player.progress.infinityTowerLog.entries()) {
        infos.push(create(InfinityTowerLevelInfoSchema, { Id: id, LevelId: levelId }));
      }
      return session!.encodeMessage(
        NetMsgId.infinity_tower_info_succeed_ack,
        InfinityTowerInfoRespSchema,
        create(InfinityTowerInfoRespSchema, {
          BountyLevel: player.infinityTowerManager.getBountyLevel(),
          Infos: infos,
        })
      );
    },
  });

  handlers.set(NetMsgId.infinity_tower_season_info_req, {
    handle(session) {
      const logs = (session!.player as Player).infinityTowerManager.getSeasonLogs();
      return session!.encodeMessage(
        NetMsgId.infinity_tower_season_info_succeed_ack,
        InfinityTowerSeasonInfoRespSchema,
        create(InfinityTowerSeasonInfoRespSchema, {
          Seasons: [...logs.values()].map((l) => l.toProto()),
        })
      );
    },
  });

  handlers.set(NetMsgId.infinity_tower_season_level_apply_req, {
    handle(session, message) {
      const req = fromBinary(InfinityTowerSeasonLevelApplyReqSchema, message);
      const ok = (session!.player as Player).infinityTowerManager.applySeason(
        req.SeasonId,
        req.StageId,
        req.LevelId,
        req.UseBuild?.BuildId ?? 0n,
        req.UseBuild?.Type ?? 0
      );
      return session!.encodeMsg(
        ok
          ? NetMsgId.infinity_tower_season_level_apply_succeed_ack
          : NetMsgId.infinity_tower_season_level_apply_failed_ack
      );
    },
  });

  handlers.set(NetMsgId.infinity_tower_season_level_settle_req, {
    handle(session, message) {
      const player = session!.player as Player;
      const req = fromBinary(InfinityTowerSeasonLevelSettleReqSchema, message);
      const change = player.infinityTowerManager.settleSeason(req.SeasonId, req.Score, req.CostSeconds);
      if (!change) return session!.encodeMsg(NetMsgId.infinity_tower_season_level_settle_failed_ack);

      if (req.Events) player.achievementManager.handleClientEvents(req.Events);

      const items =
        change.extraData instanceof ItemParamMap
          ? [...change.extraData.entries()].map(([Tid, Qty]) => create(ItemTplSchema, { Tid, Qty }))
          : [];

      return session!.encodeMessage(
        NetMsgId.infinity_tower_season_level_settle_succeed_ack,
        InfinityTowerSeasonLevelSettleRespSchema,
        create(InfinityTowerSeasonLevelSettleRespSchema, {
          ChangeInfo: change.toProto(),
          ItemTpls: { Items: items },
        })
      );
    },
  });

  handlers.set(NetMsgId.infinity_tower_season_stage_star_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(InfinityTowerSeasonStageStarRewardReceiveReqSchema, message);
      const change = (session!.player as Player).infinityTowerManager.claimStageStarRewards(
        req.SeasonId,
        req.StageId
      );
      if (!change)
        return session!.encodeMsg(NetMsgId.infinity_tower_season_stage_star_reward_receive_failed_ack);
      return session!.encodeMessage(
        NetMsgId.infinity_tower_season_stage_star_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.infinity_tower_season_star_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(InfinityTowerSeasonStarRewardReceiveReqSchema, message);
      const change = (session!.player as Player).infinityTowerManager.claimSeasonStarRewards(req.SeasonId);
      if (!change) return session!.encodeMsg(NetMsgId.infinity_tower_season_star_reward_receive_failed_ack);
      return session!.encodeMessage(
        NetMsgId.infinity_tower_season_star_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.infinity_tower_settle_req, {
    handle(session, message) {
      const player = session!.player as Player;
      const manager = player.infinityTowerManager;
      const req = fromBinary(InfinityTowerSettleReqSchema, message);
      const level = manager.levelId;
      const build = manager.buildId;
      const change = manager.settle(req.Value);
      if (!change) return session!.encodeMsg(NetMsgId.infinity_tower_settle_failed_ack);

      let nextLevel = level + 1;
      if (!manager.apply(nextLevel, build)) nextLevel = 0;

      if (req.Events) player.achievementManager.handleClientEvents(req.Events);

      const show =
        change.extraData instanceof ItemParamMap
          ? [...change.extraData.entries()].map(([Tid, Qty]) => create(ItemTplSchema, { Tid, Qty }))
          : [];

      return session!.encodeMessage(
        NetMsgId.infinity_tower_settle_succeed_ack,
        InfinityTowerSettleRespSchema,
        create(InfinityTowerSettleRespSchema, {
          NextLevelId: nextLevel,
          BountyLevel: manager.getBountyLevel(),
          Change: change.toProto(),
          Show: show,
        })
      );
    },
  });
}
