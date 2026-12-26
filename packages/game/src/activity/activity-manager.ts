import type { DescMessage, MessageShape } from '@bufbuild/protobuf';
import type { ActivityDef, GameData, GameDoc, GameStore } from '@nebula/model';
import type { AppConfig, ItemParamMap } from '@nebula/shared';
import type { StarTowerBuildSnapshot } from '../jointdrill/joint-drill-build';
import type { JointDrillModule } from '../jointdrill/joint-drill-module';
import type { RankPlayerView } from '../jointdrill/joint-drill-rank-entry';
import type { GameMail } from '../mail/game-mail';
import type { PlayerChangeInfo } from '../player/player-change-info';
import type { ActivityModule } from './activity-module';
import { ActivityType } from './activity-type';
import type { GameActivity } from './game-activity';
import { AdvertiseActivity } from './type/advertise-activity';
import { AvgActivity } from './type/avg-activity';
import { BdConvertActivity } from './type/bd-convert-activity';
import { CookieActivity } from './type/cookie-activity';
import { DoubleActivity } from './type/double-activity';
import { FollowSocialMediaActivity } from './type/follow-social-media-activity';
import { GingerbreadActivity } from './type/gingerbread-activity';
import { JointDrillActivity } from './type/joint-drill-activity';
import { LevelsActivity } from './type/levels-activity';
import { LoginRewardActivity } from './type/login-reward-activity';
import { MailBindActivity } from './type/mail-bind-activity';
import { MallLoginActivity } from './type/mall-login-activity';
import { MiningActivity } from './type/mining-activity';
import { PenguinCardActivity } from './type/penguin-card-activity';
import { PeriodicQuestActivity } from './type/periodic-quest-activity';
import { ShopActivity } from './type/shop-activity';
import { SignInActivity } from './type/sign-in-activity';
import { StoryActivity } from './type/story-activity';
import { TaskActivity } from './type/task-activity';
import { TowerDefenseActivity } from './type/tower-defense-activity';
import { TrekkerVersusActivity } from './type/trekker-versus-activity';
import { TrialActivity } from './type/trial-activity';
import { isDoc, mapToDoc } from '../doc';

export interface ActivityManagerHost {
  readonly uid: number;
  readonly gameData: GameData;
  readonly gameStore: GameStore;
  readonly config: AppConfig;
  readonly activityModule: ActivityModule;
  readonly jointDrillModule: JointDrillModule;
  hasSession(): boolean;
  getLastEpochDay(): number;
  getEnergy(): number;
  consumeEnergy(amount: number, change: PlayerChangeInfo): PlayerChangeInfo;
  queueWrite(fn: () => Promise<void>): void;
  addNextPackage<Desc extends DescMessage>(msgId: number, schema: Desc, message: MessageShape<Desc>): void;
  trigger(cond: number, progress: number, param1: number, param2: number): void;
  hasItem(id: number, count: number): boolean;
  hasItems(items: ItemParamMap): boolean;
  getResourceCount(id: number): number;
  getItemCount(id: number): number;
  addItem(id: number, count: number, change?: PlayerChangeInfo): PlayerChangeInfo;
  addItems(items: ItemParamMap, change?: PlayerChangeInfo): PlayerChangeInfo;
  removeItem(id: number, count: number, change?: PlayerChangeInfo): PlayerChangeInfo;
  removeItems(items: ItemParamMap, change?: PlayerChangeInfo): PlayerChangeInfo;
  buyItem(currencyId: number, price: number, items: ItemParamMap, count: number): PlayerChangeInfo | null;
  getBuildById(buildId: bigint): StarTowerBuildSnapshot | null;
  getRankPlayerView(): RankPlayerView;
  sendMail(mail: GameMail): void;
  hasArchiveStory(chapterId: number, storyId: number): boolean;
}

type ActivityCtor<T extends GameActivity> = abstract new (...args: never[]) => T;

/** Ported from emu.nebula.game.activity.ActivityManager. */
export class ActivityManager {
  readonly uid: number;
  activities = new Map<number, GameActivity>();
  queueSave = false;

  constructor(public readonly host: ActivityManagerHost) {
    this.uid = host.uid;
  }

  getActivity<T extends GameActivity>(ctor: ActivityCtor<T>, id: number): T | null {
    const activity = this.activities.get(id);
    return activity instanceof ctor ? activity : null;
  }

  getFirstActivity<T extends GameActivity>(ctor: ActivityCtor<T>): T | null {
    for (const activity of this.activities.values()) {
      if (activity instanceof ctor) return activity;
    }
    return null;
  }

  loadFromDocument(doc: GameDoc | null): void {
    this.activities.clear();
    if (doc && isDoc(doc.activities)) {
      for (const [k, raw] of Object.entries(doc.activities)) {
        const id = Number(k);
        if (!Number.isInteger(id) || !isDoc(raw)) continue;
        const data = this.host.gameData.activityDataTable.get(id);
        if (!data) {
          this.queueSave = true;
          continue;
        }
        const activity = this.createActivityFromData(data);
        if (!activity) continue;
        activity.loadFromDocument(raw);
        this.activities.set(id, activity);
      }
    }
    this.init();
  }

