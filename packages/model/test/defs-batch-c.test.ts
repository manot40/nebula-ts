import { describe, expect, test } from 'bun:test';
import { DataTable, ElementType, QuestType, RoomType } from '../src/defs';
import { CharacterDef } from '../src/defs/characters';
import { ItemDef } from '../src/defs/items';
import { StarTowerQuestParamDef } from '../src/defs/custom';
import {
  CharGemInstanceDef,
  CharGemInstanceRewardGroupDef,
  DailyInstanceDef,
  DailyInstanceRewardGroupDef,
  RegionBossLevelDef,
  SkillInstanceDef,
  WeekBossLevelDef,
  type InstancesDefContext,
} from '../src/defs/instances';
import {
  CharPotentialDef,
  EventOptionsDef,
  FateCardDef,
  PotentialDef,
  StarTowerBookEventRewardDef,
  StarTowerBookFateCardBundleDef,
  StarTowerBookFateCardDef,
  StarTowerBookPotentialRewardDef,
  StarTowerDef,
  StarTowerEventDef,
  StarTowerQuestDef,
  StarTowerStageDef,
  SubNoteSkillDropGroupDef,
  type StarTowerDefContext,
} from '../src/defs/startower';
import {
  InfinityTowerDifficultyDef,
  InfinityTowerLevelDef,
  InfinityTowerSeasonControlDef,
  InfinityTowerSeasonStageDef,
  ScoreBossControlDef,
  TraceHuntControlDef,
  VampireSurvivorQuestDef,
  type EndgameDefContext,
} from '../src/defs/infinitytower-endgame';

