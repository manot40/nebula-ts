import { create } from '@bufbuild/protobuf';
import { computeQuestKey, type GameDoc, type QuestData } from '@nebula/model';
import { QuestProgressSchema, QuestSchema, type Quest } from '@nebula/proto/gen/Public_pb';
import { QuestType } from '@nebula/model';
import { ResetCycle, getCurrentServerTime, getNextResetTimeSeconds } from '@nebula/shared';

/** Ported from emu.nebula.game.quest.GameQuest. */
export class GameQuest {
  id = 0;
  type = 0;
  cond = 0;
  param = 0;
  curProgress = 0;
  maxProgress = 0;
  claimed = false;

  constructor(data?: QuestData) {
    if (!data) return;
    this.id = data.getId();
    this.type = data.getQuestType();
    this.cond = data.getCompleteCond();
    const params = data.getCompleteCondParams();
    this.maxProgress = params[0] ?? 0;
    this.param = params.length >= 2 ? (params[1] ?? 0) : 0;
  }

  getKey(): bigint {
    return computeQuestKey(this.type, this.id);
  }

  resetProgress(): void {
    this.curProgress = 0;
    this.claimed = false;
  }

  isComplete(): boolean {
    return this.curProgress >= this.maxProgress;
  }

  canClaim(): boolean {
    return this.isComplete() && !this.claimed;
  }

  private getStatus(): number {
    if (this.claimed) return 2;
    if (this.isComplete()) return 1;
    return 0;
  }

  refreshData(data: QuestData): boolean {
    const oldCond = this.cond;
    const oldMax = this.maxProgress;
    const oldParam = this.param;

    this.cond = data.getCompleteCond();
    const params = data.getCompleteCondParams();
    this.maxProgress = params.length > 0 ? (params[0] ?? 0) : 0;
    this.param = params.length > 1 ? (params[1] ?? 0) : 0;

    return oldCond !== this.cond || oldMax !== this.maxProgress || oldParam !== this.param;
  }

  addProgress(progress: number): boolean {
    if (this.isComplete() || progress <= 0) return false;
    const next = Math.min(this.curProgress + progress, this.maxProgress);
    if (next === this.curProgress) return false;
    this.curProgress = next;
    return true;
  }

  setProgress(progress: number): boolean {
    if (this.isComplete() || progress < 0) return false;
    const next = Math.min(progress, this.maxProgress);
    if (next === this.curProgress) return false;
    this.curProgress = next;
    return true;
  }

  trigger(condition: number, progress: number, param1: number, _param2: number): boolean {
    if (this.isComplete()) return false;
    if (this.cond !== condition) return false;
    if (this.param !== 0 && param1 !== this.param) return false;

    const next = Math.min(this.curProgress + progress, this.maxProgress);
    if (this.curProgress !== next) {
      this.curProgress = next;
      return true;
    }
    return false;
  }

  toDocument(): GameDoc {
    return {
      id: this.id,
      type: this.type,
      cond: this.cond,
      param: this.param,
      curProgress: this.curProgress,
      maxProgress: this.maxProgress,
      claimed: this.claimed,
    };
  }

  static fromDocument(doc: GameDoc): GameQuest {
    const q = new GameQuest();
    if (typeof doc.id === 'number') q.id = doc.id;
    if (typeof doc.type === 'number') q.type = doc.type;
    if (typeof doc.cond === 'number') q.cond = doc.cond;
    if (typeof doc.param === 'number') q.param = doc.param;
    if (typeof doc.curProgress === 'number') q.curProgress = doc.curProgress;
    if (typeof doc.maxProgress === 'number') q.maxProgress = doc.maxProgress;
    q.claimed = doc.claimed === true;
    return q;
  }

  toProto(dailyResetHour = 4): Quest {
    const expire = this.getExpireTime(dailyResetHour);
    return create(QuestSchema, {
      Id: this.id,
      Type: this.type,
      Status: this.getStatus(),
      Progress: [create(QuestProgressSchema, { Cur: this.curProgress, Max: this.maxProgress })],
      ...(expire > 0 ? { Expire: BigInt(expire) } : {}),
    });
  }

  private getExpireTime(dailyResetHour: number): number {
    const now = getCurrentServerTime();
    switch (this.type) {
      case QuestType.BattlePassDaily:
        return getNextResetTimeSeconds(ResetCycle.DAILY, now, dailyResetHour);
      case QuestType.BattlePassWeekly:
        return getNextResetTimeSeconds(ResetCycle.WEEKLY, now, dailyResetHour);
      default:
        return 0;
    }
  }
}
