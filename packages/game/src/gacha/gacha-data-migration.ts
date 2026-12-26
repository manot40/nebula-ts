import type { GameData, GameDoc } from '@nebula/model';
import { docEntries, num, numArray } from '../doc';
import { GachaHistoryLog } from './gacha-history-log';

export interface LegacyHistoryEntry {
  id: string;
  log: GachaHistoryLog;
}

/**
 * Pure migration helper ported from emu.nebula.game.gacha.GachaDataMigration.
 * Derives storage-level pityStates from legacy banner-embedded pity counters
 * without importing mongodb inside @nebula/game.
 */
export function deriveLegacyPityStates(banners: unknown, gameData: GameData): GameDoc | null {
  const pityStates: Record<string, { missTimesA: number; missTimesUpA: number; missTimesB: number }> = {};
  for (const [, entry] of docEntries(banners)) {
    const bannerId = num(entry.id);
    if (bannerId <= 0) continue;

    const data = gameData.gachaDataTable.get(bannerId);
    if (!data) continue;

    const storageKey = String(data.StorageId);
    const existing = pityStates[storageKey];
    pityStates[storageKey] = {
      missTimesA: Math.max(existing?.missTimesA ?? 0, num(entry.missTimesA)),
      missTimesUpA: Math.max(existing?.missTimesUpA ?? 0, num(entry.missTimesUpA)),
      missTimesB: Math.max(existing?.missTimesB ?? 0, num(entry.missTimesB)),
    };
  }

  return Object.keys(pityStates).length > 0 ? pityStates : null;
}

/**
 * Splits legacy embedded gacha histories into gacha_history rows with deterministic
 * ids so re-running migration stays idempotent (matching GachaDataMigration.java).
 */
export function extractLegacyHistories(uid: number, histories: unknown): LegacyHistoryEntry[] {
  const out: LegacyHistoryEntry[] = [];
  if (!histories || typeof histories !== 'object' || Array.isArray(histories)) return out;
  for (const [, rows] of Object.entries(histories as GameDoc)) {
    if (!Array.isArray(rows)) continue;
    for (const raw of rows) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const row = raw as GameDoc;
      if (!Array.isArray(row.ids)) continue;
      const log = new GachaHistoryLog(uid, num(row.type), num(row.gid), numArray(row.ids), num(row.time));
      const id = `legacy_${uid}_${log.type}_${log.gid}_${log.time}_${log.ids.join(',')}`;
      out.push({ id, log });
    }
  }
  return out;
}
