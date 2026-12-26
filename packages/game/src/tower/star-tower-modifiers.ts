import { TOWER_COIN_ITEM_ID, randomRange } from '@nebula/shared';
import type { StarTowerGame } from './star-tower-game';

/** Ported from emu.nebula.game.tower.StarTowerModifiers. */
export class StarTowerModifiers {
  enableEndStrengthen: boolean;
  enableShopStrengthen: boolean;

  freeStrengthen: boolean;
  strengthenDiscount = 0;

  extraMaxPotentialLevel = 0;

  shopGoodsCount: number;
  shopRerollCount = 0;
  shopRerollPrice = 0;

  shopDiscountTier1: boolean;
  shopDiscountTier2: boolean;
  shopDiscountTier3: boolean;

  bonusStrengthenChance = 0;
  bonusPotentialChance = 0;
  bonusPotentialLevel = 0;

  potentialRerollCount = 0;
  potentialRerollDiscount = 0;

  battleSubNoteDropChance: number;
  bonusSubNoteChance = 0;
  bonusSubNotes = 0;
  bonusBossSubNotes = 0;

  bonusCoinChance = 0;
  bonusCoinCount = 0;

  battleNpcEventChance = 0;

  constructor(private readonly game: StarTowerGame) {
    const diff = game.getDifficulty();

    this.enableEndStrengthen = diff >= 2 && this.hasGrowthNode(10601);
    this.enableShopStrengthen = diff >= 4 && this.hasGrowthNode(20301);

    this.freeStrengthen = this.hasGrowthNode(10801);

    if (this.hasGrowthNode(30402)) this.strengthenDiscount = 60;
    else if (this.hasGrowthNode(30102)) this.strengthenDiscount = 30;

    if (this.hasGrowthNode(30301)) this.extraMaxPotentialLevel = 3;
    else if (this.hasGrowthNode(20601)) this.extraMaxPotentialLevel = 1;

    if (this.hasGrowthNode(20702)) this.shopGoodsCount = 8;
    else if (this.hasGrowthNode(20402)) this.shopGoodsCount = 6;
    else if (this.hasGrowthNode(10402)) this.shopGoodsCount = 4;
    else this.shopGoodsCount = 2;

    if (this.hasGrowthNode(20902)) this.shopRerollCount++;
    if (this.hasGrowthNode(30601)) this.shopRerollCount++;
    if (this.shopRerollCount > 0) this.shopRerollPrice = 100;

    this.shopDiscountTier1 = diff >= 3 && this.hasGrowthNode(20202);
    this.shopDiscountTier2 = diff >= 4 && this.hasGrowthNode(20502);
    this.shopDiscountTier3 = diff >= 5 && this.hasGrowthNode(20802);

    if (diff >= 7 && this.hasGrowthNode(30802)) this.bonusStrengthenChance = 0.3;
    else if (diff >= 6 && this.hasGrowthNode(30502)) this.bonusStrengthenChance = 0.2;
    else if (diff >= 6 && this.hasGrowthNode(30202)) this.bonusStrengthenChance = 0.1;

    if (diff >= 7 && this.hasGrowthNode(30901)) {
      this.bonusPotentialChance = 0.3;
      this.bonusPotentialLevel = 2;
    } else if (diff >= 7 && this.hasGrowthNode(30801)) {
      this.bonusPotentialChance = 0.2;
      this.bonusPotentialLevel = 1;
    } else if (diff >= 6 && this.hasGrowthNode(30201)) {
      this.bonusPotentialChance = 0.1;
      this.bonusPotentialLevel = 1;
    } else if (diff >= 5 && this.hasGrowthNode(20801)) {
      this.bonusPotentialChance = 0.05;
      this.bonusPotentialLevel = 1;
    }

    if (this.hasGrowthNode(20901)) this.potentialRerollCount += 1;

    if (this.hasGrowthNode(30702)) this.potentialRerollDiscount = 60;
    else if (this.hasGrowthNode(30401)) this.potentialRerollDiscount = 40;
    else if (this.hasGrowthNode(30101)) this.potentialRerollDiscount = 30;

    this.battleSubNoteDropChance = 1.0;
    if (diff >= 4 && this.hasGrowthNode(20401)) this.battleSubNoteDropChance += 0.6;
    else if (diff >= 3 && this.hasGrowthNode(20101)) this.battleSubNoteDropChance += 0.45;
    else if (diff >= 2 && this.hasGrowthNode(10401)) this.battleSubNoteDropChance += 0.3;
    else if (this.hasGrowthNode(10101)) this.battleSubNoteDropChance += 0.15;

    if (diff >= 6 && this.hasGrowthNode(30501)) {
      this.bonusSubNoteChance = 0.2;
      this.bonusSubNotes = 2;
    } else if (diff >= 4 && this.hasGrowthNode(20501)) {
      this.bonusSubNoteChance = 0.1;
      this.bonusSubNotes = 2;
    } else if (diff >= 3 && this.hasGrowthNode(20201)) {
      this.bonusSubNoteChance = 0.1;
      this.bonusSubNotes = 1;
    }

    if (diff >= 7 && this.hasGrowthNode(30701)) this.bonusBossSubNotes = 3;
    else if (diff >= 5 && this.hasGrowthNode(20701)) this.bonusBossSubNotes = 2;
    else if (diff >= 3 && this.hasGrowthNode(10701)) this.bonusBossSubNotes = 1;

    if (diff >= 3 && this.hasGrowthNode(10802)) {
      this.bonusCoinChance = 0.5;
      this.bonusCoinCount = 30;
    } else if (diff >= 2 && this.hasGrowthNode(10503)) {
      this.bonusCoinChance = 0.3;
      this.bonusCoinCount = 30;
    } else if (this.hasGrowthNode(10203)) {
      this.bonusCoinChance = 0.1;
      this.bonusCoinCount = 10;
    }

    if (diff >= 4 && this.hasGrowthNode(20503)) this.battleNpcEventChance = 0.3;
    else if (diff >= 3 && this.hasGrowthNode(10901)) this.battleNpcEventChance = 0.2;
  }

  hasGrowthNode(nodeId: number): boolean {
    return this.game.manager.hasGrowthNode(nodeId);
  }

  getStartingCoin(): number {
    let coin = 0;
    if (this.hasGrowthNode(10103)) coin += 50;
    if (this.hasGrowthNode(10403)) coin += 100;
    if (this.hasGrowthNode(10702)) coin += 200;
    return coin;
  }

  getStartingSubNotes(): number {
    return this.hasGrowthNode(10102) ? 3 : 0;
  }

  addStartingItems(): void {
    const coin = this.getStartingCoin();
    if (coin > 0) this.game.res.add(TOWER_COIN_ITEM_ID, coin);
    const subNotes = this.getStartingSubNotes();
    for (let i = 0; i < subNotes; i++) {
      this.game.items.add(this.game.getRandomSubNoteId(), 1);
    }
  }

  consumeShopReroll(): void {
    this.shopRerollCount = Math.max(this.shopRerollCount - 1, 0);
  }

  calculateTickets(): number {
    const diff = this.game.getDifficulty();
    let tickets = 50 + randomRange(diff * 50, diff * 100);
    if (this.hasGrowthNode(20403)) tickets = Math.trunc(tickets * 2);
    else if (this.hasGrowthNode(20102)) tickets = Math.trunc(tickets * 1.6);
    else if (this.hasGrowthNode(10501)) tickets = Math.trunc(tickets * 1.3);
    return tickets;
  }
}
