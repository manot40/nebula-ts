import { create } from '@bufbuild/protobuf';
import type { GameData } from '@nebula/model';
import { NetMsgId, decodeMessage } from '@nebula/proto';
import { ChangeInfoSchema, LastReadSchema } from '@nebula/proto/gen/Public_pb';
import { StoryApplyReqSchema } from '@nebula/proto/gen/StoryApply_pb';
import { StorySetChapterSchema, StorySetInfoRespSchema } from '@nebula/proto/gen/StorySetInfo_pb';
import { StorySetRewardReceiveReqSchema } from '@nebula/proto/gen/StorySetRewardReceive_pb';
import { StorySettleReqSchema } from '@nebula/proto/gen/StorySett_pb';
import { getPlayer } from './helpers';
import type { NetHandler } from './types';

export interface StoryHandlerDeps {
  readonly gameData?: GameData;
}

export function registerStoryHandlers(handlers: Map<number, NetHandler>, deps: StoryHandlerDeps): void {
  handlers.set(NetMsgId.player_last_read_update_req, {
    handle(session, message) {
      const req = decodeMessage(LastReadSchema, message);
      getPlayer(session).storyManager.updateLastRead(req);
      return session!.encodeMsg(NetMsgId.player_last_read_update_succeed_ack);
    },
  });

  handlers.set(NetMsgId.story_apply_req, {
    handle(session, message) {
      const req = decodeMessage(StoryApplyReqSchema, message);
      getPlayer(session).storyManager.apply(req.Idx);
      return session!.encodeMsg(NetMsgId.story_apply_succeed_ack);
    },
  });

  handlers.set(NetMsgId.story_settle_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(StorySettleReqSchema, message);
      const change = player.storyManager.settle(req.List, req.Evidences);
      if (req.Events) {
        player.achievementManager.handleClientEvents(req.Events);
      }
      return session!.encodeMessage(
        NetMsgId.story_settle_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.story_set_info_req, {
    handle(session) {
      const completedSets = getPlayer(session).storyManager.completedSets;
      const chapters = [];
      if (deps.gameData) {
        for (const chapterId of deps.gameData.storySetChapterIds) {
          const index = completedSets.get(chapterId) ?? 0;
          const rewardedIds: number[] = [];
          for (let i = 1; i <= index; i++) {
            rewardedIds.push(chapterId * 100 + i);
          }
          chapters.push(
            create(StorySetChapterSchema, {
              ChapterId: chapterId,
              SectionIndex: index,
              RewardedIds: rewardedIds,
            })
          );
        }
      }
      return session!.encodeMessage(
        NetMsgId.story_set_info_succeed_ack,
        StorySetInfoRespSchema,
        create(StorySetInfoRespSchema, { Chapters: chapters })
      );
    },
  });

  handlers.set(NetMsgId.story_set_reward_receive_req, {
    handle(session, message) {
      const req = decodeMessage(StorySetRewardReceiveReqSchema, message);
      const changes = getPlayer(session).storyManager.settleSet(req.ChapterId, req.SectionId);
      return session!.encodeMessage(
        NetMsgId.story_set_reward_receive_succeed_ack,
        ChangeInfoSchema,
        changes.toProto()
      );
    },
  });
}
