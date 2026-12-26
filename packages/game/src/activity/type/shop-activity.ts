import { create } from '@bufbuild/protobuf';
import type { ActivityDef, GameDoc } from '@nebula/model';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import {
  BoughtGoodsSchema,
  ResidentShopSchema,
  type ResidentShop,
} from '@nebula/proto/gen/Public_pb';
import { ItemParamMap } from '@nebula/shared';
import type { ActivityManager } from '../activity-manager';
import { GameActivity } from '../game-activity';
import type { PlayerChangeInfo } from '../../player/player-change-info';

export class ActivityShopInfo {
  boughtGoods = new ItemParamMap();

  getBoughtCount(goodsId: number): number {
    return this.boughtGoods.get(goodsId);
  }

  static fromDocument(doc: GameDoc): ActivityShopInfo {
    const info = new ActivityShopInfo();
    if (doc.boughtGoods && typeof doc.boughtGoods === 'object' && !Array.isArray(doc.boughtGoods)) {
      for (const [k, v] of Object.entries(doc.boughtGoods as GameDoc)) {
        const id = Number(k);
        if (Number.isInteger(id) && typeof v === 'number') info.boughtGoods.set(id, v);
      }
    }
    return info;
  }

  toDocument(): GameDoc {
    return { boughtGoods: this.boughtGoods };
  }

  toProto(id = 0): ResidentShop {
    return create(ResidentShopSchema, {
      Id: id,
      Infos: [...this.boughtGoods.entries()].map(([Id, Number]) =>
        create(BoughtGoodsSchema, { Id, Number })
      ),
    });
  }
}

/** Ported from emu.nebula.game.activity.type.ShopActivity. */
export class ShopActivity extends GameActivity {
  readonly activityKind = 'ShopActivity';
  shops = new Map<number, ActivityShopInfo>();

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
    const control = manager.host.gameData.activityShopControlDataTable.get(data.Id);
    if (control) {
      for (const id of control.ShopIds) {
        if (manager.host.gameData.activityShopDataTable.get(id)) {
          this.shops.set(id, new ActivityShopInfo());
        }
      }
    }
  }

  buy(shopId: number, goodsId: number, count: number): PlayerChangeInfo | null {
    const shop = this.shops.get(shopId);
    if (!shop) return null;
    const data = this.manager.host.gameData.activityShopDataTable.get(shopId);
    if (!data) return null;
    const goods = data.goods.get(goodsId);
    if (!goods) return null;

    if (goods.MaximumLimit > 0) {
      const limit = goods.MaximumLimit - shop.getBoughtCount(goodsId);
      if (count > limit) return null;
    }

    const change = this.manager.host.buyItem(data.CurrencyItemId, goods.Price, goods.items, count);
    if (!change) return null;

    shop.boughtGoods.add(goodsId, count);
    this.save();
    change.extraData = shop;
    return change;
  }

  loadFromDocument(doc: GameDoc): void {
    if (doc.shops && typeof doc.shops === 'object' && !Array.isArray(doc.shops)) {
      for (const [k, v] of Object.entries(doc.shops as GameDoc)) {
        const id = Number(k);
        if (Number.isInteger(id) && v && typeof v === 'object' && !Array.isArray(v)) {
          this.shops.set(id, ActivityShopInfo.fromDocument(v as GameDoc));
        }
      }
    }
  }

  toDocument(): GameDoc {
    const shops: GameDoc = {};
    for (const [k, v] of this.shops.entries()) shops[String(k)] = v.toDocument();
    return { _t: this.activityKind, id: this.id, shops };
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    msg.Activity = {
      case: 'Shop',
      value: {
        $typeName: 'proto.ActivityShop',
        Shops: [...this.shops.entries()].map(([id, shop]) => shop.toProto(id)),
      },
    };
  }
}
