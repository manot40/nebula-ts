import type { StarTowerStageDef } from '@nebula/model';
import type { StarTowerGame } from '../star-tower-game';
import { StarTowerHawkerCase } from '../cases/star-tower-hawker-case';
import { StarTowerStrengthenMachineCase } from '../cases/star-tower-strengthen-machine-case';
import { StarTowerSyncHPCase } from '../cases/star-tower-sync-hp-case';
import { StarTowerBaseRoom } from './star-tower-base-room';

/** Ported from emu.nebula.game.tower.room.StarTowerHawkerRoom. */
export class StarTowerHawkerRoom extends StarTowerBaseRoom {
  constructor(game: StarTowerGame, stage: StarTowerStageDef) {
    super(game, stage);
  }

  override onEnter(): void {
    this.addCase(new StarTowerHawkerCase());
    if (this.getModifiers().enableShopStrengthen) {
      this.addCase(new StarTowerStrengthenMachineCase());
    }
    this.addCase(new StarTowerSyncHPCase());
    this.createExit();
  }
}
