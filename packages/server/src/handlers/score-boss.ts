import { create, fromBinary } from '@bufbuild/protobuf';
import type { Player, ScoreBossModule } from '@nebula/game';
import { NetMsgId } from '@nebula/proto';
import { ChangeInfoSchema, ErrorSchema, ScoreBossLevelSchema } from '@nebula/proto/gen/Public_pb';
import { ScoreBossApplyReqSchema } from '@nebula/proto/gen/ScoreBossApply_pb';
import { ScoreBossInfoSchema } from '@nebula/proto/gen/ScoreBossInfoOuterClass_pb';
import { ScoreBossRankInfoSchema } from '@nebula/proto/gen/ScoreBossRank_pb';
import { ScoreBossSettleReqSchema, ScoreBossSettleRespSchema } from '@nebula/proto/gen/ScoreBossSettle_pb';
import { ScoreBossStarRewardReceiveReqSchema } from '@nebula/proto/gen/ScoreBossStarRewardReceive_pb';
import { getCurrentServerTime } from '@nebula/shared';
import type { HandlerRegistry } from './registry';

export interface ScoreBossHandlerDeps {
  readonly scoreBossModule?: ScoreBossModule | undefined;
}

/** Registers all 5 Score Boss packet handlers. */
export function registerScoreBossHandlers(handlers: HandlerRegistry, deps: ScoreBossHandlerDeps = {}): void {
  handlers.set(NetMsgId.score_boss_apply_req, {
    handle(session, message) {
      const req = fromBinary(ScoreBossApplyReqSchema, message);
      const result = (session!.player as Player).scoreBossManager.apply(req.LevelId, req.BuildId);
      if (!result.ok) {
        return session!.encodeMessage(
          NetMsgId.score_boss_apply_failed_ack,
          ErrorSchema,
          create(ErrorSchema, { Code: result.errorCode })
        );
      }
      return session!.encodeMsg(NetMsgId.score_boss_apply_succeed_ack);
    },
  });

  handlers.set(NetMsgId.score_boss_info_req, {
    async handle(session) {
      const mgr = (session!.player as Player).scoreBossManager;
      const rankEntry = await mgr.loadRankEntry();
      const levels = [];
      if (rankEntry) {
        for (const [id, team] of rankEntry.teams.entries()) {
          levels.push(
            create(ScoreBossLevelSchema, {
              BuildId: BigInt(team.buildId),
              LevelId: id,
              Score: team.levelScore,
              SkillScore: team.skillScore,
              Star: team.stars,
              CharIds: team.characters.map((c) => c.id),
            })
          );
        }
      }

      return session!.encodeMessage(
        NetMsgId.score_boss_info_succeed_ack,
        ScoreBossInfoSchema,
        create(ScoreBossInfoSchema, {
          ControlId: mgr.getControlId(),
          ...(rankEntry
            ? {
                Score: rankEntry.score,
                Star: rankEntry.getStars(),
                Levels: levels,
                StarRewards: [...rankEntry.claimedRewards],
              }
            : {}),
        })
      );
    },
  });

  handlers.set(NetMsgId.score_boss_rank_req, {
    async handle(session) {
      const player = session!.player as Player;
      const selfEntry = await player.scoreBossManager.loadRankEntry();
      const selfProto = selfEntry ? selfEntry.toProto() : undefined;
      const ranking = deps.scoreBossModule ? await deps.scoreBossModule.getRanking() : [];

      if (selfProto) {
        for (const entry of ranking) {
          if (entry.Id === BigInt(player.uid)) {
            selfProto.Rank = entry.Rank;
            break;
          }
        }
      }

      return session!.encodeMessage(
        NetMsgId.score_boss_rank_succeed_ack,
        ScoreBossRankInfoSchema,
        create(ScoreBossRankInfoSchema, {
          LastRefreshTime: BigInt(getCurrentServerTime()),
          ...(selfProto ? { Self: selfProto } : {}),
          Rank: ranking,
          Total: ranking.length,
        })
      );
    },
  });

  handlers.set(NetMsgId.score_boss_settle_req, {
    async handle(session, message) {
      const player = session!.player as Player;
      const req = fromBinary(ScoreBossSettleReqSchema, message);
      const ok = await player.scoreBossManager.settle(req.Star, req.Score, req.SkillScore);
      if (!ok) return session!.encodeMsg(NetMsgId.score_boss_settle_failed_ack);

      if (req.Events) player.achievementManager.handleClientEvents(req.Events);
      return session!.encodeMessage(
        NetMsgId.score_boss_settle_succeed_ack,
        ScoreBossSettleRespSchema,
        create(ScoreBossSettleRespSchema)
      );
    },
  });

  handlers.set(NetMsgId.score_boss_star_reward_receive_req, {
    async handle(session, message) {
      const req = fromBinary(ScoreBossStarRewardReceiveReqSchema, message);
      const change = await (session!.player as Player).scoreBossManager.claimRewards(req.Star);
      return session!.encodeMessage(
        NetMsgId.score_boss_star_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });
}
