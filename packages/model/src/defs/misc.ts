import { ItemParamMap } from '@nebula/shared';
import { BaseDef } from './base';

/** Ported from emu.nebula.data.resources.WorldClassDef. */
export class WorldClassDef extends BaseDef {
  Id = 0;
  Exp = 0;
  Reward: string | null = null;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = this.Reward != null ? ItemParamMap.fromJsonString(this.Reward) : new ItemParamMap();
  }
}

/** Ported from emu.nebula.data.resources.DemonAdvanceDef. */
export class DemonAdvanceDef extends BaseDef {
  Id = 0;
  LevelRange: number[] = [];
  Item1 = 0;
  Qty1 = 0;
  Item2 = 0;
  Qty2 = 0;
  Item3 = 0;
  Qty3 = 0;
  Item4 = 0;
  Qty4 = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  getMaxLevel(): number {
    return this.LevelRange && this.LevelRange.length >= 2 ? (this.LevelRange[1] ?? 0) : 0;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.Item1 > 0 && this.Qty1 > 0) this.rewards.add(this.Item1, this.Qty1);
    if (this.Item2 > 0 && this.Qty2 > 0) this.rewards.add(this.Item2, this.Qty2);
    if (this.Item3 > 0 && this.Qty3 > 0) this.rewards.add(this.Item3, this.Qty3);
    if (this.Item4 > 0 && this.Qty4 > 0) this.rewards.add(this.Item4, this.Qty4);
  }
}

/** Ported from emu.nebula.data.resources.GuideGroupDef. */
export class GuideGroupDef extends BaseDef {
  Id = 0;
  IsActive = false;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.HandbookDef. */
export class HandbookDef extends BaseDef {
  Id = 0;
  Index = 0;
  Type = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.SignInDef. */
export class SignInDef extends BaseDef {
  Group = 0;
  Day = 0;
  ItemId = 0;
  ItemQty = 0;

  override getId(): number {
    return (this.Group << 16) + this.Day;
  }
}
