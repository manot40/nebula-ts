import { describe, expect, test } from 'bun:test';
import { create } from '@bufbuild/protobuf';
import { NetMsgId } from '@nebula/proto';
import { EnergyBuyRespSchema } from '@nebula/proto/gen/EnergyBuy_pb';
import { ChangeInfoSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { ENERGY_OBTAIN_LIMIT, ItemParamMap } from '@nebula/shared';
import { PacketTestHarness, resolveResourceDir } from './harness';

const describeIfData = resolveResourceDir() ? describe : describe.skip;

describeIfData('EnergyBuyTest & EnergyExtractTest (Tier 1)', () => {
  test('buyEnergy_tieredPricingLimitInsufficientCurrencyAndDailyReset', async () => {
    const client = await PacketTestHarness.createClient();
    let player = client.player;
    const inv = player.inventory;
    const gd = client.runtime.gameData;

    const tier1 = gd.energyBuyDataTable.get(1)!;
    const tier2 = gd.energyBuyDataTable.get(2)!;
    let maxTier = 0;
    for (const d of gd.energyBuyDataTable) if (d.Id > maxTier) maxTier = d.Id;

    const expectedCosts = new ItemParamMap();
    expectedCosts.add(tier1.CurrencyItemId, tier1.CurrencyItemQty);
    expectedCosts.add(tier2.CurrencyItemId, tier2.CurrencyItemQty);
    const expectedGain = tier1.EnergyValue + tier2.EnergyValue;

    for (const [currencyId, qty] of expectedCosts.entries()) {
      const have = inv.getItemCount(currencyId) || inv.getResourceCount(currencyId);
      if (have > 0) inv.removeItem(currencyId, have);
      inv.addItem(currencyId, qty);
    }

    const energyBefore = player.getEnergy();
    const buyResp = await client.send(NetMsgId.energy_buy_req, UI32Schema, create(UI32Schema, { Value: 2 }));
    expect(buyResp.msgId).toBe(NetMsgId.energy_buy_succeed_ack);
    const parsed = buyResp.parse(EnergyBuyRespSchema);
    expect(parsed.Count).toBe(2);
    expect(player.getEnergy()).toBe(energyBefore + expectedGain);
    for (const [currencyId] of expectedCosts.entries()) {
      expect(inv.getItemCount(currencyId)).toBe(0);
      expect(inv.getResourceCount(currencyId)).toBe(0);
    }

    player = await client.relog();
    expect(player.energyBuyCount).toBe(2);
    expect(player.toProto().Energy?.Count).toBe(2);

    const overLimit = await client.send(
      NetMsgId.energy_buy_req,
      UI32Schema,
      create(UI32Schema, { Value: maxTier })
    );
    expect(overLimit.msgId).toBe(NetMsgId.energy_buy_failed_ack);
    expect(player.energyBuyCount).toBe(2);

    const tier3 = gd.energyBuyDataTable.get(3)!;
    const t3Have =
      player.inventory.getItemCount(tier3.CurrencyItemId) ||
      player.inventory.getResourceCount(tier3.CurrencyItemId);
    if (t3Have > 0) player.inventory.removeItem(tier3.CurrencyItemId, t3Have);
    const noCurrency = await client.send(
      NetMsgId.energy_buy_req,
      UI32Schema,
      create(UI32Schema, { Value: 1 })
    );
    expect(noCurrency.msgId).toBe(NetMsgId.energy_buy_failed_ack);
    expect(player.energyBuyCount).toBe(2);

    player.resetDailies(false, false);
    expect(player.energyBuyCount).toBe(0);
  });

  test('extractEnergyBattery_successRejectsOverflowAndPersists', async () => {
    const client = await PacketTestHarness.createClient();
    let player = client.player;

    player.setEnergyBattery(1000);
    const startEnergy = player.getEnergy();
    expect(startEnergy).toBe(240);
    expect(player.energyBattery).toBe(1000);

    expect(
      (await client.send(NetMsgId.energy_extract_req, UI32Schema, create(UI32Schema, { Value: 0 }))).msgId
    ).toBe(NetMsgId.energy_extract_failed_ack);
    expect(
      (await client.send(NetMsgId.energy_extract_req, UI32Schema, create(UI32Schema, { Value: 1001 }))).msgId
    ).toBe(NetMsgId.energy_extract_failed_ack);

    const tooMuch = ENERGY_OBTAIN_LIMIT - startEnergy + 1;
    expect(
      (await client.send(NetMsgId.energy_extract_req, UI32Schema, create(UI32Schema, { Value: tooMuch })))
        .msgId
    ).toBe(NetMsgId.energy_extract_failed_ack);

    const resp = await client.send(
      NetMsgId.energy_extract_req,
      UI32Schema,
      create(UI32Schema, { Value: 100 })
    );
    expect(resp.msgId).toBe(NetMsgId.energy_extract_succeed_ack);
    resp.parse(ChangeInfoSchema);
    expect(player.getEnergy()).toBe(startEnergy + 100);
    expect(player.energyBattery).toBe(900);

    player = await client.relog();
    expect(player.getEnergy()).toBe(startEnergy + 100);
    expect(player.energyBattery).toBe(900);
    expect(player.toProto().Energy?.Energy?.Secondary).toBe(900);
  });
});
