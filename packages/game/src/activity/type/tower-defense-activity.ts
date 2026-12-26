import { create } from '@bufbuild/protobuf';
import type { ActivityDef, GameDoc } from '@nebula/model';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import {
  ActivityQuestSchema,
  ActivityTowerDefenseLevelSchema,
  ActivityTowerDefenseSchema,
} from '@nebula/proto/gen/Public_pb';
import type { ActivityManager } from '../activity-manager';
import { GameActivity } from '../game-activity';
import { PlayerChangeInfo } from '../../player/player-change-info';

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

  loadFromDocument(doc: GameDoc): void {
    if (
      doc.completedStages &&
      typeof doc.completedStages === 'object' &&
      !Array.isArray(doc.completedStages)
    ) {
      for (const [k, v] of Object.entries(doc.completedStages as GameDoc)) {
        const id = Number(k);
        if (Number.isInteger(id) && typeof v === 'number') this.completedStages.set(id, v);
      }
    }
    if (
      doc.completedQuests &&
      typeof doc.completedQuests === 'object' &&
      !Array.isArray(doc.completedQuests)
    ) {
      for (const [k, v] of Object.entries(doc.completedQuests as GameDoc)) {
        const id = Number(k);
        if (Number.isInteger(id) && typeof v === 'number') this.completedQuests.set(id, v);
      }
    }
  }

  toDocument(): GameDoc {
    const completedStages: GameDoc = {};
    for (const [k, v] of this.completedStages.entries()) completedStages[String(k)] = v;
    const completedQuests: GameDoc = {};
    for (const [k, v] of this.completedQuests.entries()) completedQuests[String(k)] = v;
    return {
      _t: this.activityKind,
      id: this.id,
      completedStages,
      completedQuests,
    };
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    msg.TowerDefense = create(ActivityTowerDefenseSchema, {
      Levels: [...this.completedStages.entries()].map(([Id, Star]) =>
        create(ActivityTowerDefenseLevelSchema, { Id, Star })
      ),
      Quests: [...this.completedStages.keys()].map((Id) =>
        create(ActivityQuestSchema, { ActivityId: this.id, Id, Status: 2 })
      ),
    });
  }
}
