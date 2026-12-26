import { create } from '@bufbuild/protobuf';
import { QuestCondition } from '@nebula/model';
import {
  HawkerCaseDataSchema,
  HawkerGoodsSchema,
  InteractSelectRespSchema,
  type HawkerCaseData,
  type StarTowerRoomCase,
} from '@nebula/proto/gen/PublicStarTower_pb';
import { NilSchema } from '@nebula/proto/gen/Public_pb';
import type {
  StarTowerInteractReq,
  StarTowerInteractResp,
} from '@nebula/proto/gen/StarTowerInteract_pb';
import {
  TOWER_COIN_ITEM_ID,
  VITA_ENERGY_COST,
  VITA_ENERGY_ITEM_ID,
  randomChance,
  randomRange,
} from '@nebula/shared';
import { PlayerChangeInfo } from '../../player/player-change-info';
import { StarTowerShopGoods } from '../star-tower-shop-goods';
import { CaseType } from './case-type';
import { StarTowerBaseCase } from './star-tower-base-case';

/** Ported from emu.nebula.game.tower.cases.StarTowerHawkerCase. */
export class StarTowerHawkerCase extends StarTowerBaseCase {
  readonly goods = new Map<number, StarTowerShopGoods>();

  override getType(): CaseType {
    return CaseType.Hawker;
  }

  override removeAfterInteract(): boolean {
    return false;
  }

  override onRegister(): void {
    this.initGoods();
  }

  initGoods(): void {
    this.goods.clear();

    const total = this.modifiers.shopGoodsCount;
    const minSubNotes = Math.min(3, total);
    const minPotentials = total >= 6 ? Math.trunc(total / 2) : total > minSubNotes ? 1 : 0;
    const maxSubNotes = Math.max(minSubNotes, total - minPotentials);

    const subNotes = randomRange(minSubNotes, maxSubNotes);
    const potentials = total - subNotes;
    const hasCoins = this.game.getResCount(TOWER_COIN_ITEM_ID) >= 500;

    for (let i = 0; i < potentials; i++) {
      const item = new StarTowerShopGoods(1, 1, 102, 200);
      if (Math.random() < 0.2) item.setCharPos(1);
      this.addGoods(item);
    }

    const usedSubNoteIds = new Set<number>();
    for (let i = 0; i < subNotes; i++) {
      const id = this.game.getRandomSubNoteId(usedSubNoteIds);
      usedSubNoteIds.add(id);
      const item =
        hasCoins && randomChance(0.25)
          ? new StarTowerShopGoods(2, 8, id, 400)
          : new StarTowerShopGoods(2, 3, id, 90);
      this.addGoods(item);
    }

    if (this.modifiers.shopDiscountTier1) this.applyDiscount(1.0, 2, 0.8);
    if (this.modifiers.shopDiscountTier2) this.applyDiscount(0.3, 1, 0.5);
    if (this.modifiers.shopDiscountTier3) this.applyDiscount(1.0, 1, 0.5);
  }

  private applyDiscount(chance: number, times: number, percentage: number): void {
    if (Math.random() > chance) return;
    const list = [...this.goods.values()].filter((g) => !g.hasDiscount());
    for (let i = 0; i < times; i++) {
      if (list.length === 0) break;
      const idx = Math.floor(Math.random() * list.length);
      const [item] = list.splice(idx, 1);
      item?.applyDiscount(percentage);
    }
  }

  addGoods(item: StarTowerShopGoods): void {
    this.goods.set(this.goods.size + 1, item);
  }

  override interact(req: StarTowerInteractReq, rsp: StarTowerInteractResp): StarTowerInteractResp {
    rsp.NilResp = create(NilSchema);
    const hawker = req.HawkerReq;
    if (!hawker) return rsp;

    if (hawker.ReRoll) {
      this.handleRefresh(hawker.Auto, rsp);
    } else if (hawker.Sid > 0) {
      this.handleBuy(hawker.Sid, hawker.Auto, rsp);
    }
    return rsp;
  }

  private handleRefresh(auto: boolean, rsp: StarTowerInteractResp): void {
    if (this.modifiers.shopRerollCount <= 0) return;
    const coin = this.game.getResCount(TOWER_COIN_ITEM_ID);
    const price = this.modifiers.shopRerollPrice;
    if (coin < price) return;

    this.initGoods();
    this.modifiers.consumeShopReroll();

    rsp.SelectResp = create(InteractSelectRespSchema, {
      HawkerCase: this.toHawkerCaseProto(),
    });

    const change = this.game.addItem(TOWER_COIN_ITEM_ID, -price);
    if (auto) {
      this.game.manager.host.removeItem(VITA_ENERGY_ITEM_ID, VITA_ENERGY_COST, change);
    }
    rsp.Change = change.toProto();
    this.game.manager.host.trigger(QuestCondition.TowerSpecificShopReRollTotal, 1, 0, 0);
  }

  private handleBuy(sid: number, auto: boolean, rsp: StarTowerInteractResp): void {
    const item = this.goods.get(sid);
    if (!item || item.sold) return;
    const coin = this.game.getResCount(TOWER_COIN_ITEM_ID);
    const price = item.getPrice();
    if (coin < price) return;

    item.markAsSold();
    const change = new PlayerChangeInfo();

    if (item.type === 1) {
      const charId = item.getCharId(this.game);
      this.game.addCase(this.game.createPotentialSelector(charId), rsp.Cases);
    } else {
      this.game.addItem(item.goodsId, item.getCount(), change);
    }
    this.game.addItem(TOWER_COIN_ITEM_ID, -price, change);

    this.game.manager.host.trigger(QuestCondition.TowerSpecificDifficultyShopBuyTimes, 1, 0, 0);
    if (item.hasDiscount()) {
      this.game.manager.host.trigger(QuestCondition.TowerSpecificShopBuyDiscountTotal, 1, 0, 0);
    }
    if (auto) {
      this.game.manager.host.removeItem(VITA_ENERGY_ITEM_ID, VITA_ENERGY_COST, change);
    }
    rsp.Change = change.toProto();
  }

  private toHawkerCaseProto(): HawkerCaseData {
    const purchase: number[] = [];
    const list = [];
    for (const [sid, item] of this.goods.entries()) {
      if (item.sold) purchase.push(sid);
      list.push(
        create(HawkerGoodsSchema, {
          Sid: sid,
          Type: item.type,
          Idx: item.idx,
          GoodsId: item.goodsId,
          Price: item.getDisplayPrice(),
          Tag: 1,
          ...(item.hasDiscount() ? { Discount: item.getPrice() } : {}),
          ...(item.charPos > 0 ? { CharPos: item.charPos } : {}),
        })
      );
    }
    return create(HawkerCaseDataSchema, {
      List: list,
      Purchase: purchase,
      ...(this.modifiers.shopRerollCount > 0
        ? {
            CanReRoll: true,
            ReRollTimes: this.modifiers.shopRerollCount,
            ReRollPrice: this.modifiers.shopRerollPrice,
          }
        : {}),
    });
  }

  override encodeProto(proto: StarTowerRoomCase): void {
    proto.HawkerCase = this.toHawkerCaseProto();
  }
}
