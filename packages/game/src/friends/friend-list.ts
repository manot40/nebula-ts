import { create, type DescMessage, type MessageShape } from '@bufbuild/protobuf';
import type { GameDoc } from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import { FriendListGetRespSchema, type FriendListGetResp } from '@nebula/proto/gen/FriendListGet_pb';
import {
  FriendDetailSchema,
  FriendEnergyStateSchema,
  FriendStateSchema,
  type Friend,
} from '@nebula/proto/gen/Public_pb';
import { MAX_FRIENDSHIPS } from '@nebula/shared';
import type { PlayerChangeInfo } from '../player/player-change-info';
import { FriendRecvEnergyResult } from './friend-recv-energy-result';
import { Friendship } from './friendship';

export interface FriendStoreLike {
  findOne(collection: string, filter: GameDoc): Promise<GameDoc | null>;
  findMany(collection: string, filter: GameDoc, limit?: number): Promise<GameDoc[]>;
  replaceOne(collection: string, id: number | string | bigint, doc: GameDoc): Promise<void>;
  updateFields(collection: string, id: number | string | bigint, fields: GameDoc): Promise<void>;
  deleteOne(collection: string, id: number | string | bigint): Promise<boolean>;
}

export interface FriendTargetLike {
  readonly uid: number;
  readonly lastEpochDay: number;
  readonly isLoaded?: boolean;
  readonly loaded?: boolean;
  readonly friendList: FriendList;
  addNextPackage?<Desc extends DescMessage>(msgId: number, schema: Desc, message: MessageShape<Desc>): void;
  getFriendProto?(): Friend;
}

export interface FriendListHost {
  readonly uid: number;
  getLastEpochDay(): number;
  isLoaded(): boolean;
  queueWrite(fn: () => Promise<void>): void;
  readonly gameStore: FriendStoreLike;
  getCachedPlayerByUid(uid: number): FriendTargetLike | undefined;
  getPlayer(uid: number): Promise<FriendTargetLike | null>;
  addEnergy(amount: number, change: PlayerChangeInfo): void;
  addNextPackage<Desc extends DescMessage>(msgId: number, schema: Desc, message: MessageShape<Desc>): void;
}

function isTargetLoaded(target: FriendTargetLike): boolean {
  return target.isLoaded ?? target.loaded ?? false;
}

/** Ported from emu.nebula.game.friends.FriendList. */
export class FriendList {
  readonly friends = new Map<number, Friendship>();
  readonly pendingFriends = new Map<number, Friendship>();
  private cacheCooldown = 0;
  cachedProto: FriendListGetResp | null = null;

  constructor(private readonly host: FriendListHost) {}

  private saveFriendship(f: Friendship): void {
    const doc = f.toDocument();
    this.host.queueWrite(() => this.host.gameStore.replaceOne('friendships', f.key, doc));
  }

  private deleteFriendshipDoc(key: bigint): void {
    this.host.queueWrite(async () => {
      await this.host.gameStore.deleteOne('friendships', key);
    });
  }

  private async getFriendById(id: number): Promise<Friendship | undefined> {
    if (this.host.isLoaded()) return this.friends.get(id);
    const key = Friendship.generateUniqueKey(this.host.uid, id);
    const doc = await this.host.gameStore.findOne('friendships', { _id: key });
    return doc ? Friendship.fromDocument(doc, () => this.host.getLastEpochDay()) : undefined;
  }

  private async getPendingById(id: number): Promise<Friendship | undefined> {
    if (this.host.isLoaded()) return this.pendingFriends.get(id);
    const key = Friendship.generateUniqueKey(this.host.uid, id);
    const doc = await this.host.gameStore.findOne('friendships', { _id: key });
    if (!doc || doc.isFriend === true) return undefined;
    return Friendship.fromDocument(doc, () => this.host.getLastEpochDay());
  }

  hasPendingRequests(): boolean {
    for (const f of this.pendingFriends.values()) {
      if (f.askerUid !== this.host.uid) return true;
    }
    return false;
  }

