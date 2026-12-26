import { ItemRewardList, ItemRewardParam, safeJsonDecode } from '@nebula/shared';
import { BaseDef } from './base';
import type { DataTable } from './data-table';
import type { InstanceData } from './enums';
import type { ItemDef } from './items';

export interface InstancesDefContext {
  itemDataTable: DataTable<ItemDef>;
  dailyInstanceRewardGroupDataTable: DataTable<DailyInstanceRewardGroupDef>;
  charGemInstanceRewardGroupDataTable: DataTable<CharGemInstanceRewardGroupDef>;
}

/** Ported from emu.nebula.data.resources.DailyInstanceRewardGroupDef. */
export class DailyInstanceRewardGroupDef extends BaseDef {
  GroupId = 0;
  DailyRewardType = 0;
  BaseAwardPreview = '';

  firstRewards = new ItemRewardList();
  rewards = new ItemRewardList();

  override getId(): number {
    return this.GroupId + this.DailyRewardType;
  }

  override onLoad(): void {
    this.firstRewards = new ItemRewardList();
    this.rewards = new ItemRewardList();
    this.parseRewards(this.BaseAwardPreview, this.firstRewards, this.rewards);
  }
}

/** Ported from emu.nebula.data.resources.DailyInstanceDef. */
export class DailyInstanceDef extends BaseDef implements InstanceData {
  Id = 0;
  AwardDropId = 0;
  PreLevelId = 0;
  PreLevelStar = 0;
  OneStarEnergyConsume = 0;
  NeedWorldClass = 0;

  override getId(): number {
    return this.Id;
  }

  getNeedWorldClass(): number {
    return this.NeedWorldClass;
  }

  getEnergyConsume(): number {
    return this.OneStarEnergyConsume;
  }

  getMaxStar(): number {
    // Daily instance stars are saved as a bitmask (1 + 2 + 4).
    return 7;
  }

  getRewardGroup(rewardType: number, gameData: InstancesDefContext): DailyInstanceRewardGroupDef | undefined {
    return gameData.dailyInstanceRewardGroupDataTable.get(this.AwardDropId + rewardType);
  }

  getFirstRewards(rewardType?: number, gameData?: InstancesDefContext): ItemRewardList {
    if (rewardType === undefined || !gameData) {
      return new ItemRewardList();
    }
    return this.getRewardGroup(rewardType, gameData)?.firstRewards ?? new ItemRewardList();
  }

  getRewards(rewardType?: number, gameData?: InstancesDefContext): ItemRewardList {
    if (rewardType === undefined || !gameData) {
      return new ItemRewardList();
    }
    return this.getRewardGroup(rewardType, gameData)?.rewards ?? new ItemRewardList();
  }
}

/** Ported from emu.nebula.data.resources.RegionBossLevelDef. */
export class RegionBossLevelDef extends BaseDef implements InstanceData {
  Id = 0;
  PreLevelId = 0;
  PreLevelStar = 0;
  NeedWorldClass = 0;
  EnergyConsume = 0;
  BaseAwardPreview = '';

  firstRewards = new ItemRewardList();
  rewards = new ItemRewardList();

  override getId(): number {
    return this.Id;
  }

  getNeedWorldClass(): number {
    return this.NeedWorldClass;
  }

  getEnergyConsume(): number {
    return this.EnergyConsume;
  }

  getMaxStar(): number {
    return 3;
  }

  getFirstRewards(): ItemRewardList {
    return this.firstRewards;
  }

  getRewards(): ItemRewardList {
    return this.rewards;
  }

  override onLoad(): void {
    this.firstRewards = new ItemRewardList();
    this.rewards = new ItemRewardList();
    this.parseRewards(this.BaseAwardPreview, this.firstRewards, this.rewards);
  }
}

/** Ported from emu.nebula.data.resources.SkillInstanceDef. */
export class SkillInstanceDef extends BaseDef implements InstanceData {
  Id = 0;
  PreLevelId = 0;
  PreLevelStar = 0;
  NeedWorldClass = 0;
  EnergyConsume = 0;
  BaseAwardPreview = '';

  firstRewards = new ItemRewardList();
  rewards = new ItemRewardList();

  override getId(): number {
    return this.Id;
  }

  getNeedWorldClass(): number {
    return this.NeedWorldClass;
  }

  getEnergyConsume(): number {
    return this.EnergyConsume;
  }

  getMaxStar(): number {
    return 3;
  }

  getFirstRewards(): ItemRewardList {
    return this.firstRewards;
  }

  getRewards(): ItemRewardList {
    return this.rewards;
  }

