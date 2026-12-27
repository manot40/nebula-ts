import { create } from '@bufbuild/protobuf';
import { toItemTpls } from '@nebula/game';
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
import { ChangeInfoSchema, InfinityTowerLevelInfoSchema } from '@nebula/proto/gen/Public_pb';
import { ItemParamMap } from '@nebula/shared';
import { onPlayer, type PacketRoute } from '../packet/route';

/** Registers all 8 Infinity Tower packet handlers. */
export const infinityTowerRoutes: readonly PacketRoute[] = [
  onPlayer(NetMsgId.infinity_tower_apply_req, InfinityTowerApplyReqSchema, ({ session, player, req }) => {
    const ok = player.infinityTowerManager.apply(req.LevelId, req.Build?.BuildId ?? 0n);
    return session.encodeMsg(
      ok ? NetMsgId.infinity_tower_apply_succeed_ack : NetMsgId.infinity_tower_apply_failed_ack
    );
  }),

  onPlayer(NetMsgId.infinity_tower_info_req, ({ session, player }) => {
    const infos = [];
    for (const [id, levelId] of player.progress.infinityTowerLog.entries()) {
      infos.push(create(InfinityTowerLevelInfoSchema, { Id: id, LevelId: levelId }));
    }
    return session.encodeMessage(
      NetMsgId.infinity_tower_info_succeed_ack,
      InfinityTowerInfoRespSchema,
      create(InfinityTowerInfoRespSchema, {
        BountyLevel: player.infinityTowerManager.getBountyLevel(),
        Infos: infos,
      })
    );
  }),

  onPlayer(NetMsgId.infinity_tower_season_info_req, ({ session, player }) => {
    const logs = player.infinityTowerManager.getSeasonLogs();
    return session.encodeMessage(
      NetMsgId.infinity_tower_season_info_succeed_ack,
      InfinityTowerSeasonInfoRespSchema,
      create(InfinityTowerSeasonInfoRespSchema, {
        Seasons: [...logs.values()].map((l) => l.toProto()),
      })
    );
  }),

  onPlayer(
    NetMsgId.infinity_tower_season_level_apply_req,
    InfinityTowerSeasonLevelApplyReqSchema,
    ({ session, player, req }) => {
      const ok = player.infinityTowerManager.applySeason(
        req.SeasonId,
        req.StageId,
        req.LevelId,
        req.UseBuild?.BuildId ?? 0n,
        req.UseBuild?.Type ?? 0
      );
      return session.encodeMsg(
        ok
          ? NetMsgId.infinity_tower_season_level_apply_succeed_ack
          : NetMsgId.infinity_tower_season_level_apply_failed_ack
      );
    }
  ),

  onPlayer(
    NetMsgId.infinity_tower_season_level_settle_req,
    InfinityTowerSeasonLevelSettleReqSchema,
    ({ session, player, req }) => {
      const change = player.infinityTowerManager.settleSeason(req.SeasonId, req.Score, req.CostSeconds);
      if (!change) return session.encodeMsg(NetMsgId.infinity_tower_season_level_settle_failed_ack);

      if (req.Events) player.achievementManager.handleClientEvents(req.Events);

      const items = change.extraData instanceof ItemParamMap ? toItemTpls(change.extraData) : [];

      return session.encodeMessage(
        NetMsgId.infinity_tower_season_level_settle_succeed_ack,
        InfinityTowerSeasonLevelSettleRespSchema,
        create(InfinityTowerSeasonLevelSettleRespSchema, {
          ChangeInfo: change.toProto(),
          ItemTpls: { Items: items },
        })
      );
    }
  ),

  onPlayer(
    NetMsgId.infinity_tower_season_stage_star_reward_receive_req,
    InfinityTowerSeasonStageStarRewardReceiveReqSchema,
    ({ session, player, req }) => {
      const change = player.infinityTowerManager.claimStageStarRewards(req.SeasonId, req.StageId);
      if (!change)
        return session.encodeMsg(NetMsgId.infinity_tower_season_stage_star_reward_receive_failed_ack);
      return session.encodeMessage(
        NetMsgId.infinity_tower_season_stage_star_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    }
  ),

  onPlayer(
    NetMsgId.infinity_tower_season_star_reward_receive_req,
    InfinityTowerSeasonStarRewardReceiveReqSchema,
    ({ session, player, req }) => {
      const change = player.infinityTowerManager.claimSeasonStarRewards(req.SeasonId);
      if (!change) return session.encodeMsg(NetMsgId.infinity_tower_season_star_reward_receive_failed_ack);
      return session.encodeMessage(
        NetMsgId.infinity_tower_season_star_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    }
  ),

  onPlayer(NetMsgId.infinity_tower_settle_req, InfinityTowerSettleReqSchema, ({ session, player, req }) => {
    const manager = player.infinityTowerManager;
    const level = manager.levelId;
    const build = manager.buildId;
    const change = manager.settle(req.Value);
    if (!change) return session.encodeMsg(NetMsgId.infinity_tower_settle_failed_ack);

    let nextLevel = level + 1;
    if (!manager.apply(nextLevel, build)) nextLevel = 0;

    if (req.Events) player.achievementManager.handleClientEvents(req.Events);

    const show = change.extraData instanceof ItemParamMap ? toItemTpls(change.extraData) : [];

    return session.encodeMessage(
      NetMsgId.infinity_tower_settle_succeed_ack,
      InfinityTowerSettleRespSchema,
      create(InfinityTowerSettleRespSchema, {
        NextLevelId: nextLevel,
        BountyLevel: manager.getBountyLevel(),
        Change: change.toProto(),
        Show: show,
      })
    );
  }),
];
