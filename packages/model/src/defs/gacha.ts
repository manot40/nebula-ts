import { ItemParamMap, WeightedList, dateToMilliseconds } from '@nebula/shared';
import { BaseDef } from './base';
import type { DataTable } from './data-table';

export interface GachaDefContext {
  gachaStorageDataTable: DataTable<GachaStorageDef>;
  gachaTypeDataTable: DataTable<GachaTypeDef>;
  gachaNewbieDataTable: DataTable<GachaNewbieDef>;
  gachaATypeProbByGroupAndTimes: Map<number, Map<number, number>>;
  gachaPackages: Map<number, WeightedList<number>>;
}

/** Ported from emu.nebula.data.resources.GachaATypeProbDef (HIGH). */
export class GachaATypeProbDef extends BaseDef {
  Group = 0;
  Times = 0;
  Prob = 0;

  override getId(): number {
    return (this.Group << 16) | (this.Times & 0xffff);
  }

  override onLoad(gameData: GachaDefContext): void {
    let groupMap = gameData.gachaATypeProbByGroupAndTimes.get(this.Group);
    if (!groupMap) {
      groupMap = new Map();
      gameData.gachaATypeProbByGroupAndTimes.set(this.Group, groupMap);
    }
    groupMap.set(this.Times, this.Prob);
  }

  static getProb(group: number, times: number, fallback: number, gameData: GachaDefContext): number {
    const groupMap = gameData.gachaATypeProbByGroupAndTimes.get(group);
    if (!groupMap) {
      return fallback;
    }
    return groupMap.get(times) ?? groupMap.get(0) ?? fallback;
  }

  static getMaxProb(gameData: GachaDefContext): number {
    let max = 0;
    for (const groupMap of gameData.gachaATypeProbByGroupAndTimes.values()) {
      for (const value of groupMap.values()) {
        if (value > max) {
          max = value;
        }
      }
    }
    return max;
  }
}

/** Ported from emu.nebula.data.resources.GachaStorageDef (HIGH). */
export class GachaStorageDef extends BaseDef {
  Id = 0;
  DefaultId = 0;
  DefaultQty = 0;
  CostId = 0;
  CostQty = 0;
  ATypeGroup = 0;
  AUpGuaranteeTimes = 0;
  ATypeUpProb = 0;
  ATypeUpShowProb = 0;
  BTypeProb = 0;
  BGuaranteeTimes = 0;
  BTypeUpProb = 0;
  BTypeUpShowProb = 0;
  BTypeGuaranteeProb = 0;
  GiveItems = '';

  giveItemsMap = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    if (this.GiveItems) {
      this.giveItemsMap = ItemParamMap.fromJsonString(this.GiveItems);
    }
  }
}

/** Ported from emu.nebula.data.resources.GachaTypeDef. */
export class GachaTypeDef extends BaseDef {
  Id = 0;
  CoinItem: number[] = [];

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    if (!this.CoinItem) {
      this.CoinItem = [];
    }
  }

  containsCoinItem(itemId: number): boolean {
    return this.CoinItem.includes(itemId);
  }
}

/** Ported from emu.nebula.data.resources.GachaRewardDef. */
export class GachaRewardDef extends BaseDef {
  Id = 0;
  GachaId = 0;
  Index = 0;
  Num = 0;
  Tid = 0;
  Qty = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.GachaNewbieDef. */
export class GachaNewbieDef extends BaseDef {
  Id = 0;
  SpinCount = 0;
  SaveCount = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.GachaPkgDef (table-less, LOW). */
export class GachaPkgDef extends BaseDef {
  PkgId = 0;
  GoodsId = 0;
  Weight = 0;

  override getId(): number {
    return this.PkgId;
  }

  override onLoad(gameData: GachaDefContext): void {
    let list = gameData.gachaPackages.get(this.PkgId);
    if (!list) {
      list = new WeightedList<number>();
      gameData.gachaPackages.set(this.PkgId, list);
    }
    list.add(this.Weight, this.GoodsId);
  }

  static getPackageById(packageId: number, gameData: GachaDefContext): WeightedList<number> | undefined {
    return gameData.gachaPackages.get(packageId);
  }
}

export enum GachaPackageType {
  A = 'A',
  A_UP = 'A_UP',
  B = 'B',
  B_UP = 'B_UP',
  C = 'C',
}

export interface GachaPackage {
  readonly type: GachaPackageType;
  readonly id: number;
}

/** Ported from emu.nebula.data.resources.GachaDef (LOWEST). */
export class GachaDef extends BaseDef {
  Id = 0;
  StorageId = 0;
  GachaType = 0;
  GuaranteeTimes = 0;
  GuaranteeTid = 0;
  GuaranteeQty = 0;
  ATypeGuaranteeTimes = 0;
  SpecificTid = 0;
  SpecificQty = 0;
  FirstTenShow = 0;
  StartTime = '';
  EndTime = '';
  ATypePkg = 0;
  BTypePkg = 0;
  CTypePkg = 0;
  ATypeUpPkg = 0;
  BTypeUpPkg = 0;
  CTypeUpPkg = 0;
  BGuaranteePkg = 0;

