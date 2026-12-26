import { describe, expect, test } from 'bun:test';
import { javaStringHashCode } from '@nebula/shared';
import { AchievementParamCond, DataTable, QuestCondition, QuestType } from '../src/defs';
import { AchievementParamDef } from '../src/defs/custom';
import {
  MallActivityDef,
  MallGemDef,
  MallMonthlyCardDef,
  MallPackageDef,
  MallShopDef,
  MonthlyCardRewardDef,
  ResidentGoodsDef,
  ResidentShopDef,
  type ShopsDefContext,
} from '../src/defs/shops';
import {
  AgentDef,
  BattlePassDef,
  BattlePassQuestDef,
  BattlePassRewardDef,
  DictionaryEntryDef,
  DictionaryTabDef,
  type BattlePassDictDefContext,
} from '../src/defs/battlepass-commissions-dict';
import {
  GachaATypeProbDef,
  GachaDef,
  GachaNewbieDef,
  GachaPackageType,
  GachaPkgDef,
  GachaStorageDef,
  GachaTypeDef,
  type GachaDefContext,
} from '../src/defs/gacha';
import {
  AchievementDef,
  DailyQuestActiveDef,
  DailyQuestDef,
  StoryDef,
  StorySetSectionDef,
  WeeklyQuestDef,
  type StoryQuestsDefContext,
} from '../src/defs/story-quests-achievements';

