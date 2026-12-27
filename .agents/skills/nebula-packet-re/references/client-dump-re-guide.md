# Client Dump & Packet Reverse-Engineering Guide

This guide covers how decompiled client artifacts (Lua scripts, IL2CPP `dump.cs`, C# assemblies) and live AgentZone packet logs map into `nebula-ts`.

---

## 1. Translating Client Network Calls to Packet Handlers

1. **Identify the Opcode Pair**:
   - Every client request `<name>_req` in `packages/proto/src/msg-id.ts` has a paired `<name>_succeed_ack` and `<name>_failed_ack`.
   - Run `audit_opcodes.py --filter <name>` to verify whether a handler is registered in `packages/server/src/handlers/` or falls back to `createHandlerRegistry()` dummy acks in `packages/server/src/handlers/registry.ts`.
2. **Inspect the Request & Ack Schemas**:
   - Run `inspect_proto.py <PascalName>` to see the exact request fields (`*Req`) and response fields (`*Resp` / `*Ack` or `Public.*`).
   - Check what the client expects when the response is empty (`Public.Nil`, `Public.ChangeInfo`, or a dedicated ack message).
3. **Register & Implement the Handler**:
   - Add `onPlayer(NetMsgId.<name>, FooReqSchema, ({ session, player, req }) => ...)` to the domain's route list in `packages/server/src/handlers/` (builders: `packages/server/src/packet/route.ts`; use `onSession` before a player is loaded).
   - `req` arrives already decoded (omit the schema for empty requests); construct protos with `create(FooRespSchema, { ... })`.
   - Check proto2 scalar presence using `isFieldSet(msg, Schema.field.FieldName)` from `@bufbuild/protobuf` when `0`/`false` is distinct from unset.
4. **Handle Expected Failures Cleanly**:
   - Never return `null` from `handle()` unless you intend to trigger an HTTP `500`.
   - Return `session!.encodeMsg(NetMsgId.<name>_failed_ack)` or attach a structured `PlayerErrorCode` (`packages/shared/src/error.ts`):
     ```ts
     return session!.encodeMessage(
       NetMsgId.<name>_failed_ack,
       ErrorSchema,
       create(ErrorSchema, { Code: PlayerErrorCode.ErrArgs }),
     );
     ```

---

## 2. Side-Effect Notifications (`PlayerChangeInfo` & `nextPackage`)

Because Nebula communicates over stateless HTTP `POST /agent-zone-1/`, unsolicited server pushes are piggybacked inside field `2047` (`optional bytes NextPackage = 2047;`) of the response proto:

- **Direct `ChangeInfo` response**: If the `*_succeed_ack` proto type *is* `Public.ChangeInfo` (or embeds `ChangeInfo`), return `change.toProto()` directly in `session!.encodeMessage(...)`.
- **Piggybacked `items_change_notify`**: If the `*_succeed_ack` proto returns feature-specific data (or `Nil`) while mutating items/resources/characters/discs, queue the delta notification before encoding the response:
  ```ts
  player.addNextPackage(NetMsgId.items_change_notify, ChangeInfoSchema, change.toProto());
  ```
- **Quest / Achievement Triggers**:
  - Call `player.trigger(QuestCondition.<Cond>, amount, param1, param2)` (`packages/model/src/defs/enums.ts`) and/or `player.trigger(AchievementCondition.<Cond>, amount, param1, param2)` (`packages/game/src/achievement/achievement-condition.ts`).
  - `QuestManager` and `AchievementManager` automatically queue their notify packets and mark state dirty for `session.afterResponse()`.

---

## 3. Wiring New Persistent Player State

When a reverse-engineered feature requires new persistent player state:
1. **Adding fields to an existing manager**:
   - Guard and default missing fields when loading documents so existing MongoDB records migrate cleanly.
2. **Creating a new manager**:
   - Add its collection spec in `packages/model/src/db/collections.ts` (with `cleanup: 'uid'` so `PlayerModule.deletePlayer` deletes it).
   - Load/initialize it in `packages/game/src/player/player.ts` (`onLoad`) and wire its state into `getStateProto()` if the client expects bootstrap data in `player_data_succeed_ack`.
3. **Verify**:
   - Run `bun run check && bun test` from repo root.

---

## 4. Wire Tag Ordering & Live Client Log Checks

- **Field tag order**: Protobuf-ES v2 serializes fields strictly in ascending proto tag order, not property assignment order. If one sub-message holds both removal and addition fields (e.g., `SoldierTransform`: `Consume = 1` before `Obtain = 2`), split ordered steps into separate repeated transform entries rather than combining obtain + consume of the same UID in one element.
- **Packet logging**: Enable `NEBULA_LOG_PACKETS=true` in `.env` (`config.logOptions.packets` in `packages/shared/src/config.ts`).
- **Correlate AgentZone hex logs with Unity `Player.log`**: When a server ACK succeeds (`*_succeed_ack`) yet the client UI freezes or fails to update, check `%USERPROFILE%\AppData\LocalLow\YOSTAR (HONG KONG) LIMITED\StellaSora\Player.log` for Lua nil-field tracebacks.
