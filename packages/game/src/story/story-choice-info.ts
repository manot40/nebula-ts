import type { GameDoc } from '@nebula/model';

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
    const group = typeof doc.group === 'number' ? doc.group : 0;
    const value = typeof doc.value === 'number' ? doc.value : 0;
    return new StoryChoiceInfo(group, value);
  }
}
