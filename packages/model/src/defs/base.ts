import type { z } from 'zod/v4';
import { ItemRewardList, ItemRewardParam, safeJsonDecode } from '@nebula/shared';
import type { DataTable } from './data-table';

/** Load priority matching emu.nebula.data.ResourceType.LoadPriority. */
export enum LoadPriority {
  LOWEST = 0,
  LOW = 1,
  NORMAL = 2,
  HIGH = 3,
  HIGHEST = 4,
}

/** Base class ported from emu.nebula.data.BaseDef. */
export abstract class BaseDef {
  abstract getId(): number;

  getSecondaryId(): number {
    return 0;
  }

  hasSecondaryKey(): boolean {
    return false;
  }

  onLoad(_gameData: unknown): void {
    // Override in subclasses needing post-load indexing or cross-table wiring.
  }

  compareTo(other: BaseDef): number {
    return this.getId() - other.getId();
  }

  /**
   * Splits a reward preview JSON column into first-clear and repeat lists.
   * Leaves both lists untouched when the column is empty or invalid.
   */
  parseRewards(
    preview: string | null | undefined,
    firstRewards: ItemRewardList,
    rewards: ItemRewardList
  ): void {
    const awards = safeJsonDecode<number[][]>(preview);
    if (!Array.isArray(awards)) {
      return;
    }

    for (const award of awards) {
      if (!Array.isArray(award) || award.length < 2) {
        continue;
      }

      const itemId = award[0]!;
      let min = award[1]!;
      let max = award.length >= 4 ? award[2]! : min;
      const isFirst = award.length >= 3 && award[award.length - 1] === 1;

      if (min === -1) {
        min = 0;
        max = 1;
      }

      const reward = new ItemRewardParam(itemId, min, max);
      if (isFirst) {
        firstRewards.push(reward);
      } else {
        rewards.push(reward);
      }
    }
  }
}

export interface DefTableSpec<TContext, TDef extends BaseDef = BaseDef> {
  /** JSON file name (e.g. "Character.json" or "DormQuestParam.json"). */
  name: string;
  /** True loads JSON array from defsDir; false/omitted loads object map from resourceDir/bin. */
  useInternal?: boolean;
  /** Descending load order (HIGHEST first). */
  loadPriority: LoadPriority;
  /** Strict zod/v4 schema used for internal custom def arrays. */
  schema?: z.ZodType;
  /** Target table on context, or omitted for table-less defs. */
  getTable?: (context: TContext) => DataTable<TDef>;
  /** Hydrates a raw JSON record into a def instance. */
  hydrate: (raw: Record<string, unknown>, context: TContext) => TDef;
}

/** Instantiates a def class and copies raw JSON fields onto it while preserving defaults. */
export function hydrateDef<T extends BaseDef>(
  Ctor: new () => T,
  raw: Record<string, unknown>,
  renames?: Readonly<Record<string, string>>
): T {
  const instance = new Ctor();
  const target = instance as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(raw)) {
    const dest = renames ? (renames[key] ?? key) : key;
    if (typeof target[dest] === 'number' && typeof value === 'string' && value.trim() !== '') {
      const n = Number(value);
      target[dest] = Number.isFinite(n) ? n : value;
    } else {
      target[dest] = value;
    }
  }
  return instance;
}

/** Builds a DefTableSpec for a standard external or internal def class. */
export function makeDefSpec<TContext, TDef extends BaseDef>(
  name: string,
  Ctor: new () => TDef,
  options: {
    loadPriority?: LoadPriority;
    useInternal?: boolean;
    schema?: z.ZodType;
    renames?: Readonly<Record<string, string>>;
    getTable?: (context: TContext) => DataTable<TDef>;
  } = {}
): DefTableSpec<TContext, TDef> {
  const spec: DefTableSpec<TContext, TDef> = {
    name,
    loadPriority: options.loadPriority ?? LoadPriority.NORMAL,
    hydrate: (raw) => hydrateDef(Ctor, raw, options.renames),
  };
  if (options.useInternal !== undefined) {
    spec.useInternal = options.useInternal;
  }
  if (options.schema !== undefined) {
    spec.schema = options.schema;
  }
  if (options.getTable !== undefined) {
    spec.getTable = options.getTable;
  }
  return spec;
}
