import { create } from '@bufbuild/protobuf';
import { ItemType, type GameData } from '@nebula/model';
import { AcquireSchema, TransformSchema } from '@nebula/proto/gen/Public_pb';
import { ItemParamMap } from '@nebula/shared';
import { ItemAcquireMap } from '../inventory/item-acquire-map';
import type { Player } from '../player/player';
import type { PlayerChangeInfo } from '../player/player-change-info';
import { toItemTpls } from '../inventory/item-tpls';

const MAX_DISC_COUNT = 6;
const ITEM_ID_TRAVEL_PERMIT = 23;
const ITEM_ID_EXPERT_PERMIT = 24;
const EXPERT_PERMIT_PER_DUP_CHAR = 40;
const TRAVEL_PERMIT_PER_DISC = 100;

export interface TransformLog {
  readonly srcItems: ItemParamMap;
  readonly dstItems: ItemParamMap;
}

export interface RewardPlan {
  readonly acquireItems: ItemAcquireMap;
  readonly grantItems: ItemParamMap;
  readonly transformLog: TransformLog;
  readonly characterCount: number;
}

type GachaLookupData = Pick<GameData, 'itemDataTable' | 'characterDataTable' | 'discDataTable'>;

/** Ported from emu.nebula.game.gacha.GachaRewardResolver. */
export const GachaRewardResolver = {
  isResolvable(cards: readonly number[], gameData: GachaLookupData): boolean {
    if (cards.length === 0) return false;
    for (const itemId of cards) {
      const itemData = gameData.itemDataTable.get(itemId);
      if (!itemData) return false;
      if (itemData.itemType === ItemType.Char && !gameData.characterDataTable.get(itemId)) return false;
      if (itemData.itemType === ItemType.Disc && !gameData.discDataTable.get(itemId)) return false;
    }
    return true;
  },

  acquire(player: Player, cards: readonly number[], gameData: GameData): ItemAcquireMap {
    return new ItemAcquireMap(
      {
        gameData,
        hasCharacter: (id) => player.characters.hasCharacter(id),
        getDiscStar: (id) => {
          const d = player.characters.getDiscById(id);
          return d ? { star: d.star, transformItemId: d.data.TransformItemId } : undefined;
        },
        getItemCount: (id) => player.inventory.getItemCount(id),
      },
      cards
    );
  },

  resolve(
    acquireItems: ItemAcquireMap,
    baseBonusItems: ItemParamMap | null,
    gameData: GachaLookupData
  ): RewardPlan {
    const grantItems = new ItemParamMap();
    if (baseBonusItems) grantItems.add(baseBonusItems);

    const transformSrcItems = new ItemParamMap();
    const transformDstItems = new ItemParamMap();
    let characters = 0;

    for (const [id, acquire] of acquireItems.items.entries()) {
      if (acquire.type === ItemType.Char) {
        const count = acquire.count;
        const newCharacterCount = acquire.begin === 0 ? 1 : 0;
        const duplicateCount = Math.max(count - newCharacterCount, 0);

        if (duplicateCount > 0) {
          const charData = gameData.characterDataTable.get(id);
          if (!charData) continue;
          transformSrcItems.add(id, duplicateCount);
          transformDstItems.add(charData.FragmentsId, charData.TransformQty * duplicateCount);
          transformDstItems.add(ITEM_ID_EXPERT_PERMIT, EXPERT_PERMIT_PER_DUP_CHAR * duplicateCount);
        }
        if (newCharacterCount > 0) {
          grantItems.add(id, newCharacterCount);
        }
        characters += acquire.count;
      } else if (acquire.type === ItemType.Disc) {
        const begin = acquire.begin;
        const count = acquire.count;
        const newDiscCount = begin === 0 ? 1 : 0;
        const duplicateCount = Math.max(count - newDiscCount, 0);
        const effectiveBegin = begin + newDiscCount;

        const maxTransformCount = Math.max(MAX_DISC_COUNT - effectiveBegin, 0);
        const transformCount = Math.min(duplicateCount, maxTransformCount);
        const extraCount = Math.max(duplicateCount - transformCount, 0);

        if (transformCount > 0) {
          const discData = gameData.discDataTable.get(id);
          if (!discData) continue;
          transformSrcItems.add(id, transformCount);
          transformDstItems.add(discData.TransformItemId, transformCount);
        }
        if (extraCount > 0) {
          transformSrcItems.add(id, extraCount);
          transformDstItems.add(ITEM_ID_TRAVEL_PERMIT, TRAVEL_PERMIT_PER_DISC * extraCount);
        }
        if (newDiscCount > 0) {
          grantItems.add(id, newDiscCount);
        }
        grantItems.add(ITEM_ID_TRAVEL_PERMIT, TRAVEL_PERMIT_PER_DISC * acquire.count);
      } else {
        grantItems.add(id, acquire.count);
      }
    }

    grantItems.add(transformDstItems);
    return {
      acquireItems,
      grantItems,
      transformLog: { srcItems: transformSrcItems, dstItems: transformDstItems },
      characterCount: characters,
    };
  },

  apply(
    addItems: (items: ItemParamMap, change: PlayerChangeInfo) => PlayerChangeInfo,
    plan: RewardPlan,
    change: PlayerChangeInfo
  ): number {
    addItems(plan.grantItems, change);
    change.add(AcquireSchema, plan.acquireItems.toProto());
    const transform = create(TransformSchema, {
      Src: toItemTpls(plan.transformLog.srcItems),
      Dst: toItemTpls(plan.transformLog.dstItems),
    });
    change.add(TransformSchema, transform);
    return plan.characterCount;
  },
};
