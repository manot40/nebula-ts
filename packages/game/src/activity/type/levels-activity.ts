import { create } from '@bufbuild/protobuf';
import {
  QuestCondition,
  type ActivityDef,
  type ActivityLevelsLevelDef,
  type GameDoc,
} from '@nebula/model';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import {
  ActivityLevelSchema,
  ActivityLevelsSchema,
  UseBuildSchema,
  type ActivityLevel,
} from '@nebula/proto/gen/Public_pb';
import { EXP_ITEM_ID, ItemParamMap } from '@nebula/shared';
import type { ActivityManager } from '../activity-manager';
import { GameActivity } from '../game-activity';
import { InstanceSettleData } from '../../instance/instance-settle-data';
import { PlayerChangeInfo } from '../../player/player-change-info';

export class ActivityLevelInfo {
  star = 0;
  buildId = 0n;

  static fromDocument(doc: GameDoc): ActivityLevelInfo {
    const info = new ActivityLevelInfo();
    if (typeof doc.star === 'number') info.star = doc.star;
    if (typeof doc.buildId === 'bigint') info.buildId = doc.buildId;
    else if (typeof doc.buildId === 'number') info.buildId = BigInt(doc.buildId);
    return info;
  }

  toDocument(): GameDoc {
    return { star: this.star, buildId: this.buildId };
  }

  toProto(id: number): ActivityLevel {
    return create(ActivityLevelSchema, {
      Id: id,
      Star: this.star,
      Build: create(UseBuildSchema, { BuildId: this.buildId, Type: 1 }),
    });
  }
}

/** Ported from emu.nebula.game.activity.type.LevelsActivity. */
export class LevelsActivity extends GameActivity {
  readonly activityKind = 'LevelsActivity';
  levels = new Map<number, ActivityLevelInfo>();

  level: ActivityLevelsLevelDef | null = null;
  buildId = 0n;

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
  }

  apply(levelId: number, buildId: bigint): boolean {
    const level = this.manager.host.gameData.activityLevelsLevelDataTable.get(levelId);
    if (!level || level.ActivityId !== this.id) return false;
    if (!this.manager.host.getBuildById(buildId)) return false;
    this.level = level;
    this.buildId = buildId;
    return true;
  }

  settle(star: number): PlayerChangeInfo | null {
    if (!this.level) return null;
    if (this.manager.host.getEnergy() < this.level.EnergyConsume) return null;

    const settleData = new InstanceSettleData();
    settleData.isWin = star > 0;
    settleData.isFirst = settleData.isWin && !this.levels.has(this.level.Id);

    const change = new PlayerChangeInfo();
    if (settleData.isWin) {
      settleData.exp = this.level.EnergyConsume;
      this.manager.host.consumeEnergy(settleData.exp, change);
      settleData.generateRewards(this.level);

      this.manager.host.addItem(EXP_ITEM_ID, settleData.exp, change);
      if (settleData.rewards) this.manager.host.addItems(settleData.rewards, change);
      if (settleData.firstRewards) this.manager.host.addItems(settleData.firstRewards, change);

      let info = this.levels.get(this.level.Id);
      if (!info) {
        info = new ActivityLevelInfo();
        this.levels.set(this.level.Id, info);
      }
      info.star = star;
      info.buildId = this.buildId;
      this.save();

      this.manager.host.trigger(QuestCondition.BattleTotal, 1, 0, 0);
      this.manager.host.trigger(QuestCondition.ActivityTypeLevelPassedSpecificIdTotal, 1, this.id, 0);
      this.manager.host.trigger(
        QuestCondition.ActivityTypeLevelPassedWithSpecificIdAndLevelId,
        1,
        this.level.Id,
        0
      );
      if (star >= 3) {
        this.manager.host.trigger(
          QuestCondition.ActivityTypeLevel3StarPassedWithSpecificIdAndLevelId,
          1,
          this.level.Id,
          0
        );
      }
    }

    change.extraData = settleData;
    return change;
  }

  sweep(data: ActivityLevelsLevelDef, count: number): PlayerChangeInfo | null {
    if (count <= 0) return null;
    const level = this.levels.get(data.Id);
    if (!level || level.star !== 3) return null;

    const energyCost = data.EnergyConsume * count;
    if (this.manager.host.getEnergy() < energyCost) return null;

    const change = new PlayerChangeInfo();
    const list: ItemParamMap[] = [];
    this.manager.host.consumeEnergy(energyCost, change);
    this.manager.host.addItem(EXP_ITEM_ID, energyCost, change);

    const totalRewards = new ItemParamMap();
    for (let i = 0; i < count; i++) {
      const rewards = data.rewards.generate();
      list.push(rewards);
      totalRewards.add(rewards);
    }
    this.manager.host.addItems(totalRewards, change);
    change.extraData = list;

    this.manager.host.trigger(QuestCondition.BattleTotal, count, 0, 0);
    this.manager.host.trigger(QuestCondition.ActivityTypeLevelPassedSpecificIdTotal, count, this.id, 0);
    change.success = true;
    return change;
  }

  loadFromDocument(doc: GameDoc): void {
    if (doc.levels && typeof doc.levels === 'object' && !Array.isArray(doc.levels)) {
      for (const [k, v] of Object.entries(doc.levels as GameDoc)) {
        const id = Number(k);
        if (Number.isInteger(id) && v && typeof v === 'object' && !Array.isArray(v)) {
          this.levels.set(id, ActivityLevelInfo.fromDocument(v as GameDoc));
        }
      }
    }
  }

  toDocument(): GameDoc {
    const levels: GameDoc = {};
    for (const [k, v] of this.levels.entries()) levels[String(k)] = v.toDocument();
    return { _t: this.activityKind, id: this.id, levels };
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    msg.Levels = create(ActivityLevelsSchema, {
      levels: [...this.levels.entries()].map(([id, level]) => level.toProto(id)),
    });
  }
}
