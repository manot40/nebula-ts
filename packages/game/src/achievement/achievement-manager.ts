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
import type { PlayerChangeInfo } from '../player/player-change-info';
import { AchievementCondition } from './achievement-condition';
import { AchievementHelper } from './achievement-helper';
import { GameAchievement } from './game-achievement';
import { docEntries, mapToDoc } from '../doc';

export interface AchievementManagerHost {
  readonly uid: number;
  hasSession(): boolean;
  getAchievementDef(id: number): AchievementDef | undefined;
  getAchievementsByCondition(condition: number): readonly AchievementDef[] | undefined;
  queueWrite(fn: () => Promise<void>, key?: string): void;
  replaceOne(collection: string, id: number, doc: GameDoc): Promise<void>;
  addNextPackage<Desc extends DescMessage>(msgId: number, schema: Desc, message: MessageShape<Desc>): void;
  addItems(items: ItemParamMap): PlayerChangeInfo;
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

    this.finishTriggers();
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

    this.finishTriggers();
  }

  triggerOne(id: number, progress: number, param1 = 0, param2 = 0): void {
    const data = this.host.getAchievementDef(id);
    if (!data) return;
    const ach = this.getAchievement(data);
    const isTotal = AchievementHelper.isIncrementalAchievement(data.CompleteCond);
    if (ach.trigger(isTotal, progress, param1, param2)) {
      this.syncAchievement(ach);
    }
    this.finishTriggers();
  }

  private finishTriggers(): void {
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

  recvRewards(ids: readonly number[]): PlayerChangeInfo | null {
    if (ids.length === 0) return null;
    const rewards = new ItemParamMap();
    for (const id of ids) {
      const ach = this.achievements.get(id);
      if (!ach || !ach.isClaimable()) continue;
      ach.claimed = true;
      rewards.add(ach.data.Tid1, ach.data.Qty1);
      this.queueSave = true;
    }
    this.flushIfDirty();
    return this.host.addItems(rewards);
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
    for (const [, value] of docEntries(doc.achievements)) {
      const ach = GameAchievement.fromDocument(value, (id) => this.host.getAchievementDef(id));
      if (ach) this.achievements.set(ach.id, ach);
    }
  }

  toDocument(): GameDoc {
    return { _id: this.host.uid, achievements: mapToDoc(this.achievements, (ach) => ach.toDocument()) };
  }

  save(): void {
    this.queueSave = false;
    this.host.queueWrite(
      () => this.host.replaceOne('achievements', this.host.uid, this.toDocument()),
      'achievements'
    );
  }

  toProto(): Achievements {
    return create(AchievementsSchema, {
      List: [...this.achievements.values()].map((a) => a.toProto()),
    });
  }
}
