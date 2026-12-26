import { PlayerChangeInfo } from '../player/player-change-info';

/** Ported from emu.nebula.game.friends.FriendRecvEnergyResult. */
export class FriendRecvEnergyResult {
  readonly change = new PlayerChangeInfo();
  readonly uids: bigint[] = [];
  energy = 0;

  addEnergy(amount: number): void {
    this.energy += amount;
  }
}