  hasEnergy(): boolean {
    for (const f of this.friends.values()) {
      if (f.energy > 0) return true;
    }
    return false;
  }

  private addFriendship(f: Friendship): void {
    this.friends.set(f.friendUid, f);
    this.cacheCooldown = 0;
  }

  private addPendingFriendship(f: Friendship): void {
    this.pendingFriends.set(f.friendUid, f);
    this.cacheCooldown = 0;
  }

  private removeFriendship(uid: number): void {
    this.friends.delete(uid);
    this.cacheCooldown = 0;
  }

  private removePendingFriendship(uid: number): void {
    this.pendingFriends.delete(uid);
    this.cacheCooldown = 0;
  }

  async sendFriendRequest(targetUid: number): Promise<boolean> {
    if (targetUid === this.host.uid) return false;
    const target = await this.host.getPlayer(targetUid);
    if (!target || target.uid === this.host.uid) return false;
    if (this.pendingFriends.has(targetUid) || this.friends.has(targetUid)) return false;

    const myF = new Friendship(this.host.uid, targetUid, this.host.uid, () => this.host.getLastEpochDay());
    const theirF = new Friendship(targetUid, this.host.uid, this.host.uid, () => target.lastEpochDay);

    this.addPendingFriendship(myF);
    const targetLoaded = isTargetLoaded(target);
    if (targetLoaded) {
      target.friendList.addPendingFriendship(theirF);
      target.addNextPackage?.(
        NetMsgId.friend_state_notify,
        FriendStateSchema,
        create(FriendStateSchema, { Id: BigInt(this.host.uid), Action: 1 })
      );
    }

    this.saveFriendship(myF);
    this.saveFriendship(theirF);
    return true;
  }

  async handleFriendRequest(targetUid: number, accept: boolean): Promise<FriendTargetLike | null> {
    if (this.friends.size >= MAX_FRIENDSHIPS) return null;
    const myF = await this.getPendingById(targetUid);
    if (!myF || myF.askerUid === this.host.uid) return null;

    const target = await this.host.getPlayer(targetUid);
    if (!target) return null;

    const theirF = await target.friendList.getPendingById(this.host.uid);
    if (!theirF) {
      this.removePendingFriendship(targetUid);
      this.deleteFriendshipDoc(myF.key);
      return null;
    }

    const targetLoaded = isTargetLoaded(target);
    if (accept) {
      myF.isFriend = true;
      theirF.isFriend = true;
      this.removePendingFriendship(targetUid);
      this.addFriendship(myF);
      if (targetLoaded) {
        target.friendList.removePendingFriendship(this.host.uid);
        target.friendList.addFriendship(theirF);
      }
      this.saveFriendship(myF);
      this.saveFriendship(theirF);
    } else {
      this.removePendingFriendship(targetUid);
      if (targetLoaded) {
        target.friendList.removePendingFriendship(this.host.uid);
      }
      this.deleteFriendshipDoc(myF.key);
      this.deleteFriendshipDoc(theirF.key);
    }
    return target;
  }

  async acceptAll(): Promise<FriendTargetLike[]> {
    const results: FriendTargetLike[] = [];
    for (const invite of [...this.pendingFriends.values()]) {
      const target = await this.handleFriendRequest(invite.friendUid, true);
      if (target) results.push(target);
    }
    return results;
  }

  async deleteFriend(targetUid: number): Promise<boolean> {
    const myF = await this.getFriendById(targetUid);
    if (!myF) return false;

    this.removeFriendship(targetUid);
    this.deleteFriendshipDoc(myF.key);

    const target = await this.host.getPlayer(targetUid);
    if (target) {
      const theirKey = Friendship.generateUniqueKey(targetUid, this.host.uid);
      const targetLoaded = isTargetLoaded(target);
      if (targetLoaded) {
        target.friendList.removeFriendship(this.host.uid);
      }
      this.deleteFriendshipDoc(theirKey);
    }
    return true;
  }

