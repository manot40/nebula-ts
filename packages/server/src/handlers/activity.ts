import { create, fromBinary } from '@bufbuild/protobuf';
import {
  AvgActivity,
  BdConvertActivity,
  CookieActivity,
  DoubleActivity,
  FollowSocialMediaActivity,
  GingerbreadActivity,
  LevelsActivity,
  LoginRewardActivity,
  MailBindActivity,
  MallLoginActivity,
  MiningActivity,
  PenguinCardActivity,
  PeriodicQuestActivity,
  ShopActivity,
  StoryActivity,
  TaskActivity,
  TowerDefenseActivity,
  TrekkerVersusActivity,
  TrialActivity,
  type ActivityShopInfo,
  type InstanceSettleData,
} from '@nebula/game';
import { toItemTpls } from '@nebula/game';
import { NetMsgId } from '@nebula/proto';
import { ActivityArchiveStoryApplyReqSchema } from '@nebula/proto/gen/ActivityArchiveStoryApply_pb';
import { ActivityArchiveStoryChapterPassReqSchema } from '@nebula/proto/gen/ActivityArchiveStoryChapterPass_pb';
import { ActivityArchiveStorySettleReqSchema } from '@nebula/proto/gen/ActivityArchiveStorySettle_pb';
import { ActivityAvgRewardReceiveReqSchema } from '@nebula/proto/gen/ActivityAvgRewardReceive_pb';
import { ActivityCookieSettleReqSchema } from '@nebula/proto/gen/ActivityCookieSettle_pb';
import { ActivityRespSchema } from '@nebula/proto/gen/ActivityDetail_pb';
import { ActivityDoubleQuestRewardReqSchema } from '@nebula/proto/gen/ActivityDoubleQuestRewardReceive_pb';
import {
  ActivityGingerBreadInfoReqSchema,
  ActivityGingerBreadInfoRespSchema,
} from '@nebula/proto/gen/ActivityGingerbreadInfo_pb';
import {
  ActivityGingerBreadMakeReqSchema,
  ActivityGingerBreadMakeRespSchema,
} from '@nebula/proto/gen/ActivityGingerbreadMake_pb';
import {
  ActivityGingerBreadQuestRewardReceiveReqSchema,
  ActivityGingerBreadQuestRewardReceiveRespSchema,
} from '@nebula/proto/gen/ActivityGingerbreadQuestRewardReceive_pb';
import {
  ActivityGingerBreadTakeReqSchema,
  ActivityGingerBreadTakeRespSchema,
} from '@nebula/proto/gen/ActivityGingerbreadTake_pb';
import { ActivityHistoryStoryApplyReqSchema } from '@nebula/proto/gen/ActivityHistoryStoryApply_pb';
import { ActivityHistoryStorySettleReqSchema } from '@nebula/proto/gen/ActivityHistoryStorySettle_pb';
import { ActivityLevelsApplyReqSchema } from '@nebula/proto/gen/ActivityLevelsApply_pb';
import {
  ActivityLevelsSettleReqSchema,
  ActivityLevelsSettleRespSchema,
} from '@nebula/proto/gen/ActivityLevelsSettle_pb';
import {
  ActivityLevelsSweepReqSchema,
  ActivityLevelsSweepRespSchema,
  ActivityLevelsSweepRewardSchema,
} from '@nebula/proto/gen/ActivityLevelsSweep_pb';
import {
  ActivityMiningApplyReqSchema,
  ActivityMiningApplyRespSchema,
} from '@nebula/proto/gen/ActivityMiningApply_pb';
import {
  ActivityMiningDigReqSchema,
  ActivityMiningDigRespSchema,
} from '@nebula/proto/gen/ActivityMiningDig_pb';
import {
  ActivityMiningMoveToNextLayerReqSchema,
  ActivityMiningMoveToNextLayerRespSchema,
} from '@nebula/proto/gen/ActivityMiningMoveToNextLayer_pb';
import { ActivityMiningQuestRewardReceiveReqSchema } from '@nebula/proto/gen/ActivityMiningQuestRewardReceive_pb';
import { ActivityMiningStoryRewardReceiveReqSchema } from '@nebula/proto/gen/ActivityMiningStoryRewardReceive_pb';
import { ActivityPenguinCardEndlessLevelSaveReqSchema } from '@nebula/proto/gen/ActivityPenguinCardEndlessLevelSave_pb';
import { ActivityPenguinCardSettleReqSchema } from '@nebula/proto/gen/ActivityPenguinCardLevelSettle_pb';
import { ActivityPenguinCardQuestReceiveReqSchema } from '@nebula/proto/gen/ActivityPenguinCardQuestRewardReceive_pb';
import { ActivityPeriodicRewardReqSchema } from '@nebula/proto/gen/ActivityPeriodicRewardReceive_pb';
import { ActivityShareRewardReqSchema } from '@nebula/proto/gen/ActivityShareRewardReceive_pb';
import {
  ActivityShopPurchaseReqSchema,
  ActivityShopPurchaseRespSchema,
} from '@nebula/proto/gen/ActivityShopPurchase_pb';
import { ActivityStoryApplyReqSchema } from '@nebula/proto/gen/ActivityStoryApply_pb';
import { ActivityStorySettleReqSchema } from '@nebula/proto/gen/ActivityStorySettleOuterClass_pb';
import { ActivityTaskRewardReceiveReqSchema } from '@nebula/proto/gen/ActivityTaskRewardReceive_pb';
import { ActivityTowerDefenseLevelSettleReqSchema } from '@nebula/proto/gen/ActivityTowerDefenseLevelSettle_pb';
import { ActivityTowerDefenseQuestReceiveReqSchema } from '@nebula/proto/gen/ActivityTowerDefenseQuestRewardReceive_pb';
import { ActivityTrekkerVersusApplyReqSchema } from '@nebula/proto/gen/ActivityTrekkerVersusApply_pb';
import { ActivityTrekkerVersusIdleRewardReceiveRespSchema } from '@nebula/proto/gen/ActivityTrekkerVersusIdleRewardReceive_pb';
import {
  ActivityTrekkerVersusRankBoostReqSchema,
  ActivityTrekkerVersusRankBoostRespSchema,
} from '@nebula/proto/gen/ActivityTrekkerVersusRankBoost_pb';
import { ActivityTrekkerVersusRewardReceiveRespSchema } from '@nebula/proto/gen/ActivityTrekkerVersusRewardReceive_pb';
import {
  ActivityTrekkerVersusScheduleRewardReceiveReqSchema,
  ActivityTrekkerVersusScheduleRewardReceiveRespSchema,
} from '@nebula/proto/gen/ActivityTrekkerVersusScheduleRewardReceive_pb';
import {
  ActivityTrekkerVersusSettleReqSchema,
  ActivityTrekkerVersusSettleRespSchema,
} from '@nebula/proto/gen/ActivityTrekkerVersusSettle_pb';
import { ActivityTrialRewardReceiveReqSchema } from '@nebula/proto/gen/ActivityTrialRewardReceive_pb';
import { BuildConvertDetailListGetRespSchema } from '@nebula/proto/gen/BuildConvertDetailListGet_pb';
import { BuildConvertGroupRewardReceiveRespSchema } from '@nebula/proto/gen/BuildConvertGroupRewardReceive_pb';
import {
  BuildConvertSubmitReqSchema,
  BuildConvertSubmitRespSchema,
} from '@nebula/proto/gen/BuildConvertSubmit_pb';
import {
  ActivityStoryChapterSchema,
  ChangeInfoSchema,
  TrekkerVersusShowSchema,
  UI32Schema,
} from '@nebula/proto/gen/Public_pb';
import type { ItemParamMap } from '@nebula/shared';
import { getPlayer } from './helpers';
import type { HandlerRegistry, HandlerRegistryDependencies } from './registry';

