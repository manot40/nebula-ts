import { create } from '@bufbuild/protobuf';
import type { ActivityDef, GameDoc } from '@nebula/model';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import { ActivityLoginSchema } from '@nebula/proto/gen/Public_pb';
import { ItemParamMap } from '@nebula/shared';
import type { ActivityManager } from '../activity-manager';
import { GameActivity } from '../game-activity';
import { PlayerChangeInfo } from '../../player/player-change-info';

/** Ported from emu.nebula.game.activity.type.LoginRewardActivity. */
export class LoginRewardActivity extends GameActivity {
  readonly activityKind: string = 'LoginRewardActivity';
  actual = 0;
  receive = 0;
  complete = false;
  lastEpochDay = 0;

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
  }

  claim(): PlayerChangeInfo {
    const change = new PlayerChangeInfo();
    if (this.actual >= this.receive) return change;

    const rewards = new ItemParamMap();
    for (let i = this.actual + 1; i <= this.receive; i++) {
      const rewardId = this.id * 100 + i;
      const data = this.manager.host.gameData.loginRewardGroupControlDataTable.get(rewardId);
      if (!data) continue;
      rewards.add(data.rewards);
    }

    this.manager.host.addItems(rewards, change);
    this.actual = this.receive;
    this.save();
    return change;
  }

  override onLogin(): void {
    const day = this.manager.host.getLastEpochDay();
    if (day <= this.lastEpochDay || this.complete) return;

    const nextReceive = this.receive + 1;
    const rewardId = this.id * 100 + nextReceive;
    const data = this.manager.host.gameData.loginRewardGroupControlDataTable.get(rewardId);
    if (data) {
      this.receive = nextReceive;
    } else {
      this.complete = true;
    }

    this.lastEpochDay = day;
    this.save();
  }

  loadFromDocument(doc: GameDoc): void {
    if (typeof doc.actual === 'number') this.actual = doc.actual;
    if (typeof doc.receive === 'number') this.receive = doc.receive;
    this.complete = doc.complete === true;
    if (typeof doc.lastEpochDay === 'number') this.lastEpochDay = doc.lastEpochDay;
  }

  toDocument(): GameDoc {
    return {
      _t: this.activityKind,
      id: this.id,
      actual: this.actual,
      receive: this.receive,
      complete: this.complete,
      lastEpochDay: this.lastEpochDay,
    };
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    msg.Login = create(ActivityLoginSchema, {
      ActivityId: this.id,
      Actual: this.actual,
      Receive: this.receive,
    });
  }
}
