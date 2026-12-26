import { create } from '@bufbuild/protobuf';
import type { ActivityDef, GameDoc } from '@nebula/model';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import { ActivityMallLoginSchema } from '@nebula/proto/gen/Public_pb';
import { ItemParamMap, getCurrentServerTime, getResetEpochDay } from '@nebula/shared';
import type { ActivityManager } from '../activity-manager';
import { GameActivity } from '../game-activity';
import { PlayerChangeInfo } from '../../player/player-change-info';

/** Ported from emu.nebula.game.activity.type.MallLoginActivity. */
export class MallLoginActivity extends GameActivity {
  readonly activityKind = 'MallLoginActivity';
  active = false;
  loginDays = 0;
  received = 0;
  lastEpochDay = 0;

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
  }

  override onLogin(): void {
    const epochDay = getResetEpochDay(
      getCurrentServerTime(),
      this.manager.host.config.serverOptions.dailyResetHour
    );
    if (epochDay <= this.lastEpochDay) return;

    const nextLoginDay = this.loginDays + 1;
    const data = this.manager.host.gameData.loginRewardGroupControlDataTable.get(
      this.id * 100 + nextLoginDay
    );
    if (data) {
      this.loginDays = nextLoginDay;
    }

    this.lastEpochDay = epochDay;
    this.save();
  }

  isActive(): boolean {
    return this.active;
  }

  activate(): void {
    this.active = true;
    this.save();
  }

  claim(): PlayerChangeInfo {
    const change = new PlayerChangeInfo();
    if (!this.active || this.received >= this.loginDays) return change;

    const rewards = new ItemParamMap();
    for (let i = this.received + 1; i <= this.loginDays; i++) {
      const data = this.manager.host.gameData.loginRewardGroupControlDataTable.get(this.id * 100 + i);
      if (!data) continue;
      rewards.add(data.rewards);
    }

    this.manager.host.addItems(rewards, change);
    this.received = this.loginDays;
    this.save();
    return change;
  }

  loadFromDocument(doc: GameDoc): void {
    this.active = doc.active === true;
    if (typeof doc.loginDays === 'number') this.loginDays = doc.loginDays;
    if (typeof doc.received === 'number') this.received = doc.received;
    if (typeof doc.lastEpochDay === 'number') this.lastEpochDay = doc.lastEpochDay;
  }

  toDocument(): GameDoc {
    return {
      _t: this.activityKind,
      id: this.id,
      active: this.active,
      loginDays: this.loginDays,
      received: this.received,
      lastEpochDay: this.lastEpochDay,
    };
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    msg.MallLogin = create(ActivityMallLoginSchema, {
      ActivityId: this.id,
      active: this.active,
      LoginDays: this.loginDays,
      Received: this.received,
    });
  }
}
