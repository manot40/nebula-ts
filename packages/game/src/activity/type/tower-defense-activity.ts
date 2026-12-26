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
