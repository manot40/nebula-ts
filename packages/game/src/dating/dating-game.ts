import type { DatingLandmarkDef } from '@nebula/model';
import type { AffinityInfo } from '@nebula/proto/gen/Public_pb';
import type { ItemParamMap } from '@nebula/shared';
import type { PlayerChangeInfo } from '../player/player-change-info';

export interface DatingCharacterTarget {
  readonly charId: number;
  incrementDatingCount(): void;
  addDatingEvent?(eventId: number): boolean;
  save?(): void;
  sendGift?(items: ItemParamMap): PlayerChangeInfo | null;
  getAffinityProto?(): AffinityInfo;
}

/** Ported from emu.nebula.game.dating.DatingGame. */
export class DatingGame {
  readonly branchOptionsA: number[] = [1, 2];
  readonly branchOptionsB: number[] = [1, 2];

  constructor(
    public readonly character: DatingCharacterTarget,
    public readonly landmark: DatingLandmarkDef
  ) {}

  selectDatingBranchA(_optionId: number): boolean {
    return true;
  }

  selectDatingBranchB(_optionId: number): boolean {
    return true;
  }
}
