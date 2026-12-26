import {
  CURRENCY_TYPE_CASH,
  CURRENCY_TYPE_FREE,
  CURRENCY_TYPE_ITEM,
  ItemParamMap,
  TAG_SKIN,
  UNLIMITED_STOCK,
  dateToSeconds,
  fromRefreshType,
  getNextResetTimeSeconds,
  javaStringHashCode,
  safeJsonDecode,
} from '@nebula/shared';
import { BaseDef } from './base';
import type { DataTable } from './data-table';

export interface ShopsDefContext {
  monthlyCardRewardDataTable: DataTable<MonthlyCardRewardDef>;
}

/** Ported from emu.nebula.data.resources.MallGemDef. */
export class MallGemDef extends BaseDef {
  IdString = '';
  BaseItemId = 0;
  BaseItemQty = 0;
  ExperiencedBonusItemId = 0;
  ExperiencedBonusItemQty = 0;
  MaidenBonusItemID = 0;
  MaidenBonusItemQty = 0;
  Price = 0;

  override getId(): number {
    return javaStringHashCode(this.IdString);
  }

  buildProducts(hasMaidenBonus: boolean): ItemParamMap {
    const products = new ItemParamMap();
    if (this.BaseItemId > 0 && this.BaseItemQty > 0) {
      products.add(this.BaseItemId, this.BaseItemQty);
    }
    if (hasMaidenBonus) {
      if (this.MaidenBonusItemID > 0 && this.MaidenBonusItemQty > 0) {
        products.add(this.MaidenBonusItemID, this.MaidenBonusItemQty);
      }
      return products;
    }
    if (this.ExperiencedBonusItemId > 0 && this.ExperiencedBonusItemQty > 0) {
      products.add(this.ExperiencedBonusItemId, this.ExperiencedBonusItemQty);
    }
    return products;
  }
}

/** Ported from emu.nebula.data.resources.MallMonthlyCardDef. */
export class MallMonthlyCardDef extends BaseDef {
  IdString = '';
  MonthlyCardId = 0;
  Price = 0;
  BaseItemId = 0;
  BaseItemQty = 0;
  MaxDays = 0;

  private productsCache?: ItemParamMap;
  private dailyRewardsCache?: ItemParamMap;

  override getId(): number {
    return javaStringHashCode(this.IdString);
  }

  getMonthlyCardDuration(): number {
    return 30;
  }

  canPurchase(remainingDays: number): boolean {
    return remainingDays <= this.MaxDays;
  }

  getProducts(): ItemParamMap {
    if (!this.productsCache) {
      this.productsCache = new ItemParamMap();
      if (this.BaseItemId > 0 && this.BaseItemQty > 0) {
        this.productsCache.add(this.BaseItemId, this.BaseItemQty);
      }
    }
    return this.productsCache;
  }

  getDailyRewards(gameData: ShopsDefContext): ItemParamMap {
    if (!this.dailyRewardsCache) {
      this.dailyRewardsCache = new ItemParamMap();
      for (const rewardData of gameData.monthlyCardRewardDataTable) {
        if (rewardData.CardId === this.MonthlyCardId) {
          this.dailyRewardsCache.add(rewardData.rewards);
          break;
        }
      }
    }
    return this.dailyRewardsCache.clone();
  }
}

/** Ported from emu.nebula.data.resources.MallPackageDef. */
export class MallPackageDef extends BaseDef {
  IdString = '';
  Stock = 0;
  CurrencyType = 0;
  CurrencyItemId = 0;
  CurrencyItemQty = 0;
  Tag = 0;
  Items = '';
  ListTime = '';
  DeListTime = '';
  RefreshType = 0;
  OrderCondType = 0;
  OrderCondParams = '';
  ListCondType = 0;
  ListCondParams = '';

  products = new ItemParamMap();
  listTimeSeconds = 0;
  delistTimeSeconds = 0;
  orderCondParams: number[] | null = null;
  listCondParams: number[] | null = null;

  override getId(): number {
    return javaStringHashCode(this.IdString);
  }

  getStock(boughtCount: number): number {
    return Math.max(this.Stock - boughtCount, 0);
  }

  isFreePackage(): boolean {
    return this.CurrencyType === CURRENCY_TYPE_FREE;
  }

  isCashPackage(): boolean {
    return this.CurrencyType === CURRENCY_TYPE_CASH;
  }

  isItemPackage(): boolean {
    return this.CurrencyType === CURRENCY_TYPE_ITEM;
  }

  isVisible(nowSeconds: number, showAllSkinInMall: boolean, listCondMatches: boolean): boolean {
    if (!(this.Tag === TAG_SKIN && showAllSkinInMall)) {
      if (this.listTimeSeconds > 0 && nowSeconds < this.listTimeSeconds) {
        return false;
      }
      if (this.delistTimeSeconds > 0 && nowSeconds >= this.delistTimeSeconds) {
        return false;
      }
    }
    return listCondMatches;
  }

  canPurchase(
    boughtCount: number,
    nowSeconds: number,
    showAllSkinInMall: boolean,
    listCondMatches: boolean,
    orderCondMatches: boolean
  ): boolean {
    return (
      this.isVisible(nowSeconds, showAllSkinInMall, listCondMatches) &&
      this.getStock(boughtCount) > 0 &&
      orderCondMatches
    );
  }

