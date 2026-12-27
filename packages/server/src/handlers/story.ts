import { create } from '@bufbuild/protobuf';
import { NetMsgId } from '@nebula/proto';
import { ChangeInfoSchema, LastReadSchema } from '@nebula/proto/gen/Public_pb';
import { StoryApplyReqSchema } from '@nebula/proto/gen/StoryApply_pb';
import { StorySetChapterSchema, StorySetInfoRespSchema } from '@nebula/proto/gen/StorySetInfo_pb';
import { StorySetRewardReceiveReqSchema } from '@nebula/proto/gen/StorySetRewardReceive_pb';
import { StorySettleReqSchema } from '@nebula/proto/gen/StorySett_pb';
import type { AppServices } from '../context';
import { onPlayer, type PacketRoute } from '../packet/route';

export function storyRoutes(deps: AppServices): PacketRoute[] {
  return [
    onPlayer(NetMsgId.player_last_read_update_req, LastReadSchema, ({ session, player, req }) => {
      player.storyManager.updateLastRead(req);
      return session.encodeMsg(NetMsgId.player_last_read_update_succeed_ack);
    }),

    onPlayer(NetMsgId.story_apply_req, StoryApplyReqSchema, ({ session, player, req }) => {
      player.storyManager.apply(req.Idx);
      return session.encodeMsg(NetMsgId.story_apply_succeed_ack);
    }),

    onPlayer(NetMsgId.story_settle_req, StorySettleReqSchema, ({ session, player, req }) => {
      const change = player.storyManager.settle(req.List, req.Evidences);
      if (req.Events) {
        player.achievementManager.handleClientEvents(req.Events);
      }
      return session.encodeMessage(NetMsgId.story_settle_succeed_ack, ChangeInfoSchema, change.toProto());
    }),

    onPlayer(NetMsgId.story_set_info_req, ({ session, player }) => {
      const completedSets = player.storyManager.completedSets;
      const chapters = [];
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
      return session.encodeMessage(
        NetMsgId.story_set_info_succeed_ack,
        StorySetInfoRespSchema,
        create(StorySetInfoRespSchema, { Chapters: chapters })
      );
    }),

    onPlayer(
      NetMsgId.story_set_reward_receive_req,
      StorySetRewardReceiveReqSchema,
      ({ session, player, req }) => {
        const changes = player.storyManager.settleSet(req.ChapterId, req.SectionId);
        return session.encodeMessage(
          NetMsgId.story_set_reward_receive_succeed_ack,
          ChangeInfoSchema,
          changes.toProto()
        );
      }
    ),
  ];
}
