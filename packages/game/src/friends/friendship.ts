import type { GameDoc } from '@nebula/model';
import { num } from '../doc';

/** Ported from emu.nebula.game.friends.Friendship. */
export class Friendship {
  key: bigint;
  playerUid: number;
  friendUid: number;
  askerUid: number;
  isFriend = false;
  star = false;
  energy = 0;
  lastSend = 0;

  constructor(
    playerUid: number,
    friendUid: number,
    askerUid: number,
    private readonly getOwnerEpochDay: () => number = () => 0
  ) {
    this.playerUid = playerUid;
    this.friendUid = friendUid;
    this.askerUid = askerUid;
    this.key = Friendship.generateUniqueKey(playerUid, friendUid);
  }

  canSendEnergy(): boolean {
    return this.lastSend !== this.getOwnerEpochDay();
  }

  updateLastSendEnergy(): void {
    this.lastSend = this.getOwnerEpochDay();
  }

  sendEnergy(): void {
    this.energy = 1;
  }

  recvEnergy(): number {
    const amount = this.energy;
    this.energy = 0;
    return amount;
  }

  toDocument(): GameDoc {
    return {
      _id: this.key,
      playerUid: this.playerUid,
      friendUid: this.friendUid,
      askerUid: this.askerUid,
      isFriend: this.isFriend,
      star: this.star,
      energy: this.energy,
      lastSend: this.lastSend,
    };
  }

  static fromDocument(doc: GameDoc, getOwnerEpochDay: () => number = () => 0): Friendship {
    const playerUid = num(doc.playerUid);
    const friendUid = num(doc.friendUid);
    const askerUid = num(doc.askerUid);
    const f = new Friendship(playerUid, friendUid, askerUid, getOwnerEpochDay);
    f.isFriend = doc.isFriend === true;
    f.star = doc.star === true;
    f.energy = num(doc.energy, f.energy);
    f.lastSend = num(doc.lastSend, f.lastSend);
    return f;
  }

  static generateUniqueKey(ownerUid: number, targetUid: number): bigint {
    return (BigInt(ownerUid) << 32n) + BigInt(targetUid);
  }
}
