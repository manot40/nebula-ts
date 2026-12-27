import { existsSync, readFileSync } from 'node:fs';
import { create } from '@bufbuild/protobuf';
import { MallLoginActivity, matchesResidentGoodsAppear, matchesShopCondition } from '@nebula/game';
import { QuestCondition } from '@nebula/model';
import { NetMsgId, decodeMessage } from '@nebula/proto';
import {
  MallActivityInfoSchema,
  MallActivityListSchema,
} from '@nebula/proto/gen/MallActivityListOuterClass_pb';
import { MallCustomPackageListSchema } from '@nebula/proto/gen/MallCustomPackageListOuterClass_pb';
import { GemInfoSchema, MallGemListSchema } from '@nebula/proto/gen/MallGemListOuterClass_pb';
import { OrderInfoSchema } from '@nebula/proto/gen/MallGemOrder_pb';
import { MallMonthlyCardListSchema, MonthlyCardInfoSchema } from '@nebula/proto/gen/MallMonthlycardList_pb';
import { MallPackageListSchema, PackageInfoSchema } from '@nebula/proto/gen/MallPackageListOuterClass_pb';
import { MallPackageOrderSchema } from '@nebula/proto/gen/MallPackageOrderOuterClass_pb';
import { MallShopProductListSchema, ProductInfoSchema } from '@nebula/proto/gen/MallShopList_pb';
import { MallShopOrderReqSchema } from '@nebula/proto/gen/MallShopOrder_pb';
import {
  BoughtGoodsSchema,
  ChangeInfoSchema,
  CollectRespSchema,
  ErrorSchema,
  ItemTplSchema,
  NilSchema,
  ResidentShopSchema,
  StringSchema,
  type ResidentShop,
} from '@nebula/proto/gen/Public_pb';
import { RedeemCodeRespSchema } from '@nebula/proto/gen/RedeemCode_pb';
import { ResidentShopGetReqSchema, ResidentShopGetRespSchema } from '@nebula/proto/gen/ResidentShopGet_pb';
import {
  ResidentShopPurchaseReqSchema,
  ResidentShopPurchaseRespSchema,
} from '@nebula/proto/gen/ResidentShopPurchase_pb';
import {
  ItemParamMap,
  PlayerErrorCode,
  UNLIMITED_STOCK,
  getCurrentServerTime,
  javaStringHashCode,
} from '@nebula/shared';
import { getPlayer } from './helpers';
import type { NetHandler } from './types';
import type { HandlerRegistryDependencies } from './registry';

export interface RedeemCodeEntry {
  readonly code: string;
  readonly items: Record<number, number>;
  readonly expireAt?: number;
}

// shortcut: static JSON catalog loaded at startup without global use-count caps or admin reload command
export function loadRedeemCodes(filePath = './data/redeem-codes.json'): Map<string, RedeemCodeEntry> {
  const map = new Map<string, RedeemCodeEntry>();
  if (!existsSync(filePath)) return map;
  try {
    const raw = JSON.parse(readFileSync(filePath, 'utf-8')) as unknown;
    const entries = Array.isArray(raw) ? raw : [];
    for (const row of entries) {
      if (!row || typeof row !== 'object') continue;
      const obj = row as Record<string, unknown>;
      if (typeof obj.code !== 'string' || !obj.items || typeof obj.items !== 'object') continue;
      const code = obj.code.trim().toUpperCase();
      if (!code) continue;
      const items: Record<number, number> = {};
      for (const [tidStr, qty] of Object.entries(obj.items as Record<string, unknown>)) {
        const tid = Number(tidStr);
        if (Number.isFinite(tid) && tid > 0 && typeof qty === 'number' && qty > 0) {
          items[tid] = qty;
        }
      }
      if (Object.keys(items).length === 0) continue;
      const expireAt = typeof obj.expireAt === 'number' ? obj.expireAt : undefined;
      map.set(code, expireAt !== undefined ? { code, items, expireAt } : { code, items });
    }
  } catch {
    return map;
  }
  return map;
}

