import type { GachaDef, GachaNewbieDef, GameData, GameDoc } from '@nebula/model';
import { GachaBannerInfo } from './gacha-banner-info';
import { deriveLegacyPityStates, extractLegacyHistories } from './gacha-data-migration';
import { GachaHistoryLog } from './gacha-history-log';
import { GachaPityState } from './gacha-pity-state';
import { NewbieGachaState } from './newbie-gacha-state';
import { docEntries, mapToDoc } from '../doc';

export interface GachaManagerHost {
  readonly uid: number;
  queueWrite(fn: () => Promise<void>): void;
  replaceOne(collection: string, id: number | string, doc: GameDoc): Promise<void>;
  updateFields(collection: string, id: number | string, fields: GameDoc): Promise<void>;
  unsetField(collection: string, id: number | string, field: string): Promise<void>;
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

    for (const [, value] of docEntries(doc.banners)) {
      const info = GachaBannerInfo.fromDocument(value);
      this.banners.set(info.id, info);
    }
    for (const [storageId, value] of docEntries(doc.pityStates)) {
      this.pityStates.set(storageId, GachaPityState.fromDocument(value));
    }
    if (doc.pityStates == null && doc.banners && gameData) {
      const derived = deriveLegacyPityStates(doc.banners, gameData);
      if (derived) {
        for (const [storageId, value] of docEntries(derived)) {
          this.pityStates.set(storageId, GachaPityState.fromDocument(value));
        }
        this.host.queueWrite(() => this.host.updateFields('gacha', this.host.uid, { pityStates: derived }));
      }
    }
    if (doc.histories != null) {
      const entries = extractLegacyHistories(this.host.uid, doc.histories);
      for (const entry of entries) {
        this.host.queueWrite(() =>
          this.host.replaceOne('gacha_history', entry.id, { _id: entry.id, ...entry.log.toDocument() })
        );
      }
      this.host.queueWrite(() => this.host.unsetField('gacha', this.host.uid, 'histories'));
    }
    for (const [, value] of docEntries(doc.newbieStates)) {
      const state = NewbieGachaState.fromDocument(value);
      this.newbieStates.set(state.id, state);
    }
  }

  toDocument(): GameDoc {
    return {
      _id: this.host.uid,
      banners: mapToDoc(this.banners, (v) => v.toDocument()),
      pityStates: mapToDoc(this.pityStates, (v) => v.toDocument()),
      newbieStates: mapToDoc(this.newbieStates, (v) => v.toDocument()),
    };
  }

  save(): void {
    this.host.queueWrite(() => this.host.replaceOne('gacha', this.host.uid, this.toDocument()));
  }
}
