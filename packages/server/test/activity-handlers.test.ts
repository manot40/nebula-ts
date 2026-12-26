import { describe, expect, test } from 'bun:test';
import { create } from '@bufbuild/protobuf';
import {
  GingerbreadActivity,
  LevelsActivity,
  LoginRewardActivity,
  ShopActivity,
  StarTowerBuild,
  TaskActivity,
  TowerDefenseActivity,
  TrekkerVersusActivity,
  TrialActivity,
} from '@nebula/game';
import { NetMsgId } from '@nebula/proto';
import { ActivityRespSchema } from '@nebula/proto/gen/ActivityDetail_pb';
import {
  ActivityGingerBreadInfoReqSchema,
  ActivityGingerBreadInfoRespSchema,
} from '@nebula/proto/gen/ActivityGingerbreadInfo_pb';
import { ActivityGingerBreadMakeReqSchema } from '@nebula/proto/gen/ActivityGingerbreadMake_pb';
import { ActivityGingerBreadQuestRewardReceiveReqSchema } from '@nebula/proto/gen/ActivityGingerbreadQuestRewardReceive_pb';
import {
  ActivityGingerBreadTakeReqSchema,
  ActivityGingerBreadTakeRespSchema,
} from '@nebula/proto/gen/ActivityGingerbreadTake_pb';
import { ActivityLevelsApplyReqSchema } from '@nebula/proto/gen/ActivityLevelsApply_pb';
import { ActivityLevelsSettleReqSchema } from '@nebula/proto/gen/ActivityLevelsSettle_pb';
import {
  ActivityLevelsSweepReqSchema,
  ActivityLevelsSweepRespSchema,
} from '@nebula/proto/gen/ActivityLevelsSweep_pb';
import { ActivityPenguinCardSettleReqSchema } from '@nebula/proto/gen/ActivityPenguinCardLevelSettle_pb';
import { ActivityShopPurchaseReqSchema } from '@nebula/proto/gen/ActivityShopPurchase_pb';
import { ActivityTaskRewardReceiveReqSchema } from '@nebula/proto/gen/ActivityTaskRewardReceive_pb';
import { ActivityTowerDefenseLevelSettleReqSchema } from '@nebula/proto/gen/ActivityTowerDefenseLevelSettle_pb';
import { ActivityTrekkerVersusApplyReqSchema } from '@nebula/proto/gen/ActivityTrekkerVersusApply_pb';
import { ActivityTrekkerVersusRankBoostReqSchema } from '@nebula/proto/gen/ActivityTrekkerVersusRankBoost_pb';
import { ActivityTrekkerVersusScheduleRewardReceiveReqSchema } from '@nebula/proto/gen/ActivityTrekkerVersusScheduleRewardReceive_pb';
import { ActivityTrekkerVersusSettleReqSchema } from '@nebula/proto/gen/ActivityTrekkerVersusSettle_pb';
import { ActivityTrialRewardReceiveReqSchema } from '@nebula/proto/gen/ActivityTrialRewardReceive_pb';
import { ItemInfoSchema, UI32Schema, UseBuildSchema } from '@nebula/proto/gen/Public_pb';
import { JOINT_DRILL_TICKET_ID } from '@nebula/shared';
import { PacketTestHarness } from './harness';

