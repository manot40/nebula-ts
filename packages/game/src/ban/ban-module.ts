import type { GameStore } from '@nebula/model';
import type { Logger } from '@nebula/shared';
import { BanInfo } from './ban-info';

export interface BanTargetPlayer {
  readonly uid: number;
  readonly loaded: boolean;
  readonly session: { readonly ipAddress: string } | null;
  setSession(session: null): void;
}

export interface BanModuleDeps {
  readonly gameStore: GameStore;
  readonly getPlayer: (uid: number) => BanTargetPlayer | null | Promise<BanTargetPlayer | null>;
  readonly getOnlinePlayers: () => Iterable<BanTargetPlayer>;
  readonly log?: Logger;
}

/** Ported from emu.nebula.game.ban.BanModule. */
export class BanModule {
  private readonly cachedIpBans = new Map<string, BanInfo>();
  private readonly cachedPlayerBans = new Map<number, BanInfo>();

  constructor(private readonly deps: BanModuleDeps) {}

  async banPlayer(
    uid: number,
    endTime: number,
    reason: string | null,
    isBanIp: boolean,
    bannedBy: string
  ): Promise<void> {
    const player = await this.deps.getPlayer(uid);
    let playerBindIp: string | null = null;

    if (isBanIp && player?.session?.ipAddress) {
      playerBindIp = player.session.ipAddress;
      await this.banIp(playerBindIp, endTime, reason, bannedBy);
    }

    const banInfo = new BanInfo(uid, endTime, reason, bannedBy, playerBindIp);
    this.cachedPlayerBans.set(uid, banInfo);
    await this.deps.gameStore.replaceOne('bans', banInfo.id, banInfo.toDocument());

    if (player !== null && player.loaded) {
      player.setSession(null);
    }
  }

  async banIp(ipAddress: string, endTime: number, reason: string | null, bannedBy: string): Promise<void> {
    const banInfo = new BanInfo(0, endTime, reason, bannedBy, ipAddress);
    this.cachedIpBans.set(ipAddress, banInfo);
    await this.deps.gameStore.replaceOne('bans', banInfo.id, banInfo.toDocument());

    for (const player of this.deps.getOnlinePlayers()) {
      if (player.session?.ipAddress === ipAddress) {
        player.setSession(null);
      }
    }
  }

  async unbanPlayer(uid: number): Promise<void> {
    const banInfo = this.cachedPlayerBans.get(uid) ?? (await this.getPlayerBanInfo(uid));
    this.cachedPlayerBans.delete(uid);
    if (banInfo !== null) {
      await this.deleteBan(banInfo);
    }
  }

  async unbanIp(ipAddress: string): Promise<void> {
    const banInfo = this.cachedIpBans.get(ipAddress) ?? (await this.getIpBanInfo(ipAddress));
    this.cachedIpBans.delete(ipAddress);
    if (banInfo !== null) {
      await this.deleteBan(banInfo);
    }
  }

  async isPlayerBanned(uid: number): Promise<boolean> {
    let banInfo: BanInfo | null = this.cachedPlayerBans.get(uid) ?? null;
    if (banInfo === null) {
      banInfo = await this.loadPlayerBan(uid);
      if (banInfo === null) {
        return false;
      }
      this.cachedPlayerBans.set(uid, banInfo);
    }
    if (banInfo.isExpired()) {
      await this.unbanPlayer(uid);
      return false;
    }
    return true;
  }

  async isIpBanned(ipAddress: string): Promise<boolean> {
    if (!ipAddress) {
      return false;
    }
    let banInfo: BanInfo | null = this.cachedIpBans.get(ipAddress) ?? null;
    if (banInfo === null) {
      banInfo = await this.loadIpBan(ipAddress);
      if (banInfo === null) {
        return false;
      }
      this.cachedIpBans.set(ipAddress, banInfo);
    }
    if (banInfo.isExpired()) {
      await this.unbanIp(ipAddress);
      return false;
    }
    return true;
  }

  async getPlayerBanInfo(uid: number): Promise<BanInfo | null> {
    let banInfo: BanInfo | null = this.cachedPlayerBans.get(uid) ?? null;
    if (banInfo === null) {
      banInfo = await this.loadPlayerBan(uid);
      if (banInfo !== null) {
        this.cachedPlayerBans.set(uid, banInfo);
      }
    }
    return banInfo;
  }

  async getIpBanInfo(ipAddress: string): Promise<BanInfo | null> {
    if (!ipAddress) {
      return null;
    }
    let banInfo: BanInfo | null = this.cachedIpBans.get(ipAddress) ?? null;
    if (banInfo === null) {
      banInfo = await this.loadIpBan(ipAddress);
      if (banInfo !== null) {
        this.cachedIpBans.set(ipAddress, banInfo);
      }
    }
    return banInfo;
  }

  private async deleteBan(banInfo: BanInfo): Promise<void> {
    try {
      await this.deps.gameStore.deleteOne('bans', banInfo.id);
    } catch (error) {
      this.deps.log?.error('Failed to delete ban info from database', error);
    }
  }

  private async loadPlayerBan(uid: number): Promise<BanInfo | null> {
    if (uid === 0) {
      return null;
    }
    try {
      const doc = await this.deps.gameStore.findOne('bans', { playerUid: uid });
      return doc ? BanInfo.fromDocument(doc) : null;
    } catch (error) {
      this.deps.log?.error('Failed to load player ban from database', error);
      return null;
    }
  }

  private async loadIpBan(ipAddress: string): Promise<BanInfo | null> {
    if (!ipAddress) {
      return null;
    }
    try {
      const doc = await this.deps.gameStore.findOne('bans', { ipAddress });
      return doc ? BanInfo.fromDocument(doc) : null;
    } catch (error) {
      this.deps.log?.error('Failed to load IP ban from database', error);
      return null;
    }
  }
}
