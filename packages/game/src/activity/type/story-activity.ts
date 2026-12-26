import { create } from '@bufbuild/protobuf';
import { QuestCondition, type ActivityDef, type GameDoc } from '@nebula/model';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import type { ActivityStorySettle } from '@nebula/proto/gen/ActivityStorySettleOuterClass_pb';
import {
  ActivityHistoryStoryChapterSchema,
  ActivityHistoryStorySchema,
  ActivityStoryChapterSchema,
  ActivityStoryChoiceSchema,
  ActivityStorySchema,
  UseBuildSchema,
  type ActivityStory,
} from '@nebula/proto/gen/Public_pb';
import type { ActivityManager } from '../activity-manager';
import { ActivityType } from '../activity-type';
import { GameActivity } from '../game-activity';
import { PlayerChangeInfo } from '../../player/player-change-info';
import { big, docEntries, mapToDoc, num, numArray, numEntries } from '../../doc';

export class ActivityStoryInfo {
  id: number;
  major = new Map<number, number>();
  personality = new Map<number, number>();

  constructor(id: number) {
    this.id = id;
  }

  addMajor(group: number, choice: number): void {
    this.major.set(group, choice);
  }

  addPersonality(group: number, choice: number): void {
    this.personality.set(group, choice);
  }

  static fromDocument(doc: GameDoc): ActivityStoryInfo {
    const info = new ActivityStoryInfo(num(doc.id));
    for (const [g, v] of numEntries(doc.major)) info.major.set(g, v);
    for (const [g, v] of numEntries(doc.personality)) info.personality.set(g, v);
    return info;
  }

  toDocument(): GameDoc {
    const major = mapToDoc(this.major);
    const personality = mapToDoc(this.personality);
    return { id: this.id, major, personality };
  }

  toProto(): ActivityStory {
    return create(ActivityStorySchema, {
      Id: this.id,
      Major: [...this.major.entries()].map(([Group, Value]) =>
        create(ActivityStoryChoiceSchema, { Group, Value })
      ),
      Personality: [...this.personality.entries()].map(([Group, Value]) =>
        create(ActivityStoryChoiceSchema, { Group, Value })
      ),
    });
  }
}

/** Ported from emu.nebula.game.activity.type.StoryActivity. */
export class StoryActivity extends GameActivity {
  readonly activityKind = 'StoryActivity';
  stories = new Map<number, ActivityStoryInfo>();
  evidences = new Set<number>();
  buildId = 0n;

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
  }

  getChapterId(): number {
    return Math.floor(this.id / 100);
  }

  apply(storyId: number, buildId: bigint): boolean {
    const story = this.manager.host.gameData.activityStoryDataTable.get(storyId);
    if (!story || story.ChapterId !== this.getChapterId()) return false;
    if (buildId !== 0n) this.buildId = buildId;
    return true;
  }

  settle(list: readonly ActivityStorySettle[], evidences: readonly number[]): PlayerChangeInfo {
    const change = new PlayerChangeInfo();
    let hasChanged = false;
    const chapterId = this.getChapterId();

    for (const settle of list) {
      const story = this.manager.host.gameData.activityStoryDataTable.get(settle.StoryId);
      if (!story || story.ChapterId !== chapterId) continue;
      if (this.stories.has(story.Id)) continue;

      const info = new ActivityStoryInfo(story.Id);
      for (const option of settle.Major) info.addMajor(option.Group, option.Choice);
      for (const option of settle.Personality) info.addPersonality(option.Group, option.Choice);
      this.stories.set(story.Id, info);
      hasChanged = true;

      if (!this.manager.host.hasArchiveStory(chapterId, story.Id)) {
        this.manager.host.addItems(story.rewards, change);
      }
      this.manager.host.trigger(QuestCondition.ActivityStoryReadStory, 1, story.Id, 0);
    }

    for (const id of evidences) {
      this.evidences.add(id);
      hasChanged = true;
    }

    if (hasChanged) this.save();
    return change;
  }

  loadFromDocument(doc: GameDoc): void {
    for (const [id, v] of docEntries(doc.stories)) this.stories.set(id, ActivityStoryInfo.fromDocument(v));
    if (Array.isArray(doc.evidences)) this.evidences = new Set(numArray(doc.evidences));
    this.buildId = big(doc.buildId, this.buildId);
  }

  toDocument(): GameDoc {
    const stories = mapToDoc(this.stories, (v) => v.toDocument());
    return {
      _t: this.activityKind,
      id: this.id,
      stories,
      evidences: [...this.evidences],
      buildId: this.buildId,
    };
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    if (this.data.ActivityType === ActivityType.HistoryStory) {
      msg.HistoryStoryChapter = create(ActivityHistoryStoryChapterSchema, {
        ChapterId: this.getChapterId(),
        Build: create(UseBuildSchema, { BuildId: this.buildId, Type: 1 }),
        Evidences: [...this.evidences],
        Stories: [...this.stories.values()].map((s) =>
          create(ActivityHistoryStorySchema, {
            Id: s.id,
            Major: [...s.major.entries()].map(([Group, Value]) =>
              create(ActivityStoryChoiceSchema, { Group, Value })
            ),
            Personality: [...s.personality.entries()].map(([Group, Value]) =>
              create(ActivityStoryChoiceSchema, { Group, Value })
            ),
            Receive: true,
          })
        ),
      });
      return;
    }
    msg.StoryChapter = create(ActivityStoryChapterSchema, {
      Build: create(UseBuildSchema, { BuildId: this.buildId, Type: 1 }),
      Evidences: [...this.evidences],
      Stories: [...this.stories.values()].map((s) => s.toProto()),
    });
  }
}
