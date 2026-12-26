---
name: nebula-custom-params
description: >-
  Use this skill when auditing, extracting, or updating server-only parameter definitions in defs/ (AchievementParam.json, DormQuestParam.json, StarTowerQuestParam.json, ActivityTaskParam.json, CharGemAttrGroups.json) or syncing client enums (PlayerErrorCode, QuestCondition, AchievementCondition) from resources/bin/ and resources/language/.
---

# Nebula Custom Server Params & Enum Synchronization

Client tables in `./resources/bin/*.json` frequently omit server-evaluated completion conditions or target IDs (such as `Param1` on story/boss achievements, or `CompleteCond`/`Aim` on Dorm and Star Tower quests). Nebula fills these gaps via internal JSON arrays in `./defs/*.json` mapped by `packages/model/src/defs/custom.ts` and registered in `packages/model/src/defs/registry.ts` (`useInternal: true, loadPriority: LoadPriority.LOW`).

---

## 1. Audit Missing Custom Params & Error Codes (`audit_custom_params.py`)

Run [audit_custom_params.py](./scripts/audit_custom_params.py) to compare `./resources/bin/` against `./defs/` and `PlayerErrorCode` (`packages/shared/src/error.ts`), complete with resolved `en_US` titles and descriptions:

```bash
# Run full audit across Achievements, DormQuests, StarTowerQuests, and PlayerErrorCode
python .agents/skills/nebula-custom-params/scripts/audit_custom_params.py --target all

# Audit only achievements and print ready-to-paste JSON stubs for missing entries
python .agents/skills/nebula-custom-params/scripts/audit_custom_params.py --target achievements --emit-stubs

# Audit DormQuest or StarTowerQuest gaps with JSON stubs
python .agents/skills/nebula-custom-params/scripts/audit_custom_params.py --target dorm --emit-stubs
python .agents/skills/nebula-custom-params/scripts/audit_custom_params.py --target startower --emit-stubs

# Check resources/bin/ErrorCode.json against PlayerErrorCode (packages/shared/src/error.ts)
python .agents/skills/nebula-custom-params/scripts/audit_custom_params.py --target errors --emit-stubs
```

---

## 2. Resolving Target IDs (`Param1`, `Param2`, `CondParams`)

When `audit_custom_params.py` identifies a missing entry:
1. Read the resolved `en_US` `Title` and `Desc` output by the audit script (e.g., `"Read all episodes of Story Chapter 9"`).
2. Look up the corresponding target ID in `./resources/bin/` using `inspect_table.py`:
   ```bash
   python .agents/skills/nebula-data-extraction/scripts/inspect_table.py Story --search "Chapter 9"
   ```
3. Consult [references/param-patterns.md](./references/param-patterns.md) for the exact `CompleteCond`, `ParamCond1`, and `CondParams` layout used by each subsystem.
4. Add the entry to `./defs/<Name>.json` and verify with:
   ```bash
   bun run check && bun test
   ```

---

## 3. Event Mission Targets (`gen_activity_task_params.py`)

`ActivityTask.json` omits which level, story, or item a mission targets. Run [gen_activity_task_params.py](./scripts/gen_activity_task_params.py) after a client data update to regenerate `./defs/ActivityTaskParam.json` from the `zh_CN` text, and check the missions it prints as unmatched. Missions without an entry never progress.
