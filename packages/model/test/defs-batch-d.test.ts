import { describe, expect, test } from 'bun:test';
import { DataTable, QuestCondition, QuestType } from '../src/defs';
import { DormQuestParamDef } from '../src/defs/custom';
import { DormQuestDef, DormQuestGroupDef, DormRewardDef } from '../src/defs/dorm';
import { DemonAdvanceDef, SignInDef, WorldClassDef } from '../src/defs/misc';
import {
  ActivityDef,
  ActivityGoodsDef,
  ActivityLevelsLevelDef,
  ActivityShopDef,
  ActivityTaskDef,
  GingerbreadQuestDef,
  JointDrillControlDef,
  JointDrillLevelDef,
  JointDrillQuestDef,
  type ActivityCoreDefContext,
} from '../src/defs/activity-core';
import { SoldierShopLevelDef, SoldierStoryPersonalityOptionDef } from '../src/defs/soldier';
import {
  TravelerDuelChallengeControlDef,
  TravelerDuelChallengeQuestDef,
  TravelerDuelHotValueRewardsDef,
} from '../src/defs/traveler-duel';
import {
  AssistQuestDef,
  GuideMissionChapterDef,
  GuideMissionQuestDef,
  TourGuideQuestDef,
} from '../src/defs/guide-tour-assist';

