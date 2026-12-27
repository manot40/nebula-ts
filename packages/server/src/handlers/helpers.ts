import { ItemParamMap } from '@nebula/shared';

export function itemParamsFromTemplates(
  items: readonly { readonly Tid: number; readonly Qty: number }[]
): ItemParamMap {
  const map = new ItemParamMap();
  for (const item of items) {
    if (item.Tid > 0 && item.Qty > 0) {
      map.add(item.Tid, item.Qty);
    }
  }
  return map;
}
