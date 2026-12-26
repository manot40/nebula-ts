import { GOLD_ITEM_ID, ItemParamMap } from '@nebula/shared';
import { BaseDef } from './base';
import type { DataTable } from './data-table';
import { ElementType } from './enums';

export interface DiscsDefContext {
  discDataTable: DataTable<DiscDef>;
  secondarySkillGroups: Map<number, SecondarySkillDef[]>;
}

/** Ported from emu.nebula.data.resources.DiscDef. */
export class DiscDef extends BaseDef {
  Id = 0;
  Visible = false;
  Available = false;
  EET = 0;
  StrengthenGroupId = 0;
  PromoteGroupId = 0;
  TransformItemId = 0;
  MaxStarTransformItem: number[] = [];
  ReadReward: number[] = [];
  SecondarySkillGroupId1 = 0;
  SecondarySkillGroupId2 = 0;
  SubNoteSkillGroupId = 0;

  elementType?: ElementType | undefined;

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.elementType = ElementType.getByValue(this.EET);
  }
}

/** Ported from emu.nebula.data.resources.DiscStrengthenDef. */
export class DiscStrengthenDef extends BaseDef {
  Id = 0;
  Exp = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.DiscItemExpDef. */
export class DiscItemExpDef extends BaseDef {
  ItemId = 0;
  Exp = 0;

  override getId(): number {
    return this.ItemId;
  }
}

/** Ported from emu.nebula.data.resources.DiscPromoteDef (LOW). */
export class DiscPromoteDef extends BaseDef {
  Id = 0;
  Group = 0;
  AdvanceLvl = 0;
  ItemId1 = 0;
  Num1 = 0;
  ItemId2 = 0;
  Num2 = 0;
  ItemId3 = 0;
  Num3 = 0;
  ExpenseGold = 0;

  materials = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.materials = new ItemParamMap();
    if (this.ItemId1 > 0 && this.Num1 > 0) this.materials.add(this.ItemId1, this.Num1);
    if (this.ItemId2 > 0 && this.Num2 > 0) this.materials.add(this.ItemId2, this.Num2);
    if (this.ItemId3 > 0 && this.Num3 > 0) this.materials.add(this.ItemId3, this.Num3);
    if (this.ExpenseGold > 0) this.materials.add(GOLD_ITEM_ID, this.ExpenseGold);
  }
}

/** Ported from emu.nebula.data.resources.DiscPromoteLimitDef. */
export class DiscPromoteLimitDef extends BaseDef {
  Id = 0;
  Rarity = 0;
  Phase = 0;
  MaxLevel = 0;
  WorldClassLimit = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.SecondarySkillDef. */
export class SecondarySkillDef extends BaseDef {
  Id = 0;
  GroupId = 0;
  Score = 0;
  NeedSubNoteSkills: string | null = null;

  reqSubNotes = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  match(subNotes: ItemParamMap): boolean {
    for (const [reqId, reqCount] of this.reqSubNotes.entries()) {
      if (subNotes.get(reqId) < reqCount) {
        return false;
      }
    }
    return true;
  }

  override onLoad(gameData: DiscsDefContext): void {
    this.reqSubNotes = ItemParamMap.fromJsonString(this.NeedSubNoteSkills ?? '');
    let group = gameData.secondarySkillGroups.get(this.GroupId);
    if (!group) {
      group = [];
      gameData.secondarySkillGroups.set(this.GroupId, group);
    }
    group.push(this);
    this.NeedSubNoteSkills = null;
  }

  static calculateSecondarySkills(
    discIds: readonly number[],
    subNotes: ItemParamMap,
    gameData: DiscsDefContext
  ): Set<number> {
    const secondarySkills = new Set<number>();
    for (let i = 0; i < 3; i++) {
      const discId = discIds[i];
      if (discId === undefined) continue;
      const data = gameData.discDataTable.get(discId);
      if (!data) continue;

      const s1 = SecondarySkillDef.getSecondarySkill(subNotes, data.SecondarySkillGroupId1, gameData);
      if (s1 > 0) secondarySkills.add(s1);

      const s2 = SecondarySkillDef.getSecondarySkill(subNotes, data.SecondarySkillGroupId2, gameData);
      if (s2 > 0) secondarySkills.add(s2);
    }
    return secondarySkills;
  }

  private static getSecondarySkill(
    subNotes: ItemParamMap,
    groupId: number,
    gameData: DiscsDefContext
  ): number {
    if (groupId <= 0) return 0;
    const group = gameData.secondarySkillGroups.get(groupId);
    if (!group) return 0;

    for (let i = group.length - 1; i >= 0; i--) {
      const data = group[i]!;
      if (data.match(subNotes)) {
        return data.Id;
      }
    }
    return 0;
  }
}
