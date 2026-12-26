import type { ActivityDef, GameDoc } from '@nebula/model';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import type { ActivityManager } from '../activity-manager';
import { GameActivity } from '../game-activity';

export class AdvertiseActivity extends GameActivity {
  readonly activityKind = 'AdvertiseActivity';

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
  }

  loadFromDocument(_doc: GameDoc): void {}

  toDocument(): GameDoc {
    return { _t: this.activityKind, id: this.id };
  }

  encodeActivityMsg(_msg: ActivityMsg): void {}
}
