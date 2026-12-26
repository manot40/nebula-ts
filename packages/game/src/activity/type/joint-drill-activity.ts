import { create } from '@bufbuild/protobuf';
import type { ActivityDef, GameDoc, JointDrillControlDef, JointDrillLevelData } from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import {
  JointDrillBossHpSchema,
  JointDrillCharSchema,
  JointDrillLevelSchema,
  JointDrillTeamSchema,
  type JointDrillBossHp,
  type JointDrillTeam,
} from '@nebula/proto/gen/PublicJointDrill_pb';
import { ActivityQuestSchema } from '@nebula/proto/gen/Public_pb';
import {
  JOINT_DRILL_TICKET_ID,
  ItemParamMap,
  UNLIMITED_STOCK,
  getCurrentServerTime,
} from '@nebula/shared';
import type { ActivityManager } from '../activity-manager';
import { GameActivity } from '../game-activity';
import { JointDrillBuild, type StarTowerBuildSnapshot } from '../../jointdrill/joint-drill-build';
import { JointDrillQuest } from '../../jointdrill/joint-drill-quest';
import { JointDrillRankEntry } from '../../jointdrill/joint-drill-rank-entry';
import { JointDrillScore } from '../../jointdrill/joint-drill-score';
import { PlayerChangeInfo } from '../../player/player-change-info';

const INT32_MAX = UNLIMITED_STOCK;
const DAY_SECONDS = 86_400;

function readBossHpMap(proto: readonly JointDrillBossHp[] | undefined): Map<number, bigint> {
  const map = new Map<number, bigint>();
  if (proto) {
    for (const entry of proto) {
      map.set(entry.Id, entry.Hp > 0n ? entry.Hp : 0n);
    }
  }
  return map;
}

/** Ported from emu.nebula.game.activity.type.JointDrillActivity. */
export class JointDrillActivity extends GameActivity {
  readonly activityKind = 'JointDrillActivity';
  passedLevels = new Map<number, number>();
  totalScore = 0;
  private questsMap: Map<number, JointDrillQuest> | null = null;

  private controlCache: JointDrillControlDef | null = null;
  level: JointDrillLevelData | null = null;
  build: StarTowerBuildSnapshot | null = null;
  simulate = false;
  runStartTime = 0;

  floor = 0;
  bossHp = 0n;
  bossHpMax = 0n;
  bossHps: Map<number, bigint> | null = null;
  bossHpMaxes: Map<number, bigint> | null = null;
  record: Uint8Array | null = null;

  private snapshotFloor = 0;
  private snapshotBossHp = 0n;
  private snapshotBossHpMax = 0n;
  private snapshotBossHps: Map<number, bigint> | null = null;
  private snapshotBossHpMaxes: Map<number, bigint> | null = null;
  private snapshotRecord: Uint8Array | null = null;

  private lastTime = 0;
  private lastDamage = 0;
  teams: JointDrillBuild[] = [];

