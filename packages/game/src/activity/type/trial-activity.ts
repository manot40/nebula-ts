import { create } from '@bufbuild/protobuf';
import type { ActivityDef, GameDoc } from '@nebula/model';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import { ActivityTrialSchema } from '@nebula/proto/gen/Public_pb';
import type { ActivityManager } from '../activity-manager';
import { GameActivity } from '../game-activity';
import { PlayerChangeInfo } from '../../player/player-change-info';

/** Ported from emu.nebula.game.activity.type.TrialActivity. */
export class TrialActivity extends GameActivity {
  readonly activityKind = 'TrialActivity';
  completed: number[] = [];

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
  }

  claimReward(groupId: number): PlayerChangeInfo {
    const change = new PlayerChangeInfo();
    if (this.completed.includes(groupId)) return change;

    const control = this.manager.host.gameData.trialControlDataTable.get(this.id);
    if (!control) return change;
    const group = this.manager.host.gameData.trialGroupDataTable.get(groupId);
    if (!group) return change;

    this.completed.push(groupId);
    this.save();
    return this.manager.host.addItems(group.rewards, change);
  }

  loadFromDocument(doc: GameDoc): void {
    this.completed = Array.isArray(doc.completed)
      ? doc.completed.filter((v): v is number => typeof v === 'number')
      : [];
  }

  toDocument(): GameDoc {
    return {
      _t: this.activityKind,
      id: this.id,
      completed: [...this.completed],
    };
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    msg.Trial = create(ActivityTrialSchema, {
      CompletedGroupIds: [...this.completed],
    });
  }
}
