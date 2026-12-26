import { create } from '@bufbuild/protobuf';
import type { GameDoc } from '@nebula/model';
import { GachaHistorySchema, type GachaHistory } from '@nebula/proto/gen/GachaHistoriesOuterClass_pb';
import { getCurrentServerTime } from '@nebula/shared';
import { num, numArray } from '../doc';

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
    const playerUid = num(doc.playerUid);
    const type = num(doc.type);
    const gid = num(doc.gid);
    const time = num(doc.time);
    const ids = numArray(doc.ids);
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
