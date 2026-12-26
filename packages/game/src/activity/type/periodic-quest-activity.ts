import { create } from '@bufbuild/protobuf';
import type { ActivityDef, GameDoc, PeriodicQuestDef } from '@nebula/model';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import {
  ActivityPeriodicSchema,
  ActivityQuestSchema,
  QuestProgressSchema,
} from '@nebula/proto/gen/Public_pb';
import type { ActivityManager } from '../activity-manager';
import { GameActivity } from '../game-activity';
import { PlayerChangeInfo } from '../../player/player-change-info';
import { toIntSet } from '../../doc';

export class PeriodicQuestActivity extends GameActivity {
  readonly activityKind = 'PeriodicQuestActivity';
  claimedQuests = new Set<number>();
  finalStatus = false;

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
  }

  // shortcut: PeriodicQuest.json omits server-side quest conditions/targets; treat all quests for this activity as complete (Status=1) until custom PeriodicQuestParam is added.
  private getActivityQuests(): PeriodicQuestDef[] {
    const out: PeriodicQuestDef[] = [];
    for (const q of this.manager.host.gameData.periodicQuestDataTable) {
      if (q.Belong === this.id) out.push(q);
    }
    return out;
  }

  claimQuest(questId: number): PlayerChangeInfo | null {
    const toClaim: PeriodicQuestDef[] = [];
    if (questId > 0) {
      const q = this.manager.host.gameData.periodicQuestDataTable.get(questId);
      if (!q || q.Belong !== this.id || this.claimedQuests.has(q.Id)) return null;
      toClaim.push(q);
    } else {
      for (const q of this.getActivityQuests()) {
        if (!this.claimedQuests.has(q.Id)) toClaim.push(q);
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

  claimFinalReward(): PlayerChangeInfo | null {
    if (this.finalStatus) return null;
    const ctrl = this.manager.host.gameData.periodicQuestControlDataTable.get(this.id);
    if (!ctrl || ctrl.finalRewards.size === 0) return null;
    for (const q of this.getActivityQuests()) {
      if (!this.claimedQuests.has(q.Id)) return null;
    }
    this.finalStatus = true;
    const change = this.manager.host.addItems(ctrl.finalRewards);
    this.save();
    return change;
  }

  loadFromDocument(doc: GameDoc): void {
    this.claimedQuests = toIntSet(doc.claimedQuests);
    this.finalStatus = doc.finalStatus === true;
  }

  toDocument(): GameDoc {
    return {
      _t: this.activityKind,
      id: this.id,
      claimedQuests: [...this.claimedQuests],
      finalStatus: this.finalStatus,
    };
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    const quests = this.getActivityQuests().map((q) => {
      const claimed = this.claimedQuests.has(q.Id);
      return create(ActivityQuestSchema, {
        ActivityId: this.id,
        Id: q.Id,
        Status: claimed ? 2 : 1,
        Progress: [create(QuestProgressSchema, { Cur: 1, Max: 1 })],
      });
    });
    msg.Periodic = create(ActivityPeriodicSchema, {
      ActivityId: this.id,
      FinalStatus: this.finalStatus,
      Quests: quests,
    });
  }
}
