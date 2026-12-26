import { create } from '@bufbuild/protobuf';
import { NetMsgId, decodeMessage } from '@nebula/proto';
import { GuideMissionInfoSchema } from '@nebula/proto/gen/GuideMissionInfoOuterClass_pb';
import { GuideMissionQuestRewardReceiveReqSchema } from '@nebula/proto/gen/GuideMissionQuestRewardReceive_pb';
import { ChangeInfoSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { AssistGroupRewardRespSchema } from '@nebula/proto/gen/QuestAssistGroupRewardReceive_pb';
import { AssistQuestReceiveReqSchema } from '@nebula/proto/gen/QuestAssistRewardReceive_pb';
import { QuestDailyActiveRewardReceiveRespSchema } from '@nebula/proto/gen/QuestDailyActiveRewardRecevie_pb';
import { TourGuideQuestRewardRespSchema } from '@nebula/proto/gen/QuestTourGuideRewardReceive_pb';
import { TourGuideQuestGroupRewardRespSchema } from '@nebula/proto/gen/QuestTowerGuideGroupRewardReceive_pb';
import { getPlayer } from './helpers';
import type { NetHandler } from './types';

export function registerQuestHandlers(handlers: Map<number, NetHandler>): void {
  handlers.set(NetMsgId.quest_daily_reward_receive_req, {
    handle(session, message) {
      const req = decodeMessage(UI32Schema, message);
      const change = getPlayer(session).questManager.receiveDailyQuestReward(req.Value);
      if (!change) {
        return session!.encodeMsg(NetMsgId.quest_daily_reward_receive_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.quest_daily_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.quest_daily_active_reward_receive_req, {
    handle(session) {
      const change = getPlayer(session).questManager.claimDailyActiveRewards();
      if (!change) {
        return session!.encodeMsg(NetMsgId.quest_daily_active_reward_receive_failed_ack);
      }
      const ids = Array.isArray(change.extraData) ? (change.extraData as number[]) : [];
      const rsp = create(QuestDailyActiveRewardReceiveRespSchema, {
        Change: change.toProto(),
        ActiveIds: ids,
      });
      return session!.encodeMessage(
        NetMsgId.quest_daily_active_reward_receive_succeed_ack,
        QuestDailyActiveRewardReceiveRespSchema,
        rsp
      );
    },
  });

  handlers.set(NetMsgId.quest_weekly_reward_receive_req, {
    handle(session, message) {
      const req = decodeMessage(UI32Schema, message);
      const change = getPlayer(session).questManager.receiveWeeklyQuestReward(req.Value);
      if (!change) {
        return session!.encodeMsg(NetMsgId.quest_weekly_reward_receive_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.quest_weekly_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.quest_weekly_active_reward_receive_req, {
    handle(session) {
      const change = getPlayer(session).questManager.claimWeeklyActiveRewards();
      if (!change) {
        return session!.encodeMsg(NetMsgId.quest_weekly_active_reward_receive_failed_ack);
      }
      const ids = Array.isArray(change.extraData) ? (change.extraData as number[]) : [];
      const rsp = create(QuestDailyActiveRewardReceiveRespSchema, {
        Change: change.toProto(),
        ActiveIds: ids,
      });
      return session!.encodeMessage(
        NetMsgId.quest_weekly_active_reward_receive_succeed_ack,
        QuestDailyActiveRewardReceiveRespSchema,
        rsp
      );
    },
  });

  handlers.set(NetMsgId.quest_tower_reward_receive_req, {
    handle(session, message) {
      const req = decodeMessage(UI32Schema, message);
      const change = getPlayer(session).questManager.receiveStarTowerQuestReward(req.Value);
      if (!change) {
        return session!.encodeMsg(NetMsgId.quest_tower_reward_receive_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.quest_tower_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.quest_tour_guide_reward_receive_req, {
    handle(session, message) {
      const req = decodeMessage(UI32Schema, message);
      const resp = getPlayer(session).questManager.claimTourGuideQuestReward(req.Value);
      if (!resp) {
        return session!.encodeMsg(NetMsgId.quest_tour_guide_reward_receive_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.quest_tour_guide_reward_receive_succeed_ack,
        TourGuideQuestRewardRespSchema,
        resp
      );
    },
  });

  handlers.set(NetMsgId.quest_tour_guide_group_reward_receive_req, {
    handle(session) {
      const resp = getPlayer(session).questManager.claimTourGuideGroupReward();
      if (!resp) {
        return session!.encodeMsg(NetMsgId.quest_tour_guide_group_reward_receive_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.quest_tour_guide_group_reward_receive_succeed_ack,
        TourGuideQuestGroupRewardRespSchema,
        resp
      );
    },
  });

  handlers.set(NetMsgId.quest_assist_reward_receive_req, {
    handle(session, message) {
      const req = decodeMessage(AssistQuestReceiveReqSchema, message);
      const change = getPlayer(session).questManager.claimAssistQuestReward(req.Group, req.Quest);
      if (!change) {
        return session!.encodeMsg(NetMsgId.quest_assist_reward_receive_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.quest_assist_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.quest_assist_group_reward_receive_req, {
    handle(session, message) {
      const req = decodeMessage(UI32Schema, message);
      const resp = getPlayer(session).questManager.claimAssistGroupReward(req.Value);
      if (!resp) {
        return session!.encodeMsg(NetMsgId.quest_assist_group_reward_receive_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.quest_assist_group_reward_receive_succeed_ack,
        AssistGroupRewardRespSchema,
        resp
      );
    },
  });

  handlers.set(NetMsgId.guide_mission_info_req, {
    handle(session) {
      const rsp = getPlayer(session).questManager.getGuideMissionInfoProto();
      return session!.encodeMessage(
        NetMsgId.guide_mission_info_succeed_ack,
        GuideMissionInfoSchema,
        rsp
      );
    },
  });

  handlers.set(NetMsgId.guide_mission_quest_reward_receive_req, {
    handle(session, message) {
      const req = decodeMessage(GuideMissionQuestRewardReceiveReqSchema, message);
      const change = getPlayer(session).questManager.claimGuideMissionReward(req.QuestId, req.Group);
      if (!change) {
        return session!.encodeMsg(NetMsgId.guide_mission_quest_reward_receive_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.guide_mission_quest_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });
}
