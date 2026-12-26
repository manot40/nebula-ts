import { create } from '@bufbuild/protobuf';
import type { JointDrillLevelData } from '@nebula/model';
import { JointDrillSettleSchema, type JointDrillSettle } from '@nebula/proto/gen/PublicJointDrill_pb';
import { ItemParamMap } from '@nebula/shared';
import { PlayerChangeInfo } from '../player/player-change-info';

/** Ported from emu.nebula.game.jointdrill.JointDrillScore. */
export class JointDrillScore {
  fight = 0;
  hp = 0;
  difficulty = 0;
  total = 0;
  oldRank = 0;
  newRank = 0;
  change = new PlayerChangeInfo();
  rewards = new ItemParamMap();

  calculateScore(level: JointDrillLevelData, time: number): void {
    const clamped = Math.max(time, 0);
    const timePenalty = Math.trunc(level.getScorePerSec() * (clamped / 1000));
    this.difficulty = level.getLevelScore();
    this.hp = level.getBaseHpScore();
    this.fight = Math.max(level.getTimeScore() - timePenalty, 0);
    this.total = this.difficulty + this.hp + this.fight;
  }

  calculatePartialScore(level: JointDrillLevelData, dealtHp: number, totalHp: number): void {
    const ratio = totalHp > 0 && dealtHp > 0 ? Math.min(1, dealtHp / totalHp) : 0;
    const timePenalty = level.getScorePerSec() * Math.max(level.getBattleTime(), 0);
    this.difficulty = Math.trunc(level.getLevelScore() * ratio);
    this.hp = Math.trunc(level.getBaseHpScore() * ratio);
    this.fight = Math.trunc(Math.max(level.getTimeScore() * ratio - timePenalty, 0));
    this.total = this.difficulty + this.hp + this.fight;
  }

  toProto(): JointDrillSettle {
    return create(JointDrillSettleSchema, {
      FightScore: this.fight,
      DifficultyScore: this.difficulty,
      HpScore: this.hp,
      Old: this.oldRank,
      New: this.newRank,
      Change: this.change.toProto(),
    });
  }
}
