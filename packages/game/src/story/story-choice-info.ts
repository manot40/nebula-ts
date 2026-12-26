import type { GameDoc } from '@nebula/model';
import { num } from '../doc';

/** Ported from emu.nebula.game.story.StoryChoiceInfo. */
export class StoryChoiceInfo {
  group: number;
  value: number;

  constructor(group = 0, value = 0) {
    this.group = group;
    this.value = value;
  }

  toDocument(): GameDoc {
    return { group: this.group, value: this.value };
  }

  static fromDocument(doc: GameDoc): StoryChoiceInfo {
    const group = num(doc.group);
    const value = num(doc.value);
    return new StoryChoiceInfo(group, value);
  }
}
