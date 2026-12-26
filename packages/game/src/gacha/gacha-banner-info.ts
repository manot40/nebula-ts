import { create } from '@bufbuild/protobuf';
import type { GameData, GameDoc } from '@nebula/model';
import { GachaInfoSchema, type GachaInfo } from '@nebula/proto/gen/GachaInformation_pb';
import { Bitset } from '@nebula/shared';
import type { GachaPityState } from './gacha-pity-state';

export interface GachaBannerDraft {
  readonly total: number;
  readonly usedFirstTen: boolean;
  readonly usedGuarantee: boolean;
}

/** Ported from emu.nebula.game.gacha.GachaBannerInfo. */
export class GachaBannerInfo {
  id: number;
  total = 0;
  usedFirstTen = false;
  usedGuarantee = false;
  rewards = new Bitset();

  constructor(id = 0) {
    this.id = id;
  }

  copyForSpin(): GachaBannerDraft {
    return {
      total: this.total,
      usedFirstTen: this.usedFirstTen,
      usedGuarantee: this.usedGuarantee,
    };
  }

  overwriteFrom(draft: GachaBannerDraft | null): void {
    if (!draft) return;
    this.total = draft.total;
    this.usedFirstTen = draft.usedFirstTen;
    this.usedGuarantee = draft.usedGuarantee;
  }

  toDocument(): GameDoc {
    return {
      id: this.id,
      total: this.total,
      usedFirstTen: this.usedFirstTen,
      usedGuarantee: this.usedGuarantee,
      rewards: this.rewards,
    };
  }

  static fromDocument(doc: GameDoc): GachaBannerInfo {
    const info = new GachaBannerInfo(typeof doc.id === 'number' ? doc.id : 0);
    if (typeof doc.total === 'number') info.total = doc.total;
    info.usedFirstTen = doc.usedFirstTen === true;
    info.usedGuarantee = doc.usedGuarantee === true;
    if (Array.isArray(doc.rewards)) {
      info.rewards = new Bitset(
        doc.rewards.map((v) => (typeof v === 'bigint' ? v : typeof v === 'number' ? BigInt(v) : 0n))
      );
    }
    return info;
  }

  toProto(pityState: GachaPityState | undefined, gameData: GameData): GachaInfo {
    let aupGuaranteeTimes = 0;
    let showFirstTenBonusHintText = false;
    const gachaData = gameData.gachaDataTable.get(this.id);
    const storageData = gachaData?.getStorageData(gameData);
    if (gachaData && storageData) {
      aupGuaranteeTimes = gachaData.getDisplayAUpGuaranteeTimes(gameData);
      showFirstTenBonusHintText = storageData.giveItemsMap.size > 0 && !this.usedFirstTen;
    }

    return create(GachaInfoSchema, {
      Id: this.id,
      GachaTotalTimes: this.total,
      TotalTimes: this.total,
      AupMissTimes: pityState?.missTimesUpA ?? 0,
      AMissTimes: pityState?.missTimesA ?? 0,
      AupGuaranteeTimes: aupGuaranteeTimes,
      ReveFirstTenReward: !showFirstTenBonusHintText,
      RecvGuaranteeReward: this.usedGuarantee,
      RewardsRecords: this.rewards.toByteArray(),
    });
  }
}
