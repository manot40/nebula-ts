#!/usr/bin/env python3
"""Audit resources/bin/*.json against packages/model/src/defs/registry.ts, game-data.ts, and *Def classes."""

import argparse
import re
import sys
from pathlib import Path

from inspect_table import infer_ts_type, load_json, repo_root
from scaffold_def import (
    collect_table_fields,
    parse_existing_def_fields,
    parse_rename_maps,
    scan_def_class_files,
)


MAKE_DEF_SPEC_RE = re.compile(
    r"makeDefSpec\(\s*['\"]([^'\"]+)['\"]\s*,\s*(\w+)(?:\s*,\s*\{([\s\S]*?)\})?\s*\)",
    re.MULTILINE,
)
GET_TABLE_RE = re.compile(r"getTable:\s*\(\w+\)\s*=>\s*\w+\.(\w+)")
RENAMES_REF_RE = re.compile(r"renames:\s*(\w+)")
INTERNAL_RE = re.compile(r"useInternal:\s*true")
GAMEDATA_TABLE_RE = re.compile(
    r"readonly\s+(\w+)\s*=\s*\n?\s*new\s+DataTable<\s*(\w+)\s*>\(\)",
    re.MULTILINE,
)


def scan_registry(registry_path: Path) -> tuple[dict[str, dict[str, object]], int]:
    text = registry_path.read_text(encoding="utf-8")
    rename_maps = parse_rename_maps(text)
    mapping: dict[str, dict[str, object]] = {}
    internal_count = 0

    for m in MAKE_DEF_SPEC_RE.finditer(text):
        json_name = m.group(1)
        cls_name = m.group(2)
        opts = m.group(3) or ""
        if INTERNAL_RE.search(opts):
            internal_count += 1
            continue
        tm = GET_TABLE_RE.search(opts)
        rm = RENAMES_REF_RE.search(opts)
        renames: dict[str, str] = rename_maps.get(rm.group(1), {}) if rm else {}
        mapping[json_name] = {
            "class_name": cls_name,
            "get_table": tm.group(1) if tm else None,
            "renames": renames,
        }
    return mapping, internal_count


def scan_gamedata_tables(gamedata_path: Path) -> dict[str, str]:
    text = gamedata_path.read_text(encoding="utf-8")
    return {m.group(1): m.group(2) for m in GAMEDATA_TABLE_RE.finditer(text)}


def main() -> int:
    parser = argparse.ArgumentParser(description="Audit resources/bin/*.json coverage and field drift")
    parser.add_argument("--unmapped", action="store_true", help="List resources/bin/*.json files without a registry entry")
    parser.add_argument("--drift", action="store_true", help="Show mapped *Def classes that omit JSON keys present in bin/")
    parser.add_argument("--filter", default="", help="Substring filter on table name")
    args = parser.parse_args()

    root = repo_root()
    bin_dir = root / "resources" / "bin"
    defs_dir = root / "packages" / "model" / "src" / "defs"
    registry_path = defs_dir / "registry.ts"
    gamedata_path = defs_dir / "game-data.ts"

    if not bin_dir.is_dir():
        print(f"Error: {bin_dir} not found", file=sys.stderr)
        return 1

    bin_files = sorted(bin_dir.glob("*.json"))
    reg_map, internal_count = scan_registry(registry_path)
    class_files = scan_def_class_files(defs_dir)
    gamedata_tables = scan_gamedata_tables(gamedata_path)
    flt = args.filter.lower()

    mapped_bins = [f for f in bin_files if f.name in reg_map and (not flt or flt in f.name.lower())]
    unmapped_bins = [f for f in bin_files if f.name not in reg_map and (not flt or flt in f.name.lower())]

    print("=== Resource Table Audit ===")
    print(f"Total bin/*.json files  : {len(bin_files)}")
    print(f"Registered bin defs     : {len(reg_map)}")
    print(f"Internal ./defs entries : {internal_count}")
    print(f"GameData DataTables     : {len(gamedata_tables)}")

    for json_name, spec in sorted(reg_map.items()):
        cls_name = str(spec["class_name"])
        get_table = spec["get_table"]
        if cls_name not in class_files:
            print(f"  [WARN] {cls_name} ({json_name}) class not found in packages/model/src/defs/*.ts")
        if get_table is None:
            continue
        actual_cls = gamedata_tables.get(str(get_table))
        if actual_cls is None:
            print(f"  [WARN] {cls_name} ({json_name}) references missing GameData.{get_table}")
        elif actual_cls != cls_name:
            print(f"  [WARN] GameData.{get_table} type mismatch: {actual_cls} vs registry {cls_name}")
        else:
            stem = cls_name[:-3] if cls_name.endswith("Def") else cls_name
            expected = stem[0].lower() + stem[1:] + "DataTable"
            if str(get_table) != expected:
                print(f"  [WARN] {cls_name} DataTable name mismatch: {get_table} vs expected {expected}")

    if args.unmapped:
        print(f"\n=== Unmapped bin/*.json Tables ({len(unmapped_bins)}) ===")
        for f in unmapped_bins:
            data = load_json(f)
            count = len(data) if isinstance(data, dict) else 0
            print(f"  {f.name:<42} ({count} records)")

    if args.drift:
        print(f"\n=== Schema Drift Check Across {len(mapped_bins)} Mapped Tables ===")
        for f in mapped_bins:
            spec = reg_map[f.name]
            cls_name = str(spec["class_name"])
            renames = spec["renames"]
            ts_file = class_files.get(cls_name)
            if not ts_file:
                continue
            declared = parse_existing_def_fields(ts_file, cls_name)
            if isinstance(renames, dict):
                declared.update(renames.keys())
            declared_lower = {d.lower() for d in declared}
            data = load_json(f)
            if not isinstance(data, dict):
                continue
            fields = collect_table_fields(data)
            missing = [
                f"{k}:{infer_ts_type(v)}"
                for k, v in fields.items()
                if k not in declared and k.lower() not in declared_lower
            ]
            if missing:
                preview = ", ".join(missing[:8]) + (f", ... (+{len(missing) - 8} more)" if len(missing) > 8 else "")
                print(f"  {cls_name:<36} ({ts_file.name}: {len(declared)} declared, {len(missing)} unmapped): {preview}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