  override onLoad(): void {
    this.firstRewards = new ItemRewardList();
    this.rewards = new ItemRewardList();
    this.parseRewards(this.BaseAwardPreview, this.firstRewards, this.rewards);
  }
}

/** Ported from emu.nebula.data.resources.CharGemInstanceRewardGroupDef. */
export class CharGemInstanceRewardGroupDef extends BaseDef {
  GroupId = 0;
  RewardType = 0;
  BaseAwardPreview = '';

  firstRewards = new ItemRewardList();
  rewards = new ItemRewardList();

  override getId(): number {
    return this.GroupId + this.RewardType;
  }

  override onLoad(): void {
    this.firstRewards = new ItemRewardList();
    this.rewards = new ItemRewardList();
    this.parseRewards(this.BaseAwardPreview, this.firstRewards, this.rewards);
  }
}

/** Ported from emu.nebula.data.resources.CharGemInstanceDef. */
export class CharGemInstanceDef extends BaseDef implements InstanceData {
  Id = 0;
  PreLevelId = 0;
  PreLevelStar = 0;
  NeedWorldClass = 0;
  EnergyConsume = 0;
  DropId = 0;
  BaseAwardPreview = '';

  firstRewards = new ItemRewardList();
  rewards = new ItemRewardList();

  override getId(): number {
    return this.Id;
  }

  getNeedWorldClass(): number {
    return this.NeedWorldClass;
  }

  getEnergyConsume(): number {
    return this.EnergyConsume;
  }

  getMaxStar(): number {
    return 3;
  }

  getRewardGroup(
    rewardType: number,
    gameData: InstancesDefContext
  ): CharGemInstanceRewardGroupDef | undefined {
    if (this.DropId <= 0) {
      return undefined;
    }
    return gameData.charGemInstanceRewardGroupDataTable.get(this.DropId + rewardType);
  }

  getFirstRewards(rewardType?: number, gameData?: InstancesDefContext): ItemRewardList {
    if (rewardType === undefined || !gameData) {
      return this.firstRewards;
    }
    return this.getRewardGroup(rewardType, gameData)?.firstRewards ?? this.firstRewards;
  }

  getRewards(rewardType?: number, gameData?: InstancesDefContext): ItemRewardList {
    if (rewardType === undefined || !gameData) {
      return this.rewards;
    }
    return this.getRewardGroup(rewardType, gameData)?.rewards ?? this.rewards;
  }

  override onLoad(): void {
    this.firstRewards = new ItemRewardList();
    this.rewards = new ItemRewardList();
    this.parseRewards(this.BaseAwardPreview, this.firstRewards, this.rewards);
  }
}

/** Ported from emu.nebula.data.resources.WeekBossLevelDef (LOW). */
export class WeekBossLevelDef extends BaseDef implements InstanceData {
  Id = 0;
  Difficulty = 0;
  PreLevelId = 0;
  NeedWorldClass = 0;
  BaseAwardPreview = '';

  firstRewards = new ItemRewardList();
  rewards = new ItemRewardList();

  override getId(): number {
    return this.Id;
  }

  getNeedWorldClass(): number {
    return this.NeedWorldClass;
  }

  getEnergyConsume(): number {
    return 0;
  }

  getMaxStar(): number {
    return 3;
  }

  getFirstRewards(): ItemRewardList {
    return this.firstRewards;
  }

  getRewards(): ItemRewardList {
    return this.rewards;
  }

  override onLoad(gameData: InstancesDefContext): void {
    this.firstRewards = new ItemRewardList();
    this.rewards = new ItemRewardList();

    const awards = safeJsonDecode<number[][]>(this.BaseAwardPreview);
    if (!Array.isArray(awards)) {
      return;
    }

    for (const award of awards) {
      if (!Array.isArray(award) || award.length < 2) {
        continue;
      }
      const itemId = award[0]!;
      let min = award[1]!;
      let max = min;
      const isFirst = award.length >= 3 && award[award.length - 1] === 1;

      if (min === -1) {
        min = this.Difficulty;
        max = this.Difficulty;
        const item = gameData.itemDataTable.get(itemId);
        if (item) {
          switch (item.Rarity) {
            case 2:
              max = this.Difficulty * 3;
              break;
            case 3:
              min = this.Difficulty * 2;
              max = this.Difficulty * 6;
              break;
            case 4:
              min = this.Difficulty * 3;
              max = this.Difficulty * 9;
              break;
            default:
              break;
          }
        }
      }

      const reward = new ItemRewardParam(itemId, min, max);
      if (isFirst) {
        this.firstRewards.push(reward);
      } else {
        this.rewards.push(reward);
      }
    }
  }
}
