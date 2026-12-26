import { create } from '@bufbuild/protobuf';
import {
  VampireSurvivorAreaInfoSchema,
  type VampireSurvivorAreaInfo,
} from '@nebula/proto/gen/VampireSurvivorSettle_pb';
import { VAMPIRE_SURVIVOR_BONUS_POWER } from '@nebula/shared';
import type { VampireSurvivorGame } from './vampire-survivor-game';

/** Ported from emu.nebula.game.vampire.VampireSurvivorArea. */
export class VampireSurvivorArea {
  time: number;
  score = 0;
  killCount: number[];
  killScore: number[];

  constructor(
    public readonly game: VampireSurvivorGame,
    time: number,
    killCount: readonly number[]
  ) {
    this.time = time;
    this.killCount = [...killCount];
    this.killScore = new Array<number>(killCount.length).fill(0);
    this.calcScore();
  }

  private calcScore(): void {
    const maxSize = 4 + VAMPIRE_SURVIVOR_BONUS_POWER.length * 2;
    if (this.killCount.length < maxSize) return;

    const data = this.game.data;
    this.killScore[0] = (this.killCount[0] ?? 0) * data.NormalScore1;
    this.killScore[1] = (this.killCount[1] ?? 0) * data.EliteScore1;
    this.killScore[2] = (this.killCount[2] ?? 0) * data.EliteScore1;
    this.killScore[3] = data.BossScore1;

    let offset = 4;
    for (let i = 0; i < VAMPIRE_SURVIVOR_BONUS_POWER.length; i++, offset++) {
      const bonusKill = this.killCount[offset] ?? 0;
      const bonusPower = VAMPIRE_SURVIVOR_BONUS_POWER[i]?.[1] ?? 100;
      const mod = (bonusPower - 100) / 100;
      this.killScore[offset] = Math.trunc(bonusKill * mod * data.NormalScore1);
    }

    for (let i = 0; i < VAMPIRE_SURVIVOR_BONUS_POWER.length; i++, offset++) {
      const bonusKill = this.killCount[offset] ?? 0;
      const bonusPower = VAMPIRE_SURVIVOR_BONUS_POWER[i]?.[1] ?? 100;
      const mod = (bonusPower - 100) / 100;
      this.killScore[offset] = Math.trunc(bonusKill * mod * data.EliteScore1);
    }

    let sum = 0;
    for (const s of this.killScore) sum += s;
    this.score = sum;
  }

  toProto(): VampireSurvivorAreaInfo {
    return create(VampireSurvivorAreaInfoSchema, {
      BossTime: this.time,
      Score: this.score,
      KillCount: [...this.killCount],
      KillScore: [...this.killScore],
    });
  }
}
