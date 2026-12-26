import type { GameCharacter } from '../character/game-character';
import type { PlayerChangeInfo } from '../player/player-change-info';

export interface DormRoleInteraction {
  readonly character: GameCharacter;
  readonly itemId: number;
}

/** Ported from emu.nebula.game.dorm.DormRoleInteractionResult. */
export class DormRoleInteractionResult {
  constructor(
    public readonly change: PlayerChangeInfo,
    public readonly interactions: readonly DormRoleInteraction[]
  ) {}
}
