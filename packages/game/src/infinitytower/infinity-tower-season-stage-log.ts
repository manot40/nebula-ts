import { create } from '@bufbuild/protobuf';
import type { GameDoc } from '@nebula/model';
import {
  InfinityTowerSeasonStageSchema,
  type InfinityTowerSeasonStage,
} from '@nebula/proto/gen/Public_pb';
import { InfinityTowerSeasonLevelLog } from './infinity-tower-season-level-log';

/** Ported from emu.nebula.game.infinitytower.InfinityTowerSeasonStageLog. */
export class InfinityTowerSeasonStageLog {
  stageId: number;
  starRewards = 0;
  levels = new Map<number, InfinityTowerSeasonLevelLog>();

  constructor(stageId: number) {
    this.stageId = stageId;
  }

  getOrCreateLevel(levelId: number): InfinityTowerSeasonLevelLog {
    let level = this.levels.get(levelId);
    if (!level) {
      level = new InfinityTowerSeasonLevelLog(levelId);
      this.levels.set(levelId, level);
    }
    return level;
  }

  static fromDocument(doc: GameDoc): InfinityTowerSeasonStageLog {
    const log = new InfinityTowerSeasonStageLog(typeof doc.stageId === 'number' ? doc.stageId : 0);
    if (typeof doc.starRewards === 'number') log.starRewards = doc.starRewards;
    if (doc.levels && typeof doc.levels === 'object' && !Array.isArray(doc.levels)) {
      for (const [k, v] of Object.entries(doc.levels as GameDoc)) {
        const id = Number(k);
        if (Number.isInteger(id) && v && typeof v === 'object' && !Array.isArray(v)) {
          log.levels.set(id, InfinityTowerSeasonLevelLog.fromDocument(v as GameDoc));
        }
      }
    }
    return log;
  }

  toDocument(): GameDoc {
    const levels: GameDoc = {};
    for (const [k, v] of this.levels.entries()) levels[String(k)] = v.toDocument();
    return {
      stageId: this.stageId,
      starRewards: this.starRewards,
      levels,
    };
  }

  toProto(): InfinityTowerSeasonStage {
    return create(InfinityTowerSeasonStageSchema, {
      StageId: this.stageId,
      StarRewards: this.starRewards,
      Levels: [...this.levels.values()].map((l) => l.toProto()),
    });
  }
}
