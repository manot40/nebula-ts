import type { GameData } from '@nebula/model';
import { ItemParamMap } from '@nebula/shared';

export enum ShopCondition {
  None = 0,
  WorldClassSpecific = 71,
  ShopPreGoodsSellOut = 85,
  ActivityShopPreGoodsSellOut = 115,
}

export function matchesShopCondition(
  playerLevel: number,
  condType: number,
  condParams: readonly number[] | null | undefined
): boolean {
  if (condType === ShopCondition.None) {
    return true;
  }
  if (condType === ShopCondition.WorldClassSpecific) {
    const required = condParams && condParams.length > 0 ? condParams[0]! : 0;
    return playerLevel >= required;
  }
  return false;
}

export function matchesResidentGoodsAppear(
  gameData: GameData,
  shopBuyCount: ItemParamMap,
  condType: number,
  condParams: readonly number[] | null | undefined
): boolean {
  if (condType === ShopCondition.None) {
    return true;
  }
  if (condType === ShopCondition.ShopPreGoodsSellOut) {
    if (!condParams || condParams.length < 2) {
      return false;
    }
    const requiredGoodsId = condParams[1]!;
    const requiredGoods = gameData.residentGoodsDataTable.get(requiredGoodsId);
    if (!requiredGoods) {
      return false;
    }
    const boughtCount = shopBuyCount.get(requiredGoodsId);
    return boughtCount > 0 && boughtCount >= requiredGoods.MaximumLimit;
  }
  return false;
}