/** Registers all 45 Activity packet handlers. */
export function registerActivityHandlers(handlers: HandlerRegistry, deps: HandlerRegistryDependencies): void {
  handlers.set(NetMsgId.activity_archive_story_apply_req, {
    handle(session, message) {
      const req = fromBinary(ActivityArchiveStoryApplyReqSchema, message);
      const ok = getPlayer(session).storyManager.applyArchiveStory(req.ActivityId, req.StoryId, req.Build);
      return session!.encodeMsg(
        ok
          ? NetMsgId.activity_archive_story_apply_succeed_ack
          : NetMsgId.activity_archive_story_apply_failed_ack
      );
    },
  });

  handlers.set(NetMsgId.activity_archive_story_chapter_pass_req, {
    handle(session, message) {
      const req = fromBinary(ActivityArchiveStoryChapterPassReqSchema, message);
      if (getPlayer(session).storyManager.resolveArchiveChapterId(req.ChapterId) === 0) {
        return session!.encodeMsg(NetMsgId.activity_archive_story_chapter_pass_failed_ack);
      }
      return session!.encodeMsg(NetMsgId.activity_archive_story_chapter_pass_succeed_ack);
    },
  });

  handlers.set(NetMsgId.activity_archive_story_info_req, {
    handle(session, message) {
      const req = fromBinary(UI32Schema, message);
      const proto = getPlayer(session).storyManager.getArchiveChapterProto(req.Value);
      if (!proto) return session!.encodeMsg(NetMsgId.activity_archive_story_info_failed_ack);
      return session!.encodeMessage(
        NetMsgId.activity_archive_story_info_succeed_ack,
        ActivityStoryChapterSchema,
        proto
      );
    },
  });

  handlers.set(NetMsgId.activity_archive_story_settle_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = fromBinary(ActivityArchiveStorySettleReqSchema, message);
      const change = player.storyManager.settleArchiveStory(req.ActivityId, req.List, req.Evidences);
      if (!change) return session!.encodeMsg(NetMsgId.activity_archive_story_settle_failed_ack);
      if (req.Events) player.achievementManager.handleClientEvents(req.Events);
      return session!.encodeMessage(
        NetMsgId.activity_archive_story_settle_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.activity_avg_reward_receive_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = fromBinary(ActivityAvgRewardReceiveReqSchema, message);
      const activity = player.activityManager.getActivity(AvgActivity, req.ActivityId);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_avg_reward_receive_failed_ack);
      const change = activity.claimLevel(req.LevelId);
      if (!change) return session!.encodeMsg(NetMsgId.activity_avg_reward_receive_failed_ack);
      if (req.Events) player.achievementManager.handleClientEvents(req.Events);
      return session!.encodeMessage(
        NetMsgId.activity_avg_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.activity_cookie_settle_req, {
    handle(session, message) {
      const req = fromBinary(ActivityCookieSettleReqSchema, message);
      const activity = getPlayer(session).activityManager.getActivity(CookieActivity, req.ActivityId);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_cookie_settle_failed_ack);
      const change = activity.settle(req.LevelId, req.Score);
      if (!change) return session!.encodeMsg(NetMsgId.activity_cookie_settle_failed_ack);
      if (!change.isEmpty()) {
        return session!.encodeMessage(
          NetMsgId.activity_cookie_settle_succeed_ack,
          ChangeInfoSchema,
          change.toProto()
        );
      }
      return session!.encodeMsg(NetMsgId.activity_cookie_settle_succeed_ack);
    },
  });

  handlers.set(NetMsgId.build_convert_detail_list_get_req, {
    handle(session) {
      const details = [...getPlayer(session).starTowerManager.getBuilds().values()].map((b) => b.toProto());
      return session!.encodeMessage(
        NetMsgId.build_convert_detail_list_get_succeed_ack,
        BuildConvertDetailListGetRespSchema,
        create(BuildConvertDetailListGetRespSchema, { Details: details })
      );
    },
  });

  handlers.set(NetMsgId.build_convert_submit_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = fromBinary(BuildConvertSubmitReqSchema, message);
      const activity = player.activityManager.getActivity(BdConvertActivity, req.ActivityId);
      if (!activity || req.BuildIds.length === 0) {
        return session!.encodeMsg(NetMsgId.build_convert_submit_failed_ack);
      }
      const uniqueIds = new Set(req.BuildIds);
      if (uniqueIds.size !== req.BuildIds.length) {
        return session!.encodeMsg(NetMsgId.build_convert_submit_failed_ack);
      }
      const res = activity.submit(req.ContentId, req.BuildIds.length, (change) => {
        for (const id of req.BuildIds) {
          const b = player.starTowerManager.getBuildById(id);
          if (!b || b.lock) return false;
        }
        for (const id of req.BuildIds) {
          player.starTowerManager.deleteBuild(id, change);
        }
        return true;
      });
      if (!res) return session!.encodeMsg(NetMsgId.build_convert_submit_failed_ack);
      return session!.encodeMessage(
        NetMsgId.build_convert_submit_succeed_ack,
        BuildConvertSubmitRespSchema,
        create(BuildConvertSubmitRespSchema, {
          Change: res.change.toProto(),
          AwardItems: toItemTpls(res.awards),
          Number: res.number,
        })
      );
    },
  });

  handlers.set(NetMsgId.build_convert_group_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(UI32Schema, message);
      const activity = getPlayer(session).activityManager.getActivity(BdConvertActivity, req.Value);
      if (!activity) return session!.encodeMsg(NetMsgId.build_convert_group_reward_receive_failed_ack);
      const res = activity.claimGroupRewards();
      if (!res) return session!.encodeMsg(NetMsgId.build_convert_group_reward_receive_failed_ack);
      return session!.encodeMessage(
        NetMsgId.build_convert_group_reward_receive_succeed_ack,
        BuildConvertGroupRewardReceiveRespSchema,
        create(BuildConvertGroupRewardReceiveRespSchema, {
          Ids: res.ids,
          Change: res.change.toProto(),
          AwardItems: toItemTpls(res.awards),
        })
      );
    },
  });

  handlers.set(NetMsgId.activity_double_quest_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(ActivityDoubleQuestRewardReqSchema, message);
      const activity = getPlayer(session).activityManager.getActivity(DoubleActivity, req.ActivityId);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_double_quest_reward_receive_failed_ack);
      const change = activity.claimQuest(req.QuestId);
      if (!change) return session!.encodeMsg(NetMsgId.activity_double_quest_reward_receive_failed_ack);
      return session!.encodeMessage(
        NetMsgId.activity_double_quest_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.activity_mail_bind_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(UI32Schema, message);
      const activity = getPlayer(session).activityManager.getActivity(MailBindActivity, req.Value);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_mail_bind_reward_receive_failed_ack);
      const change = activity.claim();
      if (!change) return session!.encodeMsg(NetMsgId.activity_mail_bind_reward_receive_failed_ack);
      return session!.encodeMessage(
        NetMsgId.activity_mail_bind_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.activity_periodic_final_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(UI32Schema, message);
      const activity = getPlayer(session).activityManager.getActivity(PeriodicQuestActivity, req.Value);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_periodic_final_reward_receive_failed_ack);
      const change = activity.claimFinalReward();
      if (!change) return session!.encodeMsg(NetMsgId.activity_periodic_final_reward_receive_failed_ack);
      return session!.encodeMessage(
        NetMsgId.activity_periodic_final_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.activity_periodic_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(ActivityPeriodicRewardReqSchema, message);
      const activity = getPlayer(session).activityManager.getActivity(PeriodicQuestActivity, req.ActivityId);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_periodic_reward_receive_failed_ack);
      const change = activity.claimQuest(req.QuestId);
      if (!change) return session!.encodeMsg(NetMsgId.activity_periodic_reward_receive_failed_ack);
      return session!.encodeMessage(
        NetMsgId.activity_periodic_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.activity_detail_req, {
    handle(session) {
      const player = getPlayer(session);
      const list = [...player.activityManager.activities.values()].map((a) => a.toMsgProto());
      return session!.encodeMessage(
        NetMsgId.activity_detail_succeed_ack,
        ActivityRespSchema,
        create(ActivityRespSchema, { List: list })
      );
    },
  });

  handlers.set(NetMsgId.activity_ginger_bread_info_req, {
    handle(session, message) {
      const req = fromBinary(ActivityGingerBreadInfoReqSchema, message);
      const activity = getPlayer(session).activityManager.getActivity(GingerbreadActivity, req.ActivityId);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_ginger_bread_info_failed_ack);
      return session!.encodeMessage(
        NetMsgId.activity_ginger_bread_info_succeed_ack,
        ActivityGingerBreadInfoRespSchema,
        activity.buildInfoProto()
      );
    },
  });

  handlers.set(NetMsgId.activity_ginger_bread_make_req, {
    handle(session, message) {
      const req = fromBinary(ActivityGingerBreadMakeReqSchema, message);
      const activity = getPlayer(session).activityManager.getActivity(GingerbreadActivity, req.ActivityId);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_ginger_bread_make_failed_ack);
      const rsp = activity.make(req.Plate, req.Idx);
      if (!rsp) return session!.encodeMsg(NetMsgId.activity_ginger_bread_make_failed_ack);
      return session!.encodeMessage(
        NetMsgId.activity_ginger_bread_make_succeed_ack,
        ActivityGingerBreadMakeRespSchema,
        rsp
      );
    },
  });

  handlers.set(NetMsgId.activity_ginger_bread_quest_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(ActivityGingerBreadQuestRewardReceiveReqSchema, message);
      const activity = getPlayer(session).activityManager.getActivity(GingerbreadActivity, req.ActivityId);
      if (!activity)
        return session!.encodeMsg(NetMsgId.activity_ginger_bread_quest_reward_receive_failed_ack);
      const rsp = activity.claimQuestReward(req.QuestId);
      if (!rsp) return session!.encodeMsg(NetMsgId.activity_ginger_bread_quest_reward_receive_failed_ack);
      return session!.encodeMessage(
        NetMsgId.activity_ginger_bread_quest_reward_receive_succeed_ack,
        ActivityGingerBreadQuestRewardReceiveRespSchema,
        rsp
      );
    },
  });

  handlers.set(NetMsgId.activity_ginger_bread_take_req, {
    handle(session, message) {
      const req = fromBinary(ActivityGingerBreadTakeReqSchema, message);
      const activity = getPlayer(session).activityManager.getActivity(GingerbreadActivity, req.ActivityId);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_ginger_bread_take_failed_ack);
      const rsp = activity.take(req.Plate, req.PosIdx);
      if (!rsp) return session!.encodeMsg(NetMsgId.activity_ginger_bread_take_failed_ack);
      return session!.encodeMessage(
        NetMsgId.activity_ginger_bread_take_succeed_ack,
        ActivityGingerBreadTakeRespSchema,
        rsp
      );
    },
  });

  handlers.set(NetMsgId.activity_history_story_apply_req, {
    handle(session, message) {
      const req = fromBinary(ActivityHistoryStoryApplyReqSchema, message);
      const ok = getPlayer(session).storyManager.applyArchiveStory(req.ActivityId, req.StoryId, req.Build);
      return session!.encodeMsg(
        ok
          ? NetMsgId.activity_history_story_apply_succeed_ack
          : NetMsgId.activity_history_story_apply_failed_ack
      );
    },
  });

  handlers.set(NetMsgId.activity_history_story_settle_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = fromBinary(ActivityHistoryStorySettleReqSchema, message);
      const change = player.storyManager.settleArchiveStory(req.ActivityId, req.List, req.Evidences);
      if (!change) return session!.encodeMsg(NetMsgId.activity_history_story_settle_failed_ack);
      if (req.Events) player.achievementManager.handleClientEvents(req.Events);
      return session!.encodeMessage(
        NetMsgId.activity_history_story_settle_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.activity_levels_apply_req, {
    handle(session, message) {
      const req = fromBinary(ActivityLevelsApplyReqSchema, message);
      const activity = getPlayer(session).activityManager.getActivity(LevelsActivity, req.ActivityId);
      if (!activity || !activity.apply(req.LevelId, req.Build?.BuildId ?? 0n)) {
        return session!.encodeMsg(NetMsgId.activity_levels_apply_failed_ack);
      }
      return session!.encodeMsg(NetMsgId.activity_levels_apply_succeed_ack);
    },
  });

  handlers.set(NetMsgId.activity_levels_settle_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = fromBinary(ActivityLevelsSettleReqSchema, message);
      const activity = player.activityManager.getActivity(LevelsActivity, req.ActivityId);
      if (!activity || !activity.level) return session!.encodeMsg(NetMsgId.activity_levels_settle_failed_ack);

      const change = activity.settle(req.Star);
      if (!change) return session!.encodeMsg(NetMsgId.activity_levels_settle_failed_ack);
      const settleData = change.extraData as InstanceSettleData;
      if (req.Events) player.achievementManager.handleClientEvents(req.Events);

      return session!.encodeMessage(
        NetMsgId.activity_levels_settle_succeed_ack,
        ActivityLevelsSettleRespSchema,
        create(ActivityLevelsSettleRespSchema, {
          Exp: settleData.exp,
          ChangeInfo: change.toProto(),
          Fixed: toItemTpls(settleData.rewards),
          First: toItemTpls(settleData.firstRewards),
        })
      );
    },
  });

  handlers.set(NetMsgId.activity_levels_sweep_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = fromBinary(ActivityLevelsSweepReqSchema, message);
      const activity = player.activityManager.getActivity(LevelsActivity, req.ActivityId);
      const data = deps.gameData?.activityLevelsLevelDataTable.get(req.LevelId);
      if (!activity || !data) return session!.encodeMsg(NetMsgId.activity_levels_sweep_failed_ack);

      const change = activity.sweep(data, req.Times);
      if (!change) return session!.encodeMsg(NetMsgId.activity_levels_sweep_failed_ack);
      if (req.Events) player.achievementManager.handleClientEvents(req.Events);

      const list = Array.isArray(change.extraData) ? (change.extraData as ItemParamMap[]) : [];
      return session!.encodeMessage(
        NetMsgId.activity_levels_sweep_succeed_ack,
        ActivityLevelsSweepRespSchema,
        create(ActivityLevelsSweepRespSchema, {
          ChangeInfo: change.toProto(),
          Rewards: list.map((rewards) =>
            create(ActivityLevelsSweepRewardSchema, {
              Exp: data.EnergyConsume,
              AwardItems: toItemTpls(rewards),
            })
          ),
        })
      );
    },
  });

  handlers.set(NetMsgId.activity_login_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(UI32Schema, message);
      const activity = getPlayer(session).activityManager.getActivity(LoginRewardActivity, req.Value);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_login_reward_receive_failed_ack);
      const change = activity.claim();
      return session!.encodeMessage(
        NetMsgId.activity_login_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.activity_malllogin_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(UI32Schema, message);
      const activity = getPlayer(session).activityManager.getActivity(MallLoginActivity, req.Value);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_malllogin_reward_receive_failed_ack);
      const change = activity.claim();
      return session!.encodeMessage(
        NetMsgId.activity_malllogin_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.activity_penguin_card_endless_level_save_req, {
    handle(session, message) {
      const req = fromBinary(ActivityPenguinCardEndlessLevelSaveReqSchema, message);
      const levelDef = deps.gameData?.activityPenguinCardLevelDataTable.get(req.LevelId);
      const activity = levelDef
        ? getPlayer(session).activityManager.getActivity(PenguinCardActivity, levelDef.ActivityId)
        : null;
      if (!levelDef || !activity) {
        return session!.encodeMsg(NetMsgId.activity_penguin_card_endless_level_save_failed_ack);
      }
      activity.saveEndless(req.LevelId, req.Score, req.Data);
      return session!.encodeMsg(NetMsgId.activity_penguin_card_endless_level_save_succeed_ack);
    },
  });

  handlers.set(NetMsgId.activity_penguin_card_level_settle_req, {
    handle(session, message) {
      const req = fromBinary(ActivityPenguinCardSettleReqSchema, message);
      const levelDef = deps.gameData?.activityPenguinCardLevelDataTable.get(req.LevelId);
      // Keep returning succeed_ack when inactive/unknown for existing disabled-activity behavior.
      const activity = levelDef
        ? getPlayer(session).activityManager.getActivity(PenguinCardActivity, levelDef.ActivityId)
        : null;
      if (activity) {
        activity.settleLevel(req.LevelId, req.Star, req.Score, req.Difficulty);
      }
      return session!.encodeMsg(NetMsgId.activity_penguin_card_level_settle_succeed_ack);
    },
  });

  handlers.set(NetMsgId.activity_penguin_card_quest_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(ActivityPenguinCardQuestReceiveReqSchema, message);
      const activity = getPlayer(session).activityManager.getActivity(PenguinCardActivity, req.ActivityId);
      if (!activity) {
        return session!.encodeMsg(NetMsgId.activity_penguin_card_quest_reward_receive_failed_ack);
      }
      const change = activity.claimQuests(req.GroupId, req.QuestId);
      if (!change) {
        return session!.encodeMsg(NetMsgId.activity_penguin_card_quest_reward_receive_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.activity_penguin_card_quest_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.activity_share_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(ActivityShareRewardReqSchema, message);
      const activity = getPlayer(session).activityManager.getActivity(
        FollowSocialMediaActivity,
        req.ActivityId
      );
      if (!activity) return session!.encodeMsg(NetMsgId.activity_share_reward_receive_failed_ack);
      const change = activity.claimChannel(req.ChannelId);
      if (!change) return session!.encodeMsg(NetMsgId.activity_share_reward_receive_failed_ack);
      return session!.encodeMessage(
        NetMsgId.activity_share_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.activity_shop_purchase_req, {
    handle(session, message) {
      const req = fromBinary(ActivityShopPurchaseReqSchema, message);
      const activity = getPlayer(session).activityManager.getActivity(ShopActivity, req.ActivityId);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_shop_purchase_failed_ack);
      const change = activity.buy(req.ShopId, req.GoodsId, req.Number);
      if (!change) return session!.encodeMsg(NetMsgId.activity_shop_purchase_failed_ack);
      const shop = change.extraData as ActivityShopInfo;
      return session!.encodeMessage(
        NetMsgId.activity_shop_purchase_succeed_ack,
        ActivityShopPurchaseRespSchema,
        create(ActivityShopPurchaseRespSchema, {
          Change: change.toProto(),
          PurchasedNumber: req.Number,
          Shop: shop.toProto(req.ShopId),
        })
      );
    },
  });

  handlers.set(NetMsgId.activity_story_apply_req, {
    handle(session, message) {
      const req = fromBinary(ActivityStoryApplyReqSchema, message);
      const activity = getPlayer(session).activityManager.getActivity(StoryActivity, req.ActivityId);
      if (!activity || !activity.apply(req.StoryId, req.Build?.BuildId ?? 0n)) {
        return session!.encodeMsg(NetMsgId.activity_story_apply_failed_ack);
      }
      return session!.encodeMsg(NetMsgId.activity_story_apply_succeed_ack);
    },
  });

  handlers.set(NetMsgId.activity_story_settle_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = fromBinary(ActivityStorySettleReqSchema, message);
      const activity = player.activityManager.getActivity(StoryActivity, req.ActivityId);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_story_settle_failed_ack);
      const change = activity.settle(req.List, req.Evidences);
      if (req.Events) player.achievementManager.handleClientEvents(req.Events);
      return session!.encodeMessage(
        NetMsgId.activity_story_settle_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.activity_task_group_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(UI32Schema, message);
      const group = deps.gameData?.activityTaskGroupDataTable.get(req.Value);
      if (!group) return session!.encodeMsg(NetMsgId.activity_task_group_reward_receive_failed_ack);
      const activity = getPlayer(session).activityManager.getActivity(TaskActivity, group.ActivityId);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_task_group_reward_receive_failed_ack);
      const change = activity.claimGroup(group.Id);
      if (!change) return session!.encodeMsg(NetMsgId.activity_task_group_reward_receive_failed_ack);
      return session!.encodeMessage(
        NetMsgId.activity_task_group_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.activity_task_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(ActivityTaskRewardReceiveReqSchema, message);
      const task = deps.gameData?.activityTaskDataTable.get(req.QuestId);
      const group = deps.gameData?.activityTaskGroupDataTable.get(
        task ? task.ActivityTaskGroupId : req.GroupId
      );
      if (!group) return session!.encodeMsg(NetMsgId.activity_task_reward_receive_failed_ack);
      const activity = getPlayer(session).activityManager.getActivity(TaskActivity, group.ActivityId);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_task_reward_receive_failed_ack);
      const change = activity.claimTasks(req.GroupId, req.TabType, req.QuestId);
      if (!change) return session!.encodeMsg(NetMsgId.activity_task_reward_receive_failed_ack);
      return session!.encodeMessage(
        NetMsgId.activity_task_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.activity_tower_defense_level_apply_req, {
    handle(session) {
      return session!.encodeMsg(NetMsgId.activity_tower_defense_level_apply_succeed_ack);
    },
  });

  handlers.set(NetMsgId.activity_tower_defense_level_settle_req, {
    handle(session, message) {
      const req = fromBinary(ActivityTowerDefenseLevelSettleReqSchema, message);
      const activity = getPlayer(session).activityManager.getFirstActivity(TowerDefenseActivity);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_tower_defense_level_settle_failed_ack);
      const change = activity.settleLevel(req.LevelId, req.Star);
      if (!change.isEmpty()) {
        return session!.encodeMessage(
          NetMsgId.activity_tower_defense_level_settle_succeed_ack,
          ChangeInfoSchema,
          change.toProto()
        );
      }
      return session!.encodeMsg(NetMsgId.activity_tower_defense_level_settle_succeed_ack);
    },
  });

  handlers.set(NetMsgId.activity_tower_defense_quest_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(ActivityTowerDefenseQuestReceiveReqSchema, message);
      const activity = getPlayer(session).activityManager.getActivity(TowerDefenseActivity, req.ActivityId);
      if (!activity) {
        return session!.encodeMsg(NetMsgId.activity_tower_defense_quest_reward_receive_failed_ack);
      }
      const change = activity.claimQuests(req.GroupId, req.QuestId);
      if (!change) {
        return session!.encodeMsg(NetMsgId.activity_tower_defense_quest_reward_receive_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.activity_tower_defense_quest_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.activity_trekker_versus_apply_req, {
    handle(session, message) {
      const req = fromBinary(ActivityTrekkerVersusApplyReqSchema, message);
      const activity = getPlayer(session).activityManager.getActivity(TrekkerVersusActivity, req.ActivityId);
      if (!activity || !req.Build || !activity.apply(req.Build, req.AffixIds)) {
        return session!.encodeMsg(NetMsgId.activity_trekker_versus_apply_failed_ack);
      }
      return session!.encodeMsg(NetMsgId.activity_trekker_versus_apply_succeed_ack);
    },
  });

  handlers.set(NetMsgId.activity_trekker_versus_idle_refresh_req, {
    handle(session, message) {
      const req = fromBinary(UI32Schema, message);
      const activity = getPlayer(session).activityManager.getActivity(TrekkerVersusActivity, req.Value);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_trekker_versus_idle_refresh_failed_ack);
      return session!.encodeMessage(
        NetMsgId.activity_trekker_versus_idle_refresh_succeed_ack,
        TrekkerVersusShowSchema,
        activity.getShowProto()
      );
    },
  });

  handlers.set(NetMsgId.activity_trekker_versus_idle_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(UI32Schema, message);
      const activity = getPlayer(session).activityManager.getActivity(TrekkerVersusActivity, req.Value);
      if (!activity)
        return session!.encodeMsg(NetMsgId.activity_trekker_versus_idle_reward_receive_failed_ack);
      const rsp = activity.claimIdleRewards();
      if (!rsp) return session!.encodeMsg(NetMsgId.activity_trekker_versus_idle_reward_receive_failed_ack);
      return session!.encodeMessage(
        NetMsgId.activity_trekker_versus_idle_reward_receive_succeed_ack,
        ActivityTrekkerVersusIdleRewardReceiveRespSchema,
        rsp
      );
    },
  });

  handlers.set(NetMsgId.activity_trekker_versus_rank_boost_req, {
    handle(session, message) {
      const req = fromBinary(ActivityTrekkerVersusRankBoostReqSchema, message);
      const activity = getPlayer(session).activityManager.getActivity(TrekkerVersusActivity, req.ActivityId);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_trekker_versus_rank_boost_failed_ack);
      const rsp = activity.rankBoost(req.Items);
      if (!rsp) return session!.encodeMsg(NetMsgId.activity_trekker_versus_rank_boost_failed_ack);
      return session!.encodeMessage(
        NetMsgId.activity_trekker_versus_rank_boost_succeed_ack,
        ActivityTrekkerVersusRankBoostRespSchema,
        rsp
      );
    },
  });

  handlers.set(NetMsgId.activity_trekker_versus_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(UI32Schema, message);
      const activity = getPlayer(session).activityManager.getFirstActivity(TrekkerVersusActivity);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_trekker_versus_reward_receive_failed_ack);
      const rsp = activity.claimQuestReward(req.Value);
      if (!rsp) return session!.encodeMsg(NetMsgId.activity_trekker_versus_reward_receive_failed_ack);
      return session!.encodeMessage(
        NetMsgId.activity_trekker_versus_reward_receive_succeed_ack,
        ActivityTrekkerVersusRewardReceiveRespSchema,
        rsp
      );
    },
  });

  handlers.set(NetMsgId.activity_trekker_versus_schedule_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(ActivityTrekkerVersusScheduleRewardReceiveReqSchema, message);
      const activity = getPlayer(session).activityManager.getActivity(TrekkerVersusActivity, req.ActivityId);
      if (!activity)
        return session!.encodeMsg(NetMsgId.activity_trekker_versus_schedule_reward_receive_failed_ack);
      const rsp = activity.claimScheduleReward(req.ScheduleType);
      if (!rsp)
        return session!.encodeMsg(NetMsgId.activity_trekker_versus_schedule_reward_receive_failed_ack);
      return session!.encodeMessage(
        NetMsgId.activity_trekker_versus_schedule_reward_receive_succeed_ack,
        ActivityTrekkerVersusScheduleRewardReceiveRespSchema,
        rsp
      );
    },
  });

  handlers.set(NetMsgId.activity_trekker_versus_settle_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = fromBinary(ActivityTrekkerVersusSettleReqSchema, message);
      const activity = player.activityManager.getActivity(TrekkerVersusActivity, req.ActivityId);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_trekker_versus_settle_failed_ack);
      activity.settle(req.Passed);
      if (req.Events) player.achievementManager.handleClientEvents(req.Events);
      return session!.encodeMessage(
        NetMsgId.activity_trekker_versus_settle_succeed_ack,
        ActivityTrekkerVersusSettleRespSchema,
        create(ActivityTrekkerVersusSettleRespSchema, { Show: activity.getShowProto() })
      );
    },
  });

  handlers.set(NetMsgId.activity_mining_apply_req, {
    handle(session, message) {
      const req = fromBinary(ActivityMiningApplyReqSchema, message);
      const activity = getPlayer(session).activityManager.getActivity(MiningActivity, req.ActivityId);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_mining_apply_failed_ack);
      return session!.encodeMessage(
        NetMsgId.activity_mining_apply_succeed_ack,
        ActivityMiningApplyRespSchema,
        activity.apply()
      );
    },
  });

  handlers.set(NetMsgId.activity_mining_dig_req, {
    handle(session, message) {
      const req = fromBinary(ActivityMiningDigReqSchema, message);
      const activity = getPlayer(session).activityManager.getActivity(MiningActivity, req.ActivityId);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_mining_dig_failed_ack);
      const rsp = activity.dig(req.GridId);
      if (!rsp) return session!.encodeMsg(NetMsgId.activity_mining_dig_failed_ack);
      return session!.encodeMessage(
        NetMsgId.activity_mining_dig_succeed_ack,
        ActivityMiningDigRespSchema,
        rsp
      );
    },
  });

  handlers.set(NetMsgId.activity_mining_move_to_next_layer_req, {
    handle(session, message) {
      const req = fromBinary(ActivityMiningMoveToNextLayerReqSchema, message);
      const activity = getPlayer(session).activityManager.getActivity(MiningActivity, req.ActivityId);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_mining_move_to_next_layer_failed_ack);
      const rsp = activity.moveToNextLayer();
      if (!rsp) return session!.encodeMsg(NetMsgId.activity_mining_move_to_next_layer_failed_ack);
      return session!.encodeMessage(
        NetMsgId.activity_mining_move_to_next_layer_succeed_ack,
        ActivityMiningMoveToNextLayerRespSchema,
        rsp
      );
    },
  });

  handlers.set(NetMsgId.activity_mining_story_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(ActivityMiningStoryRewardReceiveReqSchema, message);
      const activity = getPlayer(session).activityManager.getActivity(MiningActivity, req.ActivityId);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_mining_story_reward_receive_failed_ack);
      const change = activity.claimStory(req.StoryId);
      if (!change) return session!.encodeMsg(NetMsgId.activity_mining_story_reward_receive_failed_ack);
      return session!.encodeMessage(
        NetMsgId.activity_mining_story_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.activity_mining_quest_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(ActivityMiningQuestRewardReceiveReqSchema, message);
      const activity = getPlayer(session).activityManager.getActivity(MiningActivity, req.ActivityId);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_mining_quest_reward_receive_failed_ack);
      const change = activity.claimQuest(req.QuestId, req.GroupId);
      if (!change) return session!.encodeMsg(NetMsgId.activity_mining_quest_reward_receive_failed_ack);
      return session!.encodeMessage(
        NetMsgId.activity_mining_quest_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.activity_trial_reward_receive_req, {
    handle(session, message) {
      const req = fromBinary(ActivityTrialRewardReceiveReqSchema, message);
      const activity = getPlayer(session).activityManager.getActivity(TrialActivity, req.ActivityId);
      if (!activity) return session!.encodeMsg(NetMsgId.activity_trial_reward_receive_failed_ack);
      const change = activity.claimReward(req.GroupId);
      return session!.encodeMessage(
        NetMsgId.activity_trial_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });
}
