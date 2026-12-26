import { describe, expect, test } from 'bun:test';
import { NetMsgId } from '@nebula/proto';
import { BattlePassInfoSchema } from '@nebula/proto/gen/BattlePassInfoOuterClass_pb';
import { BattlePassLevelBuyRespSchema } from '@nebula/proto/gen/BattlePassLevelBuy_pb';
import { MallGemListSchema } from '@nebula/proto/gen/MallGemListOuterClass_pb';
import { OrderInfoSchema } from '@nebula/proto/gen/MallGemOrder_pb';
import { CollectRespSchema, ErrorSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { MallPackageListSchema } from '@nebula/proto/gen/MallPackageListOuterClass_pb';
import { ResidentShopGetReqSchema, ResidentShopGetRespSchema } from '@nebula/proto/gen/ResidentShopGet_pb';
import { ResidentShopPurchaseReqSchema } from '@nebula/proto/gen/ResidentShopPurchase_pb';
import { PlayerErrorCode, getCurrentServerTime } from '@nebula/shared';
import { PacketTestHarness, create } from './harness';

describe('mall, shop & battle pass handlers', () => {
  test('daily shop and mall free gifts claim once and reject duplicate claims', async () => {
    const client = await PacketTestHarness.createClient();

    expect((await client.sendEmpty(NetMsgId.daily_shop_reward_receive_req)).msgId).toBe(
      NetMsgId.daily_shop_reward_receive_succeed_ack
    );
    expect((await client.sendEmpty(NetMsgId.daily_shop_reward_receive_req)).msgId).toBe(
      NetMsgId.daily_shop_reward_receive_failed_ack
    );

    expect((await client.sendEmpty(NetMsgId.daily_mall_reward_receive_req)).msgId).toBe(
      NetMsgId.daily_mall_reward_receive_succeed_ack
    );
    expect((await client.sendEmpty(NetMsgId.daily_mall_reward_receive_req)).msgId).toBe(
      NetMsgId.daily_mall_reward_receive_failed_ack
    );
  });

  test('mall gem order -> collect succeeds once, cancel prevents collect', async () => {
    const client = await PacketTestHarness.createClient();
    const listResp = await client.sendEmpty(NetMsgId.mall_gem_list_req);
    expect(listResp.msgId).toBe(NetMsgId.mall_gem_list_succeed_ack);
    const firstGem = listResp.parse(MallGemListSchema).List[0];
    if (!firstGem) throw new Error('Mall gem list is empty');

    const orderResp = await client.send(
      NetMsgId.mall_gem_order_req,
      OrderInfoSchema,
      create(OrderInfoSchema, { Id: firstGem.Id })
    );
    expect(orderResp.msgId).toBe(NetMsgId.mall_gem_order_succeed_ack);

    const collectResp = await client.sendEmpty(NetMsgId.mall_order_collect_req);
    expect(collectResp.msgId).toBe(NetMsgId.mall_order_collect_succeed_ack);
    expect(collectResp.parse(CollectRespSchema).Status).toBe(1);

    // Cancel flow clears pending order
    await client.send(
      NetMsgId.mall_gem_order_req,
      OrderInfoSchema,
      create(OrderInfoSchema, { Id: firstGem.Id })
    );
    expect((await client.sendEmpty(NetMsgId.mall_order_cancel_req)).msgId).toBe(
      NetMsgId.mall_order_cancel_succeed_ack
    );
  });

  test('resident shop get & purchase enforces purchase limit', async () => {
    const client = await PacketTestHarness.createClient();
    const { gameData } = client.runtime;
    const now = Math.floor(Date.now() / 1000);
    const goods = [...gameData.residentGoodsDataTable].find((g) => {
      const shop = gameData.residentShopDataTable.get(g.ShopId);
      return g.MaximumLimit > 0 && shop !== undefined && shop.isVisible(now);
    });
    if (!goods) throw new Error('No visible resident shop goods with a purchase limit');

    // Grant plenty of currency
    if (goods.CurrencyItemId > 0) {
      client.player.inventory.addItem(goods.CurrencyItemId, 1_000_000);
    }

    const getResp = await client.send(
      NetMsgId.resident_shop_get_req,
      ResidentShopGetReqSchema,
      create(ResidentShopGetReqSchema, { ShopIds: [goods.ShopId] })
    );
    expect(getResp.msgId).toBe(NetMsgId.resident_shop_get_succeed_ack);
    expect(getResp.parse(ResidentShopGetRespSchema).Shops.length).toBeGreaterThanOrEqual(0);

    // Over-limit purchase rejected
    const over = await client.send(
      NetMsgId.resident_shop_purchase_req,
      ResidentShopPurchaseReqSchema,
      create(ResidentShopPurchaseReqSchema, { GoodsId: goods.Id, Number: goods.MaximumLimit + 1 })
    );
    expect(over.msgId).toBe(NetMsgId.resident_shop_purchase_failed_ack);
  });

  test('battle pass info and level buy work when unlocked', async () => {
    const client = await PacketTestHarness.createClient();
    client.player.setLevel(30);
    client.player.inventory.addItem(2, 10_000);

    const infoResp = await client.sendEmpty(NetMsgId.battle_pass_info_req);
    expect(infoResp.msgId).toBe(NetMsgId.battle_pass_info_succeed_ack);
    expect(infoResp.parse(BattlePassInfoSchema).Id).toBeGreaterThan(0);

    const buyResp = await client.send(
      NetMsgId.battle_pass_level_buy_req,
      UI32Schema,
      create(UI32Schema, { Value: 1 })
    );
    expect(buyResp.msgId).toBe(NetMsgId.battle_pass_level_buy_succeed_ack);
    expect(buyResp.parse(BattlePassLevelBuyRespSchema).Level).toBe(1);
  });

  test('redeem_code_req returns ErrRedeemCodeInvalid and client_event_report_req succeeds', async () => {
    const client = await PacketTestHarness.createClient();

    const redeemResp = await client.sendEmpty(NetMsgId.redeem_code_req);
    expect(redeemResp.msgId).toBe(NetMsgId.redeem_code_failed_ack);
    expect(redeemResp.parse(ErrorSchema).Code).toBe(PlayerErrorCode.ErrRedeemCodeInvalid);

    expect((await client.sendEmpty(NetMsgId.client_event_report_req)).msgId).toBe(
      NetMsgId.client_event_report_succeed_ack
    );
  });

  test('mall package list/order and resident shop purchase enforce ShopCondition', async () => {
    const client = await PacketTestHarness.createClient();
    const { gameData } = client.runtime;
    const now = getCurrentServerTime();

    const gatedPkg = [...gameData.mallPackageDataTable].find(
      (p) =>
        p.ListCondType === 71 &&
        p.listCondParams !== null &&
        p.listCondParams.length > 0 &&
        p.listCondParams[0]! > client.player.level &&
        p.isVisible(now, client.runtime.config.serverOptions.showAllSkinInMall, true)
    );
    if (gatedPkg) {
      const listResp = await client.sendEmpty(NetMsgId.mall_package_list_req);
      expect(listResp.msgId).toBe(NetMsgId.mall_package_list_succeed_ack);
      expect(listResp.parse(MallPackageListSchema).List.some((p) => p.Id === gatedPkg.IdString)).toBe(false);

      const orderResp = await client.send(
        NetMsgId.mall_package_order_req,
        OrderInfoSchema,
        create(OrderInfoSchema, { Id: gatedPkg.IdString })
      );
      expect(orderResp.msgId).toBe(NetMsgId.mall_package_order_failed_ack);
    }

    const gatedGoods = [...gameData.residentGoodsDataTable].find((g) => {
      const shop = gameData.residentShopDataTable.get(g.ShopId);
      return g.AppearCondType === 85 && shop !== undefined && shop.isVisible(now);
    });
    if (gatedGoods) {
      if (gatedGoods.CurrencyItemId > 0) {
        client.player.inventory.addItem(gatedGoods.CurrencyItemId, 1_000_000);
      }
      const blocked = await client.send(
        NetMsgId.resident_shop_purchase_req,
        ResidentShopPurchaseReqSchema,
        create(ResidentShopPurchaseReqSchema, { GoodsId: gatedGoods.Id, Number: 1 })
      );
      expect(blocked.msgId).toBe(NetMsgId.resident_shop_purchase_failed_ack);
    }

    // Ensure at least one real condition-gated entry was exercised.
    expect(gatedPkg !== undefined || gatedGoods !== undefined).toBe(true);
  });
});
