import { create, type DescMessage, type MessageShape } from '@bufbuild/protobuf';
import type { GameData, GameDoc } from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import type { UseBuild } from '@nebula/proto/gen/Public_pb';
import { VampireTalentDetailRespSchema } from '@nebula/proto/gen/VampireTalentDetail_pb';
import type { Bitset } from '@nebula/shared';
import { AchievementCondition } from '../achievement/achievement-condition';
import type { PlayerProgress } from '../player/player-progress';
import { VampireSurvivorGame } from './vampire-survivor-game';
import { VampireSurvivorLog } from './vampire-survivor-log';

export interface VampireSurvivorHost {
  readonly uid: number;
  readonly gameData: GameData;
  readonly progress: PlayerProgress;
  getLevel(): number;
  hasBuild(buildId: bigint): boolean;
  queueWrite(fn: () => Promise<void>): void;
  updateFields(collection: string, id: number, fields: GameDoc): Promise<void>;
  addToSet(collection: string, id: number, field: string, value: unknown): Promise<void>;
  addNextPackage<Desc extends DescMessage>(msgId: number, schema: Desc, message: MessageShape<Desc>): void;
  trigger(cond: number, progress: number, param1?: number, param2?: number): void;
  updateVampireQuests(levelId: number, isWin: boolean, score: number, isSeason: boolean): void;
}

/** Ported from emu.nebula.game.vampire.VampireSurvivorManager. */
export class VampireSurvivorManager {
  game: VampireSurvivorGame | null = null;
  private vampireLogCache: Map<number, VampireSurvivorLog> | null = null;

  constructor(private readonly host: VampireSurvivorHost) {}

  get progress(): PlayerProgress {
    return this.host.progress;
  }

  get talents(): Bitset {
    return this.progress.vampireTalents;
  }

  getTalentPoints(): number {
    return this.progress.fateCards.size * 5;
  }

  getUsedTalentPoints(): number {
    let amount = 0;
    for (const talent of this.host.gameData.vampireTalentDataTable) {
      if (this.talents.isSet(talent.Id)) amount += talent.Point;
    }
    return amount;
  }

  unlockTalent(id: number): boolean {
    const talent = this.host.gameData.vampireTalentDataTable.get(id);
    if (!talent) return false;
    if (this.talents.isSet(talent.Id)) return false;

    if (talent.Prev.length > 0) {
      const hasPrev = talent.Prev.some((prev) => this.talents.isSet(prev));
      if (!hasPrev) return false;
    }

    const points = this.getTalentPoints() - this.getUsedTalentPoints();
    if (talent.Point > points) return false;

    this.talents.setBit(talent.Id);
    this.host.queueWrite(() =>
      this.host.updateFields('progress', this.host.uid, { vampireTalents: this.talents })
    );
    return true;
  }

  resetTalents(): void {
    if (this.talents.isEmpty()) return;
    this.talents.clear();
    this.host.queueWrite(() =>
      this.host.updateFields('progress', this.host.uid, { vampireTalents: this.talents })
    );
  }

  apply(levelId: number, builds: readonly UseBuild[]): VampireSurvivorGame | null {
    const data = this.host.gameData.vampireSurvivorDataTable.get(levelId);
    if (!data) return null;
    if (this.host.getLevel() < data.NeedWorldClass) return null;
    if (builds.length !== data.Mode) return null;

    const buildIds: bigint[] = [];
    for (const build of builds) {
      if (!this.host.hasBuild(build.BuildId)) return null;
      buildIds.push(build.BuildId);
    }

    this.game = new VampireSurvivorGame(this, data, buildIds, this.host.gameData);
    return this.game;
  }

  settle(isWin: boolean, score: number): void {
    if (!this.game) return;
    const game = this.game;

    this.updateSavedCards(game);
    this.host.updateVampireQuests(game.id, isWin, score, game.data.Type === 3);

    if (!isWin) return;

    const logs = this.getVampireLogs();
    let log = logs.get(game.id);
    if (!log) {
      log = new VampireSurvivorLog(game.id);
      logs.set(game.id, log);
    }

    if (score >= log.score || !log.passed) {
      log.passed = isWin;
      log.score = score;
      log.builds = [...game.builds];
      const doc = log.toDocument();
      const existing = this.progress.getExtraField('vampireLog');
      const container: GameDoc =
        existing && typeof existing === 'object' && !Array.isArray(existing) ? (existing as GameDoc) : {};
      container[String(game.id)] = doc;
      this.progress.setExtraField('vampireLog', container);
      this.host.queueWrite(() =>
        this.host.updateFields('progress', this.host.uid, { [`vampireLog.${game.id}`]: doc })
      );
    }

    this.game = null;
    this.host.trigger(AchievementCondition.VampireWithSpecificClearTotal, 1);
  }

  private getVampireLogs(): Map<number, VampireSurvivorLog> {
    if (this.vampireLogCache) return this.vampireLogCache;
    const map = new Map<number, VampireSurvivorLog>();
    const raw = this.progress.getExtraField('vampireLog');
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const [k, v] of Object.entries(raw as GameDoc)) {
        const id = Number(k);
        if (Number.isInteger(id) && v && typeof v === 'object' && !Array.isArray(v)) {
          map.set(id, VampireSurvivorLog.fromDocument(v as GameDoc));
        }
      }
    }
    this.vampireLogCache = map;
    return map;
  }

  private updateSavedCards(game: VampireSurvivorGame): void {
    const newCards: number[] = [];
    for (const card of game.cards) {
      if (this.progress.fateCards.has(card)) continue;
      this.progress.fateCards.add(card);
      newCards.push(card);
    }
    if (newCards.length === 0) return;

    this.host.queueWrite(() => this.host.addToSet('progress', this.host.uid, 'fateCards', newCards));
    this.host.addNextPackage(
      NetMsgId.vampire_survivor_talent_node_notify,
      VampireTalentDetailRespSchema,
      create(VampireTalentDetailRespSchema, {
        Nodes: this.talents.toBigEndianByteArray(),
        ActiveCount: this.progress.fateCards.size,
        ObtainCount: newCards.length,
      })
    );
  }
}
