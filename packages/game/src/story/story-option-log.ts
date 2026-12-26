import { create } from '@bufbuild/protobuf';
import type { GameDoc } from '@nebula/model';
import { StoryChoiceSchema, type Story, type StoryChoice } from '@nebula/proto/gen/Public_pb';
import { StoryChoiceInfo } from './story-choice-info';

export interface StoryOptionInput {
  readonly Group: number;
  readonly Choice: number;
}

/** Ported from emu.nebula.game.story.StoryOptionLog. */
export class StoryOptionLog {
  major: StoryChoiceInfo[] = [];
  personality: StoryChoiceInfo[] = [];

  getMajorOptionSize(): number {
    return this.major.length;
  }

  hasMajorOption(group: number, choice: number): boolean {
    return this.major.some((c) => c.group === group && c.value === choice);
  }

  addMajorOption(group: number, choice: number): void {
    this.major.push(new StoryChoiceInfo(group, choice));
  }

  settleMajor(options: readonly StoryOptionInput[]): boolean {
    let success = false;
    for (const option of options) {
      if (this.major.length >= 5) break;
      if (this.hasMajorOption(option.Group, option.Choice)) continue;
      this.addMajorOption(option.Group, option.Choice);
      success = true;
    }
    return success;
  }

  getPersonalityOptionSize(): number {
    return this.personality.length;
  }

  addPersonalityOption(group: number, choice: number): void {
    const existing = this.personality.find((c) => c.group === group);
    if (!existing) {
      this.personality.push(new StoryChoiceInfo(group, choice));
    } else {
      existing.value = choice;
    }
  }

  settlePersonality(options: readonly StoryOptionInput[]): boolean {
    let success = false;
    for (const option of options) {
      if (this.personality.length >= 5) break;
      this.addPersonalityOption(option.Group, option.Choice);
      success = true;
    }
    return success;
  }

  toMajorProtos(): StoryChoice[] {
    const chosen = new Map<number, number>();
    for (const choice of this.major) {
      chosen.set(choice.group, (chosen.get(choice.group) ?? 0) | choice.value);
    }
    return [...chosen.entries()].map(([Group, Value]) => create(StoryChoiceSchema, { Group, Value }));
  }

  toPersonalityProtos(): StoryChoice[] {
    const chosen = new Map<number, number>();
    for (const choice of this.personality) {
      chosen.set(choice.group, choice.value);
    }
    return [...chosen.entries()].map(([Group, choiceVal]) => {
      const factor = 5;
      const Value = (choiceVal << 4) + (factor << 8);
      return create(StoryChoiceSchema, { Group, Value });
    });
  }

  encodeStoryProto(proto: Story): void {
    proto.Major.push(...this.toMajorProtos());
    proto.Personality.push(...this.toPersonalityProtos());
  }

  toDocument(): GameDoc {
    return {
      major: this.major.map((c) => c.toDocument()),
      personality: this.personality.map((c) => c.toDocument()),
    };
  }

  static fromDocument(doc: GameDoc): StoryOptionLog {
    const log = new StoryOptionLog();
    if (Array.isArray(doc.major)) {
      log.major = doc.major
        .filter((v): v is GameDoc => typeof v === 'object' && v !== null && !Array.isArray(v))
        .map((v) => StoryChoiceInfo.fromDocument(v));
    }
    if (Array.isArray(doc.personality)) {
      log.personality = doc.personality
        .filter((v): v is GameDoc => typeof v === 'object' && v !== null && !Array.isArray(v))
        .map((v) => StoryChoiceInfo.fromDocument(v));
    }
    return log;
  }
}
