import {
  GachaATypeProbDef,
  GachaPackageType,
  GachaPkgDef,
  type GachaDef,
  type GachaDefContext,
  type GachaPackage,
} from '@nebula/model';
import { randomRange, type WeightedList } from '@nebula/shared';
import type { GachaPityDraft } from './gacha-pity-state';

const PROBABILITY_BASE = 10000;
const DEFAULT_A_TYPE_PROB = 200;
const DEFAULT_B_GUARANTEE_TIMES = 10;

export type RandomIntFn = (min: number, max: number) => number;

export interface RollOutcome {
  readonly gachaPackage: GachaPackage | null;
  readonly missTimesA: number;
  readonly missTimesUpA: number;
  readonly missTimesB: number;
  readonly bGuaranteeDebt: boolean;
}

export interface PullOutcome {
  readonly itemId: number;
  readonly pityDraft: GachaPityDraft;
}

function safeNext(list: WeightedList<GachaPackage> | undefined): GachaPackage | null {
  if (!list || list.size() === 0) return null;
  return list.next() ?? null;
}

function choosePackage(
  data: GachaDef,
  random: number,
  chanceA: number,
  chanceB: number,
  forceAUp: boolean
): GachaPackage | null {
  if (forceAUp) {
    if (data.ATypeUpPkg > 0) {
      return { type: GachaPackageType.A_UP, id: data.ATypeUpPkg };
    }
    return safeNext(data.packageA);
  }
  if (random <= chanceA) return safeNext(data.packageA);
  if (random <= chanceB) return safeNext(data.packageB);
  return safeNext(data.packageC);
}

/** Ported from emu.nebula.game.gacha.GachaRollEngine. */
export const GachaRollEngine = {
  pull(
    data: GachaDef,
    pityDraft: GachaPityDraft,
    gameData: GachaDefContext,
    randomInt: RandomIntFn = randomRange
  ): PullOutcome | null {
    const rollBase = Math.max(PROBABILITY_BASE, GachaATypeProbDef.getMaxProb(gameData));
    let aupGuaranteeTimes = 0;
    let chanceA = 0;
    let chanceB = 0;
    let bGuaranteeTimes = 0;

    const storageData = data.getStorageData(gameData);
    if (storageData) {
      aupGuaranteeTimes = storageData.AUpGuaranteeTimes;
      chanceA = GachaATypeProbDef.getProb(
        storageData.ATypeGroup,
        pityDraft.missTimesA,
        DEFAULT_A_TYPE_PROB,
        gameData
      );
      chanceB = storageData.BTypeProb;
      bGuaranteeTimes =
        storageData.BGuaranteeTimes > 0 ? storageData.BGuaranteeTimes : DEFAULT_B_GUARANTEE_TIMES;

      if (aupGuaranteeTimes > 0 && pityDraft.missTimesA >= aupGuaranteeTimes - 1) {
        chanceA = rollBase;
      }
    }

    if (chanceA >= rollBase) {
      chanceA = rollBase;
      chanceB = 0;
    }

    const forceAUp = aupGuaranteeTimes > 0 && pityDraft.missTimesUpA >= aupGuaranteeTimes - 1;
    let bGuaranteeTriggered = false;
    if (bGuaranteeTimes > 0 && pityDraft.missTimesB >= bGuaranteeTimes - 1) {
      chanceB = rollBase;
      bGuaranteeTriggered = true;
    }

    let newMissTimesA = pityDraft.missTimesA + 1;
    let newMissTimesB = pityDraft.missTimesB + 1;
    let newMissTimesUpA = pityDraft.missTimesUpA;
    let newBGuaranteeDebt = pityDraft.bGuaranteeDebt;

    const random = randomInt(1, rollBase);
    let gachaPackage = choosePackage(data, random, chanceA, chanceB, forceAUp);

    if (forceAUp || random <= chanceA) {
      newMissTimesA = 0;
      if (bGuaranteeTriggered) {
        newBGuaranteeDebt = true;
      }
    } else if (random <= chanceB) {
      newMissTimesB = 0;
      newBGuaranteeDebt = false;
    }

    if (newBGuaranteeDebt && gachaPackage && gachaPackage.type === GachaPackageType.C) {
      const compensated = safeNext(data.packageB);
      if (compensated) {
        gachaPackage = compensated;
        newMissTimesB = 0;
        newBGuaranteeDebt = false;
      }
    }

    if (gachaPackage && gachaPackage.type === GachaPackageType.A_UP) {
      newMissTimesUpA = 0;
    } else {
      newMissTimesUpA++;
    }

    if (!gachaPackage) return null;
    const pkg = GachaPkgDef.getPackageById(gachaPackage.id, gameData);
    if (!pkg) return null;
    const itemId = pkg.next();
    if (itemId === undefined) return null;

    return {
      itemId,
      pityDraft: {
        missTimesA: newMissTimesA,
        missTimesUpA: newMissTimesUpA,
        missTimesB: newMissTimesB,
        bGuaranteeDebt: newBGuaranteeDebt,
      },
    };
  },
};
