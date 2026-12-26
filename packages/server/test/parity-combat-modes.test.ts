import { describe, expect, test } from 'bun:test';
import { StarTowerBuild } from '@nebula/game';
import { NetMsgId } from '@nebula/proto';
import { I32Schema, UseBuildSchema } from '@nebula/proto/gen/Public_pb';
import { TowerBookFateCardDetailRespSchema } from '@nebula/proto/gen/TowerBookFateCardDetail_pb';
import { TowerBookFateCardRewardReqSchema } from '@nebula/proto/gen/TowerBookFateCardRewardReceive_pb';
import { TraceHuntApplyReqSchema } from '@nebula/proto/gen/TraceHuntApply_pb';
import {
  TraceHuntNpcSettleReqSchema,
  TraceHuntNpcSettleRespSchema,
} from '@nebula/proto/gen/TraceHuntNpcSettle_pb';
import { TraceHuntSettleReqSchema } from '@nebula/proto/gen/TraceHuntSettle_pb';
import { TraceHuntSweepReqSchema, TraceHuntSweepRespSchema } from '@nebula/proto/gen/TraceHuntSweep_pb';
import {
  VampireSurvivorApplyReqSchema,
  VampireSurvivorApplyRespSchema,
} from '@nebula/proto/gen/VampireSurvivorApply_pb';
import { VampireSurvivorAreaChangeReqSchema } from '@nebula/proto/gen/VampireSurvivorAreaChange_pb';
import { VampireSurvivorInfoRespSchema } from '@nebula/proto/gen/VampireSurvivorInfo_pb';
import { VampireSurvivorQuestRewardReceiveReqSchema } from '@nebula/proto/gen/VampireSurvivorQuestRewardReceive_pb';
import {
  VampireSurvivorRewardSelectReqSchema,
  VampireSurvivorRewardSelectRespSchema,
} from '@nebula/proto/gen/VampireSurvivorRewardSelect_pb';
import { VampireSurvivorSettleReqSchema } from '@nebula/proto/gen/VampireSurvivorSettle_pb';
import { WeekBossSweepReqSchema, WeekBossSweepRespSchema } from '@nebula/proto/gen/WeekBossSweep_pb';
import {
  TRACE_HUNT_PERMIT_ITEM_ID,
  TRACE_HUNT_REQUEST_ITEM_ID,
  TRACE_HUNT_TOKEN_ID,
  WEEKLY_ENTRY_ITEM_ID,
} from '@nebula/shared';
import { PacketTestHarness, create } from './harness';

