import { create } from '@bufbuild/protobuf';
import {
  QuestCondition,
  type ActivityDef,
  type GameDoc,
  type TravelerDuelChallengeControlDef,
  type TravelerDuelFansLevelDef,
} from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import {
  ActivityTrekkerVersusIdleRewardReceiveRespSchema,
  type ActivityTrekkerVersusIdleRewardReceiveResp,
} from '@nebula/proto/gen/ActivityTrekkerVersusIdleRewardReceive_pb';
import {
  ActivityTrekkerVersusRankBoostRespSchema,
  type ActivityTrekkerVersusRankBoostResp,
} from '@nebula/proto/gen/ActivityTrekkerVersusRankBoost_pb';
import {
  ActivityTrekkerVersusRewardReceiveRespSchema,
  type ActivityTrekkerVersusRewardReceiveResp,
} from '@nebula/proto/gen/ActivityTrekkerVersusRewardReceive_pb';
import {
  ActivityTrekkerVersusScheduleRewardReceiveRespSchema,
  type ActivityTrekkerVersusScheduleRewardReceiveResp,
} from '@nebula/proto/gen/ActivityTrekkerVersusScheduleRewardReceive_pb';
import {
  ActivityQuestSchema,
  ActivityTrekkerVersus_HistoryResultSchema,
  BuildType,
  ItemTplSchema,
  QuestProgressSchema,
  TrekkerVersusShowSchema,
  TrekkerVersusShow_IdleValueSchema,
  UseBuildSchema,
  type ActivityQuest,
  type ItemInfo,
  type TrekkerVersusShow,
  type UseBuild,
} from '@nebula/proto/gen/Public_pb';
import {
  ItemParamMap,
  getCurrentServerTime,
  getResetEpochDay,
  getResetTimeSecondsByEpochDay,
} from '@nebula/shared';
import type { ActivityManager } from '../activity-manager';
import { GameActivity } from '../game-activity';
import { GameMail } from '../../mail/game-mail';

const INIT_HOT_VALUE = 100000n;
const RIVAL_HOT_VALUE_PER_MINUTE = 2000n;
const MAX_IDLE_SECONDS = 48 * 3600;
const PRIVATE_SERVER_HOT_VALUE_MULTIPLIER = 1000n;

export class TrekkerVersusQuest {
  id: number;
  curProgress = 0;
  maxProgress = 1;
  claimed = false;

  constructor(id: number) {
    this.id = id;
  }

  isComplete(): boolean {
    return this.curProgress >= this.maxProgress;
  }

  private getStatus(): number {
    if (this.claimed) return 2;
    if (this.isComplete()) return 1;
    return 0;
  }

  static fromDocument(doc: GameDoc): TrekkerVersusQuest {
    const q = new TrekkerVersusQuest(typeof doc.id === 'number' ? doc.id : 0);
    if (typeof doc.curProgress === 'number') q.curProgress = doc.curProgress;
    if (typeof doc.maxProgress === 'number') q.maxProgress = doc.maxProgress;
    q.claimed = doc.claimed === true;
    return q;
  }

  toDocument(): GameDoc {
    return {
      id: this.id,
      curProgress: this.curProgress,
      maxProgress: this.maxProgress,
      claimed: this.claimed,
    };
  }

  toProto(activityId: number): ActivityQuest {
    return create(ActivityQuestSchema, {
      Id: this.id,
      Status: this.getStatus(),
      ActivityId: activityId,
      Progress: [create(QuestProgressSchema, { Cur: this.curProgress, Max: this.maxProgress })],
    });
  }
}

