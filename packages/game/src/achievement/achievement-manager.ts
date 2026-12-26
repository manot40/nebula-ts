import { create, type DescMessage, type MessageShape } from '@bufbuild/protobuf';
import type { AchievementDef, GameDoc } from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import {
  AchievementSchema,
  AchievementsSchema,
  type Achievements,
  type Events,
} from '@nebula/proto/gen/Public_pb';
import { ItemParamMap } from '@nebula/shared';
import { AchievementCondition } from './achievement-condition';
import { AchievementHelper } from './achievement-helper';
import { GameAchievement } from './game-achievement';

export interface AchievementManagerHost {
  readonly uid: number;
  hasSession(): boolean;
  getAchievementDef(id: number): AchievementDef | undefined;
  getAchievementsByCondition(condition: number): readonly AchievementDef[] | undefined;
  queueWrite(fn: () => Promise<void>): void;
  replaceOne(collection: string, id: number, doc: GameDoc): Promise<void>;
  addNextPackage<Desc extends DescMessage>(msgId: number, schema: Desc, message: MessageShape<Desc>): void;
  addItems(items: ItemParamMap): unknown;
  trigger(condition: number, progress: number, param1: number, param2: number): void;
}

/** Ported from emu.nebula.game.achievement.AchievementManager. */
export class AchievementManager {
  readonly achievements = new Map<number, GameAchievement>();
  private queueSave = false;
  private hasCompleted = false;

  constructor(private readonly host: AchievementManagerHost) {}

  getCompletedAchievementsCount(): number {
    let count = 0;
    for (const ach of this.achievements.values()) {
      if (ach.isComplete()) count++;
    }
    return count;
  }

  hasNewAchievements(): boolean {
    for (const ach of this.achievements.values()) {
      if (ach.isClaimable()) return true;
    }
    return false;
  }

  getAchievement(data: AchievementDef): GameAchievement {
    let ach = this.achievements.get(data.Id);
    if (!ach) {
      ach = new GameAchievement(data);
      this.achievements.set(ach.id, ach);
    }
    return ach;
  }

  handleClientEvents(events: Events): void {
    for (const event of events.List) {
      if (event.Id !== AchievementCondition.ClientReport) continue;
      if (event.Data.length < 2) continue;
      const progress = event.Data[0]!;
      const id = event.Data[1]!;
      if (progress <= 0) continue;

      const data = this.host.getAchievementDef(id);
      if (!data || data.CompleteCond !== AchievementCondition.ClientReport) continue;

      const ach = this.getAchievement(data);
      if (ach.trigger(true, progress, 0, 0)) {
        this.syncAchievement(ach);
      }
    }

    if (this.hasCompleted) {
      this.hasCompleted = false;
      this.host.trigger(AchievementCondition.AchievementTotal, this.getCompletedAchievementsCount(), 0, 0);
    }
    this.flushIfDirty();
  }

  trigger(condition: number, progress: number, param1 = 0, param2 = 0): void {
    if (progress <= 0) return;
    if (condition === AchievementCondition.ClientReport) return;

    const triggerList = this.host.getAchievementsByCondition(condition);
    if (!triggerList || triggerList.length === 0) return;

    const isTotal = AchievementHelper.isIncrementalAchievement(condition);
    for (const data of triggerList) {
      const ach = this.getAchievement(data);
      if (ach.trigger(isTotal, progress, param1, param2)) {
        this.syncAchievement(ach);
      }
    }

    if (this.hasCompleted) {
      this.hasCompleted = false;
      this.host.trigger(AchievementCondition.AchievementTotal, this.getCompletedAchievementsCount(), 0, 0);
    }
    this.flushIfDirty();
  }

  triggerOne(id: number, progress: number, param1 = 0, param2 = 0): void {
    const data = this.host.getAchievementDef(id);
    if (!data) return;
    const ach = this.getAchievement(data);
    const isTotal = AchievementHelper.isIncrementalAchievement(data.CompleteCond);
    if (ach.trigger(isTotal, progress, param1, param2)) {
      this.syncAchievement(ach);
    }
    if (this.hasCompleted) {
      this.hasCompleted = false;
      this.host.trigger(AchievementCondition.AchievementTotal, this.getCompletedAchievementsCount(), 0, 0);
    }
    this.flushIfDirty();
  }

  private syncAchievement(ach: GameAchievement): void {
    if (!this.host.hasSession()) return;
    this.queueSave = true;
    if (ach.isComplete()) {
      this.hasCompleted = true;
    }
    this.host.addNextPackage(NetMsgId.achievement_change_notify, AchievementSchema, ach.toProto());
  }

  recvRewards<TChange>(ids: readonly number[]): TChange | null {
    if (ids.length <= 0) return null;
    const rewards = new ItemParamMap();
    for (const id of ids) {
      const ach = this.achievements.get(id);
      if (!ach || !ach.isClaimable()) continue;
      ach.claimed = true;
      const data = ach.getData((lookupId) => this.host.getAchievementDef(lookupId));
      if (data) {
        rewards.add(data.Tid1, data.Qty1);
      }
      this.queueSave = true;
    }
    this.flushIfDirty();
    return this.host.addItems(rewards) as TChange;
  }

  private flushIfDirty(): void {
    if (this.queueSave) {
      this.save();
    }
  }

  loadFromDocument(doc: GameDoc | null): void {
    this.achievements.clear();
    if (!doc) {
      this.save();
      return;
    }
    if (doc.achievements && typeof doc.achievements === 'object' && !Array.isArray(doc.achievements)) {
      for (const value of Object.values(doc.achievements as GameDoc)) {
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          const ach = GameAchievement.fromDocument(value as GameDoc, (id) =>
            this.host.getAchievementDef(id)
          );
          if (ach) this.achievements.set(ach.id, ach);
        }
      }
    }
  }

  toDocument(): GameDoc {
    const out: GameDoc = {};
    for (const [id, ach] of this.achievements.entries()) {
      out[String(id)] = ach.toDocument();
    }
    return { _id: this.host.uid, achievements: out };
  }

  save(): void {
    this.queueSave = false;
    this.host.queueWrite(() => this.host.replaceOne('achievements', this.host.uid, this.toDocument()));
  }

  toProto(): Achievements {
    return create(AchievementsSchema, {
      List: [...this.achievements.values()].map((a) => a.toProto()),
    });
  }
}
