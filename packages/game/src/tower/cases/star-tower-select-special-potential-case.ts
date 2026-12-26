import { create } from '@bufbuild/protobuf';
import {
  SelectSpecialPotentialCaseDataSchema,
  type StarTowerRoomCase,
} from '@nebula/proto/gen/PublicStarTower_pb';
import type { StarTowerGame } from '../star-tower-game';
import type { StarTowerPotentialInfo } from '../star-tower-potential-info';
import { CaseType } from './case-type';
import { StarTowerPotentialCase } from './star-tower-potential-case';

/** Ported from emu.nebula.game.tower.cases.StarTowerSelectSpecialPotentialCase. */
export class StarTowerSelectSpecialPotentialCase extends StarTowerPotentialCase {
  constructor(game: StarTowerGame, charId: number, potentials: StarTowerPotentialInfo[]) {
    super(game, charId, potentials);
  }

  override getType(): CaseType {
    return CaseType.SelectSpecialPotential;
  }

  override isRare(): boolean {
    return true;
  }

  override encodeProto(proto: StarTowerRoomCase): void {
    const ids: number[] = [];
    const newIds: number[] = [];
    for (const p of this.potentials) {
      ids.push(p.id);
      if (this.game.isNewPotential(p.id)) newIds.push(p.id);
    }
    proto.SelectSpecialPotentialCase = create(SelectSpecialPotentialCaseDataSchema, {
      TeamLevel: this.teamLevel,
      Ids: ids,
      NewIds: newIds,
      ...(this.canReroll() ? { CanReRoll: true, ReRollPrice: this.rerollPrice } : {}),
    });
  }
}
