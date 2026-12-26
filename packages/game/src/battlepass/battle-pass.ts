import { create } from '@bufbuild/protobuf';
import {
  QuestType,
  type BattlePassRewardDef,
  type GameData,
  type GameDoc,
} from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import {
  BattlePassInfoSchema,
  type BattlePassInfo,
} from '@nebula/proto/gen/BattlePassInfoOuterClass_pb';
import { QuestSchema, QuestsSchema } from '@nebula/proto/gen/Public_pb';
import {
  BATTLE_PASS_ID,
  Bitset,
  ItemParamMap,
  ResetCycle,
  getCurrentServerTime,
  getNextResetTimeSeconds,
} from '@nebula/shared';
import { PlayerChangeInfo } from '../player/player-change-info';
import { GameQuest } from '../quest/game-quest';
import type { BattlePassManager } from './battle-pass-manager';

function toBitset(raw: unknown): Bitset {
  if (!Array.isArray(raw)) return new Bitset();
  return new Bitset(raw.map((v) => (typeof v === 'bigint' ? v : typeof v === 'number' ? BigInt(v) : 0n)));
}

function getActiveBattlePassId(gameData: GameData): number {
  const now = getCurrentServerTime();
  for (const data of gameData.battlePassDataTable) {
    if (now >= data.startTimeTimestamp && now <= data.endTimeTimestamp) {
      return data.ID;
    }
  }
  return BATTLE_PASS_ID;
}

/** Ported from emu.nebula.game.battlepass.BattlePass. */
export class BattlePass {
  uid: number;
  battlePassId: number;
  mode = 0;
  level = 0;
  exp = 0;
  expWeek = 0;
  basicReward = new Bitset();
  premiumReward = new Bitset();
  readonly quests = new Map<number, GameQuest>();

  constructor(private readonly manager: BattlePassManager) {
    this.uid = manager.host.uid;
    this.battlePassId = getActiveBattlePassId(manager.host.gameData);
  }

  initNew(): void {
    for (const data of this.manager.host.gameData.battlePassQuestDataTable) {
      this.quests.set(data.Id, new GameQuest(data));
    }
    this.save();
  }

  isPremium(): boolean {
    return this.mode > 0;
  }

  private getRewardData(level: number): BattlePassRewardDef | undefined {
    return this.manager.host.gameData.battlePassRewardDataTable.get((this.battlePassId << 16) + level);
  }

  setLevel(level: number): void {
    this.level = level;
    this.exp = 0;
  }

  getMaxExp(): number {
    return this.manager.host.gameData.battlePassLevelDataTable.get(this.level + 1)?.Exp ?? 0;
  }

  addExp(amount: number): void {
    let required = this.getMaxExp();
    this.exp += amount;
    while (this.exp >= required && required > 0) {
      this.level += 1;
      this.exp -= required;
      required = this.getMaxExp();
    }
  }

  checkSeasonRollover(): boolean {
    const activeId = getActiveBattlePassId(this.manager.host.gameData);
    if (this.battlePassId === activeId) return false;

    this.battlePassId = activeId;
    this.mode = 0;
    this.level = 0;
    this.exp = 0;
    this.expWeek = 0;
    this.basicReward.clear();
    this.premiumReward.clear();
    this.resetQuestsInternal(true);
    this.save();
    return true;
  }

  private getDeadlineTimestamp(): number {
    const data = this.manager.host.gameData.battlePassDataTable.get(this.battlePassId);
    const now = getCurrentServerTime();
    if (data && data.endTimeTimestamp > now) {
      return data.endTimeTimestamp;
    }
    return getNextResetTimeSeconds(ResetCycle.MONTHLY, now, this.manager.host.dailyResetHour);
  }

  hasClaimableQuest(): boolean {
    if (!this.manager.isUnlocked()) return false;
    if (!this.manager.host.gameData.battlePassLevelDataTable.get(this.level + 1)) return false;
    for (const q of this.quests.values()) {
      if (q.isComplete() && !q.claimed) return true;
    }
    return false;
  }

