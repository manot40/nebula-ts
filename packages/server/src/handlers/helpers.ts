import type { Player } from '@nebula/game';
import { ItemParamMap } from '@nebula/shared';
import type { GameSession } from '../session';

export function getPlayer(session: GameSession | null): Player {
  if (session === null || session.player === null) {
    throw new Error('Handler requires an authenticated player session');
  }
  return session.player as unknown as Player;
}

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
