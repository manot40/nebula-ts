import { create } from '@bufbuild/protobuf';
import { QuestCondition, type ActivityDef, type GameDoc } from '@nebula/model';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import type { ActivityStorySettle } from '@nebula/proto/gen/ActivityStorySettleOuterClass_pb';
import {
  ActivityStoryChoiceSchema,
  ActivityStorySchema,
  UseBuildSchema,
  type ActivityStory,
} from '@nebula/proto/gen/Public_pb';
import type { ActivityManager } from '../activity-manager';
import { GameActivity } from '../game-activity';
import { PlayerChangeInfo } from '../../player/player-change-info';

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
    const info = new ActivityStoryInfo(typeof doc.id === 'number' ? doc.id : 0);
    if (doc.major && typeof doc.major === 'object' && !Array.isArray(doc.major)) {
      for (const [k, v] of Object.entries(doc.major as GameDoc)) {
        const g = Number(k);
        if (Number.isInteger(g) && typeof v === 'number') info.major.set(g, v);
      }
    }
    if (doc.personality && typeof doc.personality === 'object' && !Array.isArray(doc.personality)) {
      for (const [k, v] of Object.entries(doc.personality as GameDoc)) {
        const g = Number(k);
        if (Number.isInteger(g) && typeof v === 'number') info.personality.set(g, v);
      }
    }
    return info;
  }

  toDocument(): GameDoc {
    const major: GameDoc = {};
    for (const [k, v] of this.major.entries()) major[String(k)] = v;
    const personality: GameDoc = {};
    for (const [k, v] of this.personality.entries()) personality[String(k)] = v;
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
    if (doc.stories && typeof doc.stories === 'object' && !Array.isArray(doc.stories)) {
      for (const [k, v] of Object.entries(doc.stories as GameDoc)) {
        const id = Number(k);
        if (Number.isInteger(id) && v && typeof v === 'object' && !Array.isArray(v)) {
          this.stories.set(id, ActivityStoryInfo.fromDocument(v as GameDoc));
        }
      }
    }
    if (Array.isArray(doc.evidences)) {
      this.evidences = new Set(doc.evidences.filter((v): v is number => typeof v === 'number'));
    }
    if (typeof doc.buildId === 'bigint') this.buildId = doc.buildId;
    else if (typeof doc.buildId === 'number') this.buildId = BigInt(doc.buildId);
  }

  toDocument(): GameDoc {
    const stories: GameDoc = {};
    for (const [k, v] of this.stories.entries()) stories[String(k)] = v.toDocument();
    return {
      _t: this.activityKind,
      id: this.id,
      stories,
      evidences: [...this.evidences],
      buildId: this.buildId,
    };
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    msg.Activity = {
      case: 'StoryChapter',
      value: {
        $typeName: 'proto.ActivityStoryChapter',
        Build: create(UseBuildSchema, { BuildId: this.buildId, Type: 1 }),
        Evidences: [...this.evidences],
        Stories: [...this.stories.values()].map((s) => s.toProto()),
      },
    };
  }
}
