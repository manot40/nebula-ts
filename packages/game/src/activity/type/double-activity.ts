import { create } from '@bufbuild/protobuf';
import {
  QuestCondition,
  type ActivityDef,
  type ActivityDoubleQuestDef,
  type GameDoc,
} from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import {
  ActivityDoubleSchema,
  ActivityQuestSchema,
  QuestProgressSchema,
} from '@nebula/proto/gen/Public_pb';
import type { ActivityManager } from '../activity-manager';
import { GameActivity } from '../game-activity';
import { PlayerChangeInfo } from '../../player/player-change-info';
import { num, toIntSet } from '../../doc';

export class DoubleActivity extends GameActivity {
  readonly activityKind = 'DoubleActivity';
  dailyUseTimes = 0;
  energyConsumed = 0;
  claimedQuests = new Set<number>();

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
  }

  private getActivityQuests(): ActivityDoubleQuestDef[] {
    const out: ActivityDoubleQuestDef[] = [];
    for (const q of this.manager.host.gameData.activityDoubleQuestDataTable) {
      if (q.ActivityId === this.id) out.push(q);
    }
    return out;
  }

  private toQuestProto(q: ActivityDoubleQuestDef) {
    const claimed = this.claimedQuests.has(q.Id);
    const done = claimed || this.energyConsumed >= q.target;
    return create(ActivityQuestSchema, {
      ActivityId: this.id,
      Id: q.Id,
      Status: claimed ? 2 : done ? 1 : 0,
      Progress: [
        create(QuestProgressSchema, {
          Cur: claimed ? q.target : Math.min(this.energyConsumed, q.target),
          Max: q.target,
        }),
      ],
    });
  }

  override trigger(condition: number, progress: number, _param1: number, _param2: number): void {
    if (condition !== QuestCondition.EnergyDeplete || progress <= 0) return;
    this.energyConsumed += progress;
    if (this.manager.host.hasSession()) {
      for (const q of this.getActivityQuests()) {
        if (!this.claimedQuests.has(q.Id)) {
          this.manager.host.addNextPackage(
            NetMsgId.activity_quest_change_notify,
            ActivityQuestSchema,
            this.toQuestProto(q)
          );
        }
      }
    }
    this.save();
  }

  // shortcut: instance drop multiplier hook in InstanceManager not wired yet; dailyUseTimes and energy quests are tracked.
  onDailyReset(): void {
    if (this.dailyUseTimes === 0) return;
    this.dailyUseTimes = 0;
    this.save();
  }

  claimQuest(questId: number): PlayerChangeInfo | null {
    const toClaim: ActivityDoubleQuestDef[] = [];
    if (questId > 0) {
      const q = this.manager.host.gameData.activityDoubleQuestDataTable.get(questId);
      if (!q || q.ActivityId !== this.id || this.claimedQuests.has(q.Id) || this.energyConsumed < q.target) {
        return null;
      }
      toClaim.push(q);
    } else {
      for (const q of this.getActivityQuests()) {
        if (!this.claimedQuests.has(q.Id) && this.energyConsumed >= q.target) toClaim.push(q);
      }
      if (toClaim.length === 0) return null;
    }

    const change = new PlayerChangeInfo();
    for (const q of toClaim) {
      this.claimedQuests.add(q.Id);
      this.manager.host.addItems(q.rewards, change);
    }
    this.save();
    return change;
  }

  loadFromDocument(doc: GameDoc): void {
    this.dailyUseTimes = num(doc.dailyUseTimes);
    this.energyConsumed = num(doc.energyConsumed);
    this.claimedQuests = toIntSet(doc.claimedQuests);
  }

  toDocument(): GameDoc {
    return {
      _t: this.activityKind,
      id: this.id,
      dailyUseTimes: this.dailyUseTimes,
      energyConsumed: this.energyConsumed,
      claimedQuests: [...this.claimedQuests],
    };
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    msg.Double = create(ActivityDoubleSchema, {
      ActivityId: this.id,
      DailyUseTimes: this.dailyUseTimes,
      Quests: this.getActivityQuests().map((q) => this.toQuestProto(q)),
    });
  }
}
