/** Tier 1 AchievementCondition codes ported verbatim from emu.nebula.game.achievement.AchievementCondition. */
export enum AchievementCondition {
  CharacterAdvanceTotal = 7,
  CharactersWithSpecificLevelAndQuantity = 16,
  CharactersWithSpecificNumberLevelAndAttributes = 17,
  CharactersWithSpecificQuantityAndRarity = 20,
  ChatTotal = 23,
  DiscAcquireSpecificQuantityAndRarity = 29,
  DiscPromoteTotal = 34,
  ItemsProductTotal = 50,
  WorldClassSpecific = 71,
}

/** Base class for per-player subsystem managers (mirrors emu.nebula.game.player.PlayerManager). */
export abstract class PlayerManager<TPlayer extends { readonly uid: number } = { readonly uid: number }> {
  protected playerRef: TPlayer | null;

  constructor(player: TPlayer | null = null) {
    this.playerRef = player;
  }

  get player(): TPlayer {
    if (this.playerRef === null) {
      throw new Error('PlayerManager has no attached player');
    }
    return this.playerRef;
  }

  setPlayer(player: TPlayer): void {
    if (this.playerRef === null) {
      this.playerRef = player;
    }
  }

  getPlayerUid(): number {
    return this.player.uid;
  }

  onLoad(): void {
    // Override when post-load wiring is required.
  }
}
