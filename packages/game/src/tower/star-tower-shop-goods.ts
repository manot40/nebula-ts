import type { StarTowerGame } from './star-tower-game';

/** Ported from emu.nebula.game.tower.StarTowerShopGoods. */
export class StarTowerShopGoods {
  discount = 0;
  charPos = 0;
  sold = false;

  constructor(
    public readonly type: number,
    public readonly idx: number,
    public readonly goodsId: number,
    private readonly basePrice: number
  ) {}

  markAsSold(): void {
    this.sold = true;
  }

  setCharPos(charPos: number): void {
    this.charPos = charPos;
  }

  hasDiscount(): boolean {
    return this.discount > 0;
  }

  applyDiscount(percentage: number): void {
    this.discount = Math.ceil(this.basePrice * (1.0 - percentage));
  }

  getPrice(): number {
    return this.basePrice - this.discount;
  }

  getDisplayPrice(): number {
    return this.basePrice;
  }

  getCount(): number {
    if (this.type === 2) {
      return this.idx === 8 ? 15 : 5;
    }
    return 1;
  }

  getCharId(game: StarTowerGame): number {
    if (this.charPos === 0) return 0;
    return game.charIds[this.charPos - 1] ?? 0;
  }
}
