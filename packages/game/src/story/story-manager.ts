import { create } from '@bufbuild/protobuf';
import { QuestCondition, type GameData, type GameDoc } from '@nebula/model';
import type { PlayerInfo } from '@nebula/proto/gen/PlayerData_pb';
import {
  HandbookInfoSchema,
  LastReadActivityStorySchema,
  LastReadSchema,
  LastReadStorySchema,
  LastReadStorySetSchema,
  StoryInfoSchema,
  StorySchema,
  type HandbookInfo,
  type LastRead,
} from '@nebula/proto/gen/Public_pb';
import type { StorySettle } from '@nebula/proto/gen/StorySett_pb';
import { Bitset, type ItemParamMap } from '@nebula/shared';
import { AchievementCondition } from '../achievement/achievement-condition';
import { PlayerChangeInfo } from '../player/player-change-info';
import { StoryOptionLog } from './story-option-log';

export interface StoryManagerHost {
  readonly uid: number;
  readonly gameData: GameData;
  readonly unlockAllStoryCGs: boolean;
  queueWrite(fn: () => Promise<void>): void;
  replaceOne(collection: string, id: number, doc: GameDoc): Promise<void>;
  updateFields(collection: string, id: number, fields: GameDoc): Promise<void>;
  addToSet(collection: string, id: number, field: string, value: unknown): Promise<void>;
  addItems(items: ItemParamMap, changes?: PlayerChangeInfo): PlayerChangeInfo;
  trigger(condition: number, progress: number, param1: number, param2: number): void;
}

/** Ported from emu.nebula.game.story.StoryManager. */
export class StoryManager {
  readonly completedStories = new Set<number>();
  readonly completedSets = new Map<number, number>();
  readonly evidences = new Set<number>();
  readonly options = new Map<number, StoryOptionLog>();
  // Preserved verbatim for Phase 4B archived event stories compatibility
  private archiveChapters: GameDoc = {};

  lastReadType = 0;
  lastReadStoryIdx = 0;
  lastReadChapterId = 0;
  lastReadSectionId = 0;

  storyId = 0;

  constructor(private readonly host: StoryManagerHost) {}

  apply(idx: number): void {
    this.storyId = idx;
  }

  hasNew(): boolean {
    if (this.completedStories.size < this.host.gameData.storyDataTable.size()) {
      return true;
    }
    if (this.completedSets.size < this.host.gameData.storySetSectionDataTable.size()) {
      return true;
    }
    return false;
  }

  settle(list: readonly StorySettle[], evidences: readonly number[]): PlayerChangeInfo {
    const change = new PlayerChangeInfo();

    for (const settle of list) {
      const id = settle.Idx;
      const data = this.host.gameData.storyDataTable.get(id);
      if (!data) continue;

      // Must run before completion check so replays can unlock additional endings
      this.settleOptions(settle);

      if (this.completedStories.has(id)) continue;

      this.completedStories.add(id);
      this.host.addItems(data.rewards, change);

      this.host.trigger(AchievementCondition.StoryClear, 1, id, 0);
      this.host.trigger(QuestCondition.StoryClear, 1, id, 0);

      this.host.queueWrite(() => this.host.addToSet('story', this.host.uid, 'completedStories', id));
    }

    for (const id of evidences) {
      if (!this.host.gameData.storyEvidenceDataTable.get(id)) continue;
      if (this.evidences.has(id)) continue;
      this.evidences.add(id);
      this.host.queueWrite(() => this.host.addToSet('story', this.host.uid, 'evidences', id));
    }

    this.storyId = 0;
    return change;
  }

  private settleOptions(settle: StorySettle): void {
    let changed = false;
    let log = this.options.get(settle.Idx);

    if (settle.Major.length > 0) {
      if (!log) {
        log = new StoryOptionLog();
        this.options.set(settle.Idx, log);
      }
      if (log.settleMajor(settle.Major)) changed = true;
    }

    if (settle.Personality.length > 0) {
      if (!log) {
        log = new StoryOptionLog();
        this.options.set(settle.Idx, log);
      }
      if (log.settlePersonality(settle.Personality)) changed = true;
    }

    if (changed && log) {
      const doc = log.toDocument();
      this.host.queueWrite(() =>
        this.host.updateFields('story', this.host.uid, { [`options.${settle.Idx}`]: doc })
      );
    }
  }

  settleSet(chapterId: number, sectionId: number): PlayerChangeInfo {
    const changes = new PlayerChangeInfo();
    const data = this.host.gameData.storySetSectionDataTable.get(sectionId);
    if (!data) return changes;

    const sectionIndex = sectionId % 10;
    if ((this.completedSets.get(chapterId) ?? 0) >= sectionIndex) {
      return changes;
    }

    this.completedSets.set(chapterId, sectionIndex);
    this.host.addItems(data.rewards, changes);
    this.host.queueWrite(() =>
      this.host.updateFields('story', this.host.uid, { [`completedSets.${chapterId}`]: sectionIndex })
    );
    return changes;
  }

