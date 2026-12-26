#!/usr/bin/env python3
"""Extract concise .proto schemas from generated Protobuf-ES v2 files in packages/proto/src/gen/*_pb.ts."""

import argparse
import re
import sys
from pathlib import Path


TYPE_HEADER_RE = re.compile(
    r"/\*\*\s*\n\s*\*\s*@generated from (message|enum) ([\w.]+)\s*\n\s*\*/\s*\nexport (?:type|enum) (\w+)",
    re.MULTILINE,
)
FIELD_DEF_RE = re.compile(
    r"@generated from field:\s*(optional|repeated|required)\s+([\w.]+)\s+(\w+)\s*=\s*(\d+);"
)
ENUM_DEF_RE = re.compile(
    r"@generated from enum value:\s*(\w+)\s*=\s*(-?\d+);"
)


def repo_root() -> Path:
    return Path(__file__).resolve().parents[4]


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


def normalize_query(query: str) -> str:
    if query.endswith("_pb.ts"):
        return query[:-6]
    if query.endswith(".ts"):
        return query[:-3]
    if query.endswith("_pb"):
        return query[:-3]
    return query


def extract_definitions(ts_path: Path, message_filter: str = "") -> list[tuple[str, str, str]]:
    text = ts_path.read_text(encoding="utf-8")
    results: list[tuple[str, str, str]] = []
    flt = message_filter.lower()

    for m in TYPE_HEADER_RE.finditer(text):
        kind = m.group(1)  # 'message' or 'enum'
        name = m.group(2)
        if flt and flt not in name.lower():
            continue

        brace_idx = text.find("{", m.end())
        if brace_idx == -1:
            continue
        end_idx = find_block_end(text, brace_idx)
        body = text[brace_idx + 1 : end_idx]

        if kind == "message":
            seen_tags: set[int] = set()
            fields: list[tuple[int, str, str, str]] = []
            for fm in FIELD_DEF_RE.finditer(body):
                rule, ftype, fname, tag_str = fm.groups()
                tag = int(tag_str)
                if tag not in seen_tags:
                    seen_tags.add(tag)
                    fields.append((tag, rule, ftype, fname))
            fields.sort(key=lambda x: (x[0] == 2047, x[0]))
            lines = [f"message {name} {{"]
            for tag, rule, ftype, fname in fields:
                lines.append(f"  {rule} {ftype} {fname} = {tag};")
            lines.append("}")
            results.append(("message", name, "\n".join(lines)))
        else:
            seen_vals: set[tuple[str, int]] = set()
            vals: list[tuple[int, str]] = []
            for em in ENUM_DEF_RE.finditer(body):
                ename, eval_str = em.groups()
                ev = int(eval_str)
                if (ename, ev) not in seen_vals:
                    seen_vals.add((ename, ev))
                    vals.append((ev, ename))
            lines = [f"enum {name} {{"]
            for ev, ename in vals:
                lines.append(f"  {ename} = {ev};")
            lines.append("}")
            results.append(("enum", name, "\n".join(lines)))

    return results


def main() -> int:
    parser = argparse.ArgumentParser(description="Inspect Protobuf-ES v2 generated proto schemas")
    parser.add_argument("query", nargs="?", default="", help="Proto file name or message/enum name")
    parser.add_argument("--message", default="", help="Filter definitions inside the matched file by message/enum name")
    parser.add_argument("--list", action="store_true", help="List available generated proto files")
    args = parser.parse_args()

    proto_dir = repo_root() / "packages" / "proto" / "src" / "gen"
    if not proto_dir.is_dir():
        print(f"Error: Proto directory not found: {proto_dir}", file=sys.stderr)
        return 1

    files = sorted(proto_dir.glob("*_pb.ts"))
    if args.list or not args.query:
        q = normalize_query(args.query).lower()
        matched = [f.stem[:-3] for f in files if not q or q in f.stem[:-3].lower()]
        print(f"=== Generated Proto Files ({len(matched)}/{len(files)}) ===")
        for stem in matched:
            print(f"  {stem}")
        return 0

    q = normalize_query(args.query)
    exact_file = proto_dir / f"{q}_pb.ts"
    if exact_file.is_file():
        defs = extract_definitions(exact_file, args.message)
        print(f"// File: {exact_file.relative_to(repo_root())}")
        if not defs:
            if args.message:
                print(f"// (no messages/enums matching '{args.message}' in this file)")
            else:
                print("// (empty wrapper: no messages/enums defined in this file; RPC likely reuses Public.* types such as UI32, Nil, ChangeInfo)")
        for _, _, block in defs:
            print(block)
            print()
        return 0

    # Otherwise search by file stem substring first, then message name across files
    stem_matches = [f for f in files if q.lower() in f.stem[:-3].lower()]
    if stem_matches:
        printed_any = False
        for f in stem_matches:
            defs = extract_definitions(f, args.message)
            if defs:
                printed_any = True
                print(f"// File: {f.relative_to(repo_root())}")
                for _, _, block in defs:
                    print(block)
                    print()
        if not printed_any:
            for f in stem_matches:
                print(f"// File: {f.relative_to(repo_root())}")
                if args.message:
                    print(f"// (no messages/enums matching '{args.message}' in this file)")
                else:
                    print("// (empty wrapper: no messages/enums defined in this file; RPC likely reuses Public.* types such as UI32, Nil, ChangeInfo)")
        return 0

    found = False
    for f in files:
        text = f.read_text(encoding="utf-8")
        if q.lower() not in text.lower():
            continue
        defs = extract_definitions(f, q)
        if defs:
            found = True
            print(f"// File: {f.relative_to(repo_root())}")
            for _, _, block in defs:
                print(block)
                print()

    if not found:
        print(f"No proto file or message matching '{args.query}' found.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
