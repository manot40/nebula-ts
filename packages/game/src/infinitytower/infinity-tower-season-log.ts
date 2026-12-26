import { create } from '@bufbuild/protobuf';
import type { GameDoc } from '@nebula/model';
import { InfinityTowerSeasonSchema, type InfinityTowerSeason } from '@nebula/proto/gen/Public_pb';
import { InfinityTowerSeasonStageLog } from './infinity-tower-season-stage-log';

/** Ported from emu.nebula.game.infinitytower.InfinityTowerSeasonLog. */
export class InfinityTowerSeasonLog {
  seasonId: number;
  starRewards = 0;
  stages = new Map<number, InfinityTowerSeasonStageLog>();

  constructor(seasonId: number) {
    this.seasonId = seasonId;
  }

  getOrCreateStage(stageId: number): InfinityTowerSeasonStageLog {
    let stage = this.stages.get(stageId);
    if (!stage) {
      stage = new InfinityTowerSeasonStageLog(stageId);
      this.stages.set(stageId, stage);
    }
    return stage;
  }

  static fromDocument(doc: GameDoc): InfinityTowerSeasonLog {
    const log = new InfinityTowerSeasonLog(typeof doc.seasonId === 'number' ? doc.seasonId : 0);
    if (typeof doc.starRewards === 'number') log.starRewards = doc.starRewards;
    if (doc.stages && typeof doc.stages === 'object' && !Array.isArray(doc.stages)) {
      for (const [k, v] of Object.entries(doc.stages as GameDoc)) {
        const id = Number(k);
        if (Number.isInteger(id) && v && typeof v === 'object' && !Array.isArray(v)) {
          log.stages.set(id, InfinityTowerSeasonStageLog.fromDocument(v as GameDoc));
        }
      }
    }
    return log;
  }

  toDocument(): GameDoc {
    const stages: GameDoc = {};
    for (const [k, v] of this.stages.entries()) stages[String(k)] = v.toDocument();
    return {
      seasonId: this.seasonId,
      starRewards: this.starRewards,
      stages,
    };
  }

  toProto(): InfinityTowerSeason {
    return create(InfinityTowerSeasonSchema, {
      SeasonId: this.seasonId,
      StarRewards: this.starRewards,
      Stages: [...this.stages.values()].map((s) => s.toProto()),
    });
  }
}
