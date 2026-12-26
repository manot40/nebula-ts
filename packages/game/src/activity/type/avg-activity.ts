import { create } from '@bufbuild/protobuf';
import type { ActivityDef, GameDoc } from '@nebula/model';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import { ActivityAvgSchema } from '@nebula/proto/gen/Public_pb';
import type { ActivityManager } from '../activity-manager';
import { GameActivity } from '../game-activity';
import type { PlayerChangeInfo } from '../../player/player-change-info';
import { toIntSet } from '../../doc';

export class AvgActivity extends GameActivity {
  readonly activityKind = 'AvgActivity';
  rewardIds = new Set<number>();

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
  }

  claimLevel(levelId: number): PlayerChangeInfo | null {
    const def = this.manager.host.gameData.activityAvgLevelDataTable.get(levelId);
    if (!def || def.ActivityId !== this.id || this.rewardIds.has(levelId)) return null;
    this.rewardIds.add(levelId);
    const change = this.manager.host.addItems(def.rewards);
    this.save();
    return change;
  }

  loadFromDocument(doc: GameDoc): void {
    this.rewardIds = toIntSet(doc.rewardIds);
  }

  toDocument(): GameDoc {
    return {
      _t: this.activityKind,
      id: this.id,
      rewardIds: [...this.rewardIds],
    };
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    msg.Avg = create(ActivityAvgSchema, {
      RewardIds: [...this.rewardIds],
    });
  }
}