describe('Batch B: shops, battlepass/commissions/dict, gacha, story/quests/achievements', () => {
  test('Mall*Def hash string Ids and enforce stock/visibility/products', () => {
    const monthlyRewards = new DataTable<MonthlyCardRewardDef>();
    const gd: ShopsDefContext = { monthlyCardRewardDataTable: monthlyRewards };

    const mr = Object.assign(new MonthlyCardRewardDef(), {
      Id: 1,
      CardId: 9,
      RewardId1: 2,
      RewardNum1: 100,
    });
    mr.onLoad();
    monthlyRewards.add(mr);

    const gem = Object.assign(new MallGemDef(), {
      IdString: 'gem_1001',
      BaseItemId: 3,
      BaseItemQty: 60,
      MaidenBonusItemID: 4,
      MaidenBonusItemQty: 60,
      ExperiencedBonusItemId: 4,
      ExperiencedBonusItemQty: 10,
    });
    expect(gem.getId()).toBe(javaStringHashCode('gem_1001'));
    expect(gem.buildProducts(true).get(4)).toBe(60);
    expect(gem.buildProducts(false).get(4)).toBe(10);

    const card = Object.assign(new MallMonthlyCardDef(), {
      IdString: 'mc_1',
      MonthlyCardId: 9,
      BaseItemId: 3,
      BaseItemQty: 300,
      MaxDays: 90,
    });
    expect(card.canPurchase(90)).toBe(true);
    expect(card.canPurchase(91)).toBe(false);
    expect(card.getProducts().get(3)).toBe(300);
    expect(card.getDailyRewards(gd).get(2)).toBe(100);

    const pkg = Object.assign(new MallPackageDef(), {
      IdString: 'pkg_1',
      Stock: 2,
      CurrencyType: 3,
      Tag: 2,
      Items: '{"1":500}',
      ListTime: '2025-10-20T00:00:00+00:00',
      DeListTime: '2025-10-21T00:00:00+00:00',
    });
    pkg.onLoad();
    expect(pkg.isFreePackage()).toBe(true);
    expect(pkg.getStock(1)).toBe(1);
    expect(pkg.isVisible(1760918400, false, true)).toBe(true);
    expect(pkg.isVisible(1760918399, false, true)).toBe(false);
    expect(pkg.isVisible(1760918399, true, true)).toBe(true); // showAllSkinInMall

    const shop = Object.assign(new MallShopDef(), {
      IdString: 'shop_1',
      Stock: 0,
      ItemId: 10,
      ItemQty: 5,
    });
    shop.onLoad();
    expect(shop.getStock(99)).toBe(2_147_483_647);
    expect(shop.canPurchase(0, 1, 100)).toBe(true);

    const act = Object.assign(new MallActivityDef(), { IdString: 'act_1' });
    expect(act.getId()).toBe(javaStringHashCode('act_1'));

    const resShop = Object.assign(new ResidentShopDef(), {
      Id: 1,
      OpenTime: '2025-10-20T00:00:00+00:00',
    });
    resShop.onLoad();
    expect(resShop.isVisible(1760918400)).toBe(true);
    expect(resShop.isVisible(1760918399)).toBe(false);

    const resGoods = Object.assign(new ResidentGoodsDef(), {
      Id: 1,
      MaximumLimit: 5,
      ItemId: 2,
      ItemQuantity: 3,
    });
    resGoods.onLoad();
    expect(resGoods.getStock(2)).toBe(3);
    expect(resGoods.products.get(2)).toBe(3);
  });

  test('AgentDef, BattlePass defs, and DictionaryEntryDef hydrate properly', () => {
    const bp = Object.assign(new BattlePassDef(), {
      ID: 1,
      StartTime: '2025-10-20T04:00:00+00:00',
      EndTime: '2025-11-20T04:00:00+00:00',
    });
    bp.onLoad();
    expect(bp.startTimeTimestamp).toBe(1760932800);

    const bpq = Object.assign(new BattlePassQuestDef(), { Id: 1004, Type: 1 });
    bpq.onLoad();
    expect(bpq.getQuestType()).toBe(QuestType.BattlePassDaily);
    expect(bpq.getQuestKey()).toBe(1004n);
    expect(bpq.getCompleteCond()).toBe(QuestCondition.QuestWithSpecificType);
    expect(bpq.getCompleteCondParams()).toEqual([5, QuestType.Daily]);

    const bpr = Object.assign(new BattlePassRewardDef(), {
      ID: 1,
      Level: 5,
      Tid1: 1,
      Qty1: 10,
      Tid2: 2,
      Qty2: 20,
      Tid3: 3,
      Qty3: 30,
    });
    bpr.onLoad();
    expect(bpr.getId()).toBe((1 << 16) + 5);
    expect(bpr.hasLuxuryRewards()).toBe(true);

    const agent = Object.assign(new AgentDef(), {
      Id: 10,
      Tags: [101, 101],
      ExtraTags: [102],
      Time1: 60,
      RewardPreview1: '[[1,10,20]]',
      BonusPreview1: '[[2,1,1]]',
    });
    agent.onLoad();
    expect(agent.hasTags([[101, 103], [101]])).toBe(true);
    expect(agent.hasTags([[101]])).toBe(false);
    expect(agent.hasExtraTags([[102]])).toBe(true);
    expect(agent.durations.get(60)?.rewards[0]?.max).toBe(20);

    const tabTable = new DataTable<DictionaryTabDef>();
    const tab = Object.assign(new DictionaryTabDef(), { Id: 7 });
    tabTable.add(tab);
    const entry = Object.assign(new DictionaryEntryDef(), { Id: 99, Tab: 7 });
    entry.onLoad({ dictionaryTabDataTable: tabTable } as BattlePassDictDefContext);
    expect(tab.entries).toEqual([entry]);
  });

  test('Gacha defs build probability curves, validate banners, and compose weighted pools', () => {
    const gd: GachaDefContext = {
      gachaStorageDataTable: new DataTable(),
      gachaTypeDataTable: new DataTable(),
      gachaNewbieDataTable: new DataTable(),
      gachaATypeProbByGroupAndTimes: new Map(),
      gachaPackages: new Map(),
    };

    const p0 = Object.assign(new GachaATypeProbDef(), { Group: 1, Times: 0, Prob: 200 });
    const p1 = Object.assign(new GachaATypeProbDef(), { Group: 1, Times: 50, Prob: 12000 });
    p0.onLoad(gd);
    p1.onLoad(gd);
    expect(GachaATypeProbDef.getProb(1, 10, 999, gd)).toBe(200);
    expect(GachaATypeProbDef.getProb(1, 50, 999, gd)).toBe(12000);
    expect(GachaATypeProbDef.getMaxProb(gd)).toBe(12000);

    const type = Object.assign(new GachaTypeDef(), { Id: 2, CoinItem: [501] });
    type.onLoad();
    gd.gachaTypeDataTable.add(type);

    const storage = Object.assign(new GachaStorageDef(), {
      Id: 3,
      CostId: 501,
      ATypeUpProb: 5000,
      BTypeProb: 1000,
      BTypeUpProb: 500,
      BTypeGuaranteeProb: 500,
      GiveItems: '{"2":10}',
    });
    storage.onLoad();
    gd.gachaStorageDataTable.add(storage);

    for (const pkgId of [11, 12, 13]) {
      Object.assign(new GachaPkgDef(), { PkgId: pkgId, GoodsId: pkgId * 10, Weight: 100 }).onLoad(gd);
    }

    const banner = Object.assign(new GachaDef(), {
      Id: 100,
      StorageId: 3,
      GachaType: 2,
      ATypePkg: 11,
      BTypePkg: 12,
      CTypePkg: 13,
      StartTime: '2025-10-20T00:00:00+00:00',
      EndTime: '2025-10-21T00:00:00+00:00',
    });
    banner.onLoad(gd);
    expect(banner.valid).toBe(true);
    expect(banner.isActiveAt(1760918400)).toBe(true);
    expect(banner.containsAllowedCoinItem(501)).toBe(true);
    expect(banner.packageA.next().type).toBe(GachaPackageType.A);

    // Invalid CostId marks banner invalid unless it is a newbie banner.
    const badStorage = Object.assign(new GachaStorageDef(), {
      Id: 4,
      CostId: 999,
      BTypeProb: 1000,
    });
    gd.gachaStorageDataTable.add(badStorage);
    const invalidBanner = Object.assign(new GachaDef(), {
      Id: 101,
      StorageId: 4,
      GachaType: 2,
      ATypePkg: 11,
      BTypePkg: 12,
      CTypePkg: 13,
    });
    invalidBanner.onLoad(gd);
    expect(invalidBanner.valid).toBe(false);

    gd.gachaNewbieDataTable.add(Object.assign(new GachaNewbieDef(), { Id: 102, SpinCount: 10 }));
    const newbieBanner = Object.assign(new GachaDef(), {
      Id: 102,
      StorageId: 4,
      GachaType: 2,
      ATypePkg: 11,
      BTypePkg: 12,
      CTypePkg: 13,
    });
    newbieBanner.onLoad(gd);
    expect(newbieBanner.valid).toBe(true);
  });

  test('Story, Daily/Weekly Quest, and Achievement defs index and parse properly', () => {
    const gd: StoryQuestsDefContext = {
      storySetChapterIds: new Set(),
      achievementsByCondition: new Map(),
    };

    const story = Object.assign(new StoryDef(), {
      Id: 1,
      RewardDisplay: '[{"Tid":2,"Qty":50}]',
    });
    story.onLoad();
    expect(story.rewards.get(2)).toBe(50);

    const sec = Object.assign(new StorySetSectionDef(), {
      Id: 10,
      ChapterId: 3,
      RewardItem1Tid: 2,
      RewardItem1Qty: 20,
    });
    sec.onLoad(gd);
    expect(gd.storySetChapterIds.has(3)).toBe(true);

    const dq = Object.assign(new DailyQuestDef(), {
      Id: 1,
      CompleteCond: 3,
      CompleteCondParams: '[10,20]',
    });
    dq.onLoad();
    expect(dq.getCompleteCondParams()).toEqual([10, 20]);
    expect(dq.getQuestKey()).toBe((BigInt(QuestType.Daily) << 32n) + 1n);

    const wq = Object.assign(new WeeklyQuestDef(), {
      Id: 2,
      CompleteCond: 4,
      CompleteCondParams: '[30]',
    });
    wq.onLoad();
    expect(wq.getCompleteCondParams()).toEqual([30]);

    const dqa = Object.assign(new DailyQuestActiveDef(), {
      Id: 1,
      ItemTid1: 2,
      Number1: 10,
      ItemTid2: 1,
      Number2: 500,
    });
    dqa.onLoad();
    expect(dqa.rewards.get(2)).toBe(10);
    expect(dqa.rewards.get(1)).toBe(500);

    const ach = Object.assign(new AchievementDef(), { Id: 55, CompleteCond: 7 });
    ach.onLoad(gd);
    expect(gd.achievementsByCondition.get(7)).toEqual([ach]);

    ach.setParams(
      Object.assign(new AchievementParamDef(), {
        Id: 55,
        Param1: 10,
        ParamCond1: AchievementParamCond.GREATER_THAN_OR_EQ.value,
        Param2: 0,
        ParamCond2: AchievementParamCond.ANY.value,
      })
    );
    expect(ach.matchParam1(10)).toBe(true);
    expect(ach.matchParam1(9)).toBe(false);
    expect(ach.matchParam2(999)).toBe(true);
  });
});
