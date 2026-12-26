import type { GameData, GameStore } from '@nebula/model';
import { KeyedLock, type AppConfig, shuffle } from '@nebula/shared';
import type { ActivityModule } from '../activity/activity-module';
import type { JointDrillModule } from '../jointdrill/joint-drill-module';
import { Player, type PlayerAccount, type PlayerDeps } from './player';
import { num } from '../doc';

export interface PlayerModuleDeps {
  readonly gameStore: GameStore;
  readonly gameData: GameData;
  readonly config: AppConfig;
  readonly getAccountByUid?: (uid: string) => Promise<PlayerAccount | null>;
  readonly getScoreBossControlId?: () => number;
  readonly getTraceHuntControlId?: () => number;
  readonly getActivityModule?: () => ActivityModule | undefined;
  readonly getJointDrillModule?: () => JointDrillModule | undefined;
}

/** Ported from emu.nebula.game.player.PlayerModule. */
export class PlayerModule {
  private readonly cachedPlayers = new Map<number, Player>();
  private readonly cachedPlayersByAccount = new Map<string, Player>();
  private readonly accountLock = new KeyedLock<string>();

  constructor(private readonly deps: PlayerModuleDeps) {}

  private playerDeps(): PlayerDeps {
    const out: PlayerDeps = {
      gameStore: this.deps.gameStore,
      gameData: this.deps.gameData,
      config: this.deps.config,
      removeFromCache: (player) => this.removeFromCache(player),
      getPlayerByUid: (uid) => this.getPlayer(uid),
      getCachedPlayerByUid: (uid) => this.getCachedPlayerByUid(uid),
      ...(this.deps.getScoreBossControlId ? { getScoreBossControlId: this.deps.getScoreBossControlId } : {}),
      ...(this.deps.getTraceHuntControlId ? { getTraceHuntControlId: this.deps.getTraceHuntControlId } : {}),
      ...(this.deps.getActivityModule ? { getActivityModule: this.deps.getActivityModule } : {}),
      ...(this.deps.getJointDrillModule ? { getJointDrillModule: this.deps.getJointDrillModule } : {}),
    };
    if (this.deps.getAccountByUid) {
      return { ...out, getAccountByUid: this.deps.getAccountByUid };
    }
    return out;
  }

  getCachedPlayers(): ReadonlyMap<number, Player> {
    return this.cachedPlayers;
  }

  private addToCache(player: Player): void {
    this.cachedPlayers.set(player.uid, player);
    this.cachedPlayersByAccount.set(player.accountUid, player);
  }

  removeFromCache(player: Player): void {
    this.cachedPlayers.delete(player.uid);
    this.cachedPlayersByAccount.delete(player.accountUid);
  }

  getCachedPlayerByUid(uid: number): Player | undefined {
    return this.cachedPlayers.get(uid);
  }

  async getPlayer(uid: number): Promise<Player | null> {
    const cached = this.cachedPlayers.get(uid);
    if (cached) return cached;
    const doc = await this.deps.gameStore.findOne('players', { _id: uid });
    return doc ? Player.fromDocument(this.playerDeps(), doc) : null;
  }

  async loadPlayer(account: PlayerAccount): Promise<Player | null> {
    return this.accountLock.withLock(account.uid, async () => {
      const cached = this.cachedPlayersByAccount.get(account.uid);
      if (cached) return cached;

      const doc = await this.deps.gameStore.findOne('players', { accountUid: account.uid });
      if (!doc) return null;

      const player = Player.fromDocument(this.playerDeps(), doc);
      await player.onLoad();
      this.addToCache(player);
      return player;
    });
  }

  async createPlayer(account: PlayerAccount, rawName: string, gender: boolean): Promise<Player | null> {
    return this.accountLock.withLock(account.uid, async () => {
      const existing = await this.deps.gameStore.findOne('players', { accountUid: account.uid });
      if (existing) return null;

      const name = rawName.length > 20 ? rawName.slice(0, 19) : rawName;
      const uid =
        account.reservedPlayerUid > 0
          ? account.reservedPlayerUid
          : await this.deps.gameStore.getNextObjectId('Player');

      const player = Player.createNew(this.playerDeps(), uid, account, name, gender);
      await player.flushWrites();
      // Saved last: if a write above fails, no player document exists and creation can be retried.
      player.save();
      await player.flushWrites();
      this.addToCache(player);
      return player;
    });
  }

  async deletePlayer(uid: number): Promise<boolean> {
    if (this.cachedPlayers.has(uid)) return false;
    const existing = await this.deps.gameStore.findOne('players', { _id: uid });
    if (!existing) return false;
    await this.deps.gameStore.deletePlayer(uid);
    return true;
  }

  async searchPlayersByName(
    name: string | null | undefined,
    excludeUid: number,
    limit: number
  ): Promise<Player[]> {
    if (!name) return [];
    const trimmed = name.trim();
    if (trimmed.length === 0 || limit <= 0) return [];
    const docs = await this.deps.gameStore.searchPlayersByName(trimmed, excludeUid, limit);
    return docs.map((doc) => {
      const uid = num(doc._id);
      return this.cachedPlayers.get(uid) ?? Player.fromDocument(this.playerDeps(), doc);
    });
  }

  getRandomPlayerList(exclude: Player): Player[] {
    const list: Player[] = [];
    for (const p of this.cachedPlayers.values()) {
      if (p !== exclude) list.push(p);
      if (list.length >= 10) break;
    }
    shuffle(list);
    return list;
  }
}