  setStar(list: readonly bigint[], star: boolean): void {
    for (const rawId of list) {
      const id = Number(rawId);
      const f = this.friends.get(id);
      if (!f) continue;
      f.star = star;
      this.saveFriendship(f);
    }
    this.cacheCooldown = 0;
  }

  /** Friends named by uid, or all of them when no uids are given. */
  private selectFriends(uids: readonly bigint[]): Friendship[] {
    if (uids.length === 0) return [...this.friends.values()];
    return uids.map((u) => this.friends.get(Number(u))).filter((f) => f !== undefined);
  }

  sendEnergy(uids: readonly bigint[]): bigint[] {
    const results: bigint[] = [];
    for (const friend of this.selectFriends(uids)) {
      if (!friend.canSendEnergy()) continue;
      friend.updateLastSendEnergy();
      this.saveFriendship(friend);
      results.push(BigInt(friend.friendUid));

      const online = this.host.getCachedPlayerByUid(friend.friendUid);
      if (online) {
        const theirF = online.friendList.friends.get(this.host.uid);
        if (theirF) {
          theirF.sendEnergy();
          this.saveFriendship(theirF);
          online.addNextPackage?.(
            NetMsgId.friend_energy_state_notify,
            FriendEnergyStateSchema,
            create(FriendEnergyStateSchema, { State: true })
          );
        }
      } else {
        // Offline target: updateFields never upserts, so a missing friendship is left alone.
        const theirKey = Friendship.generateUniqueKey(friend.friendUid, this.host.uid);
        this.host.queueWrite(() => this.host.gameStore.updateFields('friendships', theirKey, { energy: 1 }));
      }
    }

    if (results.length > 0) this.cacheCooldown = 0;
    return results;
  }

  recvEnergy(uids: readonly bigint[]): FriendRecvEnergyResult {
    const result = new FriendRecvEnergyResult();
    for (const friend of this.selectFriends(uids)) {
      if (friend.energy <= 0) continue;
      result.uids.push(BigInt(friend.friendUid));
      result.addEnergy(friend.recvEnergy());
      this.saveFriendship(friend);
    }

    if (result.energy > 0) {
      this.host.addEnergy(result.energy, result.change);
      this.cacheCooldown = 0;
    }
    return result;
  }

  async loadFromDatabase(): Promise<void> {
    this.friends.clear();
    this.pendingFriends.clear();
    const docs = await this.host.gameStore.findMany('friendships', { playerUid: this.host.uid });
    for (const doc of docs) {
      const f = Friendship.fromDocument(doc, () => this.host.getLastEpochDay());
      if (f.isFriend) {
        this.friends.set(f.friendUid, f);
      } else {
        this.pendingFriends.set(f.friendUid, f);
      }
    }
  }

  /** Pairs each friendship with its player's proto, dropping players that no longer exist. */
  private async withProtos(list: Iterable<Friendship>): Promise<[Friendship, Friend][]> {
    const pairs = await Promise.all(
      Array.from(list, async (f): Promise<[Friendship, Friend] | null> => {
        const base = (await this.host.getPlayer(f.friendUid))?.getFriendProto?.();
        return base ? [f, base] : null;
      })
    );
    return pairs.filter((pair) => pair !== null);
  }

  async toProto(): Promise<FriendListGetResp> {
    if (!this.cachedProto || Date.now() > this.cacheCooldown) {
      const [friends, invites] = await Promise.all([
        this.withProtos(this.friends.values()),
        this.withProtos([...this.pendingFriends.values()].filter((f) => f.askerUid !== this.host.uid)),
      ]);
      this.cachedProto = create(FriendListGetRespSchema, {
        Friends: friends.map(([f, Base]) =>
          create(FriendDetailSchema, {
            Base,
            Star: f.star,
            SendEnergy: !f.canSendEnergy(),
            GetEnergy: f.energy,
          })
        ),
        Invites: invites.map(([, base]) => base),
      });
      this.cacheCooldown = Date.now() + 60_000;
    }
    return this.cachedProto;
  }
}
