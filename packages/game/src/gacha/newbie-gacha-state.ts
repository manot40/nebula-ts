import type { GameDoc } from '@nebula/model';

/** Ported from emu.nebula.game.gacha.NewbieGachaState. */
export class NewbieGachaState {
  id: number;
  remainingSpinCount: number;
  saveCount: number;
  selectedResult = -1;
  received = false;
  pendingResult: number[] | null = null;
  savedResults: number[][] = [];

  constructor(id = 0, spinCount = 0, saveCount = 1) {
    this.id = id;
    this.remainingSpinCount = Math.max(0, spinCount);
    this.saveCount = Math.max(1, saveCount);
  }

  hasPendingResult(): boolean {
    return this.pendingResult !== null && this.pendingResult.length > 0;
  }

  canSpin(): boolean {
    return !this.received && this.remainingSpinCount > 0;
  }

  canSavePendingResult(): boolean {
    return !this.received && this.hasPendingResult();
  }

  applyConfig(saveCount: number): void {
    this.saveCount = Math.max(1, saveCount);
  }

  applySpinResult(cards: readonly number[]): boolean {
    if (!this.canSpin() || cards.length === 0) return false;
    this.pendingResult = [...cards];
    this.remainingSpinCount--;
    return true;
  }

  savePendingResult(index: number | null): boolean {
    if (!this.hasPendingResult() || this.received || !this.pendingResult) return false;

    if (index !== null && index >= 0 && index < this.savedResults.length) {
      this.savedResults[index] = this.pendingResult;
    } else if (index === null && this.savedResults.length < this.saveCount) {
      this.savedResults.push(this.pendingResult);
    } else {
      return false;
    }

    this.pendingResult = null;
    return true;
  }

  copySavedResult(index: number): number[] | null {
    if (index === 0) {
      return this.hasPendingResult() && this.pendingResult ? [...this.pendingResult] : null;
    }
    const savedIdx = index - 1;
    const entry =
      savedIdx >= 0 && savedIdx < this.savedResults.length ? this.savedResults[savedIdx] : undefined;
    return entry ? [...entry] : null;
  }

  canObtain(index: number): boolean {
    return !this.received && this.copySavedResult(index) !== null;
  }

  markReceived(index: number): boolean {
    if (this.received || this.copySavedResult(index) === null) return false;
    this.selectedResult = index;
    this.received = true;
    this.remainingSpinCount = 0;
    this.pendingResult = null;
    return true;
  }

  toDocument(): GameDoc {
    return {
      id: this.id,
      remainingSpinCount: this.remainingSpinCount,
      saveCount: this.saveCount,
      selectedResult: this.selectedResult,
      received: this.received,
      ...(this.pendingResult !== null ? { pendingResult: [...this.pendingResult] } : {}),
      savedResults: this.savedResults.map((arr) => [...arr]),
    };
  }

  static fromDocument(doc: GameDoc): NewbieGachaState {
    const id = typeof doc.id === 'number' ? doc.id : 0;
    const rem = typeof doc.remainingSpinCount === 'number' ? doc.remainingSpinCount : 0;
    const save = typeof doc.saveCount === 'number' ? doc.saveCount : 1;
    const state = new NewbieGachaState(id, rem, save);
    if (typeof doc.selectedResult === 'number') state.selectedResult = doc.selectedResult;
    state.received = doc.received === true;
    if (Array.isArray(doc.pendingResult)) {
      state.pendingResult = doc.pendingResult.filter((v): v is number => typeof v === 'number');
    }
    if (Array.isArray(doc.savedResults)) {
      state.savedResults = doc.savedResults
        .filter((arr): arr is unknown[] => Array.isArray(arr))
        .map((arr) => arr.filter((v): v is number => typeof v === 'number'));
    }
    return state;
  }
}
