import type { GameData, GameDoc } from '@nebula/model';
import { docEntries, num } from '../doc';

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
