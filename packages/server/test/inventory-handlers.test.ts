import { describe, expect, test } from 'bun:test';
import { ItemSubType, ItemType } from '@nebula/model';
import {
  FREE_STELLANITE_LUMINA_ITEM_ID,
  PAID_STELLANITE_LUMINA_ITEM_ID,
  STELLANITE_DUST_ITEM_ID,
} from '@nebula/shared';
import { NetMsgId } from '@nebula/proto';
import { ItemProductReqSchema } from '@nebula/proto/gen/ItemProduct_pb';
import { ItemGrowthReqSchema } from '@nebula/proto/gen/ItemQuickGrowth_pb';
import { ItemUseReqSchema } from '@nebula/proto/gen/ItemUse_pb';
import { ChangeInfoSchema, EnergySchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { PacketTestHarness } from './harness';

describe('inventory handlers', () => {
  test('energy_info_req returns current energy snapshot', async () => {
    const client = await PacketTestHarness.createClient();
    const resp = await client.sendEmpty(NetMsgId.energy_info_req);
    expect(resp.msgId).toBe(NetMsgId.energy_info_succeed_ack);
    const energy = resp.parse(EnergySchema);
    expect(energy.Primary).toBe(client.player.getEnergy());
    expect(energy.Secondary).toBe(client.player.energyBattery);
  });

  test('gem_convert_req converts free lumina then paid lumina and rejects invalid input', async () => {
    const client = await PacketTestHarness.createClient();
    const inv = client.player.inventory;
    expect((await client.send(NetMsgId.gem_convert_req, UI32Schema, { Value: 0 })).msgId).toBe(
      NetMsgId.gem_convert_failed_ack
    );

    inv.addItem(FREE_STELLANITE_LUMINA_ITEM_ID, 20);
    inv.addItem(PAID_STELLANITE_LUMINA_ITEM_ID, 30);
    const dustBefore = inv.getResourceCount(STELLANITE_DUST_ITEM_ID);

    const resp = await client.send(NetMsgId.gem_convert_req, UI32Schema, { Value: 35 });
    expect(resp.msgId).toBe(NetMsgId.gem_convert_succeed_ack);
    expect(resp.parse(ChangeInfoSchema).Props.length).toBeGreaterThan(0);
    expect(inv.getResourceCount(FREE_STELLANITE_LUMINA_ITEM_ID)).toBe(0);
    expect(inv.getResourceCount(PAID_STELLANITE_LUMINA_ITEM_ID)).toBe(15);
    expect(inv.getResourceCount(STELLANITE_DUST_ITEM_ID)).toBe(dustBefore + 35);
  });

  test('item_use_req accepts empty body (Java parity) and handles Use and Pick items', async () => {
    const client = await PacketTestHarness.createClient();
    const gd = client.runtime.gameData;
    const inv = client.player.inventory;

    const emptyResp = await client.send(NetMsgId.item_use_req, ItemUseReqSchema, {});
    expect(emptyResp.msgId).toBe(NetMsgId.item_use_succeed_ack);

    const useItem = [...gd.itemDataTable].find((d) => {
      if (d.UseAction !== 2 || !d.useParams || d.useParams.size === 0) return false;
      const [firstId] = [...d.useParams.entries()][0]!;
      const rewardDef = gd.itemDataTable.get(firstId);
      return (
        rewardDef != null &&
        (rewardDef.itemType === ItemType.Res ||
          (rewardDef.itemType === ItemType.Item && rewardDef.itemSubType !== ItemSubType.RandomPackage))
      );
    });
    if (!useItem) throw new Error('No UseAction=2 item in resource data');
    inv.addItem(useItem.Id, 1);
    const [rewardId, rewardQty] = [...useItem.useParams!.entries()][0]!;
    const rewardBefore = inv.getItemCount(rewardId) + inv.getResourceCount(rewardId);

    const useResp = await client.send(NetMsgId.item_use_req, ItemUseReqSchema, {
      Use: { List: [{ Tid: useItem.Id, Qty: 1 }] },
    });
    expect(useResp.msgId).toBe(NetMsgId.item_use_succeed_ack);
    expect(inv.getItemCount(useItem.Id)).toBe(0);
    expect(inv.getItemCount(rewardId) + inv.getResourceCount(rewardId)).toBe(rewardBefore + rewardQty);

    const pickItem = [...gd.itemDataTable].find(
      (d) => d.UseAction === 3 && d.useParams && d.useParams.size > 0
    );
    if (!pickItem) throw new Error('No UseAction=3 pick item in resource data');
    const [pickTid, pickQty] = [...pickItem.useParams!.entries()][0]!;
    const pickBefore = inv.getItemCount(pickTid) + inv.getResourceCount(pickTid);
    inv.addItem(pickItem.Id, 1);

    const pickResp = await client.send(NetMsgId.item_use_req, ItemUseReqSchema, {
      Pick: { List: [{ Tid: pickItem.Id, Qty: 1, SelectTid: pickTid }] },
    });
    expect(pickResp.msgId).toBe(NetMsgId.item_use_succeed_ack);
    expect(inv.getItemCount(pickItem.Id)).toBe(0);
    expect(inv.getItemCount(pickTid) + inv.getResourceCount(pickTid)).toBe(pickBefore + pickQty);
  });

  test('item_product_req produces items when materials suffice and fails otherwise', async () => {
    const client = await PacketTestHarness.createClient();
    const inv = client.player.inventory;
    const prod = [...client.runtime.gameData.productionDataTable].find((p) => p.materials.size > 0);
    if (!prod) throw new Error('No production recipe in resource data');

    expect(
      (await client.send(NetMsgId.item_product_req, ItemProductReqSchema, { Id: prod.Id, Num: 1 })).msgId
    ).toBe(NetMsgId.item_product_failed_ack);

    for (const [matId, matQty] of prod.materials.entries()) {
      inv.addItem(matId, matQty);
    }
    const outBefore = inv.getItemCount(prod.ProductionId) + inv.getResourceCount(prod.ProductionId);

    const resp = await client.send(NetMsgId.item_product_req, ItemProductReqSchema, { Id: prod.Id, Num: 1 });
    expect(resp.msgId).toBe(NetMsgId.item_product_succeed_ack);
    expect(inv.getItemCount(prod.ProductionId) + inv.getResourceCount(prod.ProductionId)).toBe(
      outBefore + prod.ProductionPerBatch
    );
  });

  test('item_quick_growth_req combines Product and Pick steps and fails when empty', async () => {
    const client = await PacketTestHarness.createClient();
    const gd = client.runtime.gameData;
    const inv = client.player.inventory;

    expect((await client.send(NetMsgId.item_quick_growth_req, ItemGrowthReqSchema, { List: [] })).msgId).toBe(
      NetMsgId.item_quick_growth_failed_ack
    );

    const prod = [...gd.productionDataTable].find((p) => p.materials.size > 0);
    const pickItem = [...gd.itemDataTable].find(
      (d) => d.UseAction === 3 && d.useParams && d.useParams.size > 0
    );
    if (!prod || !pickItem) throw new Error('Missing production or pick item in resource data');

    for (const [matId, matQty] of prod.materials.entries()) {
      inv.addItem(matId, matQty);
    }
    const [pickTid, pickQty] = [...pickItem.useParams!.entries()][0]!;
    inv.addItem(pickItem.Id, 1);
    const prodBefore = inv.getItemCount(prod.ProductionId) + inv.getResourceCount(prod.ProductionId);
    const pickBefore = inv.getItemCount(pickTid) + inv.getResourceCount(pickTid);

    const resp = await client.send(NetMsgId.item_quick_growth_req, ItemGrowthReqSchema, {
      List: [
        {
          Product: { Id: prod.Id, Num: 1 },
          Pick: { List: [{ Tid: pickItem.Id, Qty: 1, SelectTid: pickTid }] },
        },
      ],
    });
    expect(resp.msgId).toBe(NetMsgId.item_quick_growth_succeed_ack);
    expect(inv.getItemCount(prod.ProductionId) + inv.getResourceCount(prod.ProductionId)).toBe(
      prodBefore + prod.ProductionPerBatch
    );
    expect(inv.getItemCount(pickTid) + inv.getResourceCount(pickTid)).toBe(pickBefore + pickQty);
  });
});
