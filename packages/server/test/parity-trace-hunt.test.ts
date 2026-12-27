import { describe, expect, test } from 'bun:test';
import { NetMsgId } from '@nebula/proto';
import { TraceHuntApplyReqSchema } from '@nebula/proto/gen/TraceHuntApply_pb';
import {
  TraceHuntNpcSettleReqSchema,
  TraceHuntNpcSettleRespSchema,
} from '@nebula/proto/gen/TraceHuntNpcSettle_pb';
import { TraceHuntRecommendRespSchema } from '@nebula/proto/gen/TraceHuntRecommend_pb';
import { TraceHuntSettleReqSchema, TraceHuntSettleRespSchema } from '@nebula/proto/gen/TraceHuntSettle_pb';
import { TRACE_HUNT_MAX_TRACE_PROGRESS, TRACE_HUNT_TOKEN_ID, getCurrentServerTime } from '@nebula/shared';
import { PacketTestHarness } from './harness';

describe('Trace Hunt verification, recommendations, and cross-player settle', () => {
  test('self settle returns ChangeInfo, verifies stars against TraceHuntStar/MaxStar, and scales progress', async () => {
    const client = await PacketTestHarness.createClient();
    const mgr = client.player.traceHuntManager;
    const bossId = mgr.getControlData()!.BossList[0]!;
    mgr.bossId = bossId;
    mgr.traceProgress = TRACE_HUNT_MAX_TRACE_PROGRESS;
    mgr.level = 1; // MaxStar = 3

    // Difficulty 1 Star 2 requires ScoreNeed = 10, Star 3 requires 48.
    expect(
      (
        await client.send(NetMsgId.trace_hunt_apply_req, TraceHuntApplyReqSchema, {
          OwnerUID: BigInt(client.player.uid),
          BossID: bossId,
          Difficulty: 1,
        })
      ).msgId
    ).toBe(NetMsgId.trace_hunt_apply_succeed_ack);

    // Score 0 with spoofed Star 7 verifies to 0 stars -> no progress, no medals
    const tokensBeforeZero = client.player.inventory.getResourceCount(TRACE_HUNT_TOKEN_ID);
    const zeroResp = await client.send(NetMsgId.trace_hunt_settle_req, TraceHuntSettleReqSchema, {
      Score: 0,
      Star: 7,
    });
    expect(zeroResp.msgId).toBe(NetMsgId.trace_hunt_settle_succeed_ack);
    const zeroAck = zeroResp.parse(TraceHuntSettleRespSchema);
    expect(zeroAck.ChangeInfo).toBeDefined();
    expect(mgr.huntProgress).toBe(0);
    expect(client.player.inventory.getResourceCount(TRACE_HUNT_TOKEN_ID)).toBe(tokensBeforeZero);

    // Re-apply and settle with Score 12, spoofed Star 7 -> verifies to Star 2 (progress = 2000, not fixed 3500)
    await client.send(NetMsgId.trace_hunt_apply_req, TraceHuntApplyReqSchema, {
      OwnerUID: BigInt(client.player.uid),
      BossID: bossId,
      Difficulty: 1,
    });
    const tokensBefore = client.player.inventory.getResourceCount(TRACE_HUNT_TOKEN_ID);
    const settleResp = await client.send(NetMsgId.trace_hunt_settle_req, TraceHuntSettleReqSchema, {
      Score: 12,
      Star: 7,
    });
    expect(settleResp.msgId).toBe(NetMsgId.trace_hunt_settle_succeed_ack);
    const settleAck = settleResp.parse(TraceHuntSettleRespSchema);
    expect(settleAck.ChangeInfo).toBeDefined();
    expect(mgr.huntProgress).toBe(2000);
    expect(client.player.inventory.getResourceCount(TRACE_HUNT_TOKEN_ID)).toBeGreaterThan(tokensBefore);
  });

  test('npc settle verifies star against ScoreNeed before consuming permits', async () => {
    const client = await PacketTestHarness.createClient();
    const mgr = client.player.traceHuntManager;
    const npcBossId = [...client.runtime.gameData.traceHuntNpcBossDataTable][0]!.BossId;
    mgr.huntPermits = 2;

    const resp = await client.send(NetMsgId.trace_hunt_npc_settle_req, TraceHuntNpcSettleReqSchema, {
      BossID: npcBossId,
      Difficulty: 1,
      Score: 0,
      Star: 5,
    });
    expect(resp.msgId).toBe(NetMsgId.trace_hunt_npc_settle_succeed_ack);
    const ack = resp.parse(TraceHuntNpcSettleRespSchema);
    expect(ack.ChangeInfo).toBeDefined();
    expect(mgr.huntPermits).toBe(2);
    expect(mgr.assistCount).toBe(0);
  });

  test('recommendations include other players active boss hunts and support cross-player settle', async () => {
    const rt = await PacketTestHarness.createRuntime();
    const host = await PacketTestHarness.createClient(rt);
    const helper = await PacketTestHarness.createClient(rt);

    const hostMgr = host.player.traceHuntManager;
    const helperMgr = helper.player.traceHuntManager;
    const bossId = hostMgr.getControlData()!.BossList[0]!;
    hostMgr.bossId = bossId;
    hostMgr.traceProgress = TRACE_HUNT_MAX_TRACE_PROGRESS;
    hostMgr.bossCreateTime = getCurrentServerTime();
    hostMgr.huntProgress = 0;

    // Recommendation returns host's active hunt
    const recResp = await helper.sendEmpty(NetMsgId.trace_hunt_recommend_req);
    expect(recResp.msgId).toBe(NetMsgId.trace_hunt_recommend_succeed_ack);
    const recs = recResp.parse(TraceHuntRecommendRespSchema).Recommendations;
    const entry = recs.find((r) => Number(r.OwnerUID) === host.player.uid);
    expect(entry).toBeDefined();
    expect(entry!.BossID).toBe(bossId);
    expect(entry!.BossCreateTime).toBe(BigInt(hostMgr.bossCreateTime));
    expect(entry!.Info?.Id).toBe(BigInt(host.player.uid));

    // Helper is NOT hunting their own boss, has permits, and can apply + settle host's boss
    helperMgr.huntPermits = 3;
    const applyResp = await helper.send(NetMsgId.trace_hunt_apply_req, TraceHuntApplyReqSchema, {
      OwnerUID: BigInt(host.player.uid),
      BossID: bossId,
      Difficulty: 1,
    });
    expect(applyResp.msgId).toBe(NetMsgId.trace_hunt_apply_succeed_ack);

    const tokensBefore = helper.player.inventory.getResourceCount(TRACE_HUNT_TOKEN_ID);
    const settleResp = await helper.send(NetMsgId.trace_hunt_settle_req, TraceHuntSettleReqSchema, {
      Score: 50, // Diff 1 Star 3
      Star: 3,
    });
    expect(settleResp.msgId).toBe(NetMsgId.trace_hunt_settle_succeed_ack);
    const ack = settleResp.parse(TraceHuntSettleRespSchema);
    expect(ack.ChangeInfo).toBeDefined();
    expect(helperMgr.huntPermits).toBe(2);
    expect(helperMgr.assistCount).toBe(1);
    expect(helper.player.inventory.getResourceCount(TRACE_HUNT_TOKEN_ID)).toBeGreaterThan(tokensBefore);
    expect(hostMgr.huntProgress).toBe(3000);
    expect(hostMgr.huntLogs.length).toBeGreaterThan(0);
  });
});
