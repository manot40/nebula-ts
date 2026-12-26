import type { ActivityDef } from '@nebula/model';
import type { ActivityManager } from '../activity-manager';
import { LoginRewardActivity } from './login-reward-activity';

/** Ported from emu.nebula.game.activity.type.SignInActivity. */
export class SignInActivity extends LoginRewardActivity {
  override readonly activityKind = 'SignInActivity';

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
  }
}
