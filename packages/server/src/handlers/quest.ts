import { create } from '@bufbuild/protobuf';
import { NetMsgId } from '@nebula/proto';
import { GuideMissionInfoSchema } from '@nebula/proto/gen/GuideMissionInfoOuterClass_pb';
import { GuideMissionQuestRewardReceiveReqSchema } from '@nebula/proto/gen/GuideMissionQuestRewardReceive_pb';
import { ChangeInfoSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { AssistGroupRewardRespSchema } from '@nebula/proto/gen/QuestAssistGroupRewardReceive_pb';
import { AssistQuestReceiveReqSchema } from '@nebula/proto/gen/QuestAssistRewardReceive_pb';
import { QuestDailyActiveRewardReceiveRespSchema } from '@nebula/proto/gen/QuestDailyActiveRewardRecevie_pb';
import { TourGuideQuestRewardRespSchema } from '@nebula/proto/gen/QuestTourGuideRewardReceive_pb';
import { TourGuideQuestGroupRewardRespSchema } from '@nebula/proto/gen/QuestTowerGuideGroupRewardReceive_pb';
import { onPlayer, type PacketRoute } from '../packet/route';

export const questRoutes: readonly PacketRoute[] = [
  onPlayer(NetMsgId.quest_daily_reward_receive_req, UI32Schema, ({ session, player, req }) => {
    const change = player.questManager.receiveDailyQuestReward(req.Value);
    if (!change) {
      return session.encodeMsg(NetMsgId.quest_daily_reward_receive_failed_ack);
    }
    return session.encodeMessage(
      NetMsgId.quest_daily_reward_receive_succeed_ack,
      ChangeInfoSchema,
      change.toProto()
    );
  }),

  onPlayer(NetMsgId.quest_daily_active_reward_receive_req, ({ session, player }) => {
    const change = player.questManager.claimDailyActiveRewards();
    if (!change) {
      return session.encodeMsg(NetMsgId.quest_daily_active_reward_receive_failed_ack);
    }
    const ids = Array.isArray(change.extraData) ? (change.extraData as number[]) : [];
    const rsp = create(QuestDailyActiveRewardReceiveRespSchema, {
      Change: change.toProto(),
      ActiveIds: ids,
    });
    return session.encodeMessage(
      NetMsgId.quest_daily_active_reward_receive_succeed_ack,
      QuestDailyActiveRewardReceiveRespSchema,
      rsp
    );
  }),

  onPlayer(NetMsgId.quest_weekly_reward_receive_req, UI32Schema, ({ session, player, req }) => {
    const change = player.questManager.receiveWeeklyQuestReward(req.Value);
    if (!change) {
      return session.encodeMsg(NetMsgId.quest_weekly_reward_receive_failed_ack);
    }
    return session.encodeMessage(
      NetMsgId.quest_weekly_reward_receive_succeed_ack,
      ChangeInfoSchema,
      change.toProto()
    );
  }),

  onPlayer(NetMsgId.quest_weekly_active_reward_receive_req, ({ session, player }) => {
    const change = player.questManager.claimWeeklyActiveRewards();
    if (!change) {
      return session.encodeMsg(NetMsgId.quest_weekly_active_reward_receive_failed_ack);
    }
    const ids = Array.isArray(change.extraData) ? (change.extraData as number[]) : [];
    const rsp = create(QuestDailyActiveRewardReceiveRespSchema, {
      Change: change.toProto(),
      ActiveIds: ids,
    });
    return session.encodeMessage(
      NetMsgId.quest_weekly_active_reward_receive_succeed_ack,
      QuestDailyActiveRewardReceiveRespSchema,
      rsp
    );
  }),

  onPlayer(NetMsgId.quest_tower_reward_receive_req, UI32Schema, ({ session, player, req }) => {
    const change = player.questManager.receiveStarTowerQuestReward(req.Value);
    if (!change) {
      return session.encodeMsg(NetMsgId.quest_tower_reward_receive_failed_ack);
    }
    return session.encodeMessage(
      NetMsgId.quest_tower_reward_receive_succeed_ack,
      ChangeInfoSchema,
      change.toProto()
    );
  }),

  onPlayer(NetMsgId.quest_tour_guide_reward_receive_req, UI32Schema, ({ session, player, req }) => {
    const resp = player.questManager.claimTourGuideQuestReward(req.Value);
    if (!resp) {
      return session.encodeMsg(NetMsgId.quest_tour_guide_reward_receive_failed_ack);
    }
    return session.encodeMessage(
      NetMsgId.quest_tour_guide_reward_receive_succeed_ack,
      TourGuideQuestRewardRespSchema,
      resp
    );
  }),

  onPlayer(NetMsgId.quest_tour_guide_group_reward_receive_req, ({ session, player }) => {
    const resp = player.questManager.claimTourGuideGroupReward();
    if (!resp) {
      return session.encodeMsg(NetMsgId.quest_tour_guide_group_reward_receive_failed_ack);
    }
    return session.encodeMessage(
      NetMsgId.quest_tour_guide_group_reward_receive_succeed_ack,
      TourGuideQuestGroupRewardRespSchema,
      resp
    );
  }),

  onPlayer(
    NetMsgId.quest_assist_reward_receive_req,
    AssistQuestReceiveReqSchema,
    ({ session, player, req }) => {
      const change = player.questManager.claimAssistQuestReward(req.Group, req.Quest);
      if (!change) {
        return session.encodeMsg(NetMsgId.quest_assist_reward_receive_failed_ack);
      }
      return session.encodeMessage(
        NetMsgId.quest_assist_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    }
  ),

  onPlayer(NetMsgId.quest_assist_group_reward_receive_req, UI32Schema, ({ session, player, req }) => {
    const resp = player.questManager.claimAssistGroupReward(req.Value);
    if (!resp) {
      return session.encodeMsg(NetMsgId.quest_assist_group_reward_receive_failed_ack);
    }
    return session.encodeMessage(
      NetMsgId.quest_assist_group_reward_receive_succeed_ack,
      AssistGroupRewardRespSchema,
      resp
    );
  }),

  onPlayer(NetMsgId.guide_mission_info_req, ({ session, player }) => {
    const rsp = player.questManager.getGuideMissionInfoProto();
    return session.encodeMessage(NetMsgId.guide_mission_info_succeed_ack, GuideMissionInfoSchema, rsp);
  }),

  onPlayer(
    NetMsgId.guide_mission_quest_reward_receive_req,
    GuideMissionQuestRewardReceiveReqSchema,
    ({ session, player, req }) => {
      const change = player.questManager.claimGuideMissionReward(req.QuestId, req.Group);
      if (!change) {
        return session.encodeMsg(NetMsgId.guide_mission_quest_reward_receive_failed_ack);
      }
      return session.encodeMessage(
        NetMsgId.guide_mission_quest_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    }
  ),
];