export function registerMallHandlers(
  handlers: Map<number, NetHandler>,
  deps: HandlerRegistryDependencies
): void {
  const dailyResetHour = () => deps.config?.serverOptions.dailyResetHour ?? 4;
  const showAllSkins = () => deps.config?.serverOptions.showAllSkinInMall ?? false;

  handlers.set(NetMsgId.mall_order_collect_req, {
    async handle(session) {
      const player = getPlayer(session);
      const rsp = create(CollectRespSchema, { Status: 1 });
      const collectResult = deps.payModule
        ? await deps.payModule.consumePendingCollect(player.uid, player)
        : null;
      if (collectResult?.hasDisplayChange()) {
        rsp.Items = collectResult.displayChange;
      }
      if (collectResult?.hasStateChange()) {
        deps.payModule?.pushInventoryNotifies(player, collectResult.stateChange);
      }
      return session!.encodeMessage(NetMsgId.mall_order_collect_succeed_ack, CollectRespSchema, rsp);
    },
  });

  handlers.set(NetMsgId.mall_order_cancel_req, {
    handle(session) {
      deps.payModule?.clearPendingCollect(getPlayer(session).uid);
      return session!.encodeMsg(NetMsgId.mall_order_cancel_succeed_ack);
    },
  });

  handlers.set(NetMsgId.mall_gem_list_req, {
    handle(session) {
      const player = getPlayer(session);
      const list = [];
      if (deps.gameData) {
        for (const data of deps.gameData.mallGemDataTable) {
          list.push(
            create(GemInfoSchema, {
              Id: data.IdString,
              Maiden: player.inventory.hasMallGemMaidenBonus(data.IdString),
            })
          );
        }
      }
      return session!.encodeMessage(
        NetMsgId.mall_gem_list_succeed_ack,
        MallGemListSchema,
        create(MallGemListSchema, { List: list })
      );
    },
  });

  handlers.set(NetMsgId.mall_gem_order_req, {
    handle(session, message) {
      const req = decodeMessage(OrderInfoSchema, message);
      const data = deps.gameData?.mallGemDataTable.get(javaStringHashCode(req.Id));
      if (!data || !deps.payModule) {
        return session!.encodeMsg(NetMsgId.mall_gem_order_failed_ack);
      }
      const order = deps.payModule.createGemOrder(getPlayer(session), data);
      return session!.encodeMessage(NetMsgId.mall_gem_order_succeed_ack, OrderInfoSchema, order);
    },
  });

  handlers.set(NetMsgId.mall_monthlyCard_list_req, {
    handle(session) {
      const player = getPlayer(session);
      const list = [];
      if (deps.gameData) {
        for (const data of deps.gameData.mallMonthlyCardDataTable) {
          list.push(
            create(MonthlyCardInfoSchema, {
              Id: data.IdString,
              Remaining: player.getMonthlyCardRemainingDays(data.IdString),
              Received: player.receivedMonthlyCardRewardToday(data.IdString),
            })
          );
        }
      }
      return session!.encodeMessage(
        NetMsgId.mall_monthlyCard_list_succeed_ack,
        MallMonthlyCardListSchema,
        create(MallMonthlyCardListSchema, { List: list })
      );
    },
  });

  handlers.set(NetMsgId.mall_monthlyCard_order_req, {
    handle(session, message) {
      const req = decodeMessage(MonthlyCardInfoSchema, message);
      const data = deps.gameData?.mallMonthlyCardDataTable.get(javaStringHashCode(req.Id));
      if (!data || !deps.payModule) {
        return session!.encodeMsg(NetMsgId.mall_monthlyCard_order_failed_ack);
      }
      const order = deps.payModule.createMonthlyCardOrder(getPlayer(session), data);
      if (!order) {
        return session!.encodeMsg(NetMsgId.mall_monthlyCard_order_failed_ack);
      }
      return session!.encodeMessage(NetMsgId.mall_monthlyCard_order_succeed_ack, OrderInfoSchema, order);
    },
  });

  handlers.set(NetMsgId.mall_package_list_req, {
    handle(session) {
      const player = getPlayer(session);
      player.queueMallPackageStateNotify();
      const now = getCurrentServerTime();
      const list = [];
      if (deps.gameData) {
        for (const data of deps.gameData.mallPackageDataTable) {
          const listMatches = matchesShopCondition(player.level, data.ListCondType, data.listCondParams);
          if (!data.isVisible(now, showAllSkins(), listMatches)) continue;
          const bought = player.inventory.getMallPackagePurchaseCount(data.IdString);
          list.push(
            create(PackageInfoSchema, {
              Id: data.IdString,
              Stock: data.getStock(bought),
              RefreshTime: BigInt(data.getNextRefreshTime(now, dailyResetHour())),
            })
          );
        }
      }
      return session!.encodeMessage(
        NetMsgId.mall_package_list_succeed_ack,
        MallPackageListSchema,
        create(MallPackageListSchema, { List: list })
      );
    },
  });

  handlers.set(NetMsgId.mall_package_order_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(OrderInfoSchema, message);
      const data = deps.gameData?.mallPackageDataTable.get(javaStringHashCode(req.Id));
      if (!data) {
        return session!.encodeMsg(NetMsgId.mall_package_order_failed_ack);
      }

      const now = getCurrentServerTime();
      const bought = player.inventory.getMallPackagePurchaseCount(data.IdString);
      const canBuy = data.canPurchase(
        bought,
        now,
        showAllSkins(),
        matchesShopCondition(player.level, data.ListCondType, data.listCondParams),
        matchesShopCondition(player.level, data.OrderCondType, data.orderCondParams)
      );

      if (data.isCashPackage()) {
        const order = deps.payModule?.createPackageOrder(player, data, canBuy) ?? null;
        if (!order) {
          return session!.encodeMsg(NetMsgId.mall_package_order_failed_ack);
        }
        return session!.encodeMessage(
          NetMsgId.mall_package_order_succeed_ack,
          MallPackageOrderSchema,
          create(MallPackageOrderSchema, {
            Order: order,
            ...(order.NextPackage.length > 0 ? { NextPackage: order.NextPackage } : {}),
          })
        );
      }

      if (!canBuy) {
        return session!.encodeMsg(NetMsgId.mall_package_order_failed_ack);
      }
      const change = player.inventory.buyMallPackage(data);
      if (!change) {
        return session!.encodeMsg(NetMsgId.mall_package_order_failed_ack);
      }
      if (data.isFreePackage()) {
        player.queueMallPackageStateNotify();
      }
      return session!.encodeMessage(
        NetMsgId.mall_package_order_succeed_ack,
        MallPackageOrderSchema,
        create(MallPackageOrderSchema, { Change: change.toProto() })
      );
    },
  });

  handlers.set(NetMsgId.mall_shop_list_req, {
    handle(session) {
      const player = getPlayer(session);
      const now = getCurrentServerTime();
      const list = [];
      if (deps.gameData) {
        for (const data of deps.gameData.mallShopDataTable) {
          if (!data.isVisible(now)) continue;
          const bought = player.inventory.mallBuyCount.get(data.IdString);
          list.push(
            create(ProductInfoSchema, {
              Id: data.IdString,
              Stock: data.Stock > 0 ? data.getStock(bought) : UNLIMITED_STOCK,
              RefreshTime: BigInt(data.getNextRefreshTime(now, dailyResetHour())),
            })
          );
        }
      }
      return session!.encodeMessage(
        NetMsgId.mall_shop_list_succeed_ack,
        MallShopProductListSchema,
        create(MallShopProductListSchema, { List: list })
      );
    },
  });

  handlers.set(NetMsgId.mall_shop_order_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(MallShopOrderReqSchema, message);
      const data = deps.gameData?.mallShopDataTable.get(javaStringHashCode(req.Id));
      if (!data) {
        return session!.encodeMsg(NetMsgId.mall_shop_order_failed_ack);
      }
      const now = getCurrentServerTime();
      const bought = player.inventory.mallBuyCount.get(data.IdString);
      if (!data.canPurchase(bought, req.Qty, now)) {
        return session!.encodeMsg(NetMsgId.mall_shop_order_failed_ack);
      }
      const change = player.inventory.buyMallItem(data, req.Qty);
      if (!change) {
        return session!.encodeMsg(NetMsgId.mall_shop_order_failed_ack);
      }
      return session!.encodeMessage(NetMsgId.mall_shop_order_succeed_ack, ChangeInfoSchema, change.toProto());
    },
  });

  handlers.set(NetMsgId.mall_activity_list_req, {
    handle(session) {
      const player = getPlayer(session);
      const list = [];
      if (deps.gameData) {
        for (const data of deps.gameData.mallActivityDataTable) {
          const activity = player.activityManager.getActivity(MallLoginActivity, data.ActivityId);
          if (!activity) continue;
          list.push(
            create(MallActivityInfoSchema, {
              Id: data.IdString,
              Purchased: activity.isActive(),
            })
          );
        }
      }
      return session!.encodeMessage(
        NetMsgId.mall_activity_list_succeed_ack,
        MallActivityListSchema,
        create(MallActivityListSchema, { List: list })
      );
    },
  });

  handlers.set(NetMsgId.mall_activity_order_req, {
    handle(session, message) {
      const req = decodeMessage(StringSchema, message);
      const data = deps.gameData?.mallActivityDataTable.get(javaStringHashCode(req.Value));
      if (!data || !deps.payModule) {
        return session!.encodeMsg(NetMsgId.mall_activity_order_failed_ack);
      }
      const order = deps.payModule.createActivityOrder(getPlayer(session), data);
      if (!order) {
        return session!.encodeMsg(NetMsgId.mall_activity_order_failed_ack);
      }
      return session!.encodeMessage(NetMsgId.mall_activity_order_succeed_ack, OrderInfoSchema, order);
    },
  });

  handlers.set(NetMsgId.mall_custom_package_list_req, {
    handle(session) {
      // shortcut: MallCustomPackage.json and MallCustomPackagePool.json are empty in client 2.3.0.158; populate when tables have entries
      return session!.encodeMessage(
        NetMsgId.mall_custom_package_list_succeed_ack,
        MallCustomPackageListSchema,
        create(MallCustomPackageListSchema, {})
      );
    },
  });

  handlers.set(NetMsgId.daily_mall_reward_receive_req, {
    handle(session) {
      const change = getPlayer(session).questManager.claimDailyMallGift();
      if (!change) {
        return session!.encodeMsg(NetMsgId.daily_mall_reward_receive_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.daily_mall_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.daily_shop_reward_receive_req, {
    handle(session) {
      const change = getPlayer(session).questManager.claimDailyShopGift();
      if (!change) {
        return session!.encodeMsg(NetMsgId.daily_shop_reward_receive_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.daily_shop_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.resident_shop_get_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(ResidentShopGetReqSchema, message);
      const filter = req.ShopIds.length > 0 ? new Set(req.ShopIds) : null;
      const now = getCurrentServerTime();
      const shops = new Map<number, ResidentShop>();

      if (deps.gameData) {
        for (const data of deps.gameData.residentShopDataTable) {
          if ((filter && !filter.has(data.Id)) || !data.isVisible(now)) continue;
          shops.set(
            data.Id,
            create(ResidentShopSchema, {
              Id: data.Id,
              RefreshTime: BigInt(data.getNextRefreshTime(now, dailyResetHour())),
              Infos: [],
            })
          );
        }
        for (const data of deps.gameData.residentGoodsDataTable) {
          const bought = player.inventory.shopBuyCount.get(data.Id);
          if (bought === 0) continue;
          const shop = shops.get(data.ShopId);
          if (!shop) continue;
          shop.Infos.push(create(BoughtGoodsSchema, { Id: data.Id, Number: bought }));
        }
      }

      return session!.encodeMessage(
        NetMsgId.resident_shop_get_succeed_ack,
        ResidentShopGetRespSchema,
        create(ResidentShopGetRespSchema, { Shops: [...shops.values()] })
      );
    },
  });

  handlers.set(NetMsgId.resident_shop_purchase_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(ResidentShopPurchaseReqSchema, message);
      const data = deps.gameData?.residentGoodsDataTable.get(req.GoodsId);
      if (!data) {
        return session!.encodeMsg(NetMsgId.resident_shop_purchase_failed_ack);
      }
      const shopData = deps.gameData?.residentShopDataTable.get(data.ShopId);
      const now = getCurrentServerTime();
      if (!shopData || !shopData.isVisible(now)) {
        return session!.encodeMsg(NetMsgId.resident_shop_purchase_failed_ack);
      }
      if (
        deps.gameData &&
        !matchesResidentGoodsAppear(
          deps.gameData,
          player.inventory.shopBuyCount,
          data.AppearCondType,
          data.appearCondParams
        )
      ) {
        return session!.encodeMsg(NetMsgId.resident_shop_purchase_failed_ack);
      }
      const bought = player.inventory.shopBuyCount.get(data.Id);
      if (data.MaximumLimit > 0 && req.Number > data.getStock(bought)) {
        return session!.encodeMsg(NetMsgId.resident_shop_purchase_failed_ack);
      }
      const change = player.inventory.buyShopItem(data, req.Number);
      if (!change) {
        return session!.encodeMsg(NetMsgId.resident_shop_purchase_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.resident_shop_purchase_succeed_ack,
        ResidentShopPurchaseRespSchema,
        create(ResidentShopPurchaseRespSchema, {
          Change: change.toProto(),
          PurchasedNumber: req.Number,
          Shop: create(ResidentShopSchema, {
            Id: data.ShopId,
            RefreshTime: BigInt(shopData.getNextRefreshTime(now, dailyResetHour())),
          }),
        })
      );
    },
  });

  handlers.set(NetMsgId.redeem_code_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(StringSchema, message);
      const code = req.Value.trim().toUpperCase();
      const entry = code ? deps.redeemCodes?.get(code) : undefined;
      if (!entry || (entry.expireAt && entry.expireAt > 0 && getCurrentServerTime() > entry.expireAt)) {
        return session!.encodeMessage(
          NetMsgId.redeem_code_failed_ack,
          ErrorSchema,
          create(ErrorSchema, { Code: PlayerErrorCode.ErrRedeemCodeInvalid })
        );
      }
      if (player.progress.hasRedeemedCode(code)) {
        return session!.encodeMessage(
          NetMsgId.redeem_code_failed_ack,
          ErrorSchema,
          create(ErrorSchema, { Code: PlayerErrorCode.ErrRedeemCodeAlreadyUsed })
        );
      }
      const rewardMap = new ItemParamMap();
      const items = [];
      for (const [tidStr, qty] of Object.entries(entry.items)) {
        const tid = Number(tidStr);
        if (tid <= 0 || qty <= 0) continue;
        rewardMap.add(tid, qty);
        items.push(create(ItemTplSchema, { Tid: tid, Qty: qty }));
      }
      const change = player.inventory.addItems(rewardMap);
      player.progress.markCodeRedeemed(code);
      return session!.encodeMessage(
        NetMsgId.redeem_code_succeed_ack,
        RedeemCodeRespSchema,
        create(RedeemCodeRespSchema, { Items: items, Change: change.toProto() })
      );
    },
  });

  handlers.set(NetMsgId.client_event_report_req, {
    handle(session) {
      getPlayer(session).trigger(QuestCondition.ClientReport, 1, 1005, 0);
      return session!.encodeMessage(
        NetMsgId.client_event_report_succeed_ack,
        NilSchema,
        create(NilSchema, {})
      );
    },
  });
}