describe('CombatModesParityTest', () => {
  test('towerBookFateCard detail and claim persist', async () => {
    const client = await PacketTestHarness.createClient();
    const player = client.player;

    const detailResp = await client.send(NetMsgId.tower_book_fate_card_detail_req);
    expect(detailResp.msgId).toBe(NetMsgId.tower_book_fate_card_detail_succeed_ack);
    const detail = detailResp.parse(TowerBookFateCardDetailRespSchema);
    expect(detail.Quests.length).toBe(0);

    const earlyClaim = await client.send(
      NetMsgId.tower_book_fate_card_reward_receive_req,
      TowerBookFateCardRewardReqSchema,
      create(TowerBookFateCardRewardReqSchema, { CardBundleId: 101, QuestId: 10101 })
    );
    expect(earlyClaim.msgId).toBe(NetMsgId.tower_book_fate_card_reward_receive_failed_ack);

    const fateCards = player.progress.fateCards;
    for (let id = 98001; id <= 98015; id++) fateCards.add(id);
    fateCards.add(98201);
    fateCards.add(98202);
    fateCards.add(98203);

    const beforeGem = player.inventory.getResourceCount(2);

    const mismatch = await client.send(
      NetMsgId.tower_book_fate_card_reward_receive_req,
      TowerBookFateCardRewardReqSchema,
      create(TowerBookFateCardRewardReqSchema, { CardBundleId: 102, QuestId: 10101 })
    );
    expect(mismatch.msgId).toBe(NetMsgId.tower_book_fate_card_reward_receive_failed_ack);

    const claimOne = await client.send(
      NetMsgId.tower_book_fate_card_reward_receive_req,
      TowerBookFateCardRewardReqSchema,
      create(TowerBookFateCardRewardReqSchema, { CardBundleId: 101, QuestId: 10101 })
    );
    expect(claimOne.msgId).toBe(NetMsgId.tower_book_fate_card_reward_receive_succeed_ack);
    expect(player.inventory.getResourceCount(2)).toBe(beforeGem + 5);

    const reclaim = await client.send(
      NetMsgId.tower_book_fate_card_reward_receive_req,
      TowerBookFateCardRewardReqSchema,
      create(TowerBookFateCardRewardReqSchema, { CardBundleId: 101, QuestId: 10101 })
    );
    expect(reclaim.msgId).toBe(NetMsgId.tower_book_fate_card_reward_receive_failed_ack);

    const claimBundle = await client.send(
      NetMsgId.tower_book_fate_card_reward_receive_req,
      TowerBookFateCardRewardReqSchema,
      create(TowerBookFateCardRewardReqSchema, { CardBundleId: 101, QuestId: 0 })
    );
    expect(claimBundle.msgId).toBe(NetMsgId.tower_book_fate_card_reward_receive_succeed_ack);
    expect(player.inventory.getResourceCount(2)).toBe(beforeGem + 15);

    await client.relog();
    const afterDetail = (await client.send(NetMsgId.tower_book_fate_card_detail_req)).parse(
      TowerBookFateCardDetailRespSchema
    );
    expect(afterDetail.Quests).toContain(10101);
    expect(afterDetail.Quests).toContain(10104);

    const claimNone = await client.send(
      NetMsgId.tower_book_fate_card_reward_receive_req,
      TowerBookFateCardRewardReqSchema,
      create(TowerBookFateCardRewardReqSchema, { CardBundleId: 0, QuestId: 0 })
    );
    expect(claimNone.msgId).toBe(NetMsgId.tower_book_fate_card_reward_receive_failed_ack);
  });

  test('vampireSurvivor info extraReward restart and quest claim', async () => {
    const client = await PacketTestHarness.createClient();
    const player = client.player;
    player.level = 20;

    expect((await client.send(NetMsgId.vampire_survivor_info_req)).msgId).toBe(
      NetMsgId.vampire_survivor_info_failed_ack
    );
    expect((await client.send(NetMsgId.vampire_survivor_restart_req)).msgId).toBe(
      NetMsgId.vampire_survivor_restart_failed_ack
    );
    expect(
      (
        await client.send(
          NetMsgId.vampire_survivor_extra_reward_select_req,
          VampireSurvivorRewardSelectReqSchema,
          create(VampireSurvivorRewardSelectReqSchema, { Index: 0 })
        )
      ).msgId
    ).toBe(NetMsgId.vampire_survivor_extra_reward_select_failed_ack);
    expect(
      (
        await client.send(
          NetMsgId.vampire_survivor_area_change_req,
          VampireSurvivorAreaChangeReqSchema,
          create(VampireSurvivorAreaChangeReqSchema, { Time: 10 })
        )
      ).msgId
    ).toBe(NetMsgId.vampire_survivor_area_change_failed_ack);
    expect(
      (
        await client.send(
          NetMsgId.vampire_survivor_settle_req,
          VampireSurvivorSettleReqSchema,
          create(VampireSurvivorSettleReqSchema, { Defeat: true })
        )
      ).msgId
    ).toBe(NetMsgId.vampire_survivor_settle_failed_ack);

    const build = new StarTowerBuild(player.starTowerManager);
    player.starTowerManager.addBuild(build);
    const buildId = build.uid;

    const applyResp = await client.send(
      NetMsgId.vampire_survivor_apply_req,
      VampireSurvivorApplyReqSchema,
      create(VampireSurvivorApplyReqSchema, {
        Id: 101,
        Builds: [create(UseBuildSchema, { BuildId: buildId, Type: 1 })],
      })
    );
    expect(applyResp.msgId).toBe(NetMsgId.vampire_survivor_apply_succeed_ack);
    const apply = applyResp.parse(VampireSurvivorApplyRespSchema);
    expect((apply.Select?.Cards.length ?? 0) > 0).toBe(true);

    const infoResp = await client.send(NetMsgId.vampire_survivor_info_req);
    expect(infoResp.msgId).toBe(NetMsgId.vampire_survivor_info_succeed_ack);
    const info = infoResp.parse(VampireSurvivorInfoRespSchema);
    expect(info.Id).toBe(101);
    expect(info.Scenes.length).toBe(1);
    expect(info.Scenes[0]?.Build?.BuildId).toBe(buildId);

    const rerollResp = await client.send(
      NetMsgId.vampire_survivor_extra_reward_select_req,
      VampireSurvivorRewardSelectReqSchema,
      create(VampireSurvivorRewardSelectReqSchema, { ReRoll: true })
    );
    expect(rerollResp.msgId).toBe(NetMsgId.vampire_survivor_extra_reward_select_succeed_ack);
    const rerolled = rerollResp.parse(VampireSurvivorRewardSelectRespSchema);
    expect(rerolled.Pkg?.Cards.length).toBe(2);
    expect(rerolled.Pkg?.Cards[0]?.Id).not.toBe(rerolled.Pkg?.Cards[1]?.Id);

    expect(
      (
        await client.send(
          NetMsgId.vampire_survivor_extra_reward_select_req,
          VampireSurvivorRewardSelectReqSchema,
          create(VampireSurvivorRewardSelectReqSchema, { Index: 9, ReRoll: false })
        )
      ).msgId
    ).toBe(NetMsgId.vampire_survivor_extra_reward_select_failed_ack);

    const selectResp = await client.send(
      NetMsgId.vampire_survivor_extra_reward_select_req,
      VampireSurvivorRewardSelectReqSchema,
      create(VampireSurvivorRewardSelectReqSchema, { Index: 0, ReRoll: false })
    );
    expect(selectResp.msgId).toBe(NetMsgId.vampire_survivor_extra_reward_select_succeed_ack);
    const selected = selectResp.parse(VampireSurvivorRewardSelectRespSchema);
    const chosenCard = selected.Resp?.FateCardId ?? 0;
    expect(chosenCard).toBeGreaterThan(0);
    expect(player.vampireSurvivorManager.game?.cards.has(chosenCard)).toBe(true);

    expect(
      (
        await client.send(
          NetMsgId.vampire_survivor_extra_reward_select_req,
          VampireSurvivorRewardSelectReqSchema,
          create(VampireSurvivorRewardSelectReqSchema, { Index: 0, ReRoll: false })
        )
      ).msgId
    ).toBe(NetMsgId.vampire_survivor_extra_reward_select_failed_ack);

    expect(
      (
        await client.send(
          NetMsgId.vampire_survivor_area_change_req,
          VampireSurvivorAreaChangeReqSchema,
          create(VampireSurvivorAreaChangeReqSchema, {
            Time: 42,
            KillCount: [10, 0, 0, 0, 0, 0, 0, 0, 0, 0],
          })
        )
      ).msgId
    ).toBe(NetMsgId.vampire_survivor_area_change_succeed_ack);
    const infoWithArea = (await client.send(NetMsgId.vampire_survivor_info_req)).parse(
      VampireSurvivorInfoRespSchema
    );
    expect(infoWithArea.Scenes[0]?.Time).toBe(42);
    expect(infoWithArea.Scenes[0]?.KillCount[0]).toBe(10);

    expect((await client.send(NetMsgId.vampire_survivor_restart_req)).msgId).toBe(
      NetMsgId.vampire_survivor_restart_succeed_ack
    );
    expect(player.vampireSurvivorManager.game?.cards.size).toBe(0);
    expect((await client.send(NetMsgId.vampire_survivor_info_req)).msgId).toBe(
      NetMsgId.vampire_survivor_info_succeed_ack
    );

    const settleResp = await client.send(
      NetMsgId.vampire_survivor_settle_req,
      VampireSurvivorSettleReqSchema,
      create(VampireSurvivorSettleReqSchema, {
        Defeat: false,
        Time: 60,
        KillCount: [500, 0, 0, 1, 0, 0, 0, 0, 0, 0],
      })
    );
    expect(settleResp.msgId).toBe(NetMsgId.vampire_survivor_settle_succeed_ack);

    const beforeToken = player.inventory.getResourceCount(31);
    const claimReq = create(VampireSurvivorQuestRewardReceiveReqSchema, {
      QuestType: 1,
      QuestIds: [10101, 10102],
    });
    const claimResp = await client.send(
      NetMsgId.vampire_survivor_quest_reward_receive_req,
      VampireSurvivorQuestRewardReceiveReqSchema,
      claimReq
    );
    expect(claimResp.msgId).toBe(NetMsgId.vampire_survivor_quest_reward_receive_succeed_ack);
    expect(player.inventory.getResourceCount(31)).toBe(beforeToken + 600);

    await client.relog();
    const reclaimResp = await client.send(
      NetMsgId.vampire_survivor_quest_reward_receive_req,
      VampireSurvivorQuestRewardReceiveReqSchema,
      claimReq
    );
    expect(reclaimResp.msgId).toBe(NetMsgId.vampire_survivor_quest_reward_receive_failed_ack);
    expect(client.player.questManager.getQuest(8, 10101)?.canClaim()).toBe(false);
  });

  test('weekBossSweep validates clear and entries and grants rewards', async () => {
    const rt = await PacketTestHarness.createRuntime();
    const prevUnlock = rt.config.serverOptions.unlockInstances;
    rt.config.serverOptions.unlockInstances = false;
    const client = await PacketTestHarness.createClient(rt);
    const player = client.player;
    const levelId = 6201101;
    const inv = player.inventory;
    inv.addItem(WEEKLY_ENTRY_ITEM_ID, 3 - inv.getResourceCount(WEEKLY_ENTRY_ITEM_ID));

    try {
      // Reject when not yet cleared
      const uncleared = await client.send(
        NetMsgId.week_boss_sweep_req,
        WeekBossSweepReqSchema,
        create(WeekBossSweepReqSchema, { Id: levelId, Times: 1 })
      );
      expect(uncleared.msgId).toBe(NetMsgId.week_boss_sweep_failed_ack);
    } finally {
      rt.config.serverOptions.unlockInstances = prevUnlock;
    }

    // Mark cleared
    player.progress.saveInstanceLog(player.progress.weekBossLog, 'weekBossLog', levelId, 1);

    // Reject Times <= 0
    const badTimes = await client.send(
      NetMsgId.week_boss_sweep_req,
      WeekBossSweepReqSchema,
      create(WeekBossSweepReqSchema, { Id: levelId, Times: 0 })
    );
    expect(badTimes.msgId).toBe(NetMsgId.week_boss_sweep_failed_ack);

    // Reject insufficient entries
    const tooMany = await client.send(
      NetMsgId.week_boss_sweep_req,
      WeekBossSweepReqSchema,
      create(WeekBossSweepReqSchema, { Id: levelId, Times: 5 })
    );
    expect(tooMany.msgId).toBe(NetMsgId.week_boss_sweep_failed_ack);

    // Valid sweep of 2 times
    const sweepResp = await client.send(
      NetMsgId.week_boss_sweep_req,
      WeekBossSweepReqSchema,
      create(WeekBossSweepReqSchema, { Id: levelId, Times: 2 })
    );
    expect(sweepResp.msgId).toBe(NetMsgId.week_boss_sweep_succeed_ack);
    const parsed = sweepResp.parse(WeekBossSweepRespSchema);
    expect(parsed.Rewards.length).toBe(2);
    expect(player.inventory.getResourceCount(WEEKLY_ENTRY_ITEM_ID)).toBe(1);
  });

  test('traceHunt self-hunt wires inventory hooks for trace, apply, and settle', async () => {
    const client = await PacketTestHarness.createClient();
    const player = client.player;
    const mgr = player.traceHuntManager;

    const initialRequests = 20;
    const initialPermits = 4;
    player.inventory.addItem(TRACE_HUNT_REQUEST_ITEM_ID, initialRequests);
    player.inventory.addItem(TRACE_HUNT_PERMIT_ITEM_ID, initialPermits);

    expect(mgr.traceRequests).toBe(initialRequests);
    expect(mgr.huntPermits).toBe(initialPermits);
    expect(player.inventory.hasItem(TRACE_HUNT_REQUEST_ITEM_ID, initialRequests)).toBe(true);
    expect(player.inventory.hasItem(TRACE_HUNT_PERMIT_ITEM_ID, initialPermits)).toBe(true);

    while (!mgr.isHunting()) {
      const traceResp = await client.send(
        NetMsgId.trace_hunt_trace_req,
        I32Schema,
        create(I32Schema, { Value: 1 })
      );
      expect(traceResp.msgId).toBe(NetMsgId.trace_hunt_trace_succeed_ack);
    }
    expect(mgr.traceRequests).toBeLessThan(initialRequests);

    const applyResp = await client.send(
      NetMsgId.trace_hunt_apply_req,
      TraceHuntApplyReqSchema,
      create(TraceHuntApplyReqSchema, {
        OwnerUID: BigInt(player.uid),
        BossID: mgr.bossId,
        Build: create(UseBuildSchema, { BuildId: 1n, Type: 1 }),
      })
    );
    expect(applyResp.msgId).toBe(NetMsgId.trace_hunt_apply_succeed_ack);

    const costQty = mgr.getHuntCost()?.ExtraCost1Qty ?? 0;
    const settleResp = await client.send(
      NetMsgId.trace_hunt_settle_req,
      TraceHuntSettleReqSchema,
      create(TraceHuntSettleReqSchema, { Score: 1000, Star: 3 })
    );
    expect(settleResp.msgId).toBe(NetMsgId.trace_hunt_settle_succeed_ack);
    expect(mgr.huntPermits).toBe(initialPermits - costQty);
  });

  test('traceHuntNpcSettle deducts permit, grants rewards, and persists', async () => {
    const client = await PacketTestHarness.createClient();
    const player = client.player;
    const mgr = player.traceHuntManager;
    const npcBossId = 4007;
    expect(player.toProto().State?.TraceHunt?.BossRewardCanReceive).toBe(mgr.isHuntComplete());
    mgr.huntProgress = 10_000;
    expect(mgr.isHuntComplete()).toBe(true);
    expect(player.toProto().State?.TraceHunt?.BossRewardCanReceive).toBe(true);
    mgr.huntProgress = 0;

    // Invalid boss fails
    const badBoss = await client.send(
      NetMsgId.trace_hunt_npc_settle_req,
      TraceHuntNpcSettleReqSchema,
      create(TraceHuntNpcSettleReqSchema, { BossID: 999999, Difficulty: 1, Score: 1000, Star: 3 })
    );
    expect(badBoss.msgId).toBe(NetMsgId.trace_hunt_npc_settle_failed_ack);

    // No permit fails for star >= 1, but star == 0 succeeds without spending a permit
    const noPermit = await client.send(
      NetMsgId.trace_hunt_npc_settle_req,
      TraceHuntNpcSettleReqSchema,
      create(TraceHuntNpcSettleReqSchema, { BossID: npcBossId, Difficulty: 1, Score: 1000, Star: 3 })
    );
    expect(noPermit.msgId).toBe(NetMsgId.trace_hunt_npc_settle_failed_ack);

    const zeroStar = await client.send(
      NetMsgId.trace_hunt_npc_settle_req,
      TraceHuntNpcSettleReqSchema,
      create(TraceHuntNpcSettleReqSchema, { BossID: npcBossId, Difficulty: 1, Score: 0, Star: 0 })
    );
    expect(zeroStar.msgId).toBe(NetMsgId.trace_hunt_npc_settle_succeed_ack);
    expect(mgr.huntPermits).toBe(0);

    mgr.addHuntPermits(2, 0, true);
    const beforeTokens = player.inventory.getResourceCount(TRACE_HUNT_TOKEN_ID);

    const ok = await client.send(
      NetMsgId.trace_hunt_npc_settle_req,
      TraceHuntNpcSettleReqSchema,
      create(TraceHuntNpcSettleReqSchema, { BossID: npcBossId, Difficulty: 1, Score: 1000, Star: 3 })
    );
    expect(ok.msgId).toBe(NetMsgId.trace_hunt_npc_settle_succeed_ack);
    const rsp = ok.parse(TraceHuntNpcSettleRespSchema);
    expect(rsp.Level).toBeGreaterThanOrEqual(1);
    expect(mgr.huntPermits).toBe(1);
    expect(player.inventory.getResourceCount(TRACE_HUNT_TOKEN_ID)).toBeGreaterThan(beforeTokens);
    expect(mgr.bosses.get(npcBossId)?.assists).toBe(1);

    const relogged = await client.relog();
    expect(relogged.traceHuntManager.huntPermits).toBe(1);
    expect(relogged.traceHuntManager.bosses.get(npcBossId)?.assists).toBe(1);
  });

  test('traceHuntSweep rejects self and grants assist rewards', async () => {
    const client = await PacketTestHarness.createClient();
    const player = client.player;
    const mgr = player.traceHuntManager;
    mgr.addHuntPermits(2, 0, true);

    const selfResp = await client.send(
      NetMsgId.trace_hunt_sweep_req,
      TraceHuntSweepReqSchema,
      create(TraceHuntSweepReqSchema, { OwnerUID: BigInt(player.uid), BossID: 1001, Difficulty: 1 })
    );
    expect(selfResp.msgId).toBe(NetMsgId.trace_hunt_sweep_failed_ack);

    const badBossResp = await client.send(
      NetMsgId.trace_hunt_sweep_req,
      TraceHuntSweepReqSchema,
      create(TraceHuntSweepReqSchema, { OwnerUID: 0n, BossID: 999999, Difficulty: 1 })
    );
    expect(badBossResp.msgId).toBe(NetMsgId.trace_hunt_sweep_failed_ack);
    expect(mgr.bosses.get(999999)).toBeUndefined();

    const beforeTokens = player.inventory.getResourceCount(TRACE_HUNT_TOKEN_ID);
    const ok = await client.send(
      NetMsgId.trace_hunt_sweep_req,
      TraceHuntSweepReqSchema,
      create(TraceHuntSweepReqSchema, { OwnerUID: 0n, BossID: 1001, Difficulty: 1 })
    );
    expect(ok.msgId).toBe(NetMsgId.trace_hunt_sweep_succeed_ack);
    const rsp = ok.parse(TraceHuntSweepRespSchema);
    expect(rsp.Level).toBeGreaterThanOrEqual(1);
    expect(mgr.huntPermits).toBe(1);
    expect(player.inventory.getResourceCount(TRACE_HUNT_TOKEN_ID)).toBeGreaterThan(beforeTokens);
    expect(mgr.bosses.get(1001)?.assists).toBe(1);

    const relogged = await client.relog();
    expect(relogged.traceHuntManager.huntPermits).toBe(1);
    expect(relogged.traceHuntManager.bosses.get(1001)?.assists).toBe(1);

    expect(
      (
        await client.send(
          NetMsgId.trace_hunt_sweep_req,
          TraceHuntSweepReqSchema,
          create(TraceHuntSweepReqSchema, { OwnerUID: 0n, BossID: 1001, Difficulty: 1 })
        )
      ).msgId
    ).toBe(NetMsgId.trace_hunt_sweep_succeed_ack);
    expect(
      (
        await client.send(
          NetMsgId.trace_hunt_sweep_req,
          TraceHuntSweepReqSchema,
          create(TraceHuntSweepReqSchema, { OwnerUID: 0n, BossID: 1001, Difficulty: 1 })
        )
      ).msgId
    ).toBe(NetMsgId.trace_hunt_sweep_failed_ack);
  });

  test('vampireSurvivorQuests cond77 defeat, cond76 no regress, cond75 accumulate', async () => {
    const client = await PacketTestHarness.createClient();
    const qm = client.player.questManager;

    qm.updateVampireQuests(101, false, 1200, false);
    expect(qm.getQuest(8, 10101)?.curProgress).toBe(0);
    expect(qm.getQuest(8, 10102)?.curProgress).toBe(1200);

    qm.updateVampireQuests(101, false, 500, false);
    expect(qm.getQuest(8, 10102)?.curProgress).toBe(1200);

    qm.updateVampireQuests(301, true, 1500, true);
    qm.updateVampireQuests(301, true, 2000, true);
    expect(qm.getQuest(9, 101)?.curProgress).toBe(3500);
  });

  test('day-rollover tick invokes scoreBossModule.updateSeason and traceHuntModule.updateControl', async () => {
    const rt = await PacketTestHarness.createRuntime();
    let scoreBossCalls = 0;
    let traceHuntCalls = 0;
    const origScoreBoss = rt.scoreBossModule.updateSeason.bind(rt.scoreBossModule);
    const origTraceHunt = rt.traceHuntModule.updateControl.bind(rt.traceHuntModule);
    rt.scoreBossModule.updateSeason = () => {
      scoreBossCalls++;
      origScoreBoss();
    };
    rt.traceHuntModule.updateControl = () => {
      traceHuntCalls++;
      origTraceHunt();
    };

    const nowMs = Date.now();
    rt.gameContext.tick(nowMs);
    expect(scoreBossCalls).toBe(1);
    expect(traceHuntCalls).toBe(1);

    // Same day does not re-trigger
    rt.gameContext.tick(nowMs + 1000);
    expect(scoreBossCalls).toBe(1);
    expect(traceHuntCalls).toBe(1);

    // Next day re-triggers both
    rt.gameContext.tick(nowMs + 86_400_000);
    expect(scoreBossCalls).toBe(2);
    expect(traceHuntCalls).toBe(2);
  });
});