  hasClaimableReward(): boolean {
    if (!this.manager.isUnlocked()) return false;
    for (let i = 1; i <= this.level; i++) {
      if (!this.basicReward.isSet(i)) return true;
      if (this.isPremium() && !this.premiumReward.isSet(i)) return true;
    }
    return false;
  }

  getClientState(): number {
    let state = 0;
    if (this.hasClaimableQuest()) state |= 1;
    if (this.hasClaimableReward()) state |= 2;
    return state;
  }

  resetDailyQuests(resetWeekly: boolean): void {
    if (this.checkSeasonRollover()) return;
    this.resetQuestsInternal(resetWeekly);
    this.save();
  }

  private resetQuestsInternal(resetWeekly: boolean): void {
    for (const data of this.manager.host.gameData.battlePassQuestDataTable) {
      let q = this.quests.get(data.Id);
      if (!q) {
        q = new GameQuest(data);
        this.quests.set(data.Id, q);
      }
      if (!data.isDaily() && !resetWeekly) continue;
      q.resetProgress();
      this.syncQuest(q);
    }
    if (resetWeekly) this.expWeek = 0;
  }

  trigger(condition: number, progress: number, param1 = 0, param2 = 0): void {
    for (const q of this.quests.values()) {
      if (!q.trigger(condition, progress, param1, param2)) continue;
      this.syncQuest(q);
      this.manager.host.queueWrite(() =>
        this.manager.host.updateFields('battlepass', this.uid, {
          [`quests.${q.id}`]: q.toDocument(),
        })
      );
    }
  }

  private syncQuest(quest: GameQuest): void {
    if (!this.manager.host.hasSession() || !this.manager.isUnlocked()) return;
    this.manager.host.addNextPackage(
      NetMsgId.quest_change_notify,
      QuestSchema,
      quest.toProto(this.manager.host.dailyResetHour)
    );
  }

  receiveQuestReward(questId: number): BattlePass | null {
    const claimList: GameQuest[] = [];
    if (questId > 0) {
      const q = this.quests.get(questId);
      if (q && q.isComplete() && !q.claimed) claimList.push(q);
    } else {
      for (const q of this.quests.values()) {
        if (q.isComplete() && !q.claimed) claimList.push(q);
      }
    }
    if (claimList.length === 0) return null;

    let exp = 0;
    let expWeek = 0;
    for (const q of claimList) {
      const data = this.manager.host.gameData.battlePassQuestDataTable.get(q.id);
      if (!data) continue;
      q.claimed = true;
      exp += data.Exp;
      if (q.type === QuestType.BattlePassWeekly) expWeek += data.Exp;
    }

    if (exp > 0) this.addExp(exp);
    if (expWeek > 0) this.expWeek += expWeek;
    this.save();
    return this;
  }

  receiveReward(premium: boolean, levelId: number): PlayerChangeInfo | null {
    if (levelId <= 0 || levelId > this.level) return null;
    if (premium && !this.isPremium()) return null;

    const rewards = premium ? this.premiumReward : this.basicReward;
    if (rewards.isSet(levelId)) return null;

    rewards.setBit(levelId);
    this.save();

    const data = this.getRewardData(levelId);
    if (!data) return new PlayerChangeInfo();

    if (premium) {
      const premiumRewards = new ItemParamMap(data.premiumRewards.entries());
      if (this.mode >= 2 && data.hasLuxuryRewards()) {
        premiumRewards.add(data.luxuryRewards);
      }
      return this.manager.host.addItems(premiumRewards);
    }
    return this.manager.host.addItems(data.basicRewards);
  }

  receiveAllRewards(): PlayerChangeInfo | null {
    const rewards = new ItemParamMap();
    for (let i = 1; i <= this.level; i++) {
      const claimBasic = !this.basicReward.isSet(i);
      const claimPremium = this.isPremium() && !this.premiumReward.isSet(i);
      if (!claimBasic && !claimPremium) continue;

      const data = this.getRewardData(i);
      if (!data) continue;
      if (claimBasic) {
        this.basicReward.setBit(i);
        rewards.add(data.basicRewards);
      }
      if (claimPremium) {
        this.premiumReward.setBit(i);
        rewards.add(data.premiumRewards);
        if (this.mode >= 2 && data.hasLuxuryRewards()) {
          rewards.add(data.luxuryRewards);
        }
      }
    }
    if (rewards.size === 0) return null;
    this.save();
    return this.manager.host.addItems(rewards);
  }

