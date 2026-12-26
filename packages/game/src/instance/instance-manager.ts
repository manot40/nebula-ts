import { QuestCondition, type GameData, type InstanceData } from '@nebula/model';
import { EXP_ITEM_ID, ItemParamMap, WEEKLY_ENTRY_ITEM_ID, type IntMap } from '@nebula/shared';
import { PlayerChangeInfo } from '../player/player-change-info';
import { InstanceSettleData } from './instance-settle-data';

export interface InstanceLogLike {
  has?(id: number): boolean;
  get(id: number): number | undefined;
}

export interface InstanceManagerHost {
  readonly gameData?: GameData;
  readonly unlockInstances: boolean;
  getEnergy(): number;
  consumeEnergy(amount: number, change: PlayerChangeInfo): void;
  addItem(itemId: number, count: number, change: PlayerChangeInfo): void;
  addItems(items: ItemParamMap, change: PlayerChangeInfo): void;
  removeItem(itemId: number, count: number, change: PlayerChangeInfo): void;
  getResourceCount(itemId: number): number;
  saveInstanceLog(log: IntMap, logName: string, id: number, star: number): void;
  trigger(condition: number, progress: number, param1?: number, param2?: number): void;
  getWeekBossLog(): InstanceLogLike;
}

type RewardAwareInstanceData = InstanceData & {
  getMaxStar(): number;
  getFirstRewards(rewardType?: number, gameData?: GameData): { generate(): ItemParamMap };
  getRewards(rewardType?: number, gameData?: GameData): { generate(): ItemParamMap };
};

function hasLog(log: InstanceLogLike, id: number): boolean {
  if (log instanceof Map) return log.has(id);
  if (log.has) return log.has(id);
  return (log.get(id) ?? 0) > 0;
}

/** Ported from emu.nebula.game.instance.InstanceManager. */
export class InstanceManager {
  curInstanceId = 0;
  rewardType = 0;

  constructor(private readonly host: InstanceManagerHost) {}

  setCurInstanceId(id: number, rewardType = 0): void {
    this.curInstanceId = id;
    this.rewardType = rewardType;
  }

  hasEnergy(data: InstanceData, count = 1): boolean {
    return data.getEnergyConsume() * count <= this.host.getEnergy();
  }

  settleInstance(
    data: InstanceData,
    questCondition: number,
    log: IntMap | Map<number, number>,
    logName: string,
    star: number
  ): PlayerChangeInfo {
    const settleData = new InstanceSettleData();
    settleData.isWin = star > 0;
    settleData.isFirst = settleData.isWin && !hasLog(log, data.getId());

    const change = new PlayerChangeInfo();
    if (settleData.isWin) {
      settleData.exp = data.getEnergyConsume();
      this.host.consumeEnergy(settleData.exp, change);

      settleData.generateRewards(data, this.rewardType, this.host.gameData);

      this.host.addItem(EXP_ITEM_ID, settleData.exp, change);
      if (settleData.rewards) this.host.addItems(settleData.rewards, change);
      if (settleData.firstRewards) this.host.addItems(settleData.firstRewards, change);

      this.host.saveInstanceLog(log as IntMap, logName, data.getId(), star);
      this.host.trigger(questCondition, 1, 0, 0);
      this.host.trigger(QuestCondition.BattleTotal, 1, 0, 0);
    }

    change.setExtraData(settleData);
    this.curInstanceId = 0;
    this.rewardType = 0;
    return change.setSuccess(true);
  }

  sweepInstance(
    data: InstanceData,
    questCondition: number,
    log: IntMap | Map<number, number>,
    rewardType: number,
    count: number
  ): PlayerChangeInfo | null {
    if (count <= 0) return null;
    const aware = data as RewardAwareInstanceData;
    const stars = log.get(data.getId()) ?? 0;
    if (stars !== aware.getMaxStar()) return null;

    const energyCost = data.getEnergyConsume() * count;
    if (this.host.getEnergy() < energyCost) return null;

    const change = new PlayerChangeInfo();
    const list: ItemParamMap[] = [];
    this.host.consumeEnergy(energyCost, change);
    this.host.addItem(EXP_ITEM_ID, energyCost, change);

    const totalRewards = new ItemParamMap();
    for (let i = 0; i < count; i++) {
      const rewards = aware.getRewards(rewardType, this.host.gameData).generate();
      list.push(rewards);
      totalRewards.add(rewards);
    }

    this.host.addItems(totalRewards, change);
    change.setExtraData(list);
    this.host.trigger(questCondition, count, 0, 0);
    this.host.trigger(QuestCondition.BattleTotal, count, 0, 0);
    return change.setSuccess(true);
  }

  settleWeekly(data: InstanceData, win: boolean): PlayerChangeInfo {
    const aware = data as RewardAwareInstanceData;
    const weekLog = this.host.getWeekBossLog();
    const settleData = new InstanceSettleData();
    settleData.isWin = win;
    settleData.isFirst = settleData.isWin && !hasLog(weekLog, data.getId());

    const change = new PlayerChangeInfo();
    if (settleData.isWin) {
      const entries = this.host.getResourceCount(WEEKLY_ENTRY_ITEM_ID);
      const rewards = new ItemParamMap();

      if (entries > 0) {
        rewards.add(aware.getRewards(0, this.host.gameData).generate());
        this.host.removeItem(WEEKLY_ENTRY_ITEM_ID, 1, change);
      }
      if (settleData.isFirst) {
        rewards.add(aware.getFirstRewards(0, this.host.gameData).generate());
      }
      if (rewards.size > 0) {
        settleData.rewards = rewards;
        this.host.addItems(rewards, change);
      }

      this.host.saveInstanceLog(weekLog as IntMap, 'weekBossLog', data.getId(), 1);
      this.host.trigger(QuestCondition.WeekBoosClearSpecificDifficultyAndTotal, 1, 0, 0);
      this.host.trigger(QuestCondition.WeekBossClearTotal, 1, 0, 0);
      this.host.trigger(QuestCondition.BattleTotal, 1, 0, 0);
    }

    change.setExtraData(settleData);
    this.curInstanceId = 0;
    this.rewardType = 0;
    return change.setSuccess(true);
  }

  sweepWeekly(data: InstanceData, count: number): PlayerChangeInfo | null {
    if (count <= 0) return null;
    const aware = data as RewardAwareInstanceData;
    const weekLog = this.host.getWeekBossLog();
    const cleared = (weekLog.get(data.getId()) ?? 0) >= 1 || this.host.unlockInstances;
    if (!cleared) return null;
    if (this.host.getResourceCount(WEEKLY_ENTRY_ITEM_ID) < count) return null;

    const change = new PlayerChangeInfo();
    this.host.removeItem(WEEKLY_ENTRY_ITEM_ID, count, change);

    const list: ItemParamMap[] = [];
    const totalRewards = new ItemParamMap();
    for (let i = 0; i < count; i++) {
      const rewards = aware.getRewards(0, this.host.gameData).generate();
      list.push(rewards);
      totalRewards.add(rewards);
    }
    if (totalRewards.size > 0) {
      this.host.addItems(totalRewards, change);
    }
    change.setExtraData(list);
    this.host.trigger(QuestCondition.WeekBoosClearSpecificDifficultyAndTotal, count, 0, 0);
    this.host.trigger(QuestCondition.WeekBossClearTotal, count, 0, 0);
    this.host.trigger(QuestCondition.BattleTotal, count, 0, 0);
    return change.setSuccess(true);
  }
}
