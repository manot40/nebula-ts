import { create } from '@bufbuild/protobuf';
import type { ActivityDef, GameDoc } from '@nebula/model';
import { ActivityMsgSchema, type ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import { ActivitySchema, type Activity } from '@nebula/proto/gen/Public_pb';
import { UNLIMITED_STOCK } from '@nebula/shared';
import type { ActivityManager } from './activity-manager';

/** Ported from emu.nebula.game.activity.GameActivity. */
export abstract class GameActivity {
  readonly id: number;
  abstract readonly activityKind: string;

  constructor(
    public manager: ActivityManager,
    public data: ActivityDef
  ) {
    this.id = data.Id;
  }

  getStartTime(): number {
    return 1;
  }

  getEndTime(): number {
    return UNLIMITED_STOCK;
  }

  save(): void {
    this.manager.saveActivity(this);
  }

  onCreate(): void {}

  onLogin(): void {}

  trigger(_condition: number, _progress: number, _param1: number, _param2: number): void {}

  onEnd(): void {}

  abstract loadFromDocument(doc: GameDoc): void;

  abstract toDocument(): GameDoc;

  toProto(): Activity {
    return create(ActivitySchema, {
      Id: this.id,
      StartTime: BigInt(this.getStartTime()),
      EndTime: BigInt(this.getEndTime()),
    });
  }

  toMsgProto(): ActivityMsg {
    const msg = create(ActivityMsgSchema, { Id: this.id });
    this.encodeActivityMsg(msg);
    return msg;
  }

  abstract encodeActivityMsg(msg: ActivityMsg): void;
}
