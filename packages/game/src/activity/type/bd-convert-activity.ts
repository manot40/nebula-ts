import { create } from '@bufbuild/protobuf';
import type { ActivityDef, BdConvertRewardGroupDef, GameDoc } from '@nebula/model';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import {
  ActivityBuildConvertSchema,
  ActivityQuestSchema,
  BuildConvertContentSchema,
  QuestProgressSchema,
} from '@nebula/proto/gen/Public_pb';
import { ItemParamMap } from '@nebula/shared';
import type { ActivityManager } from '../activity-manager';
import { GameActivity } from '../game-activity';
import { PlayerChangeInfo } from '../../player/player-change-info';
import { mapToDoc, numEntries, toIntSet } from '../../doc';

export class BdConvertActivity extends GameActivity {
  readonly activityKind = 'BdConvertActivity';
  submissions = new Map<number, number>();
  claimedQuests = new Set<number>();

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
  }

  private getScore(scoreItemId: number): number {
    return Math.max(
      this.manager.host.getResourceCount(scoreItemId),
      this.manager.host.getItemCount(scoreItemId)
    );
  }

  private getGroupQuests(groupId: number): BdConvertRewardGroupDef[] {
    const out: BdConvertRewardGroupDef[] = [];
    for (const q of this.manager.host.gameData.bdConvertRewardGroupDataTable) {
      if (q.GroupId === groupId) out.push(q);
    }
    return out;
  }

  // shortcut: BDConvert condition checks (BdConvertCondition) are validated client-side; server checks content membership, MaxSub, build ownership, and deletes submitted builds.
  submit(
    contentId: number,
    buildCount: number,
    deleteBuilds: (change: PlayerChangeInfo) => boolean
  ): { change: PlayerChangeInfo; awards: ItemParamMap; number: number } | null {
    const ctrl = this.manager.host.gameData.bdConvertDataTable.get(this.id);
    if (!ctrl || !ctrl.optionSet.has(contentId) || buildCount <= 0) return null;
    const content = this.manager.host.gameData.bdConvertContentDataTable.get(contentId);
    if (!content) return null;

    const nextNum = (this.submissions.get(contentId) ?? 0) + buildCount;
    if (nextNum > content.MaxSub) return null;

    const change = new PlayerChangeInfo();
    if (!deleteBuilds(change)) return null;

    this.submissions.set(contentId, nextNum);
    const awards = new ItemParamMap();
    for (const [id, qty] of content.rewards.entries()) {
      awards.add(id, qty * buildCount);
    }
    this.manager.host.addItems(awards, change);
    this.save();
    return { change, awards, number: nextNum };
  }

  claimGroupRewards(): { ids: number[]; change: PlayerChangeInfo; awards: ItemParamMap } | null {
    const ctrl = this.manager.host.gameData.bdConvertDataTable.get(this.id);
    if (!ctrl) return null;
    const score = this.getScore(ctrl.ScoreItemId);
    const ready = this.getGroupQuests(ctrl.RewardGroup).filter(
      (q) => !this.claimedQuests.has(q.Id) && score >= (q.CompleteCondParams[1] ?? 0)
    );
    if (ready.length === 0) return null;

    const ids: number[] = [];
    const awards = new ItemParamMap();
    for (const q of ready) {
      this.claimedQuests.add(q.Id);
      ids.push(q.Id);
      awards.add(q.rewards);
    }
    const change = this.manager.host.addItems(awards);
    this.save();
    return { ids, change, awards };
  }

  loadFromDocument(doc: GameDoc): void {
    for (const [id, v] of numEntries(doc.submissions)) this.submissions.set(id, v);
    this.claimedQuests = toIntSet(doc.claimedQuests);
  }

  toDocument(): GameDoc {
    return {
      _t: this.activityKind,
      id: this.id,
      submissions: mapToDoc(this.submissions),
      claimedQuests: [...this.claimedQuests],
    };
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    const ctrl = this.manager.host.gameData.bdConvertDataTable.get(this.id);
    const score = ctrl ? this.getScore(ctrl.ScoreItemId) : 0;
    const quests = ctrl
      ? this.getGroupQuests(ctrl.RewardGroup).map((q) => {
          const target = q.CompleteCondParams[1] ?? 0;
          const claimed = this.claimedQuests.has(q.Id);
          const done = claimed || score >= target;
          return create(ActivityQuestSchema, {
            ActivityId: this.id,
            Id: q.Id,
            Status: claimed ? 2 : done ? 1 : 0,
            Progress: [
              create(QuestProgressSchema, { Cur: claimed ? target : Math.min(score, target), Max: target }),
            ],
          });
        })
      : [];

    msg.BdConvert = create(ActivityBuildConvertSchema, {
      Contents: [...this.submissions.entries()].map(([Id, Num]) =>
        create(BuildConvertContentSchema, { Id, Num })
      ),
      Quests: quests,
    });
  }
}
