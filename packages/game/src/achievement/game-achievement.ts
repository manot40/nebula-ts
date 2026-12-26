import { create } from '@bufbuild/protobuf';
import type { AchievementDef, GameDoc } from '@nebula/model';
import { AchievementSchema, QuestProgressSchema, type Achievement } from '@nebula/proto/gen/Public_pb';
import { getCurrentServerTime } from '@nebula/shared';

/** Ported from emu.nebula.game.achievement.GameAchievement. */
export class GameAchievement {
  id: number;
  curProgress = 0;
  completed = 0;
  claimed = false;
  private data: AchievementDef | null;

  constructor(data: AchievementDef) {
    this.id = data.Id;
    this.data = data;
  }

  getData(lookup?: (id: number) => AchievementDef | undefined): AchievementDef | null {
    if (this.data === null && lookup) {
      this.data = lookup(this.id) ?? null;
    }
    return this.data;
  }

  getMaxProgress(): number {
    return this.data?.AimNumShow ?? 0;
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
    const data = this.data;
    if (!data) return false;
    if (!data.matchParam1(param1) || !data.matchParam2(param2)) return false;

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
    const id = typeof doc.id === 'number' ? doc.id : 0;
    const def = lookup(id);
    if (!def) return null;
    const ach = new GameAchievement(def);
    if (typeof doc.curProgress === 'number') ach.curProgress = doc.curProgress;
    if (typeof doc.completed === 'number') ach.completed = doc.completed;
    else if (typeof doc.completed === 'bigint') ach.completed = Number(doc.completed);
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