  private checkedDatabase = false;
  private ranking: JointDrillRankEntry | null = null;

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
    const tickets = manager.host.getResourceCount(JOINT_DRILL_TICKET_ID);
    if (tickets < 3) {
      manager.host.addItem(JOINT_DRILL_TICKET_ID, 3 - tickets);
    }
  }

  get quests(): Map<number, JointDrillQuest> {
    if (!this.questsMap) {
      const map = new Map<number, JointDrillQuest>();
      const control = this.getControl();
      if (control) {
        for (const data of this.manager.host.gameData.jointDrillQuestDataTable) {
          if (data.GroupId !== control.DrillQuestGroupId) continue;
          map.set(data.Id, new JointDrillQuest(data));
        }
      }
      this.questsMap = map;
    }
    return this.questsMap;
  }

  getControl(): JointDrillControlDef | undefined {
    if (!this.controlCache) {
      this.controlCache = this.manager.host.gameData.jointDrillControlDataTable.get(this.id) ?? null;
    }
    return this.controlCache ?? undefined;
  }

  isForceOpen(): boolean {
    return this.manager.host.config.serverOptions.finaleEchoingForceOpen;
  }

  isUnlockAll(): boolean {
    return this.manager.host.config.serverOptions.finaleEchoingUnlockAll;
  }

  override getStartTime(): number {
    if (this.isForceOpen() || this.data.startTimeSec <= 0) {
      return getCurrentServerTime() - 2 * DAY_SECONDS;
    }
    return this.data.startTimeSec;
  }

  override getEndTime(): number {
    if (this.isForceOpen()) {
      return getCurrentServerTime() + 30 * DAY_SECONDS;
    }
    if (this.data.endTimeSec > 0) return this.data.endTimeSec;
    const challengeEnd = this.manager.host.jointDrillModule.getChallengeEnd(this.id);
    if (challengeEnd > 0) return challengeEnd;
    return getCurrentServerTime() + 30 * DAY_SECONDS;
  }

  isChallengeOpen(): boolean {
    if (this.isForceOpen()) return true;
    const now = getCurrentServerTime();
    const start = this.manager.host.jointDrillModule.getChallengeStart(this.id);
    const end = this.manager.host.jointDrillModule.getChallengeEnd(this.id);
    if (start <= 0 || end <= 0) return now >= this.getStartTime() && now < this.getEndTime();
    return now >= start && now < end;
  }

  isActivityOpen(): boolean {
    if (this.isForceOpen()) return true;
    const now = getCurrentServerTime();
    return now >= this.getStartTime() && now < this.getEndTime();
  }

  private inSeasonGroup(level: JointDrillLevelData): boolean {
    const control = this.getControl();
    return !control || control.DrillLevelGroupId === level.getDrillLevelGroupId();
  }

  getLevelIds(): number[] {
    const ids: number[] = [];
    const control = this.getControl();
    if (control?.isMode2()) {
      for (const def of this.manager.host.gameData.jointDrill2LevelDataTable) {
        if (this.inSeasonGroup(def)) ids.push(def.getId());
      }
    } else {
      for (const def of this.manager.host.gameData.jointDrillLevelDataTable) {
        if (this.inSeasonGroup(def)) ids.push(def.getId());
      }
    }
    ids.sort((a, b) => a - b);
    return ids;
  }

  getLevelData(levelId: number): JointDrillLevelData | null {
    const control = this.getControl();
    if (control?.isMode2()) {
      const mode2 = this.manager.host.gameData.jointDrill2LevelDataTable.get(levelId);
      return mode2 && this.inSeasonGroup(mode2) ? mode2 : null;
    }
    const mode1 = this.manager.host.gameData.jointDrillLevelDataTable.get(levelId);
    return mode1 && this.inSeasonGroup(mode1) ? mode1 : null;
  }

  private getTotalBossHp(): bigint {
    if (this.bossHpMaxes && this.bossHpMaxes.size > 0) {
      let total = 0n;
      for (const hp of this.bossHpMaxes.values()) if (hp > 0n) total += hp;
      return total;
    }
    return this.bossHpMax > 0n ? this.bossHpMax : 0n;
  }

  private getDealtBossHp(): bigint {
    if (this.bossHpMaxes && this.bossHpMaxes.size > 0) {
      let total = 0n;
      let remaining = 0n;
      for (const [id, maxRaw] of this.bossHpMaxes.entries()) {
        const max = maxRaw > 0n ? maxRaw : 0n;
        const curRaw = this.bossHps?.get(id) ?? max;
        const cur = curRaw < 0n ? 0n : curRaw > max ? max : curRaw;
        total += max;
        remaining += cur;
      }
      return total > remaining ? total - remaining : 0n;
    }
    if (this.bossHpMax > 0n) {
      const cur = this.bossHp < 0n ? 0n : this.bossHp > this.bossHpMax ? this.bossHpMax : this.bossHp;
      return this.bossHpMax - cur;
    }
    return 0n;
  }

  private captureSnapshot(): void {
    this.snapshotFloor = this.floor;
    this.snapshotBossHp = this.bossHp;
    this.snapshotBossHpMax = this.bossHpMax;
    this.snapshotBossHps = this.bossHps ? new Map(this.bossHps) : null;
    this.snapshotBossHpMaxes = this.bossHpMaxes ? new Map(this.bossHpMaxes) : null;
    this.snapshotRecord = this.record ? new Uint8Array(this.record) : null;
  }

  reset(): void {
    this.level = null;
    this.build = null;
    this.simulate = false;
    this.runStartTime = 0;
    this.teams = [];

    this.floor = 0;
    this.bossHp = 0n;
    this.bossHpMax = 0n;
    this.bossHps = null;
    this.bossHpMaxes = null;
    this.record = null;

    this.snapshotFloor = 0;
    this.snapshotBossHp = 0n;
    this.snapshotBossHpMax = 0n;
    this.snapshotBossHps = null;
    this.snapshotBossHpMaxes = null;
    this.snapshotRecord = null;

    this.lastTime = 0;
    this.lastDamage = 0;
  }

  async loadRankEntry(): Promise<JointDrillRankEntry | null> {
    if (!this.ranking && !this.checkedDatabase) {
      const doc = await this.manager.host.gameStore.findOne('joint_drill_rank', {
        _id: this.manager.host.uid,
      });
      this.ranking = doc ? JointDrillRankEntry.fromDocument(doc) : null;
      this.checkedDatabase = true;
    }
    return this.ranking;
  }

  getRankEntry(): JointDrillRankEntry | null {
    return this.ranking;
  }

  inProgress(): boolean {
    return this.level !== null;
  }

  apply(
    levelId: number,
    buildId: bigint,
    simulate: boolean,
    bossHp: bigint,
    bossHpMax: bigint
  ): PlayerChangeInfo | null {
    if (this.inProgress()) return null;
    const level = this.getLevelData(levelId);
    const build = this.manager.host.getBuildById(buildId);
    if (!level || !build) return null;
    if (!this.isChallengeOpen()) return null;

    if (
      !simulate &&
      !this.isUnlockAll() &&
      level.getPreLevelId() > 0 &&
      !this.passedLevels.has(level.getPreLevelId())
    ) {
      return null;
    }

    let change: PlayerChangeInfo;
    if (!simulate) {
      if (!this.manager.host.hasItem(JOINT_DRILL_TICKET_ID, 1)) return null;
      change = this.manager.host.removeItem(JOINT_DRILL_TICKET_ID, 1);
    } else {
      change = new PlayerChangeInfo();
    }

    this.level = level;
    this.build = build;
    this.simulate = simulate;
    this.runStartTime = getCurrentServerTime();
    this.teams = [];
    this.floor = 1;
    this.bossHp = bossHp > 0n ? bossHp : 0n;
    this.bossHpMax = bossHpMax > 0n ? bossHpMax : 0n;
    this.bossHps = null;
    this.bossHpMaxes = null;
    this.record = null;
    this.lastTime = 0;
    this.lastDamage = 0;
    this.captureSnapshot();
    return change;
  }

  applyMode2(
    levelId: number,
    buildId: bigint,
    simulate: boolean,
    bossHps: readonly JointDrillBossHp[],
    bossHpMaxes: readonly JointDrillBossHp[]
  ): PlayerChangeInfo | null {
    const change = this.apply(levelId, buildId, simulate, 0n, 0n);
    if (!change) return null;
    this.bossHps = readBossHpMap(bossHps);
    this.bossHpMaxes = readBossHpMap(bossHpMaxes);
    this.captureSnapshot();
    return change;
  }

  syncState(
    floor: number,
    bossHp: bigint,
    bossHpMax: bigint,
    time: number,
    damage: number,
    record: Uint8Array
  ): boolean {
    if (!this.inProgress()) return false;
    if (floor > 0) this.floor = floor;
    this.bossHp = bossHp > 0n ? bossHp : 0n;
    if (bossHpMax > 0n) this.bossHpMax = bossHpMax;
    this.storeRunState(time, damage, record);
    return true;
  }

  syncStateMode2(
    floor: number,
    bossHps: readonly JointDrillBossHp[],
    bossHpMaxes: readonly JointDrillBossHp[],
    time: number,
    damage: number,
    record: Uint8Array
  ): boolean {
    if (!this.inProgress()) return false;
    if (floor > 0) this.floor = floor;
    if (bossHps.length > 0) this.bossHps = readBossHpMap(bossHps);
    if (bossHpMaxes.length > 0) this.bossHpMaxes = readBossHpMap(bossHpMaxes);
    this.storeRunState(time, damage, record);
    return true;
  }

  syncGiveUpState(
    floor: number,
    bossHps: readonly JointDrillBossHp[],
    time: number,
    damage: number,
    record: Uint8Array
  ): boolean {
    if (!this.inProgress()) return false;
    if (floor > 0) this.floor = floor;
    if (bossHps.length > 0) {
      if (!this.bossHps) this.bossHps = new Map();
      for (const entry of bossHps) {
        this.bossHps.set(entry.Id, entry.Hp > 0n ? entry.Hp : 0n);
      }
    }
    this.storeRunState(time, damage, record);
    return true;
  }

  private storeRunState(time: number, damage: number, record: Uint8Array): void {
    this.lastTime = Math.max(time, 0);
    this.lastDamage = Math.max(damage, 0);
    if (record.length > 0) this.record = new Uint8Array(record);
  }

  retreat(): boolean {
    if (!this.inProgress()) return false;
    this.floor = this.snapshotFloor;
    this.bossHp = this.snapshotBossHp;
    this.bossHpMax = this.snapshotBossHpMax;
    this.bossHps = this.snapshotBossHps ? new Map(this.snapshotBossHps) : null;
    this.bossHpMaxes = this.snapshotBossHpMaxes ? new Map(this.snapshotBossHpMaxes) : null;
    this.record = this.snapshotRecord ? new Uint8Array(this.snapshotRecord) : null;
    this.build = null;
    this.lastTime = 0;
    this.lastDamage = 0;
    return true;
  }

  async settleLoss(): Promise<JointDrillScore | null> {
    return this.settle(this.lastTime, this.lastDamage, false);
  }

  async settle(time: number, damage: number, win: boolean): Promise<JointDrillScore | null> {
    if (!this.inProgress() || !this.level) return null;
    const level = this.level;
    const score = new JointDrillScore();

    if (win) {
      score.calculateScore(level, time);
    } else {
      score.calculatePartialScore(level, Number(this.getDealtBossHp()), Number(this.getTotalBossHp()));
    }

    if (this.build) {
      this.teams.push(new JointDrillBuild(this.build, time, damage));
    }

    if (!this.simulate) {
      let dirty = false;
      if (score.total > 0) {
        this.totalScore = Math.min(this.totalScore + score.total, INT32_MAX);
        dirty = true;
      }

      if (win) {
        const isFirstClear = !this.passedLevels.has(level.getId());
        const currentScore = this.passedLevels.get(level.getId()) ?? 0;
        if (isFirstClear || score.total > currentScore) {
          this.passedLevels.set(level.getId(), score.total);
          dirty = true;
        }

        if (this.teams.length > 0 && score.total > 0) {
          const module = this.manager.host.jointDrillModule;
          let entry = await this.loadRankEntry();
          const prevRankScore = entry && entry.activityId === this.id ? entry.score : 0;

          if (score.total > prevRankScore) {
            const oldRank = (await module.getRankPosition(this.manager.host.uid, this.id)).rank;
            if (!entry) {
              entry = new JointDrillRankEntry(this.manager.host.uid, this.id);
              this.ranking = entry;
            }
            entry.settle(
              this.manager.host.getRankPlayerView(),
              this.manager.host.gameData,
              this.teams,
              this.id,
              score.total
            );
            await this.manager.host.gameStore.replaceOne(
              'joint_drill_rank',
              entry.playerUid,
              entry.toDocument()
            );
            module.invalidateRanking();
            const newRank = (await module.getRankPosition(this.manager.host.uid, this.id)).rank;
            score.oldRank = oldRank;
            score.newRank = newRank;
          }
        }

        if (isFirstClear) score.rewards.add(level.getFirstRewards().generate());
        score.rewards.add(level.getRewards().generate());
        this.manager.host.addItems(score.rewards, score.change);
      }

      if (dirty) this.save();
      if (score.total > 0) this.notifyUnclaimedQuests();
    }

    this.reset();
    return score;
  }

  continueDrill(buildId: bigint): boolean {
    if (!this.inProgress() || !this.level) return false;
    const maxTeams = this.level.getMaxBattleNum() > 0 ? this.level.getMaxBattleNum() : 3;
    if (this.teams.length >= maxTeams) return false;

    const build = this.manager.host.getBuildById(buildId);
    if (!build) return false;

    for (const team of this.teams) {
      if (team.build.uid === build.uid) return false;
      for (const charId of team.build.charIds) {
        if (build.charIds.includes(charId)) return false;
      }
    }

    this.build = build;
    this.lastTime = 0;
    this.lastDamage = 0;
    this.captureSnapshot();
    return true;
  }

  giveup(time: number, damage: number): JointDrillScore | null {
    if (!this.inProgress() || !this.build || !this.level) return null;
    const score = new JointDrillScore();
    score.calculatePartialScore(this.level, Number(this.getDealtBossHp()), Number(this.getTotalBossHp()));
    this.teams.push(new JointDrillBuild(this.build, time, damage));
    this.build = null;
    this.captureSnapshot();
    return score;
  }

  sweep(levelId: number, count: number): PlayerChangeInfo | null {
    if (!this.isChallengeOpen() || count <= 0) return null;
    if (!this.isUnlockAll() && !this.passedLevels.has(levelId)) return null;
    if (!this.manager.host.hasItem(JOINT_DRILL_TICKET_ID, count)) return null;

    const level = this.getLevelData(levelId);
    if (!level) return null;

    const change = new PlayerChangeInfo();
    const totalRewards = new ItemParamMap();
    const list: ItemParamMap[] = [];
    this.manager.host.removeItem(JOINT_DRILL_TICKET_ID, count, change);

    for (let i = 0; i < count; i++) {
      const rewards = level.getRewards().generate();
      totalRewards.add(rewards);
      list.push(rewards);
    }

    this.manager.host.addItems(totalRewards, change);
    const bestScore = this.passedLevels.get(levelId) ?? 0;
    if (bestScore > 0) {
      this.totalScore = Math.min(this.totalScore + bestScore * count, INT32_MAX);
      this.save();
      this.notifyUnclaimedQuests();
    }

    change.extraData = list;
    return change;
  }

  claimQuests(): PlayerChangeInfo | null {
    if (!this.isActivityOpen()) return null;

    const claimable: JointDrillQuest[] = [];
    const totalRewards = new ItemParamMap();

    for (const quest of this.quests.values()) {
      if (quest.claimed || !quest.isComplete(this.totalScore)) continue;
      const data = this.manager.host.gameData.jointDrillQuestDataTable.get(quest.id);
      if (!data) continue;
      claimable.push(quest);
      totalRewards.add(data.rewards);
    }

    if (claimable.length === 0) return null;
    const change = this.manager.host.addItems(totalRewards);

    for (const quest of claimable) {
      quest.claimed = true;
      this.manager.host.addNextPackage(
        NetMsgId.activity_quest_change_notify,
        ActivityQuestSchema,
        quest.toProto(this.id, this.totalScore)
      );
    }

    this.save();
    return change;
  }

  private notifyUnclaimedQuests(): void {
    for (const quest of this.quests.values()) {
      if (!quest.claimed) {
        this.manager.host.addNextPackage(
          NetMsgId.activity_quest_change_notify,
          ActivityQuestSchema,
          quest.toProto(this.id, this.totalScore)
        );
      }
    }
  }

  override onLogin(): void {
    const entry = this.ranking;
    if (!entry || entry.activityId === 0 || entry.activityId === this.id) return;
    entry.resetForSeason(this.id);
    const doc = entry.toDocument();
    this.manager.host.queueWrite(() =>
      this.manager.host.gameStore.replaceOne('joint_drill_rank', entry.playerUid, doc)
    );
    this.passedLevels.clear();
    this.totalScore = 0;
    this.questsMap = null;
    this.reset();
    this.save();
  }

  loadFromDocument(doc: GameDoc): void {
    if (doc.passedLevels && typeof doc.passedLevels === 'object' && !Array.isArray(doc.passedLevels)) {
      this.passedLevels = new Map();
      for (const [k, v] of Object.entries(doc.passedLevels as GameDoc)) {
        const id = Number(k);
        if (Number.isInteger(id) && typeof v === 'number') this.passedLevels.set(id, v);
      }
    }
    if (typeof doc.totalScore === 'number') this.totalScore = doc.totalScore;
    if (doc.quests && typeof doc.quests === 'object' && !Array.isArray(doc.quests)) {
      const map = new Map<number, JointDrillQuest>();
      for (const [k, v] of Object.entries(doc.quests as GameDoc)) {
        const id = Number(k);
        if (Number.isInteger(id) && v && typeof v === 'object' && !Array.isArray(v)) {
          map.set(id, JointDrillQuest.fromDocument(v as GameDoc));
        }
      }
      this.questsMap = map;
    }
  }

  toDocument(): GameDoc {
    const passedLevels: GameDoc = {};
    for (const [k, v] of this.passedLevels.entries()) passedLevels[String(k)] = v;
    const quests: GameDoc = {};
    for (const [k, v] of this.quests.entries()) quests[String(k)] = v.toDocument();
    return {
      _t: this.activityKind,
      id: this.id,
      passedLevels,
      totalScore: this.totalScore,
      quests,
    };
  }

  private encodeTeam(team: JointDrillBuild): JointDrillTeam {
    const view = this.manager.host.getRankPlayerView();
    const chars = [];
    for (const charId of team.build.charIds) {
      const level = view.getCharacterLevel(charId);
      if (level !== undefined) {
        chars.push(create(JointDrillCharSchema, { CharId: charId, CharLevel: level }));
      }
    }
    return create(JointDrillTeamSchema, {
      BuildId: BigInt(team.build.uid),
      BuildScore: team.build.score,
      Damage: team.damage,
      Time: team.time,
      Chars: chars,
    });
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    const control = this.getControl();
    const meta = {
      $typeName: 'proto.JointDrillMeta' as const,
      StartTime: BigInt(this.inProgress() ? this.runStartTime : 0),
      TotalScore: this.totalScore,
      ...(this.inProgress() && this.level
        ? {
            LevelId: this.level.getId(),
            Floor: this.floor,
            Simulate: this.simulate,
            Teams: this.teams.map((t) => this.encodeTeam(t)),
          }
        : {}),
    };

    const mode = control?.isMode2()
      ? {
          case: 'Mode2' as const,
          value: {
            $typeName: 'proto.Mode2Meta' as const,
            BossHps: this.bossHps
              ? [...this.bossHps.entries()].map(([Id, Hp]) => create(JointDrillBossHpSchema, { Id, Hp }))
              : [],
            BossHpMaxes: this.bossHpMaxes
              ? [...this.bossHpMaxes.entries()].map(([Id, Hp]) => create(JointDrillBossHpSchema, { Id, Hp }))
              : [],
            ...(this.record ? { Record: this.record } : {}),
          },
        }
      : {
          case: 'Mode1' as const,
          value: {
            $typeName: 'proto.Mode1Meta' as const,
            ...(this.bossHpMax > 0n ? { BossHp: this.bossHp, BossHpMax: this.bossHpMax } : {}),
            ...(this.record ? { Record: this.record } : {}),
          },
        };

    const passedLevels = this.isUnlockAll()
      ? this.getLevelIds().map((levelId) =>
          create(JointDrillLevelSchema, { LevelId: levelId, Score: this.passedLevels.get(levelId) ?? 0 })
        )
      : [...this.passedLevels.entries()].map(([LevelId, Score]) =>
          create(JointDrillLevelSchema, { LevelId, Score })
        );

    const quests = [...this.quests.values()].sort((a, b) => a.order - b.order);

    msg.Activity = {
      case: 'JointDrill',
      value: {
        $typeName: 'proto.ActivityJointDrill',
        Meta: meta,
        Mode: mode,
        PassedLevels: passedLevels,
        Quests: quests.map((q) => q.toProto(this.id, this.totalScore)),
      },
    };
  }
}
