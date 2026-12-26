/** Ported verbatim from emu.nebula.game.gacha.GachaMode. */
export const GachaMode = {
  NEWBIE: { mode: 0, amount: 10 },
  SINGLE: { mode: 1, amount: 1 },
  TEN: { mode: 2, amount: 10 },

  getAmountByMode(mode: number): number | null {
    switch (mode) {
      case 0:
        return 10;
      case 1:
        return 1;
      case 2:
        return 10;
      default:
        return null;
    }
  },
} as const;
