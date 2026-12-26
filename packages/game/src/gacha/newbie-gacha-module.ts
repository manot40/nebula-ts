import { create } from '@bufbuild/protobuf';
import type { GameData } from '@nebula/model';
import { GachaNewbieInfoSchema, type GachaNewbieInfo } from '@nebula/proto/gen/GachaNewbieInfoOuterClass_pb';
import { UI32SSchema } from '@nebula/proto/gen/Public_pb';
import { ItemAcquireMap } from '../inventory/item-acquire-map';
import type { Player } from '../player/player';
import { PlayerChangeInfo } from '../player/player-change-info';
import { GachaRewardResolver } from './gacha-reward-resolver';
import { NewbieRollStrategy } from './newbie-roll-strategy';

/** Ported from emu.nebula.game.gacha.NewbieGachaModule. */
export class NewbieGachaModule {
  constructor(private readonly gameData: GameData) {}

  listInfos(player: Player): GachaNewbieInfo[] {
    const infos: GachaNewbieInfo[] = [];
    for (const data of this.gameData.gachaNewbieDataTable) {
      const state = player.gachaManager.getOrCreateNewbieState(data);
      const usedSpinCount = Math.max(0, data.SpinCount - state.remainingSpinCount);
      const info = create(GachaNewbieInfoSchema, {
        Id: data.Id,
        Times: usedSpinCount,
        Receive: state.received,
      });

      if (!state.received) {
        if (state.pendingResult && state.pendingResult.length > 0) {
          info.Temp = create(UI32SSchema, { Values: [...state.pendingResult] });
        }
        for (const cards of state.savedResults) {
          if (cards.length > 0) {
            info.Cards.push(create(UI32SSchema, { Values: [...cards] }));
          }
        }
      }
      infos.push(info);
    }
    return infos;
  }

  spin(player: Player, newbieId: number): number[] | null {
    const newbieDef = this.gameData.gachaNewbieDataTable.get(newbieId);
    if (!newbieDef) return null;
    const bannerDef = this.gameData.gachaDataTable.get(newbieDef.Id);
    if (!bannerDef) return null;

    const state = player.gachaManager.getOrCreateNewbieState(newbieDef);
    if (player.gachaManager.isNewbieObtainLocked(newbieDef.Id) || !state.canSpin()) {
      return null;
    }

    const cards = NewbieRollStrategy.rollTenPull(
      bannerDef,
      NewbieRollStrategy.defaultProfile(),
      this.gameData
    );
    if (!cards || !GachaRewardResolver.isResolvable(cards, this.gameData)) {
      return null;
    }
    if (!state.applySpinResult(cards)) return null;

    player.gachaManager.saveNewbieState(state);
    return cards;
  }

  save(player: Player, newbieId: number, index: number | null): boolean {
    const newbieDef = this.gameData.gachaNewbieDataTable.get(newbieId);
    if (!newbieDef) return false;
    if (player.gachaManager.isNewbieObtainLocked(newbieId)) return false;

    const state = player.gachaManager.getOrCreateNewbieState(newbieDef);
    if (!state.canSavePendingResult() || !state.savePendingResult(index)) {
      return false;
    }
    player.gachaManager.saveNewbieState(state);
    return true;
  }

  obtain(player: Player, newbieId: number, index: number): PlayerChangeInfo | null {
    const newbieDef = this.gameData.gachaNewbieDataTable.get(newbieId);
    if (!newbieDef) return null;
    const stateId = newbieDef.Id;
    if (!player.gachaManager.tryLockNewbieObtain(stateId)) return null;

    try {
      const state = player.gachaManager.findNewbieState(stateId);
      if (!state || !state.canObtain(index)) return null;

      const cards = state.copySavedResult(index);
      if (!cards || !GachaRewardResolver.isResolvable(cards, this.gameData)) return null;

      const acquireItems = new ItemAcquireMap(
        {
          gameData: this.gameData,
          hasCharacter: (id) => player.characters.hasCharacter(id),
          getDiscStar: (id) => {
            const d = player.characters.getDiscById(id);
            return d ? { star: d.star, transformItemId: d.data.TransformItemId } : undefined;
          },
          getItemCount: (id) => player.inventory.getItemCount(id),
        },
        cards
      );
      const plan = GachaRewardResolver.resolve(acquireItems, null, this.gameData);
      if (!state.markReceived(index)) return null;

      player.gachaManager.saveNewbieState(state);
      const change = new PlayerChangeInfo();
      GachaRewardResolver.apply((items, ch) => player.inventory.addItems(items, ch), plan, change);
      return change;
    } finally {
      player.gachaManager.unlockNewbieObtain(stateId);
    }
  }
}
