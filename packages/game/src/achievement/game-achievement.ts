import { create } from '@bufbuild/protobuf';
import type { AchievementDef, GameDoc } from '@nebula/model';
import { AchievementSchema, QuestProgressSchema, type Achievement } from '@nebula/proto/gen/Public_pb';
import { getCurrentServerTime } from '@nebula/shared';
import { num } from '../doc';

/** Ported from emu.nebula.game.achievement.GameAchievement. */
export class GameAchievement {
  id: number;
  curProgress = 0;
  completed = 0;
  claimed = false;

  constructor(readonly data: AchievementDef) {
    this.id = data.Id;
  }

  getMaxProgress(): number {
    return this.data.AimNumShow ?? 0;
  }

  isComplete(): boolean {
    return this.completed > 0;
  }

  isClaimable(): boolean {
    return !this.claimed && this.isComplete();
  }

  getStatus(): number {
    if (this.claimed) return 2;
    if (this.isComplete()) return 1;
    return 0;
  }

  trigger(isTotal: boolean, progress: number, param1: number, param2: number): boolean {
    if (this.isComplete()) return false;
    if (!this.data.matchParam1(param1) || !this.data.matchParam2(param2)) return false;

    const prevProgress = this.curProgress;
    this.curProgress = isTotal ? this.curProgress + progress : progress;

    const max = this.getMaxProgress();
    if (this.curProgress >= max) {
      this.curProgress = max;
      this.completed = getCurrentServerTime();
      return true;
    }

    return prevProgress !== this.curProgress;
  }

  toDocument(): GameDoc {
    return {
      id: this.id,
      curProgress: this.curProgress,
      completed: this.completed,
      claimed: this.claimed,
    };
  }

  static fromDocument(
    doc: GameDoc,
    lookup: (id: number) => AchievementDef | undefined
  ): GameAchievement | null {
    const def = lookup(num(doc.id));
    if (!def) return null;
    const ach = new GameAchievement(def);
    ach.curProgress = num(doc.curProgress, ach.curProgress);
    ach.completed = num(doc.completed, ach.completed);
    ach.claimed = doc.claimed === true;
    return ach;
  }

  toProto(): Achievement {
    return create(AchievementSchema, {
      Id: this.id,
      Completed: BigInt(this.completed),
      Status: this.getStatus(),
      Progress: [
        create(QuestProgressSchema, {
          Cur: this.curProgress,
          Max: this.getMaxProgress(),
        }),
      ],
    });
  }
}
