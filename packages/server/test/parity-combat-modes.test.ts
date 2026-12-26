import { describe, expect, test } from 'bun:test';
import { NetMsgId } from '@nebula/proto';
import {
  TraceHuntNpcSettleReqSchema,
  TraceHuntNpcSettleRespSchema,
} from '@nebula/proto/gen/TraceHuntNpcSettle_pb';
import { TraceHuntSweepReqSchema, TraceHuntSweepRespSchema } from '@nebula/proto/gen/TraceHuntSweep_pb';
import { WeekBossSweepReqSchema, WeekBossSweepRespSchema } from '@nebula/proto/gen/WeekBossSweep_pb';
import { TRACE_HUNT_TOKEN_ID, WEEKLY_ENTRY_ITEM_ID } from '@nebula/shared';
import { PacketTestHarness, create } from './harness';

describe('CombatModesParityTest', () => {
  // Note: towerBookFateCard_detailAndClaimPersist and vampireSurvivor_infoExtraRewardRestartAndQuestClaim
  // depend on StarTowerBuild and will be added in Task 5.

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

  test('traceHuntNpcSettle deducts permit, grants rewards, and persists', async () => {
    const client = await PacketTestHarness.createClient();
    const player = client.player;
    const mgr = player.traceHuntManager;
    const npcBossId = 4007;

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