describe('ActivityHandlersTest', () => {
  test('relog does not refill spent Joint Drill tickets', async () => {
    const client = await PacketTestHarness.createClient();
    expect(client.player.inventory.getResourceCount(JOINT_DRILL_TICKET_ID)).toBe(3);

    client.player.inventory.removeItem(JOINT_DRILL_TICKET_ID, 1);
    expect(client.player.inventory.getResourceCount(JOINT_DRILL_TICKET_ID)).toBe(2);

    await client.relog();
    expect(client.player.inventory.getResourceCount(JOINT_DRILL_TICKET_ID)).toBe(2);
  });

  test('activity_detail_req and penguin card settle handler', async () => {
    const client = await PacketTestHarness.createClient();
    const detailResp = await client.send(NetMsgId.activity_detail_req);
    expect(detailResp.msgId).toBe(NetMsgId.activity_detail_succeed_ack);
    const list = detailResp.parse(ActivityRespSchema).List;
    expect(list.length).toBeGreaterThan(0);
    expect(list.some((a) => a.Id === 400021)).toBe(true);

    // PenguinCard 800001 is disabled by default; TS safely returns succeed_ack without NPE
    const penguinResp = await client.send(
      NetMsgId.activity_penguin_card_level_settle_req,
      ActivityPenguinCardSettleReqSchema,
      { LevelId: 1, Star: 3, Score: 100 }
    );
    expect(penguinResp.msgId).toBe(NetMsgId.activity_penguin_card_level_settle_succeed_ack);
  });

  test('trial reward claim persists across relog and rejects duplicate grant', async () => {
    const client = await PacketTestHarness.createClient();
    const trialCtrl = client.runtime.gameData.trialControlDataTable.get(700136);
    expect(trialCtrl).toBeDefined();
    const groupId = trialCtrl!.GroupIds[0]!;
    const group = client.runtime.gameData.trialGroupDataTable.get(groupId);
    expect(group).toBeDefined();

    const firstReward = [...group!.rewards.entries()][0];
    expect(firstReward).toBeDefined();
    const before = client.player.inventory.getResourceCount(firstReward![0]);

    const claim = await client.send(
      NetMsgId.activity_trial_reward_receive_req,
      ActivityTrialRewardReceiveReqSchema,
      { ActivityId: 700136, GroupId: groupId }
    );
    expect(claim.msgId).toBe(NetMsgId.activity_trial_reward_receive_succeed_ack);
    expect(client.player.inventory.getResourceCount(firstReward![0])).toBe(before + firstReward![1]);

    // Duplicate returns succeed_ack without extra reward
    const dup = await client.send(
      NetMsgId.activity_trial_reward_receive_req,
      ActivityTrialRewardReceiveReqSchema,
      { ActivityId: 700136, GroupId: groupId }
    );
    expect(dup.msgId).toBe(NetMsgId.activity_trial_reward_receive_succeed_ack);
    expect(client.player.inventory.getResourceCount(firstReward![0])).toBe(before + firstReward![1]);

    await client.relog();
    const trial = client.player.activityManager.getActivity(TrialActivity, 700136);
    expect(trial?.completed).toContain(groupId);
  });

  test('gingerbread info, make, take, quest claim and relog persistence', async () => {
    const client = await PacketTestHarness.createClient();
    const gd = client.runtime.gameData;
    const ctrl = gd.gingerbreadControlDataTable.get(400021);
    expect(ctrl).toBeDefined();

    // Insufficient material fails
    expect(
      (
        await client.send(NetMsgId.activity_ginger_bread_make_req, ActivityGingerBreadMakeReqSchema, {
          ActivityId: 400021,
          Plate: 1,
          Idx: 1,
        })
      ).msgId
    ).toBe(NetMsgId.activity_ginger_bread_make_failed_ack);

    client.player.inventory.addItem(ctrl!.ItemId, 5);
    const makeResp = await client.send(
      NetMsgId.activity_ginger_bread_make_req,
      ActivityGingerBreadMakeReqSchema,
      { ActivityId: 400021, Plate: 1, Idx: 1 }
    );
    expect(makeResp.msgId).toBe(NetMsgId.activity_ginger_bread_make_succeed_ack);

    const takeResp = await client.send(
      NetMsgId.activity_ginger_bread_take_req,
      ActivityGingerBreadTakeReqSchema,
      { ActivityId: 400021, Plate: 1, PosIdx: [1] }
    );
    expect(takeResp.msgId).toBe(NetMsgId.activity_ginger_bread_take_succeed_ack);
    expect(takeResp.parse(ActivityGingerBreadTakeRespSchema).TotalScore).toBeGreaterThan(0);

    const infoResp = await client.send(
      NetMsgId.activity_ginger_bread_info_req,
      ActivityGingerBreadInfoReqSchema,
      { ActivityId: 400021 }
    );
    expect(infoResp.msgId).toBe(NetMsgId.activity_ginger_bread_info_succeed_ack);
    const totalScore = infoResp.parse(ActivityGingerBreadInfoRespSchema).Score;
    expect(totalScore).toBeGreaterThan(0);

    // Invalid quest id rejected
    expect(
      (
        await client.send(
          NetMsgId.activity_ginger_bread_quest_reward_receive_req,
          ActivityGingerBreadQuestRewardReceiveReqSchema,
          { ActivityId: 400021, QuestId: 9999999 }
        )
      ).msgId
    ).toBe(NetMsgId.activity_ginger_bread_quest_reward_receive_failed_ack);

    await client.relog();
    const gb = client.player.activityManager.getActivity(GingerbreadActivity, 400021);
    expect(gb?.score).toBe(totalScore);
  });

  test('levels apply, settle, sweep and relog persistence', async () => {
    const client = await PacketTestHarness.createClient();
    const level = [...client.runtime.gameData.activityLevelsLevelDataTable].find(
      (l) => l.ActivityId === 2010501
    );
    expect(level).toBeDefined();

    const build = new StarTowerBuild(client.player.starTowerManager);
    client.player.starTowerManager.addBuild(build);
    const buildId = build.uid;

    // Missing build rejected
    expect(
      (
        await client.send(NetMsgId.activity_levels_apply_req, ActivityLevelsApplyReqSchema, {
          ActivityId: 2010501,
          LevelId: level!.Id,
          Build: create(UseBuildSchema, { BuildId: 999999n }),
        })
      ).msgId
    ).toBe(NetMsgId.activity_levels_apply_failed_ack);

    expect(
      (
        await client.send(NetMsgId.activity_levels_apply_req, ActivityLevelsApplyReqSchema, {
          ActivityId: 2010501,
          LevelId: level!.Id,
          Build: create(UseBuildSchema, { BuildId: buildId }),
        })
      ).msgId
    ).toBe(NetMsgId.activity_levels_apply_succeed_ack);

    // Ensure enough energy for settle + sweep
    client.player.inventory.addItem(11, Math.max(0, level!.EnergyConsume * 3));
    const settleResp = await client.send(NetMsgId.activity_levels_settle_req, ActivityLevelsSettleReqSchema, {
      ActivityId: 2010501,
      Star: 3,
    });
    expect(settleResp.msgId).toBe(NetMsgId.activity_levels_settle_succeed_ack);

    const sweepResp = await client.send(NetMsgId.activity_levels_sweep_req, ActivityLevelsSweepReqSchema, {
      ActivityId: 2010501,
      LevelId: level!.Id,
      Times: 1,
    });
    expect(sweepResp.msgId).toBe(NetMsgId.activity_levels_sweep_succeed_ack);
    expect(sweepResp.parse(ActivityLevelsSweepRespSchema).Rewards.length).toBe(1);

    await client.relog();
    const lvAct = client.player.activityManager.getActivity(LevelsActivity, 2010501);
    expect(lvAct?.levels.get(level!.Id)?.star).toBe(3);
  });

  test('task reward and task group reward claim persist across relog', async () => {
    const client = await PacketTestHarness.createClient();
    const taskAct = client.player.activityManager.getActivity(TaskActivity, 2010503);
    expect(taskAct).not.toBeNull();
    const firstTask = [...taskAct!.quests.values()][0];
    expect(firstTask).toBeDefined();
    const taskDef = client.runtime.gameData.activityTaskDataTable.get(firstTask!.id);
    expect(taskDef).toBeDefined();
    const groupDef = client.runtime.gameData.activityTaskGroupDataTable.get(taskDef!.ActivityTaskGroupId);
    expect(groupDef).toBeDefined();

    // Unfinished task claim fails
    expect(
      (
        await client.send(NetMsgId.activity_task_reward_receive_req, ActivityTaskRewardReceiveReqSchema, {
          GroupId: taskDef!.ActivityTaskGroupId,
          TabType: groupDef!.TaskTabType,
          QuestId: firstTask!.id,
        })
      ).msgId
    ).toBe(NetMsgId.activity_task_reward_receive_failed_ack);

    // Mark task complete and claim
    firstTask!.curProgress = firstTask!.maxProgress;
    expect(
      (
        await client.send(NetMsgId.activity_task_reward_receive_req, ActivityTaskRewardReceiveReqSchema, {
          GroupId: taskDef!.ActivityTaskGroupId,
          TabType: groupDef!.TaskTabType,
          QuestId: firstTask!.id,
        })
      ).msgId
    ).toBe(NetMsgId.activity_task_reward_receive_succeed_ack);

    // Group claim succeeds only once all tasks in group are claimed
    for (const q of taskAct!.quests.values()) {
      const def = client.runtime.gameData.activityTaskDataTable.get(q.id);
      if (def?.ActivityTaskGroupId === taskDef!.ActivityTaskGroupId) {
        q.curProgress = q.maxProgress;
        q.claimed = true;
      }
    }
    expect(
      (
        await client.send(NetMsgId.activity_task_group_reward_receive_req, UI32Schema, {
          Value: taskDef!.ActivityTaskGroupId,
        })
      ).msgId
    ).toBe(NetMsgId.activity_task_group_reward_receive_succeed_ack);

    await client.relog();
    const reloaded = client.player.activityManager.getActivity(TaskActivity, 2010503);
    expect(reloaded?.quests.get(firstTask!.id)?.claimed).toBe(true);
    expect(reloaded?.completedGroups.has(taskDef!.ActivityTaskGroupId)).toBe(true);
  });

  test('trekker versus handlers: idle refresh, apply, settle, quest, schedule, rank boost', async () => {
    const client = await PacketTestHarness.createClient();
    const tv = client.player.activityManager.getActivity(TrekkerVersusActivity, 600005);
    expect(tv).not.toBeNull();
    const ctrl = client.runtime.gameData.travelerDuelChallengeControlDataTable.get(600005);
    expect(ctrl).toBeDefined();

    // Idle refresh & idle reward receive
    expect(
      (await client.send(NetMsgId.activity_trekker_versus_idle_refresh_req, UI32Schema, { Value: 600005 }))
        .msgId
    ).toBe(NetMsgId.activity_trekker_versus_idle_refresh_succeed_ack);
    const idleResp = await client.send(NetMsgId.activity_trekker_versus_idle_reward_receive_req, UI32Schema, {
      Value: 600005,
    });
    expect([
      NetMsgId.activity_trekker_versus_idle_reward_receive_succeed_ack,
      NetMsgId.activity_trekker_versus_idle_reward_receive_failed_ack,
    ]).toContain(idleResp.msgId);

    // Apply & settle
    const build = new StarTowerBuild(client.player.starTowerManager);
    client.player.starTowerManager.addBuild(build);
    expect(
      (
        await client.send(NetMsgId.activity_trekker_versus_apply_req, ActivityTrekkerVersusApplyReqSchema, {
          ActivityId: 600005,
          LevelId: 1,
          Build: create(UseBuildSchema, { BuildId: build.uid }),
          AffixIds: [],
        })
      ).msgId
    ).toBe(NetMsgId.activity_trekker_versus_apply_succeed_ack);
    expect(
      (
        await client.send(NetMsgId.activity_trekker_versus_settle_req, ActivityTrekkerVersusSettleReqSchema, {
          ActivityId: 600005,
          Time: 30,
          Passed: true,
        })
      ).msgId
    ).toBe(NetMsgId.activity_trekker_versus_settle_succeed_ack);

    // Unready quest/schedule/empty rank boost fail cleanly
    const firstQuestId = [...tv!.quests.keys()][0]!;
    expect(
      (
        await client.send(NetMsgId.activity_trekker_versus_reward_receive_req, UI32Schema, {
          Value: firstQuestId,
        })
      ).msgId
    ).toBe(NetMsgId.activity_trekker_versus_reward_receive_failed_ack);
    expect(
      (
        await client.send(
          NetMsgId.activity_trekker_versus_schedule_reward_receive_req,
          ActivityTrekkerVersusScheduleRewardReceiveReqSchema,
          { ActivityId: 600005, ScheduleType: 99 }
        )
      ).msgId
    ).toBe(NetMsgId.activity_trekker_versus_schedule_reward_receive_failed_ack);
    expect(
      (
        await client.send(
          NetMsgId.activity_trekker_versus_rank_boost_req,
          ActivityTrekkerVersusRankBoostReqSchema,
          { ActivityId: 600005, Items: [create(ItemInfoSchema, { Tid: 999999, Qty: 1 })] }
        )
      ).msgId
    ).toBe(NetMsgId.activity_trekker_versus_rank_boost_failed_ack);
  });

  test('shop purchase, login reward and tower defense on dedicated runtime', async () => {
    const rt = await PacketTestHarness.createRuntime();
    rt.activityModule.activities.push(1010004, 301011, 102001);
    const client = await PacketTestHarness.createClient(rt);

    // Shop purchase
    const shop = client.player.activityManager.getActivity(ShopActivity, 1010004);
    expect(shop).not.toBeNull();
    const shopId = [...shop!.shops.keys()][0]!;
    const shopDef = rt.gameData.activityShopDataTable.get(shopId)!;
    const goods = [...shopDef.goods.values()][0]!;
    // Insufficient currency fails
    expect(
      (
        await client.send(NetMsgId.activity_shop_purchase_req, ActivityShopPurchaseReqSchema, {
          ActivityId: 1010004,
          ShopId: shopId,
          GoodsId: goods.Id,
          Number: 1,
        })
      ).msgId
    ).toBe(NetMsgId.activity_shop_purchase_failed_ack);
    client.player.inventory.addItem(shopDef.CurrencyItemId, goods.Price);
    expect(
      (
        await client.send(NetMsgId.activity_shop_purchase_req, ActivityShopPurchaseReqSchema, {
          ActivityId: 1010004,
          ShopId: shopId,
          GoodsId: goods.Id,
          Number: 1,
        })
      ).msgId
    ).toBe(NetMsgId.activity_shop_purchase_succeed_ack);

    // Login reward
    const loginAct = client.player.activityManager.getActivity(LoginRewardActivity, 301011);
    expect(loginAct).not.toBeNull();
    expect(
      (await client.send(NetMsgId.activity_login_reward_receive_req, UI32Schema, { Value: 301011 })).msgId
    ).toBe(NetMsgId.activity_login_reward_receive_succeed_ack);
    expect(loginAct!.actual).toBe(1);

    // Tower defense apply & settle
    const tdLevel = [...rt.gameData.towerDefenseLevelDataTable][0]!;
    expect((await client.send(NetMsgId.activity_tower_defense_level_apply_req)).msgId).toBe(
      NetMsgId.activity_tower_defense_level_apply_succeed_ack
    );
    expect(
      (
        await client.send(
          NetMsgId.activity_tower_defense_level_settle_req,
          ActivityTowerDefenseLevelSettleReqSchema,
          { LevelId: tdLevel.Id, Star: 3 }
        )
      ).msgId
    ).toBe(NetMsgId.activity_tower_defense_level_settle_succeed_ack);

    await client.relog();
    expect(
      client.player.activityManager
        .getActivity(ShopActivity, 1010004)
        ?.shops.get(shopId)
        ?.getBoughtCount(goods.Id)
    ).toBe(1);
    expect(client.player.activityManager.getActivity(LoginRewardActivity, 301011)?.actual).toBe(1);
    expect(
      client.player.activityManager.getActivity(TowerDefenseActivity, 102001)?.completedStages.get(tdLevel.Id)
    ).toBe(3);
  });
});