/** Ported from emu.nebula.game.activity.type.TrekkerVersusActivity. */
export class TrekkerVersusActivity extends GameActivity {
  readonly activityKind = 'TrekkerVersusActivity';
  startDay = 0;
  level = 1;
  exp = 0;
  buildId = 0n;
  buildType: number = BuildType.Formal;
  difficult = 0;
  idleTime = 0;
  selfHotValue = INIT_HOT_VALUE;
  duelHotValues: bigint[] = [];
  hotValueRewardIds = new Set<number>();
  duelRewardIds = new Set<number>();
  titleLevel = 0;
  quests = new Map<number, TrekkerVersusQuest>();
  private pendingAffixIds: Set<number> | null = null;

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
    this.startDay = this.today();
    const control = this.getControl();
    if (control) {
      for (const def of manager.host.gameData.travelerDuelChallengeQuestDataTable) {
        if (def.GroupId === control.QuestGroupId) {
          this.quests.set(def.Id, new TrekkerVersusQuest(def.Id));
        }
      }
    }
  }

  private today(): number {
    return getResetEpochDay(
      getCurrentServerTime(),
      this.manager.host.config.serverOptions.dailyResetHour
    );
  }

  private getControl(): TravelerDuelChallengeControlDef | undefined {
    return this.manager.host.gameData.travelerDuelChallengeControlDataTable.get(this.id);
  }

  private getDuelDays(): number {
    const control = this.getControl();
    if (!control) return 0;
    let count = 0;
    for (const target of this.manager.host.gameData.travelerDuelTargetDataTable) {
      if (target.GroupId === control.TargetGroupId) count++;
    }
    return count;
  }

  private getDayNum(): number {
    return Math.min(this.today() - this.startDay + 1, this.getDuelDays());
  }

  private getDuelTargetId(day: number): number {
    return (this.getControl()?.TargetGroupId ?? 0) * 100 + day;
  }

  private getRivalHotValue(day: number): bigint {
    const hour = this.manager.host.config.serverOptions.dailyResetHour;
    const start = getResetTimeSecondsByEpochDay(this.startDay, hour);
    const end = getResetTimeSecondsByEpochDay(this.startDay + day, hour);
    const time = Math.min(getCurrentServerTime(), end);
    const minutes = BigInt(Math.max(Math.trunc((time - start) / 60), 0));
    return INIT_HOT_VALUE + minutes * RIVAL_HOT_VALUE_PER_MINUTE;
  }

  private updateDuels(): void {
    const today = this.today();
    if (this.startDay === 0) {
      this.startDay = today;
      this.save();
    }
    const finished = Math.min(today - this.startDay, this.getDuelDays());
    while (this.duelHotValues.length < finished) {
      this.duelHotValues.push(this.selfHotValue);
    }
  }

  apply(useBuild: UseBuild, affixes: readonly number[]): boolean {
    if (useBuild.Type !== BuildType.Trial && !this.manager.host.getBuildById(useBuild.BuildId)) {
      return false;
    }
    this.buildId = useBuild.BuildId;
    this.buildType = useBuild.Type > 0 ? useBuild.Type : BuildType.Formal;
    this.pendingAffixIds = new Set(affixes);
    return true;
  }

  settle(passed: boolean): void {
    if (!this.pendingAffixIds) return;
    if (passed) {
      let runDifficulty = 0;
      for (const affixId of this.pendingAffixIds) {
        const affix = this.manager.host.gameData.travelerDuelChallengeAffixDataTable.get(affixId);
        if (affix) runDifficulty += affix.Difficulty;
      }
      this.difficult = Math.max(this.difficult, runDifficulty);
      if (this.idleTime === 0) this.idleTime = getCurrentServerTime();
      this.evaluateQuests(this.pendingAffixIds, runDifficulty);
      this.save();
    }
    this.pendingAffixIds = null;
  }

  private evaluateQuests(runAffixes: ReadonlySet<number>, runDifficulty: number): void {
    for (const quest of this.quests.values()) {
      const def = this.manager.host.gameData.travelerDuelChallengeQuestDataTable.get(quest.id);
      if (quest.isComplete() || !def || def.condParams.length < 2) continue;

      const params = def.condParams;
      let completed = false;
      switch (def.CompleteCond) {
        case QuestCondition.TrekkerVersusClearWithSpecificAffix:
          completed = params.slice(1).every((id) => runAffixes.has(id));
          break;
        case QuestCondition.TrekkerVersusClearWithSpecificDifficultyAndTotal:
          completed = runDifficulty >= (params[1] ?? 0);
          break;
        case QuestCondition.TrekkerVersusFansWithSpecificLevel:
          completed = this.level >= (params[1] ?? 0);
          break;
      }

      if (completed) {
        quest.curProgress = quest.maxProgress;
        this.manager.host.addNextPackage(
          NetMsgId.activity_quest_change_notify,
          ActivityQuestSchema,
          quest.toProto(this.id)
        );
      }
    }
  }

  private computeIdleValues(): [number, number, number] {
    const idleDef = this.manager.host.gameData.travelerDuelIdleRewardsDataTable.get(
      Math.min(this.difficult, 100)
    );
    if (this.idleTime === 0 || !idleDef) return [0, 0, 0];

    const elapsed = Math.min(getCurrentServerTime() - this.idleTime, MAX_IDLE_SECONDS);
    const hours = Math.max(Math.trunc(elapsed / 3600), 0);
    return [hours * idleDef.TypeAValue, hours * idleDef.TypeBValue, hours * idleDef.TypeCValue];
  }

  claimIdleRewards(): ActivityTrekkerVersusIdleRewardReceiveResp | null {
    if (this.idleTime === 0) return null;
    const counts = this.computeIdleValues();
    const rewards = new ItemParamMap();
    for (const def of this.manager.host.gameData.travelerDuelHotValueItemDataTable) {
      const idx = def.HotValueItemType - 1;
      const qty = counts[idx] ?? 0;
      if (qty > 0) rewards.add(def.Id, qty);
    }

    const change = this.manager.host.addItems(rewards);
    this.idleTime = getCurrentServerTime();
    this.save();

    return create(ActivityTrekkerVersusIdleRewardReceiveRespSchema, {
      Change: change.toProto(),
      IdleTime: BigInt(this.idleTime),
      AwardItems: [...rewards.entries()].map(([Tid, Qty]) => create(ItemTplSchema, { Tid, Qty })),
    });
  }

  rankBoost(items: readonly ItemInfo[]): ActivityTrekkerVersusRankBoostResp | null {
    const control = this.getControl();
    const cost = new ItemParamMap();
    for (const item of items) {
      if (item.Id > 0 && item.Count > 0) cost.add(item.Id, item.Count);
    }
    if (!control || cost.size === 0 || !this.manager.host.hasItems(cost)) return null;

    let addExp = 0;
    let addHot = 0n;
    for (const [id, qty] of cost.entries()) {
      const itemDef = this.manager.host.gameData.travelerDuelHotValueItemDataTable.get(id);
      if (!itemDef) return null;
      addExp += qty * itemDef.AddExp;
      addHot += BigInt(qty) * BigInt(itemDef.AddHotValue) * PRIVATE_SERVER_HOT_VALUE_MULTIPLIER;
    }

    const change = this.manager.host.removeItems(cost);
    this.updateDuels();
    this.exp += addExp;
    this.selfHotValue += addHot;

    let nextLevel = this.getNextFansLevel(control);
    while (nextLevel && this.exp >= nextLevel.NeedExp) {
      this.exp -= nextLevel.NeedExp;
      this.level++;
      nextLevel = this.getNextFansLevel(control);
    }

    this.evaluateQuests(new Set(), -1);
    this.save();

    return create(ActivityTrekkerVersusRankBoostRespSchema, {
      Level: this.level,
      Exp: this.exp,
      SelfHotValue: this.selfHotValue,
      RivalHotValue: this.getRivalHotValue(this.getDayNum()),
      Change: change.toProto(),
    });
  }

  private getNextFansLevel(
    control: TravelerDuelChallengeControlDef
  ): TravelerDuelFansLevelDef | undefined {
    return this.manager.host.gameData.travelerDuelFansLevelDataTable.get(
      control.FansLevelGroupId * 100 + this.level + 1
    );
  }

  claimQuestReward(questOrActivityId: number): ActivityTrekkerVersusRewardReceiveResp | null {
    const claimAll = questOrActivityId === 0 || questOrActivityId === this.id;
    const rewards = new ItemParamMap();
    let claimedAny = false;

    for (const quest of this.quests.values()) {
      if (!claimAll && quest.id !== questOrActivityId) continue;
      if (!quest.isComplete() || quest.claimed) continue;
      const def = this.manager.host.gameData.travelerDuelChallengeQuestDataTable.get(quest.id);
      if (def) rewards.add(def.rewards);
      quest.claimed = true;
      claimedAny = true;
      this.manager.host.addNextPackage(
        NetMsgId.activity_quest_change_notify,
        ActivityQuestSchema,
        quest.toProto(this.id)
      );
    }

    if (!claimedAny) return null;
    const change = this.manager.host.addItems(rewards);
    this.save();
    return create(ActivityTrekkerVersusRewardReceiveRespSchema, {
      AwardItems: [...rewards.entries()].map(([Tid, Qty]) => create(ItemTplSchema, { Tid, Qty })),
      Change: change.toProto(),
    });
  }

  claimScheduleReward(scheduleType: number): ActivityTrekkerVersusScheduleRewardReceiveResp | null {
    const control = this.getControl();
    if (!control) return null;

    const rewards = new ItemParamMap();
    const claimedIds: number[] = [];

    if (scheduleType === 1) {
      for (const def of this.manager.host.gameData.travelerDuelHotValueRewardsDataTable) {
        if (def.GroupId !== control.HotValueRewardsGroupId) continue;
        if (this.hotValueRewardIds.has(def.Id)) continue;
        if (this.selfHotValue >= BigInt(def.TargetValue)) {
          rewards.add(def.rewards);
          this.hotValueRewardIds.add(def.Id);
          claimedIds.push(def.Id);
        }
      }
    } else if (scheduleType === 2) {
      this.updateDuels();
      for (let day = 1; day <= this.duelHotValues.length; day++) {
        const def = this.manager.host.gameData.travelerDuelTargetDataTable.get(this.getDuelTargetId(day));
        if (!def || this.duelRewardIds.has(def.Id)) continue;
        if ((this.duelHotValues[day - 1] ?? 0n) > this.getRivalHotValue(day)) {
          rewards.add(def.rewards);
          this.duelRewardIds.add(def.Id);
          claimedIds.push(def.Id);
        }
      }
    } else {
      return null;
    }

    if (claimedIds.length === 0) return null;
    const change = this.manager.host.addItems(rewards);
    this.save();
    return create(ActivityTrekkerVersusScheduleRewardReceiveRespSchema, {
      ScheduleType: scheduleType,
      AwardItems: [...rewards.entries()].map(([Tid, Qty]) => create(ItemTplSchema, { Tid, Qty })),
      RewardIds: claimedIds,
      Change: change.toProto(),
    });
  }

  override onLogin(): void {
    this.updateDuels();
    const control = this.getControl();
    if (control && this.today() >= this.startDay + control.ShowDays) {
      this.sendTitle();
    }
  }

  override onEnd(): void {
    this.sendTitle();
  }

  private sendTitle(): void {
    const control = this.getControl();
    if (!control || control.HonorId === 0 || this.idleTime === 0 || this.level <= this.titleLevel) return;

    const mail = new GameMail(
      'Lilibea',
      'Your Summit Show Rewards!',
      'Thank you for throwing yourself into the Summit Show! Your Fan Club title is attached.'
    );
    mail.addAttachment(control.HonorId, this.level);
    this.manager.host.sendMail(mail);
    this.titleLevel = this.level;
    this.save();
  }

  getShowProto(): TrekkerVersusShow {
    this.updateDuels();
    const counts = this.computeIdleValues();
    return create(TrekkerVersusShowSchema, {
      Difficult: this.difficult,
      IdleTime: BigInt(this.idleTime),
      SelfHotValue: this.selfHotValue,
      RivalHotValue: this.getRivalHotValue(this.getDayNum()),
      IdleValues: counts.map((Value, i) =>
        create(TrekkerVersusShow_IdleValueSchema, { TypeId: i + 1, Value })
      ),
    });
  }

  loadFromDocument(doc: GameDoc): void {
    if (typeof doc.startDay === 'number') this.startDay = doc.startDay;
    if (typeof doc.level === 'number') this.level = doc.level;
    if (typeof doc.exp === 'number') this.exp = doc.exp;
    if (typeof doc.buildId === 'bigint') this.buildId = doc.buildId;
    else if (typeof doc.buildId === 'number') this.buildId = BigInt(doc.buildId);
    if (typeof doc.buildType === 'number') this.buildType = doc.buildType;
    if (typeof doc.difficult === 'number') this.difficult = doc.difficult;
    if (typeof doc.idleTime === 'number') this.idleTime = doc.idleTime;
    if (typeof doc.selfHotValue === 'bigint') this.selfHotValue = doc.selfHotValue;
    else if (typeof doc.selfHotValue === 'number') this.selfHotValue = BigInt(doc.selfHotValue);
    if (Array.isArray(doc.duelHotValues)) {
      this.duelHotValues = doc.duelHotValues
        .filter((v): v is bigint | number => typeof v === 'bigint' || typeof v === 'number')
        .map((v) => (typeof v === 'bigint' ? v : BigInt(v)));
    }
    if (Array.isArray(doc.hotValueRewardIds)) {
      this.hotValueRewardIds = new Set(doc.hotValueRewardIds.filter((v): v is number => typeof v === 'number'));
    }
    if (Array.isArray(doc.duelRewardIds)) {
      this.duelRewardIds = new Set(doc.duelRewardIds.filter((v): v is number => typeof v === 'number'));
    }
    if (typeof doc.titleLevel === 'number') this.titleLevel = doc.titleLevel;
    if (doc.quests && typeof doc.quests === 'object' && !Array.isArray(doc.quests)) {
      for (const [k, v] of Object.entries(doc.quests as GameDoc)) {
        const id = Number(k);
        if (Number.isInteger(id) && v && typeof v === 'object' && !Array.isArray(v)) {
          this.quests.set(id, TrekkerVersusQuest.fromDocument(v as GameDoc));
        }
      }
    }
  }

  toDocument(): GameDoc {
    const quests: GameDoc = {};
    for (const [k, v] of this.quests.entries()) quests[String(k)] = v.toDocument();
    return {
      _t: this.activityKind,
      id: this.id,
      startDay: this.startDay,
      level: this.level,
      exp: this.exp,
      buildId: this.buildId,
      buildType: this.buildType,
      difficult: this.difficult,
      idleTime: this.idleTime,
      selfHotValue: this.selfHotValue,
      duelHotValues: [...this.duelHotValues],
      hotValueRewardIds: [...this.hotValueRewardIds],
      duelRewardIds: [...this.duelRewardIds],
      titleLevel: this.titleLevel,
      quests,
    };
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    this.updateDuels();
    msg.Activity = {
      case: 'TrekkerVersus',
      value: {
        $typeName: 'proto.ActivityTrekkerVersus',
        DayNum: this.getDayNum(),
        Level: this.level,
        Exp: this.exp,
        Build: create(UseBuildSchema, { BuildId: this.buildId, Type: this.buildType }),
        Show: this.getShowProto(),
        HotValueRewardIds: [...this.hotValueRewardIds],
        DuelRewardIds: [...this.duelRewardIds],
        Results: this.duelHotValues.map((SelfHotValue, i) =>
          create(ActivityTrekkerVersus_HistoryResultSchema, {
            TargetId: this.getDuelTargetId(i + 1),
            SelfHotValue,
            RivalHotValue: this.getRivalHotValue(i + 1),
          })
        ),
        Quests: [...this.quests.values()].map((q) => q.toProto(this.id)),
      },
    };
  }
}
