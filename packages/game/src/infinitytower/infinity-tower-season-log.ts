import { create } from '@bufbuild/protobuf';
import type { GameDoc } from '@nebula/model';
import { InfinityTowerSeasonSchema, type InfinityTowerSeason } from '@nebula/proto/gen/Public_pb';
import { InfinityTowerSeasonStageLog } from './infinity-tower-season-stage-log';
import { docEntries, mapToDoc, num } from '../doc';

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
    const log = new InfinityTowerSeasonLog(num(doc.seasonId));
    if (typeof doc.starRewards === 'number') log.starRewards = doc.starRewards;
    for (const [id, v] of docEntries(doc.stages))
      log.stages.set(id, InfinityTowerSeasonStageLog.fromDocument(v));
    return log;
  }

  toDocument(): GameDoc {
    const stages = mapToDoc(this.stages, (v) => v.toDocument());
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