  buyLevels(levels: number): PlayerChangeInfo | null {
    if (levels < 1) return null;
    const costItemId = 2;
    let totalCost = 0;
    let totalExp = 0;
    let affordable = 0;
    const balance = this.manager.host.getResourceCount(costItemId);

    for (let i = 1; i <= levels; i++) {
      const data = this.manager.host.gameData.battlePassLevelDataTable.get(this.level + i);
      if (!data) break;
      if (balance < totalCost + data.Qty) break;
      totalCost += data.Qty;
      totalExp += data.Exp;
      affordable++;
    }
    if (affordable === 0) return null;

    const change = new PlayerChangeInfo();
    if (totalCost > 0) {
      this.manager.host.addItem(costItemId, -totalCost, change);
    }
    this.addExp(totalExp);
    this.save();
    return change;
  }

  loadFromDocument(doc: GameDoc | null): void {
    this.quests.clear();
    if (!doc) {
      this.initNew();
      return;
    }
    if (typeof doc.battlePassId === 'number') this.battlePassId = doc.battlePassId;
    if (typeof doc.mode === 'number') this.mode = doc.mode;
    if (typeof doc.level === 'number') this.level = doc.level;
    if (typeof doc.exp === 'number') this.exp = doc.exp;
    if (typeof doc.expWeek === 'number') this.expWeek = doc.expWeek;
    this.basicReward = toBitset(doc.basicReward);
    this.premiumReward = toBitset(doc.premiumReward);
    if (doc.quests && typeof doc.quests === 'object' && !Array.isArray(doc.quests)) {
      for (const value of Object.values(doc.quests as GameDoc)) {
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          const q = GameQuest.fromDocument(value as GameDoc);
          this.quests.set(q.id, q);
        }
      }
    }
    this.checkSeasonRollover();
  }

  toDocument(): GameDoc {
    const questsObj: GameDoc = {};
    for (const [k, q] of this.quests.entries()) questsObj[String(k)] = q.toDocument();
    return {
      _id: this.uid,
      battlePassId: this.battlePassId,
      mode: this.mode,
      level: this.level,
      exp: this.exp,
      expWeek: this.expWeek,
      basicReward: this.basicReward,
      premiumReward: this.premiumReward,
      quests: questsObj,
    };
  }

  save(): void {
    this.manager.host.queueWrite(() =>
      this.manager.host.replaceOne('battlepass', this.uid, this.toDocument())
    );
  }

  toProto(): BattlePassInfo {
    if (!this.manager.isUnlocked()) {
      return create(BattlePassInfoSchema, {
        Id: 0,
        Level: 0,
        Mode: 0,
        Exp: 0,
        ExpThisWeek: 0,
        Deadline: 0n,
        BasicReward: new Uint8Array(0),
        PremiumReward: new Uint8Array(0),
      });
    }

    this.checkSeasonRollover();
    const daily = create(QuestsSchema, { List: [] });
    const weekly = create(QuestsSchema, { List: [] });
    for (const q of this.quests.values()) {
      if (q.type === QuestType.BattlePassDaily) daily.List.push(q.toProto(this.manager.host.dailyResetHour));
      else if (q.type === QuestType.BattlePassWeekly) weekly.List.push(q.toProto(this.manager.host.dailyResetHour));
    }

    return create(BattlePassInfoSchema, {
      Id: this.battlePassId,
      Level: this.level,
      Mode: this.mode,
      Exp: this.exp,
      ExpThisWeek: this.expWeek,
      Deadline: BigInt(this.getDeadlineTimestamp()),
      BasicReward: this.basicReward.toByteArray(),
      PremiumReward: this.premiumReward.toByteArray(),
      DailyQuests: daily,
      WeeklyQuests: weekly,
    });
  }
}