describe('Batch C: instances, startower, infinitytower/endgame', () => {
  test('Instance defs parse rewards, DailyInstance maxStar=7, and WeekBoss scales by rarity', () => {
    const items = new DataTable<ItemDef>();
    items.add(Object.assign(new ItemDef(), { Id: 901, Rarity: 4 }));
    const dailyGroups = new DataTable<DailyInstanceRewardGroupDef>();
    const gemGroups = new DataTable<CharGemInstanceRewardGroupDef>();
    const gd: InstancesDefContext = {
      itemDataTable: items,
      dailyInstanceRewardGroupDataTable: dailyGroups,
      charGemInstanceRewardGroupDataTable: gemGroups,
    };

    const dg = Object.assign(new DailyInstanceRewardGroupDef(), {
      GroupId: 100,
      DailyRewardType: 2,
      BaseAwardPreview: '[[10,5,1],[20,2,4,0]]',
    });
    dg.onLoad();
    dailyGroups.add(dg);

    const di = Object.assign(new DailyInstanceDef(), { Id: 1, AwardDropId: 100 });
    expect(di.getMaxStar()).toBe(7);
    expect(di.getFirstRewards(2, gd)?.[0]?.id).toBe(10);
    expect(di.getRewards(2, gd)?.[0]?.max).toBe(4);

    const rb = Object.assign(new RegionBossLevelDef(), {
      Id: 2,
      BaseAwardPreview: '[[30,-1,0]]',
    });
    rb.onLoad();
    expect(rb.rewards[0]?.min).toBe(0);
    expect(rb.rewards[0]?.max).toBe(1);

    const si = Object.assign(new SkillInstanceDef(), {
      Id: 3,
      BaseAwardPreview: '[[40,3,3,1]]',
    });
    si.onLoad();
    expect(si.firstRewards[0]?.id).toBe(40);

    const gi = Object.assign(new CharGemInstanceDef(), {
      Id: 4,
      DropId: 0,
      BaseAwardPreview: '[[50,2,2,0]]',
    });
    gi.onLoad();
    expect(gi.getRewards(1, gd)[0]?.id).toBe(50);

    const wb = Object.assign(new WeekBossLevelDef(), {
      Id: 5,
      Difficulty: 3,
      BaseAwardPreview: '[[901,-1,0]]',
    });
    wb.onLoad(gd);
    expect(wb.getEnergyConsume()).toBe(0);
    expect(wb.rewards[0]?.min).toBe(9);
    expect(wb.rewards[0]?.max).toBe(27);
  });

  test('StarTower defs compute maxFloors, link event options, flip event reward params, and link fate cards', () => {
    const gd: StarTowerDefContext = {
      characterDataTable: new DataTable(),
      starTowerEventDataTable: new DataTable(),
      fateCardDataTable: new DataTable(),
      starTowerBookFateCardBundleDataTable: new DataTable(),
      subNoteSkillDropGroups: new Map(),
    };

    const ch = Object.assign(new CharacterDef(), { Id: 101 });
    ch.onLoad();
    gd.characterDataTable.add(ch);

    const tower = Object.assign(new StarTowerDef(), { Id: 1, FloorNum: [3, 4, 2] });
    tower.onLoad();
    expect(tower.maxFloors).toBe(9);
    expect(tower.getMaxFloor(2)).toBe(4);
    expect(tower.getMaxFloor(9)).toBe(0);

    const stage = Object.assign(new StarTowerStageDef(), { Id: 1, RoomTypeValue: 15 });
    stage.onLoad();
    expect(stage.roomType).toBe(RoomType.UnifyBattleRoom);

    const ev = Object.assign(new StarTowerEventDef(), { Id: 120 });
    ev.onLoad();
    gd.starTowerEventDataTable.add(ev);
    Object.assign(new EventOptionsDef(), { Id: 12003 }).onLoad(gd);
    expect(ev.getClonedOptionIds()).toEqual([12003]);

    const tq = Object.assign(new StarTowerQuestDef(), { Id: 1, Reward1: 2, RewardQty1: 50 });
    tq.onLoad();
    tq.setParams(
      Object.assign(new StarTowerQuestParamDef(), {
        Id: 1,
        CompleteCond: 515,
        Aim: 3,
        Param1: 10,
        Param2: 20,
      })
    );
    expect(tq.getCompleteCondParams()).toEqual([3, 10, 20]);
    expect(tq.rewards.get(2)).toBe(50);

    const pr = Object.assign(new StarTowerBookPotentialRewardDef(), {
      Id: 1,
      CharId: 101,
      Sort: 2,
      Params: '[1, 8]',
    });
    pr.onLoad(gd);
    expect(pr.getRequiredPotentials()).toBe(8);
    expect(ch.potentialBookRewards.get(2)).toBe(pr);

    const er = Object.assign(new StarTowerBookEventRewardDef(), {
      Id: 1,
      CompleteCondParams: '[777, 5]',
    });
    er.onLoad();
    expect(er.getQuestType()).toBe(QuestType.TowerEvent);
    expect(er.getCompleteCondParams()).toEqual([5, 777]);

    const card = Object.assign(new FateCardDef(), { Id: 88 });
    const bundle = Object.assign(new StarTowerBookFateCardBundleDef(), { Id: 9 });
    gd.fateCardDataTable.add(card);
    gd.starTowerBookFateCardBundleDataTable.add(bundle);
    Object.assign(new StarTowerBookFateCardDef(), { Id: 88, BundleId: 9 }).onLoad(gd);
    expect(card.bundleId).toBe(9);
    expect(bundle.cards).toEqual([card]);

    const pot = Object.assign(new PotentialDef(), {
      Id: 1,
      BranchType: 3,
      MaxLevel: 5,
      BuildScore: [10, 20, 30],
    });
    expect(pot.isSpecial()).toBe(false);
    expect(pot.getMaxLevel()).toBe(6);
    expect(pot.getMaxLevel(2)).toBe(7);
    expect(pot.getBuildScore(5)).toBe(30);

    const cp = Object.assign(new CharPotentialDef(), {
      Id: 101,
      MasterNormalPotentialIds: [1],
      CommonPotentialIds: [2],
    });
    expect(cp.getPotentialList(true, false)).toEqual([2, 1]);

    // SubNoteSkillDropGroup excludes specified ids
    Object.assign(new SubNoteSkillDropGroupDef(), {
      Id: 1,
      GroupId: 5,
      SubNoteSkillId: ElementType.AQUA.subNoteSkillItemId,
    }).onLoad(gd);
    Object.assign(new SubNoteSkillDropGroupDef(), {
      Id: 2,
      GroupId: 5,
      SubNoteSkillId: ElementType.FIRE.subNoteSkillItemId,
    }).onLoad(gd);
    const rolled = SubNoteSkillDropGroupDef.getRandomDrop(
      5,
      undefined,
      new Set([ElementType.AQUA.subNoteSkillItemId]),
      gd
    );
    expect(rolled).toBe(ElementType.FIRE.subNoteSkillItemId);
  });

  test('InfinityTower, Vampire, ScoreBoss, and TraceHunt defs work cleanly', () => {
    const diffs = new DataTable<InfinityTowerDifficultyDef>();
    diffs.add(Object.assign(new InfinityTowerDifficultyDef(), { Id: 10, TowerId: 3 }));
    const gd: EndgameDefContext = { infinityTowerDifficultyDataTable: diffs };

    const lvl = Object.assign(new InfinityTowerLevelDef(), {
      Id: 1,
      DifficultyId: 10,
      BaseAwardPreview: '[[1,100,100,0],[2,5,5,1]]',
    });
    lvl.onLoad();
    expect(lvl.getTowerId(gd)).toBe(3);
    expect(lvl.generateRewards().get(1)).toBe(100);
    expect(lvl.generateRewards().get(2)).toBe(0);

    const season = Object.assign(new InfinityTowerSeasonControlDef(), {
      Id: 1,
      OpenTime: '2025-10-20T00:00:00+00:00',
      EndTime: '2025-10-21T00:00:00+00:00',
    });
    season.onLoad();
    expect(season.isActive(1760918400)).toBe(true);
    expect(season.isEnded(1761004800)).toBe(true);

    const stage = Object.assign(new InfinityTowerSeasonStageDef(), {
      Id: 1,
      StarScore1: 10,
      StarScore4: 40,
    });
    expect(stage.getStarScore(4)).toBe(40);
    expect(stage.getStarScore(9)).toBe(0);

    const vq76 = Object.assign(new VampireSurvivorQuestDef(), {
      Id: 1,
      Type: 3,
      CompleteCond: 76,
      CompleteCondParams: '[500, 12000]',
    });
    vq76.onLoad();
    expect(vq76.getQuestType()).toBe(QuestType.VampireSurvivorSeason);
    expect(vq76.getCompleteCondParams()).toEqual([12000, 500]);

    const vq77 = Object.assign(new VampireSurvivorQuestDef(), {
      Id: 2,
      CompleteCond: 77,
      CompleteCondParams: '[42]',
    });
    vq77.onLoad();
    expect(vq77.getCompleteCondParams()).toEqual([1, 42]);

    const sb = Object.assign(new ScoreBossControlDef(), {
      Id: 1,
      StartTime: '2025-10-20T00:00:00+00:00',
      EndTime: '2025-10-21T00:00:00+00:00',
      LevelGroup: [1, 2],
    });
    sb.onLoad();
    expect(sb.startDate).toBe(1760918400);
    expect(sb.levelGroupSet.has(2)).toBe(true);

    const th = Object.assign(new TraceHuntControlDef(), {
      Id: 1,
      StartTime: '2025-10-20T00:00:00+00:00',
      EndTime: '2025-10-21T00:00:00+00:00',
    });
    th.onLoad();
    expect(th.endDate).toBe(1761004800);
  });
});
