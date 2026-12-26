import { create } from '@bufbuild/protobuf';
import type { ActivityDef, ActivityPenguinCardQuestDef, GameDoc } from '@nebula/model';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import {
  ActivityPenguinCardLevelSchema,
  ActivityPenguinCardSchema,
  ActivityQuestSchema,
  QuestProgressSchema,
} from '@nebula/proto/gen/Public_pb';
import type { ActivityManager } from '../activity-manager';
import { GameActivity } from '../game-activity';
import { PlayerChangeInfo } from '../../player/player-change-info';
import { isDoc, mapToDoc, num, numEntries } from '../../doc';

export interface PenguinCardLevelStats {
  stars: number;
  score: number;
  difficulty: number;
  data: string;
}

/** Ported from emu.nebula.game.activity.type.PenguinCardActivity. */
export class PenguinCardActivity extends GameActivity {
  readonly activityKind = 'PenguinCardActivity';
  completedLevels = new Map<number, PenguinCardLevelStats>();
  completedQuests = new Map<number, number>();
  totalScore = 0;
  maxSingleScore = 0;

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
  }

  // shortcut: trusts client-reported star/score/difficulty without server minigame simulation.
  settleLevel(levelId: number, star: number, score: number, difficulty: number): void {
    const prev = this.completedLevels.get(levelId);
    const better =
      !prev ||
      difficulty > prev.difficulty ||
      (difficulty === prev.difficulty && star > prev.stars) ||
      (difficulty === prev.difficulty && star === prev.stars && score > prev.score);

    if (better) {
      this.completedLevels.set(levelId, { stars: star, score, difficulty, data: '' });
    } else if (prev) {
      prev.data = '';
    }

    if (score > 0) this.totalScore += score;
    if (score > this.maxSingleScore) this.maxSingleScore = score;
    this.save();
  }

  saveEndless(levelId: number, score: number, data: string): void {
    const prev = this.completedLevels.get(levelId);
    if (prev) {
      prev.data = data;
      prev.score = Math.max(prev.score, score);
    } else {
      this.completedLevels.set(levelId, { stars: 0, score, difficulty: 0, data });
    }
    this.save();
  }

  private getActivityGroupIds(): Set<number> {
    const groups = new Set<number>();
    for (const g of this.manager.host.gameData.activityPenguinCardQuestGroupDataTable) {
      if (g.ActivityId === this.id) groups.add(g.Id);
    }
    return groups;
  }

  private evalQuest(q: ActivityPenguinCardQuestDef): { done: boolean; cur: number; max: number } {
    const p = q.finishParams;
    if (q.FinishType === 134) {
      const done = (this.completedLevels.get(p[0] ?? 0)?.stars ?? 0) >= (p[1] ?? 1);
      return { done, cur: done ? 1 : 0, max: 1 };
    }
    if (q.FinishType === 133) {
      const max = p[0] ?? 1;
      const cur = Math.min(this.maxSingleScore, max);
      return { done: this.maxSingleScore >= max, cur, max };
    }
    if (q.FinishType === 151) {
      const max = p[1] ?? (q.AimNumShow > 0 ? q.AimNumShow : 1);
      const cur = Math.min(this.totalScore, max);
      return { done: this.totalScore >= max, cur, max };
    }
    return { done: false, cur: 0, max: 1 };
  }

  claimQuests(groupId: number, questId: number): PlayerChangeInfo | null {
    const groups = this.getActivityGroupIds();
    const toClaim: ActivityPenguinCardQuestDef[] = [];

    if (questId > 0) {
      const q = this.manager.host.gameData.activityPenguinCardQuestDataTable.get(questId);
      if (
        !q ||
        !groups.has(q.Group) ||
        (groupId !== 0 && q.Group !== groupId) ||
        this.completedQuests.has(q.Id) ||
        !this.evalQuest(q).done
      ) {
        return null;
      }
      toClaim.push(q);
    } else {
      for (const q of this.manager.host.gameData.activityPenguinCardQuestDataTable) {
        if (!groups.has(q.Group)) continue;
        if (groupId !== 0 && q.Group !== groupId) continue;
        if (this.completedQuests.has(q.Id)) continue;
        if (this.evalQuest(q).done) toClaim.push(q);
      }
      if (toClaim.length === 0) return null;
    }

    const change = new PlayerChangeInfo();
    for (const q of toClaim) {
      this.completedQuests.set(q.Id, 1);
      this.manager.host.addItems(q.rewards, change);
    }
    this.save();
    return change;
  }

  loadFromDocument(doc: GameDoc): void {
    this.totalScore = num(doc.totalScore);
    this.maxSingleScore = num(doc.maxSingleScore);
    if (isDoc(doc.completedLevels)) {
      for (const [k, v] of Object.entries(doc.completedLevels)) {
        const id = Number(k);
        if (Number.isInteger(id) && isDoc(v)) {
          const obj = v;
          const score = num(obj.score);
          if (score > this.maxSingleScore) this.maxSingleScore = score;
          this.completedLevels.set(id, {
            stars: num(obj.stars),
            score,
            difficulty: num(obj.difficulty),
            data: typeof obj.data === 'string' ? obj.data : '',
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
      totalScore: this.totalScore,
      maxSingleScore: this.maxSingleScore,
    };
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    const groups = this.getActivityGroupIds();
    const quests = [];
    for (const q of this.manager.host.gameData.activityPenguinCardQuestDataTable) {
      if (!groups.has(q.Group)) continue;
      const claimed = this.completedQuests.has(q.Id);
      const { done, cur, max } = this.evalQuest(q);
      quests.push(
        create(ActivityQuestSchema, {
          ActivityId: this.id,
          Id: q.Id,
          Status: claimed ? 2 : done ? 1 : 0,
          Progress: [create(QuestProgressSchema, { Cur: claimed ? max : cur, Max: max })],
        })
      );
    }
    msg.PenguinCard = create(ActivityPenguinCardSchema, {
      ActivityId: this.id,
      Levels: [...this.completedLevels.entries()].map(([Id, data]) =>
        create(ActivityPenguinCardLevelSchema, {
          Id,
          Score: data.score,
          Star: data.stars,
          Difficulty: data.difficulty,
          Data: data.data,
        })
      ),
      Quests: quests,
    });
  }
}
