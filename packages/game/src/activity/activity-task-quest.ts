import { create } from '@bufbuild/protobuf';
import type { ActivityTaskDef, GameData, GameDoc } from '@nebula/model';
import {
  ActivityQuestSchema,
  QuestProgressSchema,
  QuestSchema,
  type ActivityQuest,
  type Quest,
} from '@nebula/proto/gen/Public_pb';

/** Ported from emu.nebula.game.activity.ActivityTaskQuest. */
export class ActivityTaskQuest {
  id = 0;
  cond = 0;
  curProgress = 0;
  maxProgress = 0;
  claimed = false;

  constructor(data?: ActivityTaskDef) {
    if (!data) return;
    this.id = data.Id;
    this.cond = data.CompleteCond;
    this.maxProgress = data.AimNumShow;
  }

  resetProgress(): void {
    this.curProgress = 0;
    this.claimed = false;
  }

  isComplete(): boolean {
    return this.curProgress >= this.maxProgress;
  }

  canClaim(): boolean {
    return this.isComplete() && !this.claimed;
  }

  private getStatus(): number {
    if (this.claimed) return 2;
    if (this.isComplete()) return 1;
    return 0;
  }

  trigger(condition: number, progress: number, param1: number, gameData: GameData): boolean {
    if (this.isComplete()) return false;
    if (this.cond !== condition) return false;
    const data = gameData.activityTaskDataTable.get(this.id);
    if (!data || data.param === 0 || data.param !== param1) return false;
    const next = Math.min(this.curProgress + progress, this.maxProgress);
    if (this.curProgress !== next) {
      this.curProgress = next;
      return true;
    }
    return false;
  }

  static fromDocument(doc: GameDoc): ActivityTaskQuest {
    const q = new ActivityTaskQuest();
    if (typeof doc.id === 'number') q.id = doc.id;
    if (typeof doc.cond === 'number') q.cond = doc.cond;
    if (typeof doc.curProgress === 'number') q.curProgress = doc.curProgress;
    if (typeof doc.maxProgress === 'number') q.maxProgress = doc.maxProgress;
    q.claimed = doc.claimed === true;
    return q;
  }

  toDocument(): GameDoc {
    return {
      id: this.id,
      cond: this.cond,
      curProgress: this.curProgress,
      maxProgress: this.maxProgress,
      claimed: this.claimed,
    };
  }

  toProto(): Quest {
    return create(QuestSchema, {
      Id: this.id,
      Status: this.getStatus(),
      Progress: [create(QuestProgressSchema, { Cur: this.curProgress, Max: this.maxProgress })],
    });
  }

  toActivityQuestProto(activityId: number): ActivityQuest {
    return create(ActivityQuestSchema, {
      ActivityId: activityId,
      Id: this.id,
      Status: this.getStatus(),
      Progress: [create(QuestProgressSchema, { Cur: this.curProgress, Max: this.maxProgress })],
    });
  }
}
