import type { StarTowerStageDef } from '@nebula/model';
import type { StarTowerGame } from '../star-tower-game';
import { StarTowerBattleCase } from '../cases/star-tower-battle-case';
import { StarTowerSyncHPCase } from '../cases/star-tower-sync-hp-case';
import { StarTowerBaseRoom } from './star-tower-base-room';

/** Ported from emu.nebula.game.tower.room.StarTowerBattleRoom. */
export class StarTowerBattleRoom extends StarTowerBaseRoom {
  constructor(game: StarTowerGame, stage: StarTowerStageDef) {
    super(game, stage);
  }

  override onEnter(): void {
    this.addCase(new StarTowerBattleCase());
    this.addCase(new StarTowerSyncHPCase());
  }
}
