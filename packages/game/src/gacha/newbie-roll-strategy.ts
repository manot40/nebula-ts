import { GachaPkgDef, type GachaDef, type GachaDefContext, type GachaPackage } from '@nebula/model';
import type { WeightedList } from '@nebula/shared';

const TEN_PULL_COUNT = 10;
const MAX_FIVE_COUNT = 1;
const MIN_FOUR_COUNT = 1;
const MAX_FOUR_COUNT_WITH_FIVE = 2;
const MAX_FOUR_COUNT_WITHOUT_FIVE = 3;
const DEFAULT_HAS_FIVE_RATE = 0.75;
const DEFAULT_MULTI_FOUR_WHEN_FIVE_RATE = 10 / 15;
const DEFAULT_THREE_FOUR_WHEN_MULTI_RATE = 0.35;

export interface NewbieRollProfile {
  readonly hasFiveRate: number;
  readonly multiFourWhenFiveRate: number;
  readonly threeFourWhenMultiRate: number;
}

const DEFAULT_PROFILE: NewbieRollProfile = {
  hasFiveRate: DEFAULT_HAS_FIVE_RATE,
  multiFourWhenFiveRate: DEFAULT_MULTI_FOUR_WHEN_FIVE_RATE,
  threeFourWhenMultiRate: DEFAULT_THREE_FOUR_WHEN_MULTI_RATE,
};

function appendCardsFromTier(
  cards: number[],
  tier: WeightedList<GachaPackage>,
  count: number,
  gameData: GachaDefContext
): boolean {
  for (let i = 0; i < count; i++) {
    const gachaPkg = tier.next();
    if (!gachaPkg) return false;
    const pkg = GachaPkgDef.getPackageById(gachaPkg.id, gameData);
    if (!pkg || pkg.size() === 0) return false;
    const cardId = pkg.next();
    if (cardId === undefined || cardId <= 0) return false;
    cards.push(cardId);
  }
  return true;
}

/** Ported from emu.nebula.game.gacha.NewbieRollStrategy. */
export const NewbieRollStrategy = {
  defaultProfile(): NewbieRollProfile {
    return DEFAULT_PROFILE;
  },

  rollTenPull(
    bannerData: GachaDef,
    profile: NewbieRollProfile,
    gameData: GachaDefContext,
    rng: () => number = Math.random
  ): number[] | null {
    const { packageA, packageB, packageC } = bannerData;
    if (packageA.size() === 0 || packageB.size() === 0 || packageC.size() === 0) {
      return null;
    }

    const hasFiveStar = rng() < profile.hasFiveRate;
    const fiveCount = hasFiveStar ? MAX_FIVE_COUNT : 0;

    let fourCount = MIN_FOUR_COUNT;
    if (hasFiveStar) {
      fourCount = rng() < profile.multiFourWhenFiveRate ? MAX_FOUR_COUNT_WITH_FIVE : MIN_FOUR_COUNT;
    } else if (rng() < profile.multiFourWhenFiveRate) {
      fourCount = rng() < profile.threeFourWhenMultiRate ? MAX_FOUR_COUNT_WITHOUT_FIVE : 2;
    }
    const threeCount = TEN_PULL_COUNT - fiveCount - fourCount;

    const cards: number[] = [];
    if (
      !appendCardsFromTier(cards, packageA, fiveCount, gameData) ||
      !appendCardsFromTier(cards, packageB, fourCount, gameData) ||
      !appendCardsFromTier(cards, packageC, threeCount, gameData) ||
      cards.length !== TEN_PULL_COUNT
    ) {
      return null;
    }

    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = cards[i]!;
      cards[i] = cards[j]!;
      cards[j] = tmp;
    }
    return cards;
  },
};
