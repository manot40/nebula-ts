import { create } from '@bufbuild/protobuf';
import type { ActivityDef, GameDoc } from '@nebula/model';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import { ActivityMailBindSchema } from '@nebula/proto/gen/Public_pb';
import type { ActivityManager } from '../activity-manager';
import { GameActivity } from '../game-activity';
import type { PlayerChangeInfo } from '../../player/player-change-info';

export class MailBindActivity extends GameActivity {
  readonly activityKind = 'MailBindActivity';
  claimed = false;

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
  }

  // shortcut: SDK email binding state cannot be verified server-side on a private server.
  claim(): PlayerChangeInfo | null {
    if (this.claimed) return null;
    const ctrl = this.manager.host.gameData.activityMailBindControlDataTable.get(this.id);
    if (!ctrl) return null;
    this.claimed = true;
    const change = this.manager.host.addItems(ctrl.rewards);
    this.save();
    return change;
  }

  loadFromDocument(doc: GameDoc): void {
    this.claimed = doc.bind === true;
  }

  toDocument(): GameDoc {
    return {
      _t: this.activityKind,
      id: this.id,
      bind: this.claimed,
    };
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    msg.MailBind = create(ActivityMailBindSchema, {
      Bind: this.claimed,
    });
  }
}
