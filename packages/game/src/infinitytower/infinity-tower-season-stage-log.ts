import { create } from '@bufbuild/protobuf';
import type { GameDoc } from '@nebula/model';
import { InfinityTowerSeasonStageSchema, type InfinityTowerSeasonStage } from '@nebula/proto/gen/Public_pb';
import { InfinityTowerSeasonLevelLog } from './infinity-tower-season-level-log';
import { docEntries, mapToDoc, num } from '../doc';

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
    const log = new InfinityTowerSeasonStageLog(num(doc.stageId));
    if (typeof doc.starRewards === 'number') log.starRewards = doc.starRewards;
    for (const [id, v] of docEntries(doc.levels))
      log.levels.set(id, InfinityTowerSeasonLevelLog.fromDocument(v));
    return log;
  }

  toDocument(): GameDoc {
    const levels = mapToDoc(this.levels, (v) => v.toDocument());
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
