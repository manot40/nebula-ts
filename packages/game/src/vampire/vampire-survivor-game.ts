import { create } from '@bufbuild/protobuf';
import type { FateCardDef, GameData, VampireSurvivorDef } from '@nebula/model';
import {
  CardInfoSchema,
  UseBuildSchema,
  VampireSurvivorFateCardSelectSchema,
  VampireSurvivorLevelRewardSchema,
  type VampireSurvivorFateCardSelect,
  type VampireSurvivorLevelReward,
} from '@nebula/proto/gen/Public_pb';
import {
  VampireSceneInfoSchema,
  VampireSurvivorInfoRespSchema,
  type VampireSurvivorInfoResp,
} from '@nebula/proto/gen/VampireSurvivorInfo_pb';
import { WeightedList } from '@nebula/shared';
import { VampireSurvivorArea } from './vampire-survivor-area';
import type { VampireSurvivorManager } from './vampire-survivor-manager';

/** Ported from emu.nebula.game.vampire.VampireSurvivorGame. */
export class VampireSurvivorGame {
  builds: bigint[];
  cards = new Set<number>();
  rewardLevel = 0;
  rewards: number[] = [];
  extraRewards: number[] = [];
  areas: VampireSurvivorArea[] = [];
  private randomCards = new Set<FateCardDef>();

  constructor(
    public readonly manager: VampireSurvivorManager,
    public readonly data: VampireSurvivorDef,
    builds: readonly bigint[],
    gameData: GameData
  ) {
    this.builds = [...builds];
    this.cacheRandomCards(gameData);
    this.calcRewards();
    this.calcExtraRewards();
  }

  get id(): number {
    return this.data.Id;
  }

  getTotalScore(): number {
    let score = 0;
    for (const area of this.areas) score += area.score;
    return score;
  }

  isNewCard(id: number): boolean {
    return !this.manager.progress.fateCards.has(id);
  }

  private cacheRandomCards(gameData: GameData): void {
    this.randomCards = new Set();
    for (const id of this.data.FateCardBundle) {
      const bundle = gameData.starTowerBookFateCardBundleDataTable.get(id);
      if (!bundle) continue;
      for (const card of bundle.cards) this.randomCards.add(card);
    }
  }

  private getRandom(): WeightedList<number> {
    const random = new WeightedList<number>();
    for (const card of this.randomCards) {
      if (this.cards.has(card.Id)) continue;
      random.add(100, card.Id);
    }
    return random;
  }

  calcRewards(): void {
    this.rewards = [];
    this.rewardLevel++;
    const random = this.getRandom();
    if (random.size() === 0) return;
    const first = random.next();
    if (first !== undefined) this.rewards.push(first);
    const second = random.next();
    if (second !== undefined) this.rewards.push(second);
  }

  selectReward(index: number, _reRoll: boolean): number {
    if (index < 0 || index >= this.rewards.length) return -1;
    const cardId = this.rewards[index]!;
    this.cards.add(cardId);
    this.calcRewards();
    return cardId;
  }

  calcExtraRewards(): void {
    this.extraRewards = [];
    const pool: number[] = [];
    for (const card of this.randomCards) {
      if (!this.cards.has(card.Id)) pool.push(card.Id);
    }
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i]!;
      pool[i] = pool[j]!;
      pool[j] = tmp;
    }
    const count = Math.min(2, pool.length);
    for (let i = 0; i < count; i++) this.extraRewards.push(pool[i]!);
  }

  selectExtraReward(index: number, reRoll: boolean): number {
    if (reRoll) {
      // shortcut: allows unlimited free rerolls without charging coin cost, upgrade when reroll pricing table is wired
      this.calcExtraRewards();
      return 0;
    }
    if (index < 0 || index >= this.extraRewards.length) return -1;
    const cardId = this.extraRewards[index]!;
    this.cards.add(cardId);
    this.extraRewards = [];
    return cardId;
  }

  restart(): void {
    // shortcut: resets run card selection on restart without tracking per-half snapshot, upgrade when full mid-run persistence is implemented
    this.cards.clear();
    this.areas = [];
    this.rewardLevel = 0;
    this.calcRewards();
    this.calcExtraRewards();
  }

  calcRewardChest(_event: number, _number: number): number[] {
    const chest: number[] = [];
    for (let i = 0; i < 2; i++) {
      const random = this.getRandom();
      if (random.size() === 0) break;
      const cardId = random.next();
      if (cardId === undefined) break;
      this.cards.add(cardId);
      chest.push(cardId);
    }
    return chest;
  }

  settleArea(time: number, killCount: readonly number[]): VampireSurvivorArea {
    const area = new VampireSurvivorArea(this, time, killCount);
    this.areas.push(area);
    return area;
  }

  getRewardProto(): VampireSurvivorLevelReward {
    return create(VampireSurvivorLevelRewardSchema, {
      Level: this.rewardLevel,
      Pkg: {
        Cards: this.rewards.map((id) => create(CardInfoSchema, { Id: id, New: this.isNewCard(id) })),
      },
    });
  }

  getExtraRewardProto(): VampireSurvivorFateCardSelect {
    return create(VampireSurvivorFateCardSelectSchema, {
      Cards: this.extraRewards.map((id) => create(CardInfoSchema, { Id: id, New: this.isNewCard(id) })),
    });
  }

  toInfoProto(): VampireSurvivorInfoResp {
    const scenes = this.builds.map((buildId, i) => {
      const area = this.areas[i];
      return create(VampireSceneInfoSchema, {
        SceneType: i + 1,
        Build: create(UseBuildSchema, { BuildId: buildId, Type: 1 }),
        ...(area ? { Time: area.time, KillCount: [...area.killCount] } : {}),
      });
    });

    return create(VampireSurvivorInfoRespSchema, {
      Id: this.id,
      Reward: this.getRewardProto(),
      Scenes: scenes,
      FateCardIds: [...this.cards],
      // shortcut: ClientData left at proto defaults (Level=0) until mid-run level/effect snapshot persistence is added
      ClientData: {},
    });
  }
}
