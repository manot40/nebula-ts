import { create } from '@bufbuild/protobuf';
import type { ActivityDef, GameDoc } from '@nebula/model';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import {
  ActivityPenguinCardLevelSchema,
  ActivityPenguinCardSchema,
  ActivityQuestSchema,
} from '@nebula/proto/gen/Public_pb';
import type { ActivityManager } from '../activity-manager';
import { GameActivity } from '../game-activity';
import { isDoc, mapToDoc, num, numEntries } from '../../doc';

export interface PenguinCardLevelStats {
  stars: number;
  score: number;
}

/** Ported from emu.nebula.game.activity.type.PenguinCardActivity. */
export class PenguinCardActivity extends GameActivity {
  readonly activityKind = 'PenguinCardActivity';
  completedLevels = new Map<number, PenguinCardLevelStats>();
  completedQuests = new Map<number, number>();

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
  }

  loadFromDocument(doc: GameDoc): void {
    if (isDoc(doc.completedLevels)) {
      for (const [k, v] of Object.entries(doc.completedLevels)) {
        const id = Number(k);
        if (Number.isInteger(id) && isDoc(v)) {
          const obj = v;
          this.completedLevels.set(id, {
            stars: num(obj.stars),
            score: num(obj.score),
          });
        }
      }
    }
    for (const [id, v] of numEntries(doc.completedQuests)) this.completedQuests.set(id, v);
  }

  toDocument(): GameDoc {
    const completedLevels: GameDoc = {};
    for (const [k, v] of this.completedLevels.entries()) completedLevels[String(k)] = { ...v };
    const completedQuests = mapToDoc(this.completedQuests);
    return {
      _t: this.activityKind,
      id: this.id,
      completedLevels,
      completedQuests,
    };
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    msg.PenguinCard = create(ActivityPenguinCardSchema, {
      Levels: [...this.completedLevels.entries()].map(([Id, data]) =>
        create(ActivityPenguinCardLevelSchema, { Id, Score: data.score, Star: data.stars })
      ),
      Quests: [...this.completedQuests.keys()].map((Id) =>
        create(ActivityQuestSchema, { ActivityId: this.id, Id, Status: 2 })
      ),
    });
  }
}
