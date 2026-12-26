import { create } from '@bufbuild/protobuf';
import type { GameDoc, JointDrillQuestDef } from '@nebula/model';
import {
  ActivityQuestSchema,
  QuestProgressSchema,
  type ActivityQuest,
} from '@nebula/proto/gen/Public_pb';

/** Ported from emu.nebula.game.jointdrill.JointDrillQuest. */
export class JointDrillQuest {
  id = 0;
  goal = 0;
  order = 0;
  claimed = false;

  constructor(data?: JointDrillQuestDef) {
    if (!data) return;
    this.id = data.Id;
    this.goal = data.getGoal();
    this.order = data.Order;
  }

  isComplete(progress: number): boolean {
    return progress >= this.goal;
  }

  private getStatus(progress: number): number {
    if (this.claimed) return 2;
    if (this.isComplete(progress)) return 1;
    return 0;
  }

  static fromDocument(doc: GameDoc): JointDrillQuest {
    const q = new JointDrillQuest();
    if (typeof doc.id === 'number') q.id = doc.id;
    if (typeof doc.goal === 'number') q.goal = doc.goal;
    if (typeof doc.order === 'number') q.order = doc.order;
    q.claimed = doc.claimed === true;
    return q;
  }

  toDocument(): GameDoc {
    return {
      id: this.id,
      goal: this.goal,
      order: this.order,
      claimed: this.claimed,
    };
  }

  toProto(activityId: number, progress: number): ActivityQuest {
    return create(ActivityQuestSchema, {
      ActivityId: activityId,
      Id: this.id,
      Status: this.getStatus(progress),
      Progress: [
        create(QuestProgressSchema, {
          Cur: Math.min(progress, this.goal),
          Max: this.goal,
        }),
      ],
    });
  }
}
