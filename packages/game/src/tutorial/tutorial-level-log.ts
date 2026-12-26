import { create } from '@bufbuild/protobuf';
import { TutorialLevelSchema, type TutorialLevel } from '@nebula/proto/gen/Public_pb';
import type { GameDoc } from '@nebula/model';

/** Ported from emu.nebula.game.tutorial.TutorialLevelLog. */
export class TutorialLevelLog {
  id: number;
  claimed: boolean;

  constructor(id: number, claimed = false) {
    this.id = id;
    this.claimed = claimed;
  }

  toDocument(): GameDoc {
    return {
      id: this.id,
      claimed: this.claimed,
    };
  }

  static fromDocument(doc: GameDoc): TutorialLevelLog {
    return new TutorialLevelLog(typeof doc.id === 'number' ? doc.id : 0, doc.claimed === true);
  }

  toProto(): TutorialLevel {
    return create(TutorialLevelSchema, {
      LevelId: this.id,
      Passed: true,
      RewardReceived: this.claimed,
    });
  }
}