  init(): void {
    const activeIds = new Set(this.host.activityModule.activities);

    for (const [id, activity] of [...this.activities.entries()]) {
      const data = this.host.gameData.activityDataTable.get(id);
      if (!data) {
        this.activities.delete(id);
        this.queueSave = true;
        continue;
      }
      activity.data = data;
      activity.manager = this;
      if (!activeIds.has(id)) {
        activity.onEnd();
        this.activities.delete(id);
        this.queueSave = true;
      }
    }

    for (const id of this.host.activityModule.activities) {
      if (this.activities.has(id)) continue;
      const activity = this.createActivity(id);
      if (!activity) continue;
      this.activities.set(id, activity);
      this.queueSave = true;
    }

    if (this.queueSave) {
      this.save();
    }
  }

  private createActivity(id: number): GameActivity | null {
    const data = this.host.gameData.activityDataTable.get(id);
    if (!data) return null;
    const activity = this.createActivityFromData(data);
    activity?.onCreate();
    return activity;
  }

  private createActivityFromData(data: ActivityDef): GameActivity | null {
    switch (data.ActivityType) {
      case ActivityType.LoginReward:
        return new LoginRewardActivity(this, data);
      case ActivityType.Mining:
        return new MiningActivity(this, data);
      case ActivityType.TowerDefense:
        return new TowerDefenseActivity(this, data);
      case ActivityType.Trial:
        return new TrialActivity(this, data);
      case ActivityType.JointDrill:
        return new JointDrillActivity(this, data);
      case ActivityType.Levels:
        return new LevelsActivity(this, data);
      case ActivityType.Task:
        return new TaskActivity(this, data);
      case ActivityType.Shop:
        return new ShopActivity(this, data);
      case ActivityType.TrekkerVersus:
        return new TrekkerVersusActivity(this, data);
      case ActivityType.Story:
      case ActivityType.NewStory:
      case ActivityType.HistoryStory:
        return new StoryActivity(this, data);
      case ActivityType.PenguinCard:
        return new PenguinCardActivity(this, data);
      case ActivityType.FollowSocialMedia:
        return new FollowSocialMediaActivity(this, data);
      case ActivityType.PeriodicQuest:
        return new PeriodicQuestActivity(this, data);
      case ActivityType.Avg:
        return new AvgActivity(this, data);
      case ActivityType.Advertise:
        return new AdvertiseActivity(this, data);
      case ActivityType.Double:
        return new DoubleActivity(this, data);
      case ActivityType.MailBind:
        return new MailBindActivity(this, data);
      case ActivityType.Cookie:
        return new CookieActivity(this, data);
      case ActivityType.BDConvert:
        return new BdConvertActivity(this, data);
      case ActivityType.MallLogin:
        return new MallLoginActivity(this, data);
      case ActivityType.SignIn:
        return new SignInActivity(this, data);
      case ActivityType.Gingerbread:
        return new GingerbreadActivity(this, data);
      default:
        return null;
    }
  }

  async onLogin(): Promise<void> {
    const drill = this.getFirstActivity(JointDrillActivity);
    if (drill) await drill.loadRankEntry();
    await this.host.jointDrillModule.checkSeasonPayout({
      uid: this.uid,
      getCachedRankEntry: () =>
        drill ? { entry: drill.getRankEntry(), activityId: drill.id, forceOpen: drill.isForceOpen() } : null,
      sendMail: (mail) => this.host.sendMail(mail),
    });
    for (const activity of this.activities.values()) {
      activity.onLogin();
    }
  }

  trigger(condition: number, progress: number, param1: number, param2: number): void {
    for (const activity of this.activities.values()) {
      activity.trigger(condition, progress, param1, param2);
    }
  }

  onDailyReset(): void {
    const drill = this.getFirstActivity(JointDrillActivity);
    void this.host.jointDrillModule.checkSeasonPayout({
      uid: this.uid,
      getCachedRankEntry: () =>
        drill ? { entry: drill.getRankEntry(), activityId: drill.id, forceOpen: drill.isForceOpen() } : null,
      sendMail: (mail) => this.host.sendMail(mail),
    });
    for (const activity of this.activities.values()) {
      if (activity instanceof DoubleActivity) activity.onDailyReset();
      if (activity instanceof MiningActivity) activity.onDailyReset();
    }
  }

  toDocument(): GameDoc {
    const activities = mapToDoc(this.activities, (v) => v.toDocument());
    return { _id: this.uid, activities };
  }

  saveActivity(activity: GameActivity): void {
    const doc = activity.toDocument();
    this.host.queueWrite(() =>
      this.host.gameStore.updateFields('activity', this.uid, {
        [`activities.${activity.id}`]: doc,
      })
    );
  }

  save(): void {
    const doc = this.toDocument();
    this.queueSave = false;
    this.host.queueWrite(() => this.host.gameStore.replaceOne('activity', this.uid, doc));
  }
}
