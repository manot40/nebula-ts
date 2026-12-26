import { create } from '@bufbuild/protobuf';
import type { GachaDef, GameData } from '@nebula/model';
import { GachaCardSchema, GachaSpinRespSchema, type GachaSpinResp } from '@nebula/proto/gen/GachaSpin_pb';
import { ItemTplSchema } from '@nebula/proto/gen/Public_pb';
import { getCurrentServerTime } from '@nebula/shared';
import type { PlayerChangeInfo } from '../player/player-change-info';
import type { GachaBannerInfo } from './gacha-banner-info';
import type { GachaPityDraft } from './gacha-pity-state';

/** Ported from emu.nebula.game.gacha.GachaResult. */
export class GachaResult {
  constructor(
    readonly info: GachaBannerInfo,
    readonly pityState: GachaPityDraft,
    readonly change: PlayerChangeInfo,
    readonly cards: readonly number[]
  ) {}

  toSpinResp(gachaData: GachaDef | undefined, gameData: GameData): GachaSpinResp {
    const aupGuaranteeTimes = gachaData ? gachaData.getDisplayAUpGuaranteeTimes(gameData) : 0;
    return create(GachaSpinRespSchema, {
      Time: BigInt(getCurrentServerTime()),
      AMissTimes: this.pityState.missTimesA,
      AupMissTimes: this.pityState.missTimesUpA,
      TotalTimes: this.info.total,
      GachaTotalTimes: this.info.total,
      AupGuaranteeTimes: aupGuaranteeTimes,
      Change: this.change.toProto(),
      Cards: this.cards.map((Tid) =>
        create(GachaCardSchema, { Card: create(ItemTplSchema, { Tid, Qty: 1 }) })
      ),
    });
  }
}
