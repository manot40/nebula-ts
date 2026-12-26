import { create, type DescMessage, type MessageShape } from '@bufbuild/protobuf';
import type { GameData, GameDoc, TraceHuntControlDef, TraceHuntSelfHuntExtraCostDef } from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import { TraceHuntItemSchema, UseBuildSchema } from '@nebula/proto/gen/Public_pb';
import {
  TraceHuntInfoSchema,
  type TraceHuntInfo,
} from '@nebula/proto/gen/TraceHuntInfoOuterClass_pb';
import {
  TRACE_HUNT_MAX_DAILY_PERMITS,
  TRACE_HUNT_MAX_DAILY_REQUESTS,
  TRACE_HUNT_MAX_HUNT_PROGRESS,
  TRACE_HUNT_MAX_TRACE_PROGRESS,
  TRACE_HUNT_PERMIT_ITEM_ID,
  TRACE_HUNT_REQUEST_ITEM_ID,
  TRACE_HUNT_TOKEN_ID,
  TRACE_HUNT_TRACE_IDS,
  getCurrentServerTime,
} from '@nebula/shared';
import { PlayerChangeInfo } from '../player/player-change-info';
import { TraceHuntBoss } from './trace-hunt-boss';
import { TraceHuntLog } from './trace-hunt-log';

export interface TraceHuntHost {
  readonly uid: number;
  readonly playerName: string;
  readonly gameData: GameData;
  getModuleControlId(): number;
  queueWrite(fn: () => Promise<void>): void;
  replaceOne(collection: string, id: number, doc: GameDoc): Promise<void>;
  hasItem(id: number, count: number): boolean;
  addItem(id: number, count: number, change?: PlayerChangeInfo): PlayerChangeInfo;
  removeItem(id: number, count: number, change?: PlayerChangeInfo): PlayerChangeInfo;
  addNextPackage<Desc extends DescMessage>(msgId: number, schema: Desc, message: MessageShape<Desc>): void;
}

