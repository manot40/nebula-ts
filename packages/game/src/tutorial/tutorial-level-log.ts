import { create } from '@bufbuild/protobuf';
import { TutorialLevelSchema, type TutorialLevel } from '@nebula/proto/gen/Public_pb';
import type { GameDoc } from '@nebula/model';
import { num } from '../doc';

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
    return new TutorialLevelLog(num(doc.id), doc.claimed === true);
  }

  toProto(): TutorialLevel {
    return create(TutorialLevelSchema, {
      LevelId: this.id,
      Passed: true,
      RewardReceived: this.claimed,
    });
  }
}
