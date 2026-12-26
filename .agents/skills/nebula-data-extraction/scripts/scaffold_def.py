#!/usr/bin/env python3
"""Scaffold a Nebula TS BaseDef class from resources/bin/<Table>.json or diff against an existing *Def class."""

import argparse
import re
import sys
from pathlib import Path
from typing import Any

from inspect_table import infer_ts_type, load_json, normalize_table_name, repo_root


CLASS_DECL_RE = re.compile(r"export\s+class\s+(\w+Def)\s+extends\s+(?:BaseDef|\w+Def)\b")
TS_PROP_RE = re.compile(r"^\s*(?:readonly\s+)?(\w+)\s*(?:\??\s*:[^=;]+)?(?:\s*=[^;]+)?;\s*$")
RENAME_CONST_RE = re.compile(r"const\s+(\w+)\s*=\s*\{([^}]+)\}\s*as\s+const\s*;")
RENAME_PAIR_RE = re.compile(r"(\w+)\s*:\s*['\"](\w+)['\"]")
SPEC_RENAME_RE = re.compile(r"makeDefSpec\(\s*['\"]([^'\"]+)['\"]\s*,\s*(\w+)\s*,\s*\{([\s\S]*?)\}\s*\)")


def find_block_end(text: str, open_brace_pos: int) -> int:
    depth = 0
    for i in range(open_brace_pos, len(text)):
        ch = text[i]
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                return i
    return len(text)


def scan_def_class_files(defs_dir: Path) -> dict[str, Path]:
    mapping: dict[str, Path] = {}
    for ts_file in sorted(defs_dir.glob("*.ts")):
        text = ts_file.read_text(encoding="utf-8")
        for m in CLASS_DECL_RE.finditer(text):
            mapping[m.group(1)] = ts_file
    return mapping


def parse_rename_maps(registry_text: str) -> dict[str, dict[str, str]]:
    out: dict[str, dict[str, str]] = {}
    for m in RENAME_CONST_RE.finditer(registry_text):
        pairs = {pm.group(1): pm.group(2) for pm in RENAME_PAIR_RE.finditer(m.group(2))}
        if pairs:
            out[m.group(1)] = pairs
    return out


def get_renames_for_table(registry_path: Path, json_name: str) -> dict[str, str]:
    if not registry_path.is_file():
        return {}
    text = registry_path.read_text(encoding="utf-8")
    rename_maps = parse_rename_maps(text)
    for m in SPEC_RENAME_RE.finditer(text):
        if m.group(1) == json_name:
            rm = re.search(r"renames:\s*(\w+)", m.group(3))
            if rm:
                return rename_maps.get(rm.group(1), {})
    return {}


def parse_existing_def_fields(ts_path: Path, class_name: str) -> set[str]:
    text = ts_path.read_text(encoding="utf-8")
    m = re.search(rf"export\s+class\s+{re.escape(class_name)}\s+extends\s+(?:BaseDef|\w+Def)\b", text)
    if not m:
        return set()
    open_idx = text.find("{", m.end())
    if open_idx == -1:
        return set()
    close_idx = find_block_end(text, open_idx)
    body = text[open_idx + 1 : close_idx]

    fields: set[str] = set()
    depth = 0
    for line in body.splitlines():
        stripped = line.strip()
        if depth == 0 and stripped and not stripped.startswith(("//", "/*", "*", "override ", "get ", "set ", "private ", "static ", "protected ")):
            head = re.split(r"[=:]", stripped, maxsplit=1)[0]
            if "(" not in head:
                pm = TS_PROP_RE.match(line)
                if pm:
                    fields.add(pm.group(1))
        depth += line.count("{") - line.count("}")
    return fields


def collect_table_fields(data: dict[str, Any]) -> dict[str, list[Any]]:
    field_values: dict[str, list[Any]] = {}
    for row in data.values():
        if isinstance(row, dict):
            for k, v in row.items():
                field_values.setdefault(k, []).append(v)
    return field_values


def detect_id_field(field_types: dict[str, str]) -> str:
    if "Id" in field_types:
        return "Id"
    for k, t in field_types.items():
        if k.lower().endswith("id") and t == "number":
            return k
    for k, t in field_types.items():
        if t == "number":
            return k
    return "Id"


def detect_reward_pairs(field_types: dict[str, str]) -> list[tuple[str, str]]:
    pairs: list[tuple[str, str]] = []
    for idx in range(1, 10):
        if f"Tid{idx}" in field_types and f"Qty{idx}" in field_types:
            pairs.append((f"Tid{idx}", f"Qty{idx}"))
        elif f"Reward{idx}" in field_types and f"RewardQty{idx}" in field_types:
            pairs.append((f"Reward{idx}", f"RewardQty{idx}"))
        elif f"RewardId{idx}" in field_types and f"Qty{idx}" in field_types:
            pairs.append((f"RewardId{idx}", f"Qty{idx}"))
        elif f"Item{idx}" in field_types and f"Qty{idx}" in field_types:
            pairs.append((f"Item{idx}", f"Qty{idx}"))
        elif f"AwardItemTid{idx}" in field_types and f"AwardItemNum{idx}" in field_types:
            pairs.append((f"AwardItemTid{idx}", f"AwardItemNum{idx}"))
    if not pairs and "ItemId" in field_types and "ItemQty" in field_types:
        pairs.append(("ItemId", "ItemQty"))
    return pairs


