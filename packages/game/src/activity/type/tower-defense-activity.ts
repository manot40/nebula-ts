import { create } from '@bufbuild/protobuf';
import type { ActivityDef, GameDoc, TowerDefenseQuestDef } from '@nebula/model';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import {
  ActivityQuestSchema,
  ActivityTowerDefenseLevelSchema,
  ActivityTowerDefenseSchema,
  QuestProgressSchema,
} from '@nebula/proto/gen/Public_pb';
import type { ActivityManager } from '../activity-manager';
import { GameActivity } from '../game-activity';
import { PlayerChangeInfo } from '../../player/player-change-info';
import { mapToDoc, numEntries } from '../../doc';

/** Ported from emu.nebula.game.activity.type.TowerDefenseActivity. */
export class TowerDefenseActivity extends GameActivity {
  readonly activityKind = 'TowerDefenseActivity';
  completedStages = new Map<number, number>();
  completedQuests = new Map<number, number>();

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
  }

  claimReward(level: number): PlayerChangeInfo {
    const def = this.manager.host.gameData.towerDefenseLevelDataTable.get(level);
    if (!def) return new PlayerChangeInfo();
    return this.manager.host.addItems(def.rewards);
  }

  // shortcut: trusts client-reported star without battle verification; replace if server battle sim is added.
  settleLevel(levelId: number, star: number): PlayerChangeInfo {
    const prev = this.completedStages.get(levelId) ?? 0;
    const change = star > 0 && prev === 0 ? this.claimReward(levelId) : new PlayerChangeInfo();
    if (star > 0) {
      this.completedStages.set(levelId, Math.max(prev, star));
      this.save();
    }
    return change;
  }

  private getActivityGroupIds(): Set<number> {
    const groups = new Set<number>();
    for (const g of this.manager.host.gameData.towerDefenseQuestGroupDataTable) {
      if (g.ActivityId === this.id) groups.add(g.Id);
    }
    return groups;
  }

  private isQuestDone(q: TowerDefenseQuestDef): boolean {
    const levelId = q.QuestParam[0] ?? 0;
    const star = this.completedStages.get(levelId) ?? 0;
    if (q.QuestType === 102) return star > 0;
    if (q.QuestType === 103) return star >= (q.QuestParam[1] ?? 1);
    return false;
  }

  claimQuests(groupId: number, questId: number): PlayerChangeInfo | null {
    const groups = this.getActivityGroupIds();
    const toClaim: TowerDefenseQuestDef[] = [];

    if (questId > 0) {
      const q = this.manager.host.gameData.towerDefenseQuestDataTable.get(questId);
      if (
        !q ||
        !groups.has(q.QuestGroupId) ||
        (groupId !== 0 && q.QuestGroupId !== groupId) ||
        this.completedQuests.has(q.Id) ||
        !this.isQuestDone(q)
      ) {
        return null;
      }
      toClaim.push(q);
    } else {
      for (const q of this.manager.host.gameData.towerDefenseQuestDataTable) {
        if (!groups.has(q.QuestGroupId)) continue;
        if (groupId !== 0 && q.QuestGroupId !== groupId) continue;
        if (this.completedQuests.has(q.Id)) continue;
        if (this.isQuestDone(q)) toClaim.push(q);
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
    for (const [id, v] of numEntries(doc.completedStages)) this.completedStages.set(id, v);
    for (const [id, v] of numEntries(doc.completedQuests)) this.completedQuests.set(id, v);
  }

  toDocument(): GameDoc {
    const completedStages = mapToDoc(this.completedStages);
    const completedQuests = mapToDoc(this.completedQuests);
    return {
      _t: this.activityKind,
      id: this.id,
      completedStages,
      completedQuests,
    };
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    const groups = this.getActivityGroupIds();
    const quests = [];
    for (const q of this.manager.host.gameData.towerDefenseQuestDataTable) {
      if (!groups.has(q.QuestGroupId)) continue;
      const claimed = this.completedQuests.has(q.Id);
      const done = claimed || this.isQuestDone(q);
      quests.push(
        create(ActivityQuestSchema, {
          ActivityId: this.id,
          Id: q.Id,
          Status: claimed ? 2 : done ? 1 : 0,
          Progress: [create(QuestProgressSchema, { Cur: done ? 1 : 0, Max: 1 })],
        })
      );
    }
    msg.TowerDefense = create(ActivityTowerDefenseSchema, {
      ActivityId: this.id,
      Levels: [...this.completedStages.entries()].map(([Id, Star]) =>
        create(ActivityTowerDefenseLevelSchema, { Id, Star })
      ),
      Quests: quests,
    });
  }
}
