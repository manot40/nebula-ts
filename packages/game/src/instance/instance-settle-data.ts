import type { GameData, InstanceData } from '@nebula/model';
import type { ItemParamMap } from '@nebula/shared';

/** Ported from emu.nebula.game.instance.InstanceSettleData. */
export class InstanceSettleData {
  isWin = false;
  isFirst = false;
  exp = 0;
  firstRewards: ItemParamMap | null = null;
  rewards: ItemParamMap | null = null;

  generateRewards(data: InstanceData, rewardType = 0, gameData?: GameData): void {
    if (this.isFirst) {
      this.firstRewards = data.getFirstRewards(rewardType, gameData).generate();
    }
    this.rewards = data.getRewards(rewardType, gameData).generate();
  }
}
