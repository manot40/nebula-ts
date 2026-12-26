import { create, toBinary } from '@bufbuild/protobuf';
import type {
  BattlePassDef,
  MallActivityDef,
  MallGemDef,
  MallMonthlyCardDef,
  MallPackageDef,
} from '@nebula/model';
import { NetMsgId, encodeMsg } from '@nebula/proto';
import { OrderInfoSchema, type OrderInfo } from '@nebula/proto/gen/MallGemOrder_pb';
import { OrderStateChangeSchema } from '@nebula/proto/gen/Notify_pb';
import { ChangeInfoSchema, type ChangeInfo } from '@nebula/proto/gen/Public_pb';
import { ItemParamMap } from '@nebula/shared';
import type { Player } from '../player/player';
import { MallOrderCollectResult } from './mall-order-collect-result';

export interface MallLoginActivityLike {
  isActive(): boolean;
  activate(): void;
}

export interface PayModuleOptions {
  readonly httpBindPort: number;
  readonly getMallLoginActivity?: (player: Player, activityId: number) => MallLoginActivityLike | undefined;
}

type CollectSettlement = (player: Player) => MallOrderCollectResult | Promise<MallOrderCollectResult>;

/** Ported from emu.nebula.game.mall.PayModule. */
export class PayModule {
  private readonly pendingCollects = new Map<number, CollectSettlement>();

  constructor(private readonly options: PayModuleOptions) {}

  clearPendingCollect(uid: number): void {
    this.pendingCollects.delete(uid);
  }

  async consumePendingCollect(uid: number, player: Player): Promise<MallOrderCollectResult | null> {
    const settlement = this.pendingCollects.get(uid);
    if (!settlement) return null;
    this.pendingCollects.delete(uid);
    return settlement(player);
  }

  pushInventoryNotifies(player: Player, items: ChangeInfo | null | undefined): void {
    if (!items || items.Props.length === 0) return;
    player.addNextPackage(NetMsgId.items_change_notify, ChangeInfoSchema, items);
  }

  createGemOrder(player: Player, data: MallGemDef): OrderInfo {
    return this.createOrder(player.uid, 'gem', data.IdString, (collectPlayer) => {
      const change = collectPlayer.inventory.buyMallGem(data);
      return MallOrderCollectResult.of(change.toProto());
    });
  }

  createMonthlyCardOrder(player: Player, data: MallMonthlyCardDef): OrderInfo | null {
    const remaining = player.getMonthlyCardRemainingDays(data.IdString);
    if (!data.canPurchase(remaining)) return null;
    const durationDays = data.getMonthlyCardDuration();

    return this.createOrder(player.uid, 'monthly', data.IdString, (collectPlayer) => {
      const change = collectPlayer.inventory.buyMallMonthlyCard(data);
      collectPlayer.activateMonthlyCard(data.IdString, durationDays);
      return MallOrderCollectResult.of(change.toProto());
    });
  }

  createPackageOrder(player: Player, data: MallPackageDef, canPurchase: boolean): OrderInfo | null {
    if (!data.isCashPackage() || !canPurchase) return null;
    return this.createOrder(player.uid, 'package', data.IdString, (collectPlayer) => {
      const change = collectPlayer.inventory.buyMallPackage(data);
      if (!change) return MallOrderCollectResult.empty();
      return MallOrderCollectResult.of(change.toProto());
    });
  }

  createActivityOrder(player: Player, data: MallActivityDef): OrderInfo | null {
    const activity = this.options.getMallLoginActivity?.(player, data.ActivityId);
    if (!activity || activity.isActive()) return null;

    return this.createOrder(player.uid, 'activity', data.IdString, (collectPlayer) => {
      const target = this.options.getMallLoginActivity?.(collectPlayer, data.ActivityId);
      if (!target || target.isActive()) return MallOrderCollectResult.empty();
      target.activate();
      return MallOrderCollectResult.empty();
    });
  }

  createBattlePassOrder(player: Player, data: BattlePassDef, requestedMode: number): OrderInfo {
    return this.createOrder(
      player.uid,
      'battlepass',
      `${data.ID}:${requestedMode}`,
      (collectPlayer) => {
        const bp = collectPlayer.battlePassManager.battlePass;
        const currentMode = bp.mode;
        if (requestedMode <= currentMode) return MallOrderCollectResult.empty();

        bp.mode = requestedMode;
        if (requestedMode === 2 && data.LuxuryBonusLevel > 0) {
          bp.setLevel(bp.level + data.LuxuryBonusLevel);
        }

        const rewards = new ItemParamMap();
        if (requestedMode === 2) {
          if (currentMode === 0 && data.LuxuryTid > 0 && data.LuxuryQty > 0) {
            rewards.add(data.LuxuryTid, data.LuxuryQty);
          } else if (currentMode === 1 && data.ComplementaryTid > 0 && data.ComplementaryQty > 0) {
            rewards.add(data.ComplementaryTid, data.ComplementaryQty);
          }
        }
        bp.save();

        if (rewards.size === 0) return MallOrderCollectResult.empty();
        const change = collectPlayer.inventory.addItems(rewards);
        const proto = change.toProto();
        return MallOrderCollectResult.split(proto, proto);
      }
    );
  }

  createOrderForTest(
    uid: number,
    orderType: string,
    payloadKey: string,
    settlement: CollectSettlement
  ): OrderInfo {
    return this.createOrder(uid, orderType, payloadKey, settlement);
  }

  private createOrder(
    uid: number,
    orderType: string,
    payloadKey: string,
    settlement: CollectSettlement
  ): OrderInfo {
    const orderId = `${orderType}.${uid}.${Date.now()}`;
    this.pendingCollects.set(uid, settlement);
    const paidNotify = create(OrderStateChangeSchema, {
      OrderId: orderId,
      Store: orderId.startsWith('battlepass.') ? 3 : 1,
    });
    return create(OrderInfoSchema, {
      Id: orderId,
      ExtraData: `${orderType}:${payloadKey}:${orderId}`,
      NotifyUrl: `http://localhost:${this.options.httpBindPort}/mock-pay`,
      NextPackage: encodeMsg(NetMsgId.order_paid_notify, toBinary(OrderStateChangeSchema, paidNotify)),
    });
  }
}
