import type { GameData } from '@nebula/model';
import { getCurrentServerTime } from '@nebula/shared';

export interface TraceHuntModuleDeps {
  readonly gameData: GameData;
}

/** Ported from emu.nebula.game.tracehunt.TraceHuntModule. */
export class TraceHuntModule {
  controlId = 1;

  constructor(private readonly deps: TraceHuntModuleDeps) {
    this.updateControl();
  }

  getControlId(): number {
    return this.controlId;
  }

  updateControl(nowSec: number = getCurrentServerTime()): void {
    let control = 1;
    for (const data of this.deps.gameData.traceHuntControlDataTable) {
      if (data.Id <= control) continue;
      if (nowSec >= data.startDate) {
        control = data.Id;
      }
    }
    this.controlId = control;
  }
}
