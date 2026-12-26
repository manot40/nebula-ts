---
name: nebula-data-extraction
description: >-
  Use this skill when inspecting, querying, or searching datamined game data in resources/bin/*.json and resources/language/ (e.g. en_US, zh_CN), scaffolding new BaseDef classes in packages/model/src/defs/, wiring GameData/DEF_REGISTRY entries, or auditing schema drift and unmapped tables.
---

# Nebula Game Data Extraction & Def Scaffolding

Nebula loads datamined client tables from `./resources/bin/<Table>.json` and localized strings from `./resources/language/<locale>/<Table>.json` into `BaseDef` classes grouped by domain under `packages/model/src/defs/*.ts`, wired via `packages/model/src/defs/game-data.ts` and `packages/model/src/defs/registry.ts` (`DEF_REGISTRY` / `makeDefSpec`). Internal server-only custom defs live under `./defs/*.json` (`useInternal: true`).

> **CRITICAL**: `./resources/bin/` contains 500+ JSON files (many 10,000+ lines). **Never** read large `resources/bin/*.json` or `resources/language/*.json` files raw into context. Always use the helper scripts below to inspect schemas, resolve localized text, scaffold `*Def` classes, and detect field drift.

---

## 1. Inspect Schema & Query Records (`inspect_table.py`)

Run [inspect_table.py](./scripts/inspect_table.py) to view a table's inferred TypeScript types, value ranges, and records with inline resolved `resources/language/<lang>/<Table>.json` strings:

```bash
# Inspect full field schema, inferred TS types, presence frequency, and min/max values
python .agents/skills/nebula-data-extraction/scripts/inspect_table.py <TableName> --schema-only

# Look up specific record IDs with resolved en_US localization strings
python .agents/skills/nebula-data-extraction/scripts/inspect_table.py Achievement --id 657,663 --lang en_US

# Search records by keyword across both raw fields and localized strings
python .agents/skills/nebula-data-extraction/scripts/inspect_table.py Story --search "Chapter" --limit 15

# Filter records by exact field value (supports multiple --where filters)
python .agents/skills/nebula-data-extraction/scripts/inspect_table.py Achievement --where CompleteCond=63 --limit 25
```

---

## 2. Scaffold `*Def` & Diff Existing Defs (`scaffold_def.py`)

Run [scaffold_def.py](./scripts/scaffold_def.py) to generate a TypeScript `BaseDef` class plus `game-data.ts` / `registry.ts` wiring snippets, or diff an existing `*Def` against newly added JSON fields:

```bash
# Preview generated <Table>Def + GameData + DEF_REGISTRY snippets on stdout (read-only)
python .agents/skills/nebula-data-extraction/scripts/scaffold_def.py <TableName>

# Compare an existing <Table>Def against resources/bin/<Table>.json to see missing/new JSON keys
python .agents/skills/nebula-data-extraction/scripts/scaffold_def.py <TableName> --diff

# Create a brand-new domain file under packages/model/src/defs/ (refuses to overwrite existing files)
python .agents/skills/nebula-data-extraction/scripts/scaffold_def.py <TableName> --write --file my-domain.ts
```

### 3-Step Registration Checklist
1. Add `export class <Table>Def extends BaseDef` to the relevant domain file in `packages/model/src/defs/` (and re-export in `packages/model/src/defs/index.ts` if creating a new file).
2. Add `readonly <camel>DataTable = new DataTable<<Table>Def>();` to `packages/model/src/defs/game-data.ts`.
3. Register `makeDefSpec('<Table>.json', <Table>Def, { loadPriority, renames, getTable })` in `packages/model/src/defs/registry.ts` (use `LoadPriority.HIGH` when another `onLoad()` reads it, or `LoadPriority.LOW` when this `onLoad()` attaches data onto another table).

---

## 3. Audit Unmapped Tables & Schema Drift (`audit_tables.py`)

Run [audit_tables.py](./scripts/audit_tables.py) to compare all `./resources/bin/*.json` files against `packages/model/src/defs/registry.ts`, `game-data.ts`, and `*Def` classes:

```bash
# Check existing *Def classes for schema drift (JSON keys present in bin/ but not declared in TS)
python .agents/skills/nebula-data-extraction/scripts/audit_tables.py --drift

# List unmapped resources/bin/*.json tables (with optional prefix filter)
python .agents/skills/nebula-data-extraction/scripts/audit_tables.py --unmapped --filter Activity
```

---

## 4. Verification
After adding or modifying any `*Def`, `game-data.ts`, or `registry.ts` entry, run:
```bash
bun run check && bun test
```
