import type { BaseDef, DefTableSpec } from './base';

import path from 'node:path';

import achievementParamJson from '@defs/AchievementParam.json' with { type: 'json' };
import activityTaskParamJson from '@defs/ActivityTaskParam.json' with { type: 'json' };
import charGemAttrGroupsJson from '@defs/CharGemAttrGroups.json' with { type: 'json' };
import dormQuestParamJson from '@defs/DormQuestParam.json' with { type: 'json' };
import starTowerQuestParamJson from '@defs/StarTowerQuestParam.json' with { type: 'json' };

const EMBEDDED_INTERNAL_DEFS: Record<string, unknown> = {
  'AchievementParam.json': achievementParamJson,
  'ActivityTaskParam.json': activityTaskParamJson,
  'CharGemAttrGroups.json': charGemAttrGroupsJson,
  'DormQuestParam.json': dormQuestParamJson,
  'StarTowerQuestParam.json': starTowerQuestParamJson,
};

export interface LoadDefsOptions {
  resourceDir: string;
  defsDir?: string;
}

export interface LoadDefCount {
  name: string;
  count: number;
}

/** Loads def specs sorted descending by LoadPriority into context tables. */
export async function loadDefSpecs<TContext>(
  context: TContext,
  specs: readonly DefTableSpec<TContext, BaseDef>[],
  options: LoadDefsOptions
): Promise<LoadDefCount[]> {
  const sorted = [...specs].sort((a, b) => b.loadPriority - a.loadPriority);
  const counts: LoadDefCount[] = [];

  for (const spec of sorted) {
    let parsed: unknown;
    const embedded =
      spec.useInternal && options.defsDir === undefined ? EMBEDDED_INTERNAL_DEFS[spec.name] : undefined;

    if (embedded !== undefined) {
      parsed = embedded;
    } else {
      const filePath = spec.useInternal
        ? path.join(options.defsDir ?? './defs', spec.name)
        : path.join(options.resourceDir, 'bin', spec.name);

      const file = Bun.file(filePath);
      if (!(await file.exists())) {
        throw new Error(`Resource file not found: ${filePath}`);
      }

      parsed = await file.json();
    }
    let rows: unknown[];

    if (spec.useInternal) {
      if (!Array.isArray(parsed)) {
        throw new Error(`Internal def file must be a JSON array: ${spec.name}`);
      }
      rows = spec.schema ? parsed.map((row) => spec.schema!.parse(row)) : parsed;
    } else {
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(`External def file must be a JSON object map: ${spec.name}`);
      }
      rows = Object.values(parsed as Record<string, unknown>);
    }

    const table = spec.getTable ? spec.getTable(context) : undefined;
    let count = 0;

    for (const row of rows) {
      if (row === null || typeof row !== 'object' || Array.isArray(row)) {
        continue;
      }
      const def = spec.hydrate(row as Record<string, unknown>, context);
      def.onLoad(context);
      count++;
      if (table) {
        table.add(def);
      }
    }

    counts.push({ name: spec.name, count });
  }

  return counts;
}
