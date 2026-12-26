import { ItemParamMap, randomElement } from '@nebula/shared';
import { BaseDef } from './base';
import type { DataTable } from './data-table';
import type { ItemSubType, ItemType } from './enums';

export interface ItemsDefContext {
  itemDataTable: DataTable<ItemDef>;
  dropDataTable: DataTable<DropDef>;
  dropPackages: Map<number, number[]>;
}

/** Ported from emu.nebula.data.resources.ItemDef. */
export class ItemDef extends BaseDef {
  Id = 0;
  Title = '';
  Type = 0;
  Stype = 0;
  Rarity = 0;
  Stack = false;
  UseMode = 0;
  UseAction = 0;
  UseArgs: string | null = null;

  useParams?: ItemParamMap;
  itemType?: ItemType;
  itemSubType?: ItemSubType;
  titleData?: TitleDef;

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.itemType = this.Type as ItemType;
    this.itemSubType = this.Stype as ItemSubType;
    if (this.UseArgs != null) {
      this.useParams = ItemParamMap.fromJsonString(this.UseArgs);
    }
  }
}

/** Ported from emu.nebula.data.resources.ProductionDef. */
export class ProductionDef extends BaseDef {
  Id = 0;
  UnlockWorldLevel = 0;
  ProductionId = 0;
  ProductionPerBatch = 0;
  RawMaterialId1 = 0;
  RawMaterialCount1 = 0;

  materials = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.materials = new ItemParamMap();
    if (this.RawMaterialId1 > 0) {
      this.materials.add(this.RawMaterialId1, this.RawMaterialCount1);
    }
  }
}

/** Ported from emu.nebula.data.resources.PlayerHeadDef. */
export class PlayerHeadDef extends BaseDef {
  Id = 0;
  HeadType = 0;
  UnlockChar = 0;
  UnlockSkin = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.PlayerHeadFrameDef. */
export class PlayerHeadFrameDef extends BaseDef {
  Id = 0;
  IsLockShow = false;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.TitleDef (LOW). */
export class TitleDef extends BaseDef {
  Id = 0;
  ItemId = 0;
  TitleType = 0;

  override getId(): number {
    return this.Id;
  }

  override onLoad(gameData: ItemsDefContext): void {
    const item = gameData.itemDataTable.get(this.ItemId);
    if (item) {
      item.titleData = this;
    }
  }
}

/** Ported from emu.nebula.data.resources.HonorLevelDef. */
export class HonorLevelDef extends BaseDef {
  Id = 0;
  GroupId = 0;
  Level = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.DropDef. */
export class DropDef extends BaseDef {
  DropId = 0;
  PkgId = 0;

  override getId(): number {
    return this.DropId;
  }
}

/** Ported from emu.nebula.data.resources.DropPkgDef (table-less). */
export class DropPkgDef extends BaseDef {
  PkgId = 0;
  ItemId = 0;

  override getId(): number {
    return this.PkgId;
  }

  override onLoad(gameData: ItemsDefContext): void {
    let packageList = gameData.dropPackages.get(this.PkgId);
    if (!packageList) {
      packageList = [];
      gameData.dropPackages.set(this.PkgId, packageList);
    }
    packageList.push(this.ItemId);
  }

  static getRandomDrop(packageId: number, gameData: ItemsDefContext): number {
    let packageList = gameData.dropPackages.get(packageId);
    if (!packageList) {
      const dropData = gameData.dropDataTable.get(packageId);
      if (dropData) {
        packageList = gameData.dropPackages.get(dropData.PkgId);
      }
    }
    if (!packageList || packageList.length === 0) {
      return 0;
    }
    return randomElement(packageList) ?? 0;
  }
}

/** Ported from emu.nebula.data.resources.EnergyBuyDef. */
export class EnergyBuyDef extends BaseDef {
  Id = 0;
  CurrencyItemId = 0;
  CurrencyItemQty = 0;
  EnergyValue = 0;
  PriceGroup = 0;

  override getId(): number {
    return this.Id;
  }
}
