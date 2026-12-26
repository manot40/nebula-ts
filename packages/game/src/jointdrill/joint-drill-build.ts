import type { Bitset, ItemParamMap } from '@nebula/shared';

/** Structural snapshot of StarTowerBuild shared by JointDrill and ScoreBoss before Task 5 lands. */
export interface StarTowerBuildSnapshot {
  readonly uid: number | bigint;
  readonly score: number;
  readonly charIds: readonly number[];
  readonly discIds: readonly number[];
  readonly potentials: ItemParamMap;
  readonly subNoteSkills: ItemParamMap;
  readonly secondarySkills: Bitset | readonly number[];
}

/** Ported from emu.nebula.game.jointdrill.JointDrillBuild. */
export class JointDrillBuild {
  constructor(
    public readonly build: StarTowerBuildSnapshot,
    public readonly time: number,
    public readonly damage: number
  ) {}
}
