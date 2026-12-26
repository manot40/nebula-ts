---
name: nebula-version-bump
description: >-
  Use this skill when updating Nebula for a new game client version or patch, updating GAME_VERSION and DEFAULT_VERSIONS, regenerating Protobuf-ES v2 files from ./proto/, checking new activities in activity-module.ts, or auditing patch deltas across resources/bin/, packages/proto/src/msg-id.ts, and ./defs/.
---

# Nebula Game Version Bump Workflow

When the game client updates or `./resources/` is refreshed from `StellaSoraData`, follow this workflow to synchronize version metadata, protos, opcodes, activities, condition enums, and custom server parameters.

---

## 1. Run the Consolidated Patch Audit (`version_audit.py`)

Run [version_audit.py](./scripts/version_audit.py) to get a single report covering version metadata, new `Activity.json` entries not yet listed in `activity-module.ts`, unknown `QuestCondition`/`AchievementCondition` values, and missing `AchievementParam`/`DormQuestParam`/`StarTowerQuestParam`/`PlayerErrorCode` entries:

```bash
python .agents/skills/nebula-version-bump/scripts/version_audit.py --lang en_US
```

---

## 2. Step-by-Step Version Update Runbook

1. **Protos & `NetMsgId` (when client `.proto` schemas changed)**:
   - Place updated `.proto` files in `./proto/` (gitignored).
   - Run:
     ```bash
     bun run proto
     ```
     (`scripts/gen-proto.ts` compiles `./proto/*.proto` directly via `protoc` + `protoc-gen-es` into `packages/proto/src/gen/`.)
   - Update `packages/proto/src/msg-id.ts` (`NetMsgId`) with new/changed opcodes.

2. **Version Metadata**:
   - Update `GAME_VERSION` in `packages/shared/src/constants.ts` if the base client version (`major.minor.patch`) changed.
   - Update per-region data versions (`global`, `kr`, `jp`, `tw`, `cn`) in `DEFAULT_VERSIONS` (`packages/shared/src/config.ts`), or override locally with `./versions.json`.

3. **Condition Enums & Error Codes**:
   - Add any new condition IDs flagged by `version_audit.py` to `AchievementCondition` (`packages/game/src/achievement/achievement-condition.ts`) and `QuestCondition` (`packages/model/src/defs/enums.ts`).
   - Sync new error codes into `PlayerErrorCode` (`packages/shared/src/error.ts`) using:
     ```bash
     python .agents/skills/nebula-custom-params/scripts/audit_custom_params.py --target errors --emit-stubs
     ```

4. **Custom Params & Activities**:
   - Check new achievements/quests flagged by `version_audit.py` and update `./defs/AchievementParam.json` (or `DormQuestParam.json` / `StarTowerQuestParam.json`).
   - Regenerate `./defs/ActivityTaskParam.json` if activity tasks changed:
     ```bash
     python .agents/skills/nebula-custom-params/scripts/gen_activity_task_params.py
     ```
   - Enable new event activity IDs in `packages/game/src/activity/activity-module.ts` and verify `packages/game/src/activity/activity-manager.ts` maps any new `ActivityType` (`packages/game/src/activity/activity-type.ts`) values.

5. **Build & Test Verification**:
   ```bash
   bun run check && bun test && bun run build
   ```
