import type { GachaDef, GachaNewbieDef, GameData, GameDoc } from '@nebula/model';
import { GachaBannerInfo } from './gacha-banner-info';
import { deriveLegacyPityStates } from './gacha-data-migration';
import { GachaHistoryLog } from './gacha-history-log';
import { GachaPityState } from './gacha-pity-state';
import { NewbieGachaState } from './newbie-gacha-state';

export interface GachaManagerHost {
  readonly uid: number;
  queueWrite(fn: () => Promise<void>): void;
  replaceOne(collection: string, id: number | string, doc: GameDoc): Promise<void>;
  updateFields(collection: string, id: number | string, fields: GameDoc): Promise<void>;
}

/** Ported from emu.nebula.game.gacha.GachaManager. */
export class GachaManager {
  readonly banners = new Map<number, GachaBannerInfo>();
  readonly pityStates = new Map<number, GachaPityState>();
  readonly newbieStates = new Map<number, NewbieGachaState>();
  private readonly lockedNewbieObtainIds = new Set<number>();
  private historySeq = 0;

  constructor(private readonly host: GachaManagerHost) {}

  tryLockNewbieObtain(newbieId: number): boolean {
    if (this.lockedNewbieObtainIds.has(newbieId)) return false;
    this.lockedNewbieObtainIds.add(newbieId);
    return true;
  }

  isNewbieObtainLocked(newbieId: number): boolean {
    return this.lockedNewbieObtainIds.has(newbieId);
  }

  unlockNewbieObtain(newbieId: number): void {
    this.lockedNewbieObtainIds.delete(newbieId);
  }

  getBannerInfo(gachaData: GachaDef): GachaBannerInfo {
    let info = this.banners.get(gachaData.Id);
    if (!info) {
      info = new GachaBannerInfo(gachaData.Id);
      this.banners.set(gachaData.Id, info);
    }
    return info;
  }

  getPityState(storageId: number): GachaPityState {
    let state = this.pityStates.get(storageId);
    if (!state) {
      state = new GachaPityState();
      this.pityStates.set(storageId, state);
    }
    return state;
  }

  findBannerInfo(bannerId: number): GachaBannerInfo | undefined {
    return this.banners.get(bannerId);
  }

  findPityState(storageId: number): GachaPityState | undefined {
    return this.pityStates.get(storageId);
  }

  saveSpinState(info: GachaBannerInfo, storageId: number, gachaId: number, results: readonly number[]): void {
    const pity = this.getPityState(storageId);
    this.host.queueWrite(() =>
      this.host.updateFields('gacha', this.host.uid, {
        [`banners.${info.id}`]: info.toDocument(),
        [`pityStates.${storageId}`]: pity.toDocument(),
      })
    );

    const log = new GachaHistoryLog(this.host.uid, storageId, gachaId, results);
    const historyId = `${this.host.uid}_${storageId}_${log.time}_${++this.historySeq}`;
    this.host.queueWrite(() =>
      this.host.replaceOne('gacha_history', historyId, { _id: historyId, ...log.toDocument() })
    );
  }

  getOrCreateNewbieState(newbieDef: GachaNewbieDef): NewbieGachaState {
    let state = this.newbieStates.get(newbieDef.Id);
    if (!state) {
      state = new NewbieGachaState(newbieDef.Id, newbieDef.SpinCount, newbieDef.SaveCount);
      this.newbieStates.set(newbieDef.Id, state);
    }
    state.applyConfig(newbieDef.SaveCount);
    return state;
  }

  findNewbieState(newbieId: number): NewbieGachaState | undefined {
    return this.newbieStates.get(newbieId);
  }

  saveNewbieState(state: NewbieGachaState): void {
    this.newbieStates.set(state.id, state);
    this.host.queueWrite(() =>
      this.host.updateFields('gacha', this.host.uid, {
        [`newbieStates.${state.id}`]: state.toDocument(),
      })
    );
  }

  saveBanner(info: GachaBannerInfo): void {
    this.host.queueWrite(() =>
      this.host.updateFields('gacha', this.host.uid, {
        [`banners.${info.id}`]: info.toDocument(),
      })
    );
  }

  loadFromDocument(doc: GameDoc | null, gameData?: GameData): void {
    this.banners.clear();
    this.pityStates.clear();
    this.newbieStates.clear();

    if (!doc) {
      this.save();
      return;
    }

    if (doc.banners && typeof doc.banners === 'object' && !Array.isArray(doc.banners)) {
      for (const value of Object.values(doc.banners as GameDoc)) {
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          const info = GachaBannerInfo.fromDocument(value as GameDoc);
          this.banners.set(info.id, info);
        }
      }
    }
    if (doc.pityStates && typeof doc.pityStates === 'object' && !Array.isArray(doc.pityStates)) {
      for (const [k, value] of Object.entries(doc.pityStates as GameDoc)) {
        const storageId = Number(k);
        if (Number.isInteger(storageId) && value && typeof value === 'object' && !Array.isArray(value)) {
          this.pityStates.set(storageId, GachaPityState.fromDocument(value as GameDoc));
        }
      }
    }
    if (this.pityStates.size === 0 && doc.banners && gameData) {
      const derived = deriveLegacyPityStates(doc.banners, gameData);
      if (derived) {
        for (const [k, value] of Object.entries(derived)) {
          const storageId = Number(k);
          if (Number.isInteger(storageId) && value && typeof value === 'object' && !Array.isArray(value)) {
            this.pityStates.set(storageId, GachaPityState.fromDocument(value as GameDoc));
          }
        }
        this.save();
      }
    }
    if (doc.newbieStates && typeof doc.newbieStates === 'object' && !Array.isArray(doc.newbieStates)) {
      for (const value of Object.values(doc.newbieStates as GameDoc)) {
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          const state = NewbieGachaState.fromDocument(value as GameDoc);
          this.newbieStates.set(state.id, state);
        }
      }
    }
  }

  toDocument(): GameDoc {
    const banners: GameDoc = {};
    for (const [k, v] of this.banners.entries()) banners[String(k)] = v.toDocument();
    const pityStates: GameDoc = {};
    for (const [k, v] of this.pityStates.entries()) pityStates[String(k)] = v.toDocument();
    const newbieStates: GameDoc = {};
    for (const [k, v] of this.newbieStates.entries()) newbieStates[String(k)] = v.toDocument();
    return {
      _id: this.host.uid,
      banners,
      pityStates,
      newbieStates,
    };
  }

  save(): void {
    this.host.queueWrite(() => this.host.replaceOne('gacha', this.host.uid, this.toDocument()));
  }
}
