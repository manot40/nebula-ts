import { create } from '@bufbuild/protobuf';
import type { ActivityDef, GameDoc } from '@nebula/model';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import { ActivityCookieLevelSchema, ActivityCookieSchema } from '@nebula/proto/gen/Public_pb';
import type { ActivityManager } from '../activity-manager';
import { GameActivity } from '../game-activity';
import { PlayerChangeInfo } from '../../player/player-change-info';
import { docEntries, mapToDoc, num } from '../../doc';

export interface CookieLevelStats {
  maxScore: number;
  firstComplete: boolean;
}

export class CookieActivity extends GameActivity {
  readonly activityKind = 'CookieActivity';
  levels = new Map<number, CookieLevelStats>();

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
  }

  // shortcut: trusts client-reported Score without minigame replay verification; CookieQuest.json has 0 rows in 2.3.0.158.
  settle(levelId: number, score: number): PlayerChangeInfo | null {
    const def = this.manager.host.gameData.cookieLevelDataTable.get(levelId);
    if (!def || def.ActivityId !== this.id) return null;

    const prev = this.levels.get(levelId) ?? { maxScore: 0, firstComplete: false };
    const change = new PlayerChangeInfo();
    const maxScore = Math.max(prev.maxScore, score);
    let firstComplete = prev.firstComplete;
    if (!firstComplete && score >= def.FirstCompletionScore) {
      firstComplete = true;
      this.manager.host.addItems(def.firstRewards, change);
    }
    this.levels.set(levelId, { maxScore, firstComplete });
    this.save();
    return change;
  }

  loadFromDocument(doc: GameDoc): void {
    for (const [id, v] of docEntries(doc.levels)) {
      this.levels.set(id, {
        maxScore: num(v.maxScore),
        firstComplete: v.firstComplete === true,
      });
    }
  }

  toDocument(): GameDoc {
    return {
      _t: this.activityKind,
      id: this.id,
      levels: mapToDoc(this.levels, (v) => ({ ...v })),
    };
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    msg.Cookie = create(ActivityCookieSchema, {
      ActivityId: this.id,
      Levels: [...this.levels.entries()].map(([LevelId, stats]) =>
        create(ActivityCookieLevelSchema, {
          ActivityId: this.id,
          LevelId,
          MaxScore: stats.maxScore,
          FirstComplete: stats.firstComplete,
        })
      ),
      Quests: [],
    });
  }
}
