import { QuestCondition, type GameData } from '@nebula/model';
import { DatingGame, type DatingCharacterTarget } from './dating-game';

/** Ported from emu.nebula.game.dating.DatingManager. */
export class DatingManager {
  game: DatingGame | null = null;

  constructor(
    private readonly gameData: GameData,
    private readonly onTrigger: (condition: number, progress: number) => void = () => {}
  ) {}

  selectLandmark(character: DatingCharacterTarget, landmarkId: number): DatingGame | null {
    const data = this.gameData.datingLandmarkDataTable.get(landmarkId);
    if (!data) {
      return null;
    }
    this.game = new DatingGame(character, data);
    character.incrementDatingCount();
    this.onTrigger(QuestCondition.CharactersDatingTotal, 1);
    return this.game;
  }

  endDatingGame(): void {
    this.game = null;
  }
}
