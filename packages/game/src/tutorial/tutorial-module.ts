import type { GameData } from '@nebula/model';
import { TutorialLevelLog } from './tutorial-level-log';

export interface TutorialPlayerHost<TChange> {
  readonly uid: number;
  readonly progress: { readonly tutorialLog: Map<number, TutorialLevelLog> };
  saveTutorialLog(log: TutorialLevelLog): void;
  addItem(itemId: number, qty: number): TChange;
}

/** Ported from emu.nebula.game.tutorial.TutorialModule. */
export class TutorialModule {
  constructor(private readonly deps: { readonly gameData: GameData }) {}

  settle<TChange>(player: TutorialPlayerHost<TChange>, id: number): boolean {
    if (player.progress.tutorialLog.has(id)) {
      return true;
    }
    const data = this.deps.gameData.tutorialLevelDataTable.get(id);
    if (!data) {
      return false;
    }
    const log = new TutorialLevelLog(id);
    player.progress.tutorialLog.set(id, log);
    player.saveTutorialLog(log);
    return true;
  }

  recvReward<TChange>(player: TutorialPlayerHost<TChange>, id: number): TChange | null {
    const log = player.progress.tutorialLog.get(id);
    if (!log || log.claimed) {
      return null;
    }
    const data = this.deps.gameData.tutorialLevelDataTable.get(id);
    if (!data) {
      return null;
    }
    log.claimed = true;
    player.saveTutorialLog(log);
    return player.addItem(data.Item1, data.Qty1);
  }
}
