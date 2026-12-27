import type { DatingLandmarkDef } from '@nebula/model';
import type { AffinityInfo } from '@nebula/proto/gen/Public_pb';
import { shuffle, type ItemParamMap } from '@nebula/shared';
import type { PlayerChangeInfo } from '../player/player-change-info';

export interface DatingCharacterTarget {
  readonly charId: number;
  incrementDatingCount(): void;
  addDatingEvent?(eventId: number): boolean;
  save?(): void;
  sendGift?(items: ItemParamMap): PlayerChangeInfo | null;
  getAffinityProto?(): AffinityInfo;
}

function pickBranchOptions(pool: number[], requiredOption?: number): number[] {
  const candidates = pool.length > 0 ? [...pool] : [1, 2];
  if (candidates.length <= 2) return candidates;
  const picked: number[] = [];
  if (requiredOption !== undefined && candidates.includes(requiredOption)) {
    picked.push(requiredOption);
    candidates.splice(candidates.indexOf(requiredOption), 1);
  }
  shuffle(candidates);
  while (picked.length < 2 && candidates.length > 0) {
    picked.push(candidates.shift()!);
  }
  shuffle(picked);
  return picked;
}

/** Ported from emu.nebula.game.dating.DatingGame. */
export class DatingGame {
  readonly branchOptionsA: number[];
  readonly branchOptionsB: number[];
  private branchASelected = false;
  private branchBSelected = false;

  constructor(
    public readonly character: DatingCharacterTarget,
    public readonly landmark: DatingLandmarkDef
  ) {
    const poolA = landmark.branchA?.getValidOptionIds() ?? [1, 2];
    const poolB = landmark.branchB?.getValidOptionIds() ?? [1, 2];
    const limitedList = landmark.limitedEventsByChar.get(character.charId);
    const requiredTag = limitedList?.find((e) => poolB.includes(e.BranchTag))?.BranchTag;
    this.branchOptionsA = pickBranchOptions(poolA);
    this.branchOptionsB = pickBranchOptions(poolB, requiredTag);
  }

  selectDatingBranchA(optionId: number): boolean {
    if (this.branchASelected || !this.branchOptionsA.includes(optionId)) return false;
    this.branchASelected = true;
    return true;
  }

  selectDatingBranchB(optionId: number): boolean {
    if (!this.branchASelected || this.branchBSelected || !this.branchOptionsB.includes(optionId)) {
      return false;
    }
    this.branchBSelected = true;
    return true;
  }
}
