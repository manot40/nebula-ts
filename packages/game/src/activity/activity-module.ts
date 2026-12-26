import type { Logger } from '@nebula/shared';
import type { JointDrillModule } from '../jointdrill/joint-drill-module';

export interface ActivityModuleDeps {
  /** Required: JointDrillModule MUST initialize strictly before ActivityModule. */
  readonly jointDrillModule: JointDrillModule;
  readonly log?: Logger;
}

/** Ported from emu.nebula.game.activity.ActivityModule. */
export class ActivityModule {
  readonly activities: number[] = [];

  constructor(deps: ActivityModuleDeps) {
    if (!deps.jointDrillModule) {
      throw new Error('ActivityModule requires JointDrillModule to be initialized first');
    }

    // Snowy Night Duel: Suspect X on the Enchanted Stage
    this.activities.push(2010501, 2010502, 2010503, 2010504);
    this.activities.push(400021); // Cozy Cookie House (Gingerbread)
    this.activities.push(600005); // Summit Show (TrekkerVersus)

    // Joint Drills (Finale Echoing)
    const drillSeason = deps.jointDrillModule.resolveSeason();
    if (drillSeason > 0) {
      this.activities.push(drillSeason);
      deps.log?.info(`Joint Drill season ${drillSeason} registered.`);
    }

    // Trial activities
    this.activities.push(700136, 700137);
  }
}
