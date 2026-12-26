import { describe, expect, test } from 'bun:test';
import { GOLD_ITEM_ID } from '@nebula/shared';
import { NetMsgId } from '@nebula/proto';
import { DiscAllLimitBreakRespSchema } from '@nebula/proto/gen/DiscAllLimitBreak_pb';
import { DiscLimitBreakReqSchema, DiscLimitBreakRespSchema } from '@nebula/proto/gen/DiscLimitBreak_pb';
import { DiscPromoteReqSchema, DiscPromoteRespSchema } from '@nebula/proto/gen/DiscPromote_pb';
import { DiscPromoteAutoReqSchema, DiscPromoteAutoRespSchema } from '@nebula/proto/gen/DiscPromoteAuto_pb';
import { DiscReadRewardReceiveReqSchema, DiscReadType } from '@nebula/proto/gen/DiscReadRewardReceive_pb';
import { DiscStrengthenReqSchema, DiscStrengthenRespSchema } from '@nebula/proto/gen/DiscStrengthen_pb';
import { PacketTestHarness } from './harness';

describe('disc handlers', () => {
  test('strengthen, promote, and promoteAuto handlers progress disc state', async () => {
    const client = await PacketTestHarness.createClient();
    const gd = client.runtime.gameData;
    const disc = [...client.player.characters.discs.values()][0]!;
    const expItem = [...gd.discItemExpDataTable].sort((a, b) => a.Exp - b.Exp)[0]!;
    client.player.inventory.addItem(expItem.ItemId, 100);
    client.player.inventory.addItem(GOLD_ITEM_ID, 1_000_000);

    // Strengthen
    const strResp = await client.send(NetMsgId.disc_strengthen_req, DiscStrengthenReqSchema, {
      Id: disc.discId,
      Items: [{ Tid: expItem.ItemId, Qty: 1 }],
    });
    expect(strResp.msgId).toBe(NetMsgId.disc_strengthen_succeed_ack);
    const strAck = strResp.parse(DiscStrengthenRespSchema);
    expect(strAck.Level > 1 || strAck.Exp > 0).toBe(true);

    // Unknown disc fails cleanly
    expect(
      (
        await client.send(NetMsgId.disc_strengthen_req, DiscStrengthenReqSchema, {
          Id: 99999999,
          Items: [{ Tid: expItem.ItemId, Qty: 1 }],
        })
      ).msgId
    ).toBe(NetMsgId.disc_strengthen_failed_ack);

    // PromoteAuto to phase >= 1 (grant world class and promote materials)
    client.player.level = 99;
    const phase1Def = gd.discPromoteDataTable.get(disc.data.PromoteGroupId * 1000 + 1)!;
    for (const [matId, matQty] of phase1Def.materials.entries()) {
      client.player.inventory.addItem(matId, matQty);
    }
    client.player.inventory.addItem(expItem.ItemId, 5000);
    const autoResp = await client.send(NetMsgId.disc_promote_auto_req, DiscPromoteAutoReqSchema, {
      DiscId: disc.discId,
      Items: [{ Tid: expItem.ItemId, Qty: 5000 }],
    });
    expect(autoResp.msgId).toBe(NetMsgId.disc_promote_auto_succeed_ack);
    const autoAck = autoResp.parse(DiscPromoteAutoRespSchema);
    expect(autoAck.Phase).toBeGreaterThanOrEqual(1);

    // Direct Promote to next phase
    const nextPhase = disc.phase + 1;
    const nextDef = gd.discPromoteDataTable.get(disc.data.PromoteGroupId * 1000 + nextPhase);
    if (nextDef) {
      for (const [matId, matQty] of nextDef.materials.entries()) {
        client.player.inventory.addItem(matId, matQty);
      }
      const promResp = await client.send(NetMsgId.disc_promote_req, DiscPromoteReqSchema, {
        Id: disc.discId,
      });
      expect(promResp.msgId).toBe(NetMsgId.disc_promote_succeed_ack);
      expect(promResp.parse(DiscPromoteRespSchema).Phase).toBe(nextPhase);
    }
  });

  test('limitBreak, allLimitBreak, and readRewardReceive handlers work and reject duplicates', async () => {
    const client = await PacketTestHarness.createClient();
    const [discA, discB] = [...client.player.characters.discs.values()];
    if (!discA || !discB) throw new Error('Expected at least 2 starter discs');

    discA.star = 1;
    discB.star = 4;
    client.player.inventory.addItem(discA.data.TransformItemId, 1);
    client.player.inventory.addItem(discB.data.TransformItemId, 1);

    const lbResp = await client.send(NetMsgId.disc_limit_break_req, DiscLimitBreakReqSchema, {
      Id: discA.discId,
      Qty: 1,
    });
    expect(lbResp.msgId).toBe(NetMsgId.disc_limit_break_succeed_ack);
    expect(lbResp.parse(DiscLimitBreakRespSchema).Star).toBe(2);

    const allResp = await client.sendEmpty(NetMsgId.disc_all_limit_break_req);
    expect(allResp.msgId).toBe(NetMsgId.disc_all_limit_break_succeed_ack);
    const allAck = allResp.parse(DiscAllLimitBreakRespSchema);
    expect(allAck.LimitBreaks.some((l) => l.Id === discB.discId && l.Star === 5)).toBe(true);

    const readResp = await client.send(
      NetMsgId.disc_read_reward_receive_req,
      DiscReadRewardReceiveReqSchema,
      {
        Id: discA.discId,
        ReadType: DiscReadType.DiscStory,
      }
    );
    expect(readResp.msgId).toBe(NetMsgId.disc_read_reward_receive_succeed_ack);
    expect(
      (
        await client.send(NetMsgId.disc_read_reward_receive_req, DiscReadRewardReceiveReqSchema, {
          Id: discA.discId,
          ReadType: DiscReadType.DiscStory,
        })
      ).msgId
    ).toBe(NetMsgId.disc_read_reward_receive_failed_ack);
  });
});
