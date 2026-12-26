import { create } from '@bufbuild/protobuf';
import type { GameData, GameDoc } from '@nebula/model';
import { GachaInfoSchema, type GachaInfo } from '@nebula/proto/gen/GachaInformation_pb';
import { Bitset } from '@nebula/shared';
import type { GachaPityState } from './gacha-pity-state';
import { num, toBitset } from '../doc';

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
    const info = new GachaBannerInfo(num(doc.id));
    info.total = num(doc.total, info.total);
    info.usedFirstTen = doc.usedFirstTen === true;
    info.usedGuarantee = doc.usedGuarantee === true;
    info.rewards = toBitset(doc.rewards);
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