  getNextRefreshTime(nowSeconds: number, dailyResetHour: number): number {
    const cycle = fromRefreshType(this.RefreshType);
    return cycle ? getNextResetTimeSeconds(cycle, nowSeconds, dailyResetHour) : 0;
  }

  override onLoad(): void {
    this.products = ItemParamMap.fromJsonString(this.Items);
    this.listTimeSeconds = dateToSeconds(this.ListTime);
    this.delistTimeSeconds = dateToSeconds(this.DeListTime);
    this.orderCondParams = safeJsonDecode<number[]>(this.OrderCondParams);
    this.listCondParams = safeJsonDecode<number[]>(this.ListCondParams);
  }
}

/** Ported from emu.nebula.data.resources.MallShopDef. */
export class MallShopDef extends BaseDef {
  IdString = '';
  Stock = 0;
  ExchangeItemId = 0;
  ExchangeItemQty = 0;
  ItemId = 0;
  ItemQty = 0;
  ListTime = '';
  DeListTime = '';
  RefreshType = 0;

  products = new ItemParamMap();
  listTimeSeconds = 0;
  delistTimeSeconds = 0;

  override getId(): number {
    return javaStringHashCode(this.IdString);
  }

  getStock(boughtCount: number): number {
    if (this.Stock <= 0) {
      return UNLIMITED_STOCK;
    }
    return Math.max(this.Stock - boughtCount, 0);
  }

  isVisible(nowSeconds: number): boolean {
    return (
      (this.listTimeSeconds <= 0 || nowSeconds >= this.listTimeSeconds) &&
      (this.delistTimeSeconds <= 0 || nowSeconds < this.delistTimeSeconds)
    );
  }

  canPurchase(boughtCount: number, quantity: number, nowSeconds: number): boolean {
    return quantity > 0 && this.isVisible(nowSeconds) && this.getStock(boughtCount) >= quantity;
  }

  getNextRefreshTime(nowSeconds: number, dailyResetHour: number): number {
    const cycle = fromRefreshType(this.RefreshType);
    return cycle ? getNextResetTimeSeconds(cycle, nowSeconds, dailyResetHour) : 0;
  }

  override onLoad(): void {
    this.products = new ItemParamMap();
    this.listTimeSeconds = dateToSeconds(this.ListTime);
    this.delistTimeSeconds = dateToSeconds(this.DeListTime);
    if (this.ItemId > 0) {
      this.products.add(this.ItemId, this.ItemQty);
    }
  }
}

/** Ported from emu.nebula.data.resources.MallActivityDef. */
export class MallActivityDef extends BaseDef {
  IdString = '';
  Name = '';
  Price = 0;
  ShowPrice = '';
  ActivityId = 0;

  override getId(): number {
    return javaStringHashCode(this.IdString);
  }
}

/** Ported from emu.nebula.data.resources.MonthlyCardRewardDef (MonthlyCard.json). */
export class MonthlyCardRewardDef extends BaseDef {
  Id = 0;
  CardId = 0;
  RewardId1 = 0;
  RewardNum1 = 0;
  RewardId2 = 0;
  RewardNum2 = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.RewardId1 > 0 && this.RewardNum1 > 0) {
      this.rewards.add(this.RewardId1, this.RewardNum1);
    }
    if (this.RewardId2 > 0 && this.RewardNum2 > 0) {
      this.rewards.add(this.RewardId2, this.RewardNum2);
    }
  }
}

/** Ported from emu.nebula.data.resources.ResidentShopDef. */
export class ResidentShopDef extends BaseDef {
  Id = 0;
  RefreshTimeType = 0;
  RefreshInterval = 0;
  OpenTime = '';

  openTimeSeconds = 0;

  override getId(): number {
    return this.Id;
  }

  getNextRefreshTime(nowSeconds: number, dailyResetHour: number): number {
    if (this.openTimeSeconds > 0 && nowSeconds < this.openTimeSeconds) {
      return this.openTimeSeconds;
    }
    const cycle = fromRefreshType(this.RefreshTimeType);
    return cycle ? getNextResetTimeSeconds(cycle, nowSeconds, dailyResetHour) : 0;
  }

  isVisible(nowSeconds: number): boolean {
    return this.openTimeSeconds <= 0 || this.openTimeSeconds <= nowSeconds;
  }

  override onLoad(): void {
    this.openTimeSeconds = dateToSeconds(this.OpenTime);
  }
}

/** Ported from emu.nebula.data.resources.ResidentGoodsDef. */
export class ResidentGoodsDef extends BaseDef {
  Id = 0;
  ShopId = 0;
  MaximumLimit = 0;
  ItemId = 0;
  ItemQuantity = 0;
  CurrencyItemId = 0;
  Price = 0;
  AppearCondType = 0;
  AppearCondParams = '';

  products = new ItemParamMap();
  appearCondParams: number[] | null = null;

  override getId(): number {
    return this.Id;
  }

  getStock(boughtCount: number): number {
    return Math.max(this.MaximumLimit - boughtCount, 0);
  }

  override onLoad(): void {
    this.products = new ItemParamMap();
    this.appearCondParams = safeJsonDecode<number[]>(this.AppearCondParams);
    if (this.ItemId > 0) {
      this.products.add(this.ItemId, this.ItemQuantity);
    }
  }
}