def format_ts_field(name: str, ftype: str) -> str:
    if ftype == "number":
        return f"  {name} = 0;"
    if ftype == "boolean":
        return f"  {name} = false;"
    if ftype == "string":
        return f"  {name} = '';"
    if ftype.endswith("[]"):
        return f"  {name}: {ftype} = [];"
    if ftype == "Record<string, unknown>":
        return f"  {name}: Record<string, unknown> = {{}};"
    return f"  {name}: unknown = null;"


def generate_def_source(table_name: str, field_types: dict[str, str]) -> str:
    class_name = f"{table_name}Def"
    id_field = detect_id_field(field_types)
    reward_pairs = detect_reward_pairs(field_types)

    lines = ["import { BaseDef } from './base';"]
    if reward_pairs:
        lines.append("import { ItemParamMap } from '@nebula/shared';")
    lines.extend(["", f"export class {class_name} extends BaseDef {{"])

    for fname, ftype in field_types.items():
        lines.append(format_ts_field(fname, ftype))

    if reward_pairs:
        lines.append("")
        lines.append("  rewards = new ItemParamMap();")

    lines.extend([
        "",
        "  override getId(): number {",
        f"    return this.{id_field};" if id_field in field_types else "    return 0;",
        "  }",
    ])

    if reward_pairs:
        lines.extend([
            "",
            "  override onLoad(): void {",
            "    this.rewards = new ItemParamMap();",
        ])
        for tid_f, qty_f in reward_pairs:
            lines.append(f"    if (this.{tid_f} > 0 && this.{qty_f} > 0) this.rewards.add(this.{tid_f}, this.{qty_f});")
        lines.append("  }")

    lines.append("}")
    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Scaffold or diff a Nebula TS *Def class from resources/bin/<Table>.json")
    parser.add_argument("table", help="Table name (e.g. StarTowerBookEventReward)")
    parser.add_argument("--diff", action="store_true", help="Compare resources/bin/<Table>.json against existing <Table>Def class")
    parser.add_argument("--write", action="store_true", help="Write a new domain .ts file under packages/model/src/defs/ (refuses to overwrite)")
    parser.add_argument("--file", dest="out_file", default="", help="Target filename under packages/model/src/defs/ when using --write")
    args = parser.parse_args()

    root = repo_root()
    table_name = normalize_table_name(args.table)
    bin_path = root / "resources" / "bin" / f"{table_name}.json"
    if not bin_path.is_file():
        print(f"Error: {bin_path} does not exist.", file=sys.stderr)
        return 1

    data = load_json(bin_path)
    if not isinstance(data, dict):
        print(f"Error: Expected JSON object map in {bin_path}", file=sys.stderr)
        return 1

    field_values = collect_table_fields(data)
    field_types = {k: infer_ts_type(v) for k, v in field_values.items()}
    defs_dir = root / "packages" / "model" / "src" / "defs"
    class_name = f"{table_name}Def"
    camel_table = table_name[0].lower() + table_name[1:] + "DataTable"

    if args.diff:
        class_files = scan_def_class_files(defs_dir)
        ts_path = class_files.get(class_name)
        if not ts_path:
            print(f"No existing {class_name} found in {defs_dir}. Run without --diff to scaffold.")
            return 1
        declared = parse_existing_def_fields(ts_path, class_name)
        renames = get_renames_for_table(defs_dir / "registry.ts", f"{table_name}.json")
        declared.update(renames.keys())
        declared_lower = {f.lower() for f in declared}
        missing = [(k, t) for k, t in field_types.items() if k not in declared and k.lower() not in declared_lower]
        print(f"=== Diff: {class_name} ({ts_path.name}) vs resources/bin/{table_name}.json ===")
        print(f"Declared TS fields ({len(declared)}): {sorted(declared)}")
        print(f"Unmapped JSON keys ({len(missing)}):")
        for k, t in missing:
            print(f"  {format_ts_field(k, t)}")
        return 0

    source = generate_def_source(table_name, field_types)
    game_data_line = f"  readonly {camel_table} = new DataTable<{class_name}>();"
    registry_line = f"  makeDefSpec('{table_name}.json', {class_name}, {{ getTable: (gd) => gd.{camel_table} }}),"

    if args.write:
        target_name = args.out_file or f"{table_name[0].lower()}{table_name[1:]}.ts"
        if not target_name.endswith(".ts"):
            target_name += ".ts"
        target_path = defs_dir / target_name
        if target_path.exists():
            print(f"Error: Refusing to overwrite existing file {target_path}. Paste the generated class into it manually.", file=sys.stderr)
            return 1
        target_path.write_text(source, encoding="utf-8")
        print(f"Created {target_path}")
        print("\nAdd to packages/model/src/defs/index.ts (if new file), game-data.ts, and registry.ts:")
        print(game_data_line)
        print(registry_line)
        return 0

    print(f"// Suggested domain file under packages/model/src/defs/")
    print(source)
    print("// Add to packages/model/src/defs/game-data.ts:")
    print(game_data_line)
    print("// Add to packages/model/src/defs/registry.ts:")
    print(registry_line)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
