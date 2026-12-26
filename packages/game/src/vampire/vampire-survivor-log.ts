import { create } from '@bufbuild/protobuf';
import type { GameDoc } from '@nebula/model';
import { VampireSurvivorLevelSchema, type VampireSurvivorLevel } from '@nebula/proto/gen/Public_pb';
import { num } from '../doc';

/** Ported from emu.nebula.game.vampire.VampireSurvivorLog. */
export class VampireSurvivorLog {
  id: number;
  score = 0;
  passed = false;
  builds: bigint[] = [];

  constructor(id: number) {
    this.id = id;
  }

  static fromDocument(doc: GameDoc): VampireSurvivorLog {
    const log = new VampireSurvivorLog(num(doc.id));
    if (typeof doc.score === 'number') log.score = doc.score;
    log.passed = doc.passed === true;
    if (Array.isArray(doc.builds)) {
      log.builds = doc.builds
        .filter((v): v is bigint | number => typeof v === 'bigint' || typeof v === 'number')
        .map((v) => (typeof v === 'bigint' ? v : BigInt(v)));
    }
    return log;
  }

  toDocument(): GameDoc {
    return {
      id: this.id,
      score: this.score,
      passed: this.passed,
      builds: [...this.builds],
    };
  }

  toProto(): VampireSurvivorLevel {
    return create(VampireSurvivorLevelSchema, {
      Id: this.id,
      Score: this.score,
      Passed: this.passed,
      BuildIds: [...this.builds],
    });
  }
}
