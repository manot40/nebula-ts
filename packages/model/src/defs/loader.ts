import path from 'node:path';
import type { BaseDef, DefTableSpec } from './base';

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
  const defsDir = options.defsDir ?? './defs';
  const sorted = [...specs].sort((a, b) => b.loadPriority - a.loadPriority);
  const counts: LoadDefCount[] = [];

  for (const spec of sorted) {
    const filePath = spec.useInternal
      ? path.join(defsDir, spec.name)
      : path.join(options.resourceDir, 'bin', spec.name);

    const file = Bun.file(filePath);
    if (!(await file.exists())) {
      throw new Error(`Resource file not found: ${filePath}`);
    }

    const parsed: unknown = await file.json();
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
