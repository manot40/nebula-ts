import { create } from '@bufbuild/protobuf';
import { QuestCondition, type ActivityDef, type GameDoc } from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import { ActivityQuestSchema, ActivityTaskSchema, QuestsSchema } from '@nebula/proto/gen/Public_pb';
import { ItemParamMap } from '@nebula/shared';
import type { ActivityManager } from '../activity-manager';
import { ActivityTaskQuest } from '../activity-task-quest';
import { GameActivity } from '../game-activity';
import type { PlayerChangeInfo } from '../../player/player-change-info';
import { LevelsActivity } from './levels-activity';
import { StoryActivity } from './story-activity';

/** Ported from emu.nebula.game.activity.type.TaskActivity. */
export class TaskActivity extends GameActivity {
  readonly activityKind = 'TaskActivity';
  quests = new Map<number, ActivityTaskQuest>();
  completedGroups = new Set<number>();

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
    const groupSet = new Set<number>();
    for (const group of manager.host.gameData.activityTaskGroupDataTable) {
      if (group.ActivityId === this.id) groupSet.add(group.Id);
    }
    for (const task of manager.host.gameData.activityTaskDataTable) {
      if (groupSet.has(task.ActivityTaskGroupId)) {
        this.quests.set(task.Id, new ActivityTaskQuest(task));
      }
    }
  }

  override onLogin(): void {
    let changed = false;
    for (const activity of this.manager.activities.values()) {
      if (activity instanceof LevelsActivity) {
        for (const [levelId, info] of activity.levels.entries()) {
          if (
            this.triggerQuests(QuestCondition.ActivityTypeLevelPassedWithSpecificIdAndLevelId, 1, levelId)
          ) {
            changed = true;
          }
          if (
            info.star >= 3 &&
            this.triggerQuests(
              QuestCondition.ActivityTypeLevel3StarPassedWithSpecificIdAndLevelId,
              1,
              levelId
            )
          ) {
            changed = true;
          }
        }
      } else if (activity instanceof StoryActivity) {
        for (const storyId of activity.stories.keys()) {
          if (this.triggerQuests(QuestCondition.ActivityStoryReadStory, 1, storyId)) {
            changed = true;
          }
        }
      }
    }
    if (changed) this.save();
  }

  override trigger(condition: number, progress: number, param1: number, _param2: number): void {
    if (this.triggerQuests(condition, progress, param1)) {
      this.save();
    }
  }

  private triggerQuests(condition: number, progress: number, param1: number): boolean {
    let changed = false;
    for (const quest of this.quests.values()) {
      if (quest.trigger(condition, progress, param1, this.manager.host.gameData)) {
        this.syncQuest(quest);
        changed = true;
      }
    }
    return changed;
  }

  private syncQuest(quest: ActivityTaskQuest): void {
    if (!this.manager.host.hasSession()) return;
    this.manager.host.addNextPackage(
      NetMsgId.activity_quest_change_notify,
      ActivityQuestSchema,
      quest.toActivityQuestProto(this.id)
    );
  }

  claimTasks(groupId: number, tabType: number, questId: number): PlayerChangeInfo | null {
    const rewards = new ItemParamMap();
    const gameData = this.manager.host.gameData;

    if (questId !== 0) {
      const quest = this.quests.get(questId);
      const data = quest ? gameData.activityTaskDataTable.get(questId) : undefined;
      if (!data || !quest?.canClaim()) return null;
      quest.claimed = true;
      this.syncQuest(quest);
      rewards.add(data.rewards);
    } else {
      let claimed = false;
      for (const quest of this.quests.values()) {
        const data = gameData.activityTaskDataTable.get(quest.id);
        if (!data || !quest.canClaim()) continue;
        const group = gameData.activityTaskGroupDataTable.get(data.ActivityTaskGroupId);
        if (
          !group ||
          (groupId !== 0 && group.Id !== groupId) ||
          (tabType !== 0 && group.TaskTabType !== tabType)
        ) {
          continue;
        }
        quest.claimed = true;
        this.syncQuest(quest);
        rewards.add(data.rewards);
        claimed = true;
      }
      if (!claimed) return null;
    }

    this.save();
    return this.manager.host.addItems(rewards);
  }

  claimGroup(groupId: number): PlayerChangeInfo | null {
    const gameData = this.manager.host.gameData;
    const group = gameData.activityTaskGroupDataTable.get(groupId);
    if (!group || group.ActivityId !== this.id) return null;
    if (this.completedGroups.has(groupId)) return null;

    for (const quest of this.quests.values()) {
      const data = gameData.activityTaskDataTable.get(quest.id);
      if (data && data.ActivityTaskGroupId === groupId && !quest.isComplete()) return null;
    }

    this.completedGroups.add(groupId);
    this.save();
    return this.manager.host.addItems(group.rewards);
  }

  loadFromDocument(doc: GameDoc): void {
    if (doc.quests && typeof doc.quests === 'object' && !Array.isArray(doc.quests)) {
      for (const [k, v] of Object.entries(doc.quests as GameDoc)) {
        const id = Number(k);
        if (Number.isInteger(id) && v && typeof v === 'object' && !Array.isArray(v)) {
          this.quests.set(id, ActivityTaskQuest.fromDocument(v as GameDoc));
        }
      }
    }
    if (Array.isArray(doc.completedGroups)) {
      this.completedGroups = new Set(doc.completedGroups.filter((v): v is number => typeof v === 'number'));
    }
  }

  toDocument(): GameDoc {
    const quests: GameDoc = {};
    for (const [k, v] of this.quests.entries()) quests[String(k)] = v.toDocument();
    return {
      _t: this.activityKind,
      id: this.id,
      quests,
      completedGroups: [...this.completedGroups],
    };
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    msg.Task = create(ActivityTaskSchema, {
      GroupIds: [...this.completedGroups],
      ActivityTasks: create(QuestsSchema, {
        List: [...this.quests.values()].map((q) => q.toProto()),
      }),
    });
  }
}
