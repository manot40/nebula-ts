import type { GameData, GameStore } from '@nebula/model';
import type { GachaNewbieInfo } from '@nebula/proto/gen/GachaNewbieInfoOuterClass_pb';
import { ItemParamMap, getCurrentServerTime } from '@nebula/shared';
import { AchievementCondition } from '../achievement/achievement-condition';
import { ItemAcquireMap } from '../inventory/item-acquire-map';
import type { Player } from '../player/player';
import { PlayerChangeInfo } from '../player/player-change-info';
import { GachaHistoryLog } from './gacha-history-log';
import { GachaMode } from './gacha-mode';
import { GachaResult } from './gacha-result';
import { GachaRewardResolver } from './gacha-reward-resolver';
import { GachaRollEngine } from './gacha-roll-engine';
import { NewbieGachaModule } from './newbie-gacha-module';

const MAX_HISTORY_SIZE = 2000;
const HISTORY_RETENTION_SECONDS = 60 * 60 * 24 * 30 * 6;

/** Ported from emu.nebula.game.gacha.GachaModule. */
export class GachaModule {
  private readonly newbieGachaModule: NewbieGachaModule;

  constructor(
    private readonly gameData: GameData,
    private readonly gameStore?: GameStore
  ) {
    this.newbieGachaModule = new NewbieGachaModule(gameData);
  }

  spin(player: Player, bannerId: number, amount: number): GachaResult | null {
    const data = this.gameData.gachaDataTable.get(bannerId);
    if (!data || !data.isActiveAt(getCurrentServerTime())) return null;
    const storage = data.getStorageData(this.gameData);
    if (!storage) return null;

    const manager = player.gachaManager;
    const info = manager.getBannerInfo(data);
    const pityState = manager.getPityState(data.StorageId);

    const inventory = player.inventory;
    const specificConsumeQty =
      data.SpecificTid > 0 && data.SpecificQty > 0
        ? Math.min(data.SpecificQty * amount, inventory.getItemCount(data.SpecificTid))
        : 0;
    const coveredPullCount =
      specificConsumeQty > 0 && data.SpecificQty > 0 ? Math.trunc(specificConsumeQty / data.SpecificQty) : 0;
    const remainingDefaultCostReq = storage.DefaultQty * Math.max(amount - coveredPullCount, 0);
    const defaultQty = inventory.getItemCount(storage.DefaultId);
    let convertReq = 0;
    if (remainingDefaultCostReq > defaultQty) {
      const convertQty = inventory.getResourceCount(storage.CostId);
      convertReq = storage.CostQty * (remainingDefaultCostReq - defaultQty);
      if (convertReq > convertQty) return null;
    }
    const consumeDefaultQty = Math.min(remainingDefaultCostReq, defaultQty);

    let pityDraft = pityState.copyForSpin();
    let bannerDraft = info.copyForSpin();

    const bonusItems = new ItemParamMap();
    if (storage.giveItemsMap.size > 0) {
      let multiplier = 1;
      if (amount === GachaMode.TEN.amount && !bannerDraft.usedFirstTen) {
        multiplier = Math.max(1, data.FirstTenShow);
        bannerDraft = {
          total: bannerDraft.total,
          usedFirstTen: true,
          usedGuarantee: bannerDraft.usedGuarantee,
        };
      }
      for (const [itemId, qty] of storage.giveItemsMap.entries()) {
        bonusItems.add(itemId, qty * multiplier * amount);
      }
    }

    const cards: number[] = [];
    for (let i = 0; i < amount; i++) {
      const pullOutcome = GachaRollEngine.pull(data, pityDraft, this.gameData);
      if (!pullOutcome || pullOutcome.itemId <= 0) return null;
      pityDraft = pullOutcome.pityDraft;
      cards.push(pullOutcome.itemId);
    }

    bannerDraft = {
      total: bannerDraft.total + amount,
      usedFirstTen: bannerDraft.usedFirstTen,
      usedGuarantee: bannerDraft.usedGuarantee,
    };

    if (!GachaRewardResolver.isResolvable(cards, this.gameData)) return null;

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
    const rewardPlan = GachaRewardResolver.resolve(acquireItems, bonusItems, this.gameData);

    const change = new PlayerChangeInfo();
    if (specificConsumeQty > 0) inventory.removeItem(data.SpecificTid, specificConsumeQty, change);
    if (convertReq > 0) inventory.removeItem(storage.CostId, convertReq, change);
    if (consumeDefaultQty > 0) inventory.removeItem(storage.DefaultId, consumeDefaultQty, change);
    GachaRewardResolver.apply((items, ch) => inventory.addItems(items, ch), rewardPlan, change);

    info.overwriteFrom(bannerDraft);
    pityState.overwriteFrom(pityDraft);
    manager.saveSpinState(info, data.StorageId, data.Id, cards);

    player.trigger(AchievementCondition.GachaTotal, amount, 0, 0);
    player.trigger(AchievementCondition.GachaCharacterTotal, rewardPlan.characterCount, 0, 0);

    return new GachaResult(info, pityDraft, change, cards);
  }

  recvGuarantee(player: Player, bannerId: number): PlayerChangeInfo | null {
    const info = player.gachaManager.findBannerInfo(bannerId);
    if (!info) return null;
    const data = this.gameData.gachaDataTable.get(bannerId);
    if (!data || !data.isActiveAt(getCurrentServerTime())) return null;
    if (!data.canGuarantee() || info.total < data.GuaranteeTimes || info.usedGuarantee) return null;

    info.usedGuarantee = true;
    player.gachaManager.saveBanner(info);
    return player.inventory.addItem(data.GuaranteeTid, data.GuaranteeQty);
  }

  recvReward(player: Player, rewardId: number): PlayerChangeInfo | null {
    const rewardData = this.gameData.gachaRewardDataTable.get(rewardId);
    if (!rewardData) return null;
    const data = this.gameData.gachaDataTable.get(rewardData.GachaId);
    if (!data || !data.isActiveAt(getCurrentServerTime())) return null;

    const info = player.gachaManager.getBannerInfo(data);
    if (info.total < rewardData.Num || info.rewards.isSet(rewardData.Index)) return null;

    info.rewards.setBit(rewardData.Index);
    player.gachaManager.saveBanner(info);
    return player.inventory.addItem(rewardData.Tid, rewardData.Qty);
  }

  async getHistories(playerUid: number, storageId: number): Promise<GachaHistoryLog[] | null> {
    if (storageId <= 0 || !this.gameData.gachaStorageDataTable.get(storageId)) {
      return null;
    }
    if (!this.gameStore) return [];
    const retentionStart = getCurrentServerTime() - HISTORY_RETENTION_SECONDS;
    const docs = await this.gameStore.findMany('gacha_history', {
      playerUid,
      type: storageId,
    });
    return docs
      .map((doc) => GachaHistoryLog.fromDocument(doc))
      .filter((log) => log.time >= retentionStart)
      .sort((a, b) => a.time - b.time)
      .slice(-MAX_HISTORY_SIZE);
  }

  listNewbieInfos(player: Player): GachaNewbieInfo[] {
    return this.newbieGachaModule.listInfos(player);
  }

  spinNewbie(player: Player, newbieId: number): number[] | null {
    return this.newbieGachaModule.spin(player, newbieId);
  }

  saveNewbie(player: Player, newbieId: number, index: number | null): boolean {
    return this.newbieGachaModule.save(player, newbieId, index);
  }

  obtainNewbie(player: Player, newbieId: number, index: number): PlayerChangeInfo | null {
    return this.newbieGachaModule.obtain(player, newbieId, index);
  }
}
