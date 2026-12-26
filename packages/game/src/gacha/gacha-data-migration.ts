import type { GameData, GameDoc } from '@nebula/model';

/**
 * Pure migration helper ported from emu.nebula.game.gacha.GachaDataMigration.
 * Derives storage-level pityStates from legacy banner-embedded pity counters
 * without importing mongodb inside @nebula/game.
 */
export function deriveLegacyPityStates(banners: unknown, gameData: GameData): GameDoc | null {
  if (!banners || typeof banners !== 'object' || Array.isArray(banners)) {
    return null;
  }

  const pityStates: GameDoc = {};
  for (const raw of Object.values(banners as GameDoc)) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const entry = raw as GameDoc;
    const bannerId = typeof entry.id === 'number' ? entry.id : 0;
    if (bannerId <= 0) continue;

    const data = gameData.gachaDataTable.get(bannerId);
    if (!data) continue;

    const storageKey = String(data.StorageId);
    const existing = pityStates[storageKey] as GameDoc | undefined;
    const existingA = typeof existing?.missTimesA === 'number' ? existing.missTimesA : 0;
    const existingUpA = typeof existing?.missTimesUpA === 'number' ? existing.missTimesUpA : 0;
    const existingB = typeof existing?.missTimesB === 'number' ? existing.missTimesB : 0;

    pityStates[storageKey] = {
      missTimesA: Math.max(existingA, typeof entry.missTimesA === 'number' ? entry.missTimesA : 0),
      missTimesUpA: Math.max(existingUpA, typeof entry.missTimesUpA === 'number' ? entry.missTimesUpA : 0),
      missTimesB: Math.max(existingB, typeof entry.missTimesB === 'number' ? entry.missTimesB : 0),
    };
  }

  return Object.keys(pityStates).length > 0 ? pityStates : null;
}
