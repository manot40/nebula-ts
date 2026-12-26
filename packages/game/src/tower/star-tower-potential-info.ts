import { create } from '@bufbuild/protobuf';
import { PotentialInfoSchema, type PotentialInfo } from '@nebula/proto/gen/PublicStarTower_pb';

/** Ported from emu.nebula.game.tower.StarTowerPotentialInfo. */
export class StarTowerPotentialInfo {
  constructor(
    public readonly id: number,
    public readonly level: number
  ) {}

  toProto(): PotentialInfo {
    return create(PotentialInfoSchema, {
      Tid: this.id,
      Level: this.level,
    });
  }
}
