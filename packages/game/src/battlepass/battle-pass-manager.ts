import { create, type DescMessage, type MessageShape } from '@bufbuild/protobuf';
import type { GameData, GameDoc } from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import { BattlePassInfoSchema } from '@nebula/proto/gen/BattlePassInfoOuterClass_pb';
import { BattlePassStateSchema, type BattlePassState } from '@nebula/proto/gen/Public_pb';
import { BATTLE_PASS_UNLOCK_LEVEL, type ItemParamMap } from '@nebula/shared';
import type { PlayerChangeInfo } from '../player/player-change-info';
import { BattlePass } from './battle-pass';

export interface BattlePassManagerHost {
  readonly uid: number;
  readonly gameData: GameData;
  readonly dailyResetHour: number;
  getLevel(): number;
  hasSession(): boolean;
  queueWrite(fn: () => Promise<void>, key?: string): void;
  replaceOne(collection: string, id: number, doc: GameDoc): Promise<void>;
  updateFields(collection: string, id: number, fields: GameDoc): Promise<void>;
  addNextPackage<Desc extends DescMessage>(msgId: number, schema: Desc, message: MessageShape<Desc>): void;
  addItem(itemId: number, count: number, changes?: PlayerChangeInfo): PlayerChangeInfo;
  addItems(items: ItemParamMap, changes?: PlayerChangeInfo): PlayerChangeInfo;
  getResourceCount(itemId: number): number;
}

/** Ported from emu.nebula.game.battlepass.BattlePassManager. */
export class BattlePassManager {
  readonly battlePass: BattlePass;

  constructor(readonly host: BattlePassManagerHost) {
    this.battlePass = new BattlePass(this);
  }

  isUnlocked(): boolean {
    return this.host.getLevel() >= BATTLE_PASS_UNLOCK_LEVEL;
  }

  updateState(): void {
    this.host.addNextPackage(NetMsgId.battle_pass_state_notify, BattlePassStateSchema, this.getStateProto());
  }

  queueBattlePassInfoNotify(): void {
    this.host.addNextPackage(
      NetMsgId.battle_pass_info_succeed_ack,
      BattlePassInfoSchema,
      this.battlePass.toProto()
    );
  }

  queueUnlockNotify(oldLevel: number): void {
    if (oldLevel < BATTLE_PASS_UNLOCK_LEVEL && this.isUnlocked()) {
      this.queueBattlePassInfoNotify();
    }
  }

  getStateProto(): BattlePassState {
    return create(BattlePassStateSchema, {
      State: this.isUnlocked() ? this.battlePass.getClientState() : 0,
    });
  }

  loadFromDocument(doc: GameDoc | null): void {
    this.battlePass.loadFromDocument(doc);
  }
}