  updateLastRead(req: LastRead | null | undefined): void {
    if (!req) return;
    this.lastReadType = req.Type;
    if (req.Story) {
      this.lastReadStoryIdx = req.Story.Idx;
    }
    if (req.StorySet) {
      this.lastReadChapterId = req.StorySet.ChapterId;
      this.lastReadSectionId = req.StorySet.SectionId;
    } else if (req.ActivityStory) {
      this.lastReadChapterId = req.ActivityStory.ChapterId;
      this.lastReadSectionId = req.ActivityStory.StoryId;
    }
    this.save();
  }

  getCgHandbook(): HandbookInfo {
    const bitset = new Bitset();
    if (this.host.unlockAllStoryCGs) {
      for (const data of this.host.gameData.mainScreenCGDataTable) {
        const handbookData = this.host.gameData.handbookDataTable.get(data.Id);
        if (!handbookData || handbookData.Type !== 3) continue;
        bitset.setBit(handbookData.Index);
      }
    }
    return create(HandbookInfoSchema, { Type: 3, Data: bitset.toByteArray() });
  }

  loadFromDocument(doc: GameDoc | null): void {
    this.completedStories.clear();
    this.completedSets.clear();
    this.evidences.clear();
    this.options.clear();
    this.archiveChapters = {};

    if (!doc) {
      this.save();
      return;
    }

    if (Array.isArray(doc.completedStories)) {
      for (const v of doc.completedStories) if (typeof v === 'number') this.completedStories.add(v);
    }
    if (doc.completedSets && typeof doc.completedSets === 'object' && !Array.isArray(doc.completedSets)) {
      for (const [k, v] of Object.entries(doc.completedSets as GameDoc)) {
        const id = Number(k);
        if (Number.isInteger(id) && typeof v === 'number') this.completedSets.set(id, v);
      }
    }
    if (Array.isArray(doc.evidences)) {
      for (const v of doc.evidences) if (typeof v === 'number') this.evidences.add(v);
    }
    if (doc.options && typeof doc.options === 'object' && !Array.isArray(doc.options)) {
      for (const [k, v] of Object.entries(doc.options as GameDoc)) {
        const id = Number(k);
        if (Number.isInteger(id) && v && typeof v === 'object' && !Array.isArray(v)) {
          this.options.set(id, StoryOptionLog.fromDocument(v as GameDoc));
        }
      }
    }
    if (
      doc.archiveChapters &&
      typeof doc.archiveChapters === 'object' &&
      !Array.isArray(doc.archiveChapters)
    ) {
      this.archiveChapters = structuredClone(doc.archiveChapters as GameDoc);
    }
    if (typeof doc.lastReadType === 'number') this.lastReadType = doc.lastReadType;
    if (typeof doc.lastReadStoryIdx === 'number') this.lastReadStoryIdx = doc.lastReadStoryIdx;
    if (typeof doc.lastReadChapterId === 'number') this.lastReadChapterId = doc.lastReadChapterId;
    if (typeof doc.lastReadSectionId === 'number') this.lastReadSectionId = doc.lastReadSectionId;
  }

  toDocument(): GameDoc {
    const setsObj: GameDoc = {};
    for (const [k, v] of this.completedSets.entries()) setsObj[String(k)] = v;
    const optsObj: GameDoc = {};
    for (const [k, v] of this.options.entries()) optsObj[String(k)] = v.toDocument();
    return {
      _id: this.host.uid,
      completedStories: this.completedStories,
      completedSets: setsObj,
      evidences: this.evidences,
      options: optsObj,
      archiveChapters: structuredClone(this.archiveChapters),
      lastReadType: this.lastReadType,
      lastReadStoryIdx: this.lastReadStoryIdx,
      lastReadChapterId: this.lastReadChapterId,
      lastReadSectionId: this.lastReadSectionId,
    };
  }

  save(): void {
    this.host.queueWrite(() => this.host.replaceOne('story', this.host.uid, this.toDocument()));
  }

  encodePlayerInfo(proto: PlayerInfo): void {
    if (!proto.Story) {
      proto.Story = create(StoryInfoSchema, { Stories: [], Evidences: [] });
    }
    for (const id of this.completedStories) {
      const storyProto = create(StorySchema, { Idx: id });
      this.options.get(id)?.encodeStoryProto(storyProto);
      proto.Story.Stories.push(storyProto);
    }
    for (const id of this.evidences) {
      proto.Story.Evidences.push(id);
    }
    if (this.lastReadType > 0 || this.lastReadStoryIdx > 0) {
      proto.LastRead = create(LastReadSchema, {
        Type: this.lastReadType,
        ...(this.lastReadStoryIdx > 0
          ? { Story: create(LastReadStorySchema, { Idx: this.lastReadStoryIdx }) }
          : {}),
        ...(this.lastReadType === 1
          ? {
              StorySet: create(LastReadStorySetSchema, {
                ChapterId: this.lastReadChapterId,
                SectionId: this.lastReadSectionId,
              }),
            }
          : this.lastReadType === 2
            ? {
                ActivityStory: create(LastReadActivityStorySchema, {
                  ChapterId: this.lastReadChapterId,
                  StoryId: this.lastReadSectionId,
                }),
              }
            : {}),
      });
    }
  }
}
