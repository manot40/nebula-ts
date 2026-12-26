import type { GameDoc } from '@nebula/model';

export interface GachaPityDraft {
  readonly missTimesA: number;
  readonly missTimesUpA: number;
  readonly missTimesB: number;
  readonly bGuaranteeDebt: boolean;
}

/** Ported from emu.nebula.game.gacha.GachaPityState. */
export class GachaPityState {
  missTimesA = 0;
  missTimesUpA = 0;
  missTimesB = 0;
  bGuaranteeDebt = false;

  copyForSpin(): GachaPityDraft {
    return {
      missTimesA: this.missTimesA,
      missTimesUpA: this.missTimesUpA,
      missTimesB: this.missTimesB,
      bGuaranteeDebt: this.bGuaranteeDebt,
    };
  }

  overwriteFrom(draft: GachaPityDraft | null): void {
    if (!draft) return;
    this.missTimesA = draft.missTimesA;
    this.missTimesUpA = draft.missTimesUpA;
    this.missTimesB = draft.missTimesB;
    this.bGuaranteeDebt = draft.bGuaranteeDebt;
  }

  toDocument(): GameDoc {
    return {
      missTimesA: this.missTimesA,
      missTimesUpA: this.missTimesUpA,
      missTimesB: this.missTimesB,
      bGuaranteeDebt: this.bGuaranteeDebt,
    };
  }

  static fromDocument(doc: GameDoc): GachaPityState {
    const state = new GachaPityState();
    if (typeof doc.missTimesA === 'number') state.missTimesA = doc.missTimesA;
    if (typeof doc.missTimesUpA === 'number') state.missTimesUpA = doc.missTimesUpA;
    if (typeof doc.missTimesB === 'number') state.missTimesB = doc.missTimesB;
    state.bGuaranteeDebt = doc.bGuaranteeDebt === true;
    return state;
  }
}
