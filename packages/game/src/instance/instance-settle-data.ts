import type { GameData, InstanceData } from '@nebula/model';
import type { ItemParamMap } from '@nebula/shared';

type RewardAwareInstanceData = InstanceData & {
  getFirstRewards(rewardType?: number, gameData?: GameData): { generate(): ItemParamMap };
  getRewards(rewardType?: number, gameData?: GameData): { generate(): ItemParamMap };
};

/** Ported from emu.nebula.game.instance.InstanceSettleData. */
export class InstanceSettleData {
  isWin = false;
  isFirst = false;
  exp = 0;
  firstRewards: ItemParamMap | null = null;
  rewards: ItemParamMap | null = null;

  generateRewards(data: InstanceData, rewardType = 0, gameData?: GameData): void {
    const aware = data as RewardAwareInstanceData;
    if (this.isFirst) {
      this.firstRewards = aware.getFirstRewards(rewardType, gameData).generate();
    }
    this.rewards = aware.getRewards(rewardType, gameData).generate();
  }
}
