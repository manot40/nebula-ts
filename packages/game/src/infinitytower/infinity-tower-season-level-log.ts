import { create } from '@bufbuild/protobuf';
import type { GameDoc } from '@nebula/model';
import {
  InfinityTowerSeasonLevelSchema,
  type InfinityTowerSeasonLevel,
} from '@nebula/proto/gen/Public_pb';

/** Ported from emu.nebula.game.infinitytower.InfinityTowerSeasonLevelLog. */
export class InfinityTowerSeasonLevelLog {
  id: number;
  buildId = 0n;
  buildType = 0;
  score = 0;
  costSeconds = 0;

  constructor(id: number) {
    this.id = id;
  }

  static fromDocument(doc: GameDoc): InfinityTowerSeasonLevelLog {
    const log = new InfinityTowerSeasonLevelLog(typeof doc.id === 'number' ? doc.id : 0);
    if (typeof doc.buildId === 'bigint') log.buildId = doc.buildId;
    else if (typeof doc.buildId === 'number') log.buildId = BigInt(doc.buildId);
    if (typeof doc.buildType === 'number') log.buildType = doc.buildType;
    if (typeof doc.score === 'number') log.score = doc.score;
    if (typeof doc.costSeconds === 'number') log.costSeconds = doc.costSeconds;
    return log;
  }

  toDocument(): GameDoc {
    return {
      id: this.id,
      buildId: this.buildId,
      buildType: this.buildType,
      score: this.score,
      costSeconds: this.costSeconds,
    };
  }

  toProto(): InfinityTowerSeasonLevel {
    return create(InfinityTowerSeasonLevelSchema, {
      Id: this.id,
      BuildId: this.buildId,
      BuildType: this.buildType,
      Score: this.score,
      CostSeconds: this.costSeconds,
    });
  }
}
