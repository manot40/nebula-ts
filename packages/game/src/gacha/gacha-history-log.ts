import { create } from '@bufbuild/protobuf';
import type { GameDoc } from '@nebula/model';
import { GachaHistorySchema, type GachaHistory } from '@nebula/proto/gen/GachaHistoriesOuterClass_pb';
import { getCurrentServerTime } from '@nebula/shared';

/** Ported from emu.nebula.game.gacha.GachaHistoryLog. */
export class GachaHistoryLog {
  playerUid: number;
  type: number;
  gid: number;
  time: number;
  ids: number[];

  constructor(
    playerUid: number,
    type: number,
    gid: number,
    ids: readonly number[],
    time = getCurrentServerTime()
  ) {
    this.playerUid = playerUid;
    this.type = type;
    this.gid = gid;
    this.time = time;
    this.ids = [...ids];
  }

  toDocument(): GameDoc {
    return {
      playerUid: this.playerUid,
      type: this.type,
      gid: this.gid,
      time: this.time,
      ids: [...this.ids],
    };
  }

  static fromDocument(doc: GameDoc): GachaHistoryLog {
    const playerUid = typeof doc.playerUid === 'number' ? doc.playerUid : 0;
    const type = typeof doc.type === 'number' ? doc.type : 0;
    const gid = typeof doc.gid === 'number' ? doc.gid : 0;
    const time =
      typeof doc.time === 'number' ? doc.time : typeof doc.time === 'bigint' ? Number(doc.time) : 0;
    const ids = Array.isArray(doc.ids) ? doc.ids.filter((v): v is number => typeof v === 'number') : [];
    return new GachaHistoryLog(playerUid, type, gid, ids, time);
  }

  toProto(): GachaHistory {
    return create(GachaHistorySchema, {
      Gid: this.gid,
      Time: BigInt(this.time),
      Ids: [...this.ids],
    });
  }
}
