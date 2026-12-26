---
name: nebula-packet-re
description: >-
  Use this skill when reverse-engineering network packets, implementing missing packet handlers in packages/server/src/handlers/, auditing packages/proto/src/msg-id.ts opcodes, inspecting Protobuf-ES v2 schemas in packages/proto/src/gen/, decoding AgentZone hex packet logs, or searching decompiled client Lua/IL2CPP/C# dumps.
---

# Nebula Packet & Protobuf Reverse Engineering

Nebula handles encrypted client RPCs on `POST /agent-zone-1/` via `packages/server/src/routes/agent-zone.ts`, dispatching 2-byte big-endian `NetMsgId` opcodes (`packages/proto/src/msg-id.ts`) to `handlers.set(NetMsgId.<name>, ...)` entries in `packages/server/src/handlers/` using Protobuf-ES v2 schemas in `packages/proto/src/gen/*_pb.ts`.

> **Token Efficiency**: Generated `*_pb.ts` files in `packages/proto/src/gen/` can be large (`Public_pb.ts` is ~6.5k lines). **Never** read generated `*_pb.ts` files raw when you only need message/enum definitions—use `inspect_proto.py` instead.

---

## 1. Audit Implemented vs. Missing Opcodes (`audit_opcodes.py`)

Run [audit_opcodes.py](./scripts/audit_opcodes.py) to list unimplemented `*_req` opcodes (currently bound to dummy `*_failed_ack` handlers by `createHandlerRegistry()` in `packages/server/src/handlers/registry.ts`) along with their `*_succeed_ack`, `*_failed_ack`, and matched `*_pb.ts` files:

```bash
# Summary only
python .agents/skills/nebula-packet-re/scripts/audit_opcodes.py --summary

# All unimplemented *_req opcodes
python .agents/skills/nebula-packet-re/scripts/audit_opcodes.py --missing

# Filter opcodes (both implemented and missing) by keyword or ID range
python .agents/skills/nebula-packet-re/scripts/audit_opcodes.py --filter star_tower_build
python .agents/skills/nebula-packet-re/scripts/audit_opcodes.py --range 4700-4800
```

---

## 2. Extract Clean `.proto` Schemas (`inspect_proto.py`)

Run [inspect_proto.py](./scripts/inspect_proto.py) to extract concise `.proto`-style message and enum definitions from `packages/proto/src/gen/*_pb.ts`:

```bash
# Inspect all messages/enums in a specific generated file or matching a message name
python .agents/skills/nebula-packet-re/scripts/inspect_proto.py StarTowerBuildGenerator
python .agents/skills/nebula-packet-re/scripts/inspect_proto.py AchievementRewardReq

# Search across Public_pb.ts for a specific message or enum
python .agents/skills/nebula-packet-re/scripts/inspect_proto.py Public --message UI32
```

To regenerate `packages/proto/src/gen/*_pb.ts` after updating `./proto/*.proto`, run:

```bash
bun run proto
```

---

## 3. Decode AgentZone Packet Logs & Raw Hex (`decode_packet.py`)

Run [decode_packet.py](./scripts/decode_packet.py) to decode raw hex strings or AgentZone (`NEBULA_LOG_PACKETS=true`) `RECV:` / `SEND:` log blocks into protobuf wire fields, mapped against Protobuf-ES v2 field names and recursively unpacking piggybacked `NextPackage` (field `2047`) notifications:

```bash
# Decode a raw hex payload against a known message or NetMsgId
python .agents/skills/nebula-packet-re/scripts/decode_packet.py "0a029705" --proto AchievementRewardReq --follow-next
python .agents/skills/nebula-packet-re/scripts/decode_packet.py "08cab8bed9062000" --msg 6226

# Decode an entire log snippet file containing RECV:/SEND: headers + hex lines
python .agents/skills/nebula-packet-re/scripts/decode_packet.py path/to/packet_log.txt --follow-next
```

---

## 4. Search Decompiled Client Dumps (`search_client_dump.py`)

When reverse-engineering client Lua scripts, IL2CPP `dump.cs`, or decompiled C# assemblies, run [search_client_dump.py](./scripts/search_client_dump.py) (pass `--client-dir <path>` or set `NEBULA_CLIENT_DUMP_DIR`):

```bash
python .agents/skills/nebula-packet-re/scripts/search_client_dump.py star_tower_build_generator --mode net --client-dir "D:/ClientDump"
```

See [references/client-dump-re-guide.md](./references/client-dump-re-guide.md) for mapping client network calls, error dialogs, and state flags to Nebula TS handlers, `PlayerChangeInfo`, `nextPackage`, and `PlayerManager` code.
