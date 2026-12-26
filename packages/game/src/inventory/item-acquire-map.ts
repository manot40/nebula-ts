import { create } from '@bufbuild/protobuf';
import { AcqInfoSchema, AcquireSchema, type Acquire } from '@nebula/proto/gen/Public_pb';
import { ItemType, type GameData } from '@nebula/model';

export interface ItemAcquireParam {
  readonly type: ItemType;
  readonly begin: number;
  count: number;
}

export interface ItemAcquireHost {
  readonly gameData: GameData;
  hasCharacter(id: number): boolean;
  getDiscStar(id: number): { star: number; transformItemId: number } | undefined;
  getItemCount(id: number): number;
}

/** Ported from emu.nebula.game.inventory.ItemAcquireMap. */
export class ItemAcquireMap {
  readonly items = new Map<number, ItemAcquireParam>();

  constructor(host: ItemAcquireHost, list: readonly number[]) {
    for (const id of list) {
      const data = host.gameData.itemDataTable.get(id);
      if (!data || data.itemType === undefined) {
        continue;
      }
      const existing = this.items.get(id);
      if (existing) {
        existing.count++;
        continue;
      }

      let begin = 0;
      if (data.itemType === ItemType.Char) {
        if (host.hasCharacter(id)) {
          begin = 1;
        }
      } else if (data.itemType === ItemType.Disc) {
        const disc = host.getDiscStar(id);
        if (disc) {
          begin = 1 + disc.star + host.getItemCount(disc.transformItemId);
        }
      }
      this.items.set(id, { type: data.itemType, begin, count: 1 });
    }
  }

  toProto(): Acquire {
    const proto = create(AcquireSchema, {});
    for (const [tid, info] of this.items.entries()) {
      proto.List.push(
        create(AcqInfoSchema, {
          Tid: tid,
          Begin: info.begin,
          Count: info.count,
        })
      );
    }
    return proto;
  }
}