  packageA = new WeightedList<GachaPackage>();
  packageB = new WeightedList<GachaPackage>();
  packageC = new WeightedList<GachaPackage>();
  typeData?: GachaTypeDef | undefined;
  allowedCoinItems: number[] = [];
  startTimeSeconds = 0;
  endTimeSeconds = Number.MAX_SAFE_INTEGER;
  valid = true;

  override getId(): number {
    return this.Id;
  }

  canGuarantee(): boolean {
    return this.GuaranteeTimes > 0;
  }

  getStorageData(gameData: GachaDefContext): GachaStorageDef | undefined {
    return gameData.gachaStorageDataTable.get(this.StorageId);
  }

  getTypeData(gameData: GachaDefContext): GachaTypeDef | undefined {
    return this.typeData ?? gameData.gachaTypeDataTable.get(this.GachaType);
  }

  containsAllowedCoinItem(itemId: number): boolean {
    return this.allowedCoinItems.includes(itemId);
  }

  isActiveAt(now: number): boolean {
    return this.valid && now >= this.startTimeSeconds && now <= this.endTimeSeconds;
  }

  getDisplayAUpGuaranteeTimes(gameData: GachaDefContext): number {
    if (this.ATypeGuaranteeTimes > 0) {
      return this.ATypeGuaranteeTimes;
    }
    return this.getStorageData(gameData)?.AUpGuaranteeTimes ?? 0;
  }

  private hasValidPackage(packageId: number, gameData: GachaDefContext): boolean {
    if (packageId <= 0) {
      return false;
    }
    const pkg = GachaPkgDef.getPackageById(packageId, gameData);
    return pkg !== undefined && pkg.size() > 0;
  }

  private markInvalid(): void {
    this.valid = false;
    this.startTimeSeconds = 1;
    this.endTimeSeconds = 0;
  }

  override onLoad(gameData: GachaDefContext): void {
    this.valid = true;
    this.startTimeSeconds = 0;
    this.endTimeSeconds = Number.MAX_SAFE_INTEGER;
    this.packageA = new WeightedList<GachaPackage>();
    this.packageB = new WeightedList<GachaPackage>();
    this.packageC = new WeightedList<GachaPackage>();
    this.allowedCoinItems = [];

    this.typeData = gameData.gachaTypeDataTable.get(this.GachaType);
    if (!this.typeData) {
      this.markInvalid();
      return;
    }
    if (this.typeData.CoinItem) {
      this.allowedCoinItems.push(...this.typeData.CoinItem);
    }

    if (this.StartTime && this.StartTime.trim().length > 0) {
      this.startTimeSeconds = Math.trunc(dateToMilliseconds(this.StartTime) / 1000);
    }
    if (this.EndTime && this.EndTime.trim().length > 0) {
      this.endTimeSeconds = Math.trunc(dateToMilliseconds(this.EndTime) / 1000);
    }

    const storage = this.getStorageData(gameData);
    if (!storage) {
      this.markInvalid();
      return;
    }

    const isNewbieBanner = gameData.gachaNewbieDataTable.containsKey(this.Id);
    if (!isNewbieBanner && !this.containsAllowedCoinItem(storage.CostId)) {
      this.markInvalid();
      return;
    }

    if (this.ATypePkg > 0) {
      this.packageA.add(10000 - storage.ATypeUpProb, {
        type: GachaPackageType.A,
        id: this.ATypePkg,
      });
    }
    if (this.ATypeUpPkg > 0) {
      this.packageA.add(storage.ATypeUpProb, {
        type: GachaPackageType.A_UP,
        id: this.ATypeUpPkg,
      });
    }

    if (this.BTypePkg > 0) {
      this.packageB.add(storage.BTypeProb, { type: GachaPackageType.B, id: this.BTypePkg });
    }
    if (this.BGuaranteePkg > 0) {
      this.packageB.add(storage.BTypeGuaranteeProb, {
        type: GachaPackageType.B,
        id: this.BGuaranteePkg,
      });
    }
    if (this.BTypeUpPkg > 0) {
      this.packageB.add(storage.BTypeUpProb, { type: GachaPackageType.B_UP, id: this.BTypeUpPkg });
    }

    if (this.CTypePkg > 0) {
      this.packageC.add(10000, { type: GachaPackageType.C, id: this.CTypePkg });
    }

    const hasValidA =
      (this.ATypePkg > 0 && this.hasValidPackage(this.ATypePkg, gameData)) ||
      (this.ATypeUpPkg > 0 && this.hasValidPackage(this.ATypeUpPkg, gameData));
    const hasValidB =
      (this.BTypePkg > 0 && this.hasValidPackage(this.BTypePkg, gameData)) ||
      (this.BGuaranteePkg > 0 && this.hasValidPackage(this.BGuaranteePkg, gameData)) ||
      (this.BTypeUpPkg > 0 && this.hasValidPackage(this.BTypeUpPkg, gameData));
    const hasValidC = this.CTypePkg > 0 && this.hasValidPackage(this.CTypePkg, gameData);

    if (
      this.packageA.size() === 0 ||
      this.packageB.size() === 0 ||
      this.packageC.size() === 0 ||
      !hasValidA ||
      !hasValidB ||
      !hasValidC
    ) {
      this.markInvalid();
    }
  }
}