describe('Batch D: dorm, misc, activity-core, soldier, traveler-duel, guide-tour-assist', () => {
  test('Dorm defs validate room unlock conditions and attach quest params', () => {
    const reward = Object.assign(new DormRewardDef(), {
      Id: 1,
      Conditions: '[[1, 701001]]',
    });
    reward.onLoad();
    expect(reward.isUnlocked(new Set([701001]))).toBe(true);
    expect(reward.isUnlocked(new Set([701002]))).toBe(false);

    const quest = Object.assign(new DormQuestDef(), { Id: 10, Reward1: 1, RewardQty1: 100 });
    quest.onLoad();
    quest.setParams(
      Object.assign(new DormQuestParamDef(), {
        Id: 10,
        CompleteCond: 163,
        CondParams: [1, 701001],
      })
    );
    expect(quest.getQuestType()).toBe(QuestType.Dorm);
    expect(quest.getCompleteCondParams()).toEqual([1, 701001]);
    expect(quest.rewards.get(1)).toBe(100);

    const qg = Object.assign(new DormQuestGroupDef(), { Id: 1, Item1: 2, Qty1: 50 });
    qg.onLoad();
    expect(qg.rewards.get(2)).toBe(50);
  });

  test('Misc defs parse WorldClass rewards, DemonAdvance maxLevel, and SignIn composite key', () => {
    const wc = Object.assign(new WorldClassDef(), { Id: 5, Reward: '{"2":100}' });
    wc.onLoad();
    expect(wc.rewards.get(2)).toBe(100);

    const demon = Object.assign(new DemonAdvanceDef(), {
      Id: 1,
      LevelRange: [1, 20],
      Item1: 1,
      Qty1: 500,
    });
    demon.onLoad();
    expect(demon.getMaxLevel()).toBe(20);
    expect(demon.rewards.get(1)).toBe(500);

    const sign = Object.assign(new SignInDef(), { Group: 2, Day: 7 });
    expect(sign.getId()).toBe((2 << 16) + 7);
  });

  test('Activity core defs link goods into shop and parse JointDrill/Gingerbread/ActivityLevels', () => {
    const shopTable = new DataTable<ActivityShopDef>();
    const gd: ActivityCoreDefContext = { activityShopDataTable: shopTable };

    const act = Object.assign(new ActivityDef(), {
      Id: 1,
      ActivityType: 2,
      StartTime: '2025-10-20T00:00:00+00:00',
      EndTime: '2025-10-21T00:00:00+00:00',
    });
    act.onLoad();
    expect(act.startTimeSec).toBe(1760918400);

    const shop = Object.assign(new ActivityShopDef(), { Id: 300 });
    shop.onLoad();
    shopTable.add(shop);

    const goods = Object.assign(new ActivityGoodsDef(), {
      Id: 301,
      ShopId: 300,
      ItemId: 2,
      ItemQuantity: 5,
    });
    goods.onLoad(gd);
    expect(shop.goods.get(301)).toBe(goods);
    expect(goods.items.get(2)).toBe(5);

    const task = Object.assign(new ActivityTaskDef(), { Id: 1, Tid1: 2, Qty1: 10 });
    task.onLoad();
    task.setParam(42);
    expect(task.param).toBe(42);
    expect(task.rewards.get(2)).toBe(10);

    expect(Object.assign(new JointDrillControlDef(), { Id: 1, Type: 2 }).isMode2()).toBe(true);
    const jdLevel = Object.assign(new JointDrillLevelDef(), {
      Id: 1,
      RewardPreview: '[[1,10,20,0],[2,1,1]]',
    });
    jdLevel.onLoad();
    expect(jdLevel.rewards[0]?.max).toBe(20);
    expect(jdLevel.firstRewards[0]?.id).toBe(2);

    const jdQuest = Object.assign(new JointDrillQuestDef(), {
      Id: 1,
      CompleteCondParams: '[50000]',
      AwardItemTid1: 2,
      AwardItemNum1: 10,
    });
    jdQuest.onLoad();
    expect(jdQuest.getGoal()).toBe(50000);

    const al = Object.assign(new ActivityLevelsLevelDef(), {
      Id: 1,
      CompleteRewardPreview: '[[1,5,1]]',
    });
    al.onLoad();
    expect(al.firstRewards[0]?.id).toBe(1);

    const gb = Object.assign(new GingerbreadQuestDef(), {
      Id: 1,
      CompleteCondParams: '[10, 900]',
    });
    gb.onLoad();
    expect(gb.targetScore).toBe(900);
  });

  test('Soldier, TravelerDuel, and Guide/Tour/Assist defs match exact Java rules', () => {
    const sl = Object.assign(new SoldierShopLevelDef(), { Level: 3, Rarity2: 40, Rarity5: 5 });
    expect(sl.rarityWeight(2)).toBe(40);
    expect(sl.rarityWeight(5)).toBe(5);
    expect(sl.rarityWeight(9)).toBe(0);

    const opt = Object.assign(new SoldierStoryPersonalityOptionDef(), { Id: 120305 });
    expect(opt.getRulePrefix()).toBe(12);
    expect(opt.getSubgroup()).toBe(3);

    const tdc = Object.assign(new TravelerDuelChallengeControlDef(), {
      Id: 1,
      OpenTime: '2025-10-20T00:00:00+00:00',
      EndTime: '2025-10-26T23:59:59+00:00',
    });
    tdc.onLoad();
    expect(tdc.showDays).toBe(7);

    const tdq = Object.assign(new TravelerDuelChallengeQuestDef(), {
      Id: 1,
      CompleteCondParams: '[3, 4]',
      AwardItemTid1: 2,
      AwardItemNum1: 20,
    });
    tdq.onLoad();
    expect(tdq.condParams).toEqual([3, 4]);
    expect(tdq.rewards.get(2)).toBe(20);

    const hv = Object.assign(new TravelerDuelHotValueRewardsDef(), {
      Id: 1,
      ItemId1: 2,
      ItemQty1: 15,
    });
    hv.onLoad();
    expect(hv.rewards.get(2)).toBe(15);

    const gmc = Object.assign(new GuideMissionChapterDef(), {
      Id: 1,
      UnlockTime: '2025-10-20T00:00:00+00:00',
    });
    gmc.onLoad();
    expect(gmc.unlockTimestamp).toBe(1760918400);

    const gmq = Object.assign(new GuideMissionQuestDef(), {
      Id: 1,
      CompleteCond: QuestCondition.StoryClear,
      CompleteParams: '[1001]',
      ClientCompleteCount: 1,
      Reward1Tid: 2,
      Reward1Qty: 30,
      Reward2Tid: 1,
      Reward2Qqty: 500, // Exact JSON typo preserved from GuideMissionQuest.json
    });
    gmq.onLoad();
    expect(gmq.getQuestType()).toBe(QuestType.GuideMission);
    expect(gmq.getCompleteCondParams()).toEqual([1, 1001]);
    expect(gmq.rewards.get(1)).toBe(500);

    const tg = Object.assign(new TourGuideQuestDef(), { Id: 1, Reward1: 2, RewardQty1: 5 });
    tg.onLoad();
    expect(tg.getCompleteCondParams()).toEqual([1]);

    const aq = Object.assign(new AssistQuestDef(), { Id: 2, Item1: 2, Qty1: 5 });
    aq.onLoad();
    expect(aq.getCompleteCondParams()).toEqual([1]);
  });
});