function randomIntInclusive(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/** Ported from emu.nebula.game.tracehunt.TraceHuntManager. */
export class TraceHuntManager {
  readonly uid: number;
  controlId = 3;
  level = 1;
  exp = 0;

  traceRequests = 0;
  dailyRequestProgress = 0;
  dailyRequests = 0;

  huntPermits = 0;
  dailyPermitProgress = 0;
  dailyPermits = 0;

  bossId = 0;
  bossCreateTime = 0;
  traceProgress = 0;
  huntProgress = 0;

  huntCount = 0;
  assistCount = 0;

  traceLogs: TraceHuntLog[] = [];
  huntLogs: TraceHuntLog[] = [];

  huntPlayerUid = 0;
  huntBossId = 0;
  buildId = 0n;

  bosses = new Map<number, TraceHuntBoss>();

  constructor(private readonly host: TraceHuntHost) {
    this.uid = host.uid;
    const ctrl = this.getControlData();
    if (ctrl && ctrl.BossList.length > 0) {
      this.bossId = ctrl.BossList[0]!;
    }
  }

  initNew(): void {
    this.save();
  }

  loadFromDocument(doc: GameDoc | null): void {
    if (!doc) {
      this.initNew();
      return;
    }
    if (typeof doc.controlId === 'number') this.controlId = doc.controlId;
    if (typeof doc.level === 'number') this.level = doc.level;
    if (typeof doc.exp === 'number') this.exp = doc.exp;
    if (typeof doc.traceRequests === 'number') this.traceRequests = doc.traceRequests;
    if (typeof doc.dailyRequestProgress === 'number') this.dailyRequestProgress = doc.dailyRequestProgress;
    if (typeof doc.dailyRequests === 'number') this.dailyRequests = doc.dailyRequests;
    if (typeof doc.huntPermits === 'number') this.huntPermits = doc.huntPermits;
    if (typeof doc.dailyPermitProgress === 'number') this.dailyPermitProgress = doc.dailyPermitProgress;
    if (typeof doc.dailyPermits === 'number') this.dailyPermits = doc.dailyPermits;
    if (typeof doc.bossId === 'number') this.bossId = doc.bossId;
    if (typeof doc.bossCreateTime === 'number') this.bossCreateTime = doc.bossCreateTime;
    if (typeof doc.traceProgress === 'number') this.traceProgress = doc.traceProgress;
    if (typeof doc.huntProgress === 'number') this.huntProgress = doc.huntProgress;
    if (typeof doc.huntCount === 'number') this.huntCount = doc.huntCount;
    if (typeof doc.assistCount === 'number') this.assistCount = doc.assistCount;
    if (typeof doc.buildId === 'bigint') this.buildId = doc.buildId;
    else if (typeof doc.buildId === 'number') this.buildId = BigInt(doc.buildId);

    this.traceLogs = Array.isArray(doc.traceLogs)
      ? doc.traceLogs
          .filter((l): l is GameDoc => typeof l === 'object' && l !== null && !Array.isArray(l))
          .map((l) => TraceHuntLog.fromDocument(l))
      : [];
    this.huntLogs = Array.isArray(doc.huntLogs)
      ? doc.huntLogs
          .filter((l): l is GameDoc => typeof l === 'object' && l !== null && !Array.isArray(l))
          .map((l) => TraceHuntLog.fromDocument(l))
      : [];

    this.bosses = new Map();
    if (doc.bosses && typeof doc.bosses === 'object' && !Array.isArray(doc.bosses)) {
      for (const [k, v] of Object.entries(doc.bosses as GameDoc)) {
        const id = Number(k);
        if (Number.isInteger(id) && v && typeof v === 'object' && !Array.isArray(v)) {
          this.bosses.set(id, TraceHuntBoss.fromDocument(v as GameDoc));
        }
      }
    }
  }

  toDocument(): GameDoc {
    const bosses: GameDoc = {};
    for (const [k, v] of this.bosses.entries()) bosses[String(k)] = v.toDocument();
    return {
      _id: this.uid,
      controlId: this.controlId,
      level: this.level,
      exp: this.exp,
      traceRequests: this.traceRequests,
      dailyRequestProgress: this.dailyRequestProgress,
      dailyRequests: this.dailyRequests,
      huntPermits: this.huntPermits,
      dailyPermitProgress: this.dailyPermitProgress,
      dailyPermits: this.dailyPermits,
      bossId: this.bossId,
      bossCreateTime: this.bossCreateTime,
      traceProgress: this.traceProgress,
      huntProgress: this.huntProgress,
      huntCount: this.huntCount,
      assistCount: this.assistCount,
      traceLogs: this.traceLogs.map((l) => l.toDocument()),
      huntLogs: this.huntLogs.map((l) => l.toDocument()),
      buildId: this.buildId,
      bosses,
    };
  }

  save(): void {
    const doc = this.toDocument();
    this.host.queueWrite(() => this.host.replaceOne('trace_hunts', this.uid, doc));
  }

  getControlData(): TraceHuntControlDef | undefined {
    return this.host.gameData.traceHuntControlDataTable.get(this.controlId);
  }

  updateControl(): boolean {
    const controlId = this.host.getModuleControlId();
    if (this.controlId === controlId) return false;
    this.controlId = controlId;
    this.bosses.clear();
    this.resetBoss();
    const control = this.getControlData();
    if (control && control.BossList.length > 0) this.bossId = control.BossList[0]!;
    return true;
  }

  getRandomMedals(): number {
    const medals = randomIntInclusive(125, 150);
    const rate = (this.host.gameData.traceHuntLevelDataTable.get(this.level)?.TokenRate ?? 100) * 0.01;
    return Math.trunc(medals * rate);
  }

  onSpendEnergy(amount: number): void {
    if (
      this.dailyRequests >= TRACE_HUNT_MAX_DAILY_REQUESTS &&
      this.dailyPermits >= TRACE_HUNT_MAX_DAILY_PERMITS
    ) {
      return;
    }

    this.dailyRequestProgress += amount;
    this.dailyPermitProgress += amount;

    const newRequests = Math.floor(this.dailyRequestProgress / 10);
    this.dailyRequestProgress %= 10;

    const newPermits = Math.floor(this.dailyPermitProgress / 50);
    this.dailyPermitProgress %= 50;

    if (newRequests > 0) {
      const max = Math.max(
        Math.min(60 - this.traceRequests, TRACE_HUNT_MAX_DAILY_REQUESTS - this.dailyRequests),
        0
      );
      const add = Math.min(newRequests, max);
      if (add > 0) {
        this.dailyRequests += add;
        this.addTraceRequests(add, add, false);
      }
    }

    if (newPermits > 0) {
      const max = Math.max(
        Math.min(12 - this.huntPermits, TRACE_HUNT_MAX_DAILY_PERMITS - this.dailyPermits),
        0
      );
      const add = Math.min(newPermits, max);
      if (add > 0) {
        this.dailyPermits += add;
        this.addHuntPermits(add, add, false);
      }
    }

    this.save();
  }

  resetDailyQuota(): void {
    this.dailyRequestProgress = 0;
    this.dailyRequests = 0;
    this.dailyPermitProgress = 0;
    this.dailyPermits = 0;
    this.updateControl();
    this.save();
  }

  addTraceRequests(amount: number, daily: number, shouldSave: boolean): void {
    const oldValue = this.traceRequests;
    this.traceRequests = Math.max(Math.min(this.traceRequests + amount, 60), 0);
    if (shouldSave && oldValue !== this.traceRequests) this.save();

    this.host.addNextPackage(
      NetMsgId.trace_hunt_item_change_notify,
      TraceHuntItemSchema,
      create(TraceHuntItemSchema, {
        Tid: TRACE_HUNT_REQUEST_ITEM_ID,
        GrantQty: this.traceRequests - oldValue,
        DailyCount: daily,
      })
    );
  }

  addHuntPermits(amount: number, daily: number, shouldSave: boolean): void {
    const oldValue = this.huntPermits;
    this.huntPermits = Math.max(Math.min(this.huntPermits + amount, 12), 0);
    if (shouldSave && oldValue !== this.huntPermits) this.save();

    this.host.addNextPackage(
      NetMsgId.trace_hunt_item_change_notify,
      TraceHuntItemSchema,
      create(TraceHuntItemSchema, {
        Tid: TRACE_HUNT_PERMIT_ITEM_ID,
        GrantQty: this.huntPermits - oldValue,
        DailyCount: daily,
      })
    );
  }

  getMaxExp(): number {
    if (this.level >= this.getMaxLevel()) return 0;
    return this.host.gameData.traceHuntLevelDataTable.get(this.level + 1)?.Exp ?? 0;
  }

  getMaxLevel(): number {
    return this.host.gameData.traceHuntLevelDataTable.size();
  }

  addExp(amount: number): void {
    let expRequired = this.getMaxExp();
    this.exp += amount;
    while (this.exp >= expRequired && expRequired > 0) {
      this.level += 1;
      this.exp -= expRequired;
      expRequired = this.getMaxExp();
    }
    if (this.level >= this.getMaxLevel()) this.exp = 0;
  }

  isHunting(): boolean {
    return this.traceProgress >= TRACE_HUNT_MAX_TRACE_PROGRESS;
  }

  isHuntComplete(): boolean {
    return this.huntProgress >= TRACE_HUNT_MAX_HUNT_PROGRESS;
  }

  getHuntCost(): TraceHuntSelfHuntExtraCostDef | undefined {
    const times = Math.max(this.huntCount, this.host.gameData.traceHuntSelfHuntExtraCostDataTable.size());
    return this.host.gameData.traceHuntSelfHuntExtraCostDataTable.get(times);
  }

  resetBoss(): void {
    this.bossId = 0;
    this.bossCreateTime = 0;
    this.traceProgress = 0;
    this.huntProgress = 0;
    this.huntCount = 0;
    this.assistCount = 0;
    this.traceLogs = [];
    this.huntLogs = [];
  }

  incrementHuntCount(bossId: number): void {
    let log = this.bosses.get(bossId);
    if (!log) {
      log = new TraceHuntBoss(bossId);
      this.bosses.set(bossId, log);
    }
    log.incrementHuntCount();
  }

  incrementAssistCount(bossId: number): void {
    let log = this.bosses.get(bossId);
    if (!log) {
      log = new TraceHuntBoss(bossId);
      this.bosses.set(bossId, log);
    }
    log.incrementAssistCount();
  }

  trace(count: number): PlayerChangeInfo | null {
    if (this.traceRequests < count || this.isHunting()) return null;

    let consumed = 0;
    const logs: TraceHuntLog[] = [];

    for (let i = 0; i < count; i++) {
      const traceId = TRACE_HUNT_TRACE_IDS[Math.floor(Math.random() * TRACE_HUNT_TRACE_IDS.length)] ?? 21;
      const progress = traceId >= 40 ? 1000 : traceId >= 30 ? 750 : 500;
      logs.push(new TraceHuntLog(traceId, String(progress)));
      this.traceProgress += progress;
      consumed++;
      if (this.isHunting()) {
        logs.push(new TraceHuntLog(5));
        break;
      }
    }

    const change = this.host.removeItem(TRACE_HUNT_REQUEST_ITEM_ID, consumed);
    this.traceLogs.push(...logs);
    change.extraData = logs;
    this.save();
    return change;
  }

  apply(ownerUid: number, bossId: number, buildId: bigint): boolean {
    if (!this.isHunting() || this.isHuntComplete()) return false;
    const cost = this.getHuntCost();
    if (cost && !this.host.hasItem(cost.ExtraCost1Tid, cost.ExtraCost1Qty)) return false;
    this.huntPlayerUid = ownerUid;
    this.huntBossId = bossId;
    this.buildId = buildId;
    return true;
  }

  settle(_score: number, _stars: number): PlayerChangeInfo | null {
    if (this.huntBossId === 0 || this.huntPlayerUid === 0) return null;

    const change = new PlayerChangeInfo();
    const logs: TraceHuntLog[] = [];
    change.extraData = logs;

    if (this.huntPlayerUid === this.uid) {
      const cost = this.getHuntCost();
      if (cost) {
        if (!this.host.hasItem(cost.ExtraCost1Tid, cost.ExtraCost1Qty)) return null;
        this.host.removeItem(cost.ExtraCost1Tid, cost.ExtraCost1Qty, change);
      }

      const progress = 3500;
      logs.push(new TraceHuntLog(11, this.host.playerName, String(progress)));
      if (this.bossCreateTime === 0) {
        this.bossCreateTime = getCurrentServerTime();
        logs.push(new TraceHuntLog(17));
      }
      this.huntProgress = Math.min(this.huntProgress + progress, TRACE_HUNT_MAX_HUNT_PROGRESS);
      this.huntCount++;
      this.huntLogs.push(...logs);
      this.save();
    } else {
      return null;
    }

    this.addExp(50);
    this.host.addItem(TRACE_HUNT_TOKEN_ID, this.getRandomMedals(), change);
    return change;
  }

  private getOtherHuntPermitCost(): number {
    const control = this.getControlData();
    return control && control.OtherHuntCost1Qty > 0 ? control.OtherHuntCost1Qty : 1;
  }

  private isNpcBoss(bossId: number): boolean {
    for (const def of this.host.gameData.traceHuntNpcBossDataTable) {
      if (def.BossId === bossId) return true;
    }
    return false;
  }

  private isValidBoss(bossId: number): boolean {
    if (this.isNpcBoss(bossId)) return true;
    for (const control of this.host.gameData.traceHuntControlDataTable) {
      if (control.BossList.includes(bossId)) return true;
    }
    return false;
  }

  private grantAssistReward(bossId: number, costQty: number, change: PlayerChangeInfo): void {
    this.addHuntPermits(-costQty, 0, false);
    this.incrementAssistCount(bossId);
    this.assistCount++;
    this.addExp(50);
    this.host.addItem(TRACE_HUNT_TOKEN_ID, this.getRandomMedals(), change);
    this.save();
  }

  settleNpc(bossId: number, _difficulty: number, _score: number, star: number): PlayerChangeInfo | null {
    // shortcut: matches NPC bossId across all ControlIds without enforcing active controlId rotation
    if (!this.isNpcBoss(bossId)) return null;
    // shortcut: stars clamped without battle verification, upgrade when server-side battle scoring exists
    const clampedStar = Math.min(Math.max(star, 0), 7);
    const change = new PlayerChangeInfo();
    if (clampedStar >= 1) {
      const costQty = this.getOtherHuntPermitCost();
      if (this.huntPermits < costQty) return null;
      this.grantAssistReward(bossId, costQty, change);
    }
    change.success = true;
    return change;
  }

  sweep(
    ownerUid: number,
    bossId: number,
    _bossCreateTime: bigint,
    _difficulty: number
  ): PlayerChangeInfo | null {
    if (ownerUid === this.uid || !this.isValidBoss(bossId)) return null;
    const costQty = this.getOtherHuntPermitCost();
    if (this.huntPermits < costQty) return null;

    // shortcut: sweep grants assist rewards without mutating another player's live boss HP or validating bossCreateTime, upgrade when cross-player hunt state is implemented
    const change = new PlayerChangeInfo();
    this.grantAssistReward(bossId, costQty, change);
    change.success = true;
    return change;
  }

  claimReward(): PlayerChangeInfo | null {
    if (!this.isHuntComplete()) return null;
    this.incrementHuntCount(this.bossId);
    this.resetBoss();

    const control = this.getControlData();
    if (control) {
      for (const id of control.BossList) {
        if (!this.bosses.has(id)) {
          this.bossId = id;
          break;
        }
      }
    }

    this.addExp(100);
    this.save();
    return this.host.addItem(TRACE_HUNT_TOKEN_ID, this.getRandomMedals());
  }

  toProto(): TraceHuntInfo {
    return create(TraceHuntInfoSchema, {
      ControlID: this.controlId,
      Level: this.level,
      Exp: this.exp,
      BossID: this.bossId,
      BossCreateTime: BigInt(this.bossCreateTime),
      Build: create(UseBuildSchema, { BuildId: this.buildId, Type: 1 }),
      TraceProgress: this.traceProgress,
      HuntProgress: this.huntProgress,
      SelfHuntTimes: this.huntCount,
      BossCollections: [...this.bosses.values()].map((b) => b.toProto()),
      TraceLog: this.traceLogs.map((l) => l.toProto()),
      HuntLog: this.huntLogs.map((l) => l.toProto()),
    });
  }
}
