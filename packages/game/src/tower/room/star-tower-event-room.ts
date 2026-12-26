import type { StarTowerStageDef } from '@nebula/model';
import type { StarTowerGame } from '../star-tower-game';
import { StarTowerSyncHPCase } from '../cases/star-tower-sync-hp-case';
import { StarTowerBaseRoom } from './star-tower-base-room';

/** Ported from emu.nebula.game.tower.room.StarTowerEventRoom. */
export class StarTowerEventRoom extends StarTowerBaseRoom {
  constructor(game: StarTowerGame, stage: StarTowerStageDef) {
    super(game, stage);
  }

  override onEnter(): void {
    this.addCase(this.createNpcEvent());
    this.addCase(new StarTowerSyncHPCase());
    this.createExit();
  }
}
