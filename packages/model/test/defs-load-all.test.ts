import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { javaStringHashCode } from '@nebula/shared';
import { DEF_REGISTRY, GameData, loadGameData } from '../src/defs';

const localResources = path.resolve(import.meta.dir, '../../../../resources');
const resourceDir =
  process.env.NEBULA_RESOURCE_DIR ??
  (existsSync(localResources)
    ? localResources
    : path.resolve(import.meta.dir, '../../../../Nebula/resources'));
const defsDir = path.resolve(import.meta.dir, '../../../defs');

describe('GameData full real-data load', () => {
  test('registers all 198 defs and loads every table from resources/bin + defs', async () => {
    expect(DEF_REGISTRY.length).toBe(198);

    const { gameData, counts } = await loadGameData({ resourceDir, defsDir });
    expect(counts.length).toBe(198);

    // Every registered table with data loaded cleanly with zero errors.
    expect(gameData.characterDataTable.size()).toBeGreaterThan(0);
    expect(gameData.discDataTable.size()).toBeGreaterThan(0);
    expect(gameData.itemDataTable.size()).toBeGreaterThan(0);
    expect(gameData.achievementDataTable.size()).toBeGreaterThan(0);
    expect(gameData.activityTaskDataTable.size()).toBeGreaterThan(0);
    expect(gameData.dormQuestDataTable.size()).toBeGreaterThan(0);
    expect(gameData.starTowerQuestDataTable.size()).toBeGreaterThan(0);
    expect(gameData.charGemAttrGroupDataTable.size()).toBe(12);
    expect(gameData.gachaDataTable.size()).toBeGreaterThan(0);

    // Cross-table onLoad wiring checks.
    expect(gameData.achievementsByCondition.size).toBeGreaterThan(0);
    expect(gameData.dropPackages.size).toBeGreaterThan(0);
    expect(gameData.gachaPackages.size).toBeGreaterThan(0);
    expect(gameData.secondarySkillGroups.size).toBeGreaterThan(0);
    expect(gameData.subNoteSkillDropGroups.size).toBeGreaterThan(0);
    expect(gameData.storySetChapterIds.size).toBeGreaterThan(0);
    expect(gameData.maxAffinityLevel).toBeGreaterThan(0);

    // Internal AchievementParam wired onto AchievementDef.
    expect(gameData.achievementDataTable.get(22)?.param1).toBe(112);

    // Internal ActivityTaskParam wired onto ActivityTaskDef.
    expect(gameData.activityTaskDataTable.get(100030106)?.param).toBe(1000101);

    // Internal DormQuestParam wired onto DormQuestDef.
    expect(gameData.dormQuestDataTable.get(500010)?.completeCond).toBe(163);

    // Internal StarTowerQuestParam wired onto StarTowerQuestDef.
    expect(gameData.starTowerQuestDataTable.get(100)?.completeCond).toBe(515);

    // CharGemAttrValueDef wired into CharGemAttrGroupDef.
    let populatedAttrTypes = 0;
    for (const group of gameData.charGemAttrGroupDataTable) {
      for (const attrType of group.attributeTypes) {
        if (attrType.values.size() > 0) populatedAttrTypes++;
      }
    }
    expect(populatedAttrTypes).toBeGreaterThan(0);

    // CharacterDesDef wired onto CharacterDef.
    let charsWithDes = 0;
    for (const ch of gameData.characterDataTable) {
      if (ch.des) charsWithDes++;
    }
    expect(charsWithDes).toBeGreaterThan(0);

    // Dating events wired onto DatingLandmarkDef.
    let landmarksWithEvents = 0;
    for (const lm of gameData.datingLandmarkDataTable) {
      if (lm.landmarkEvents.size > 0 || lm.characterEvents.size > 0 || lm.afterBranches.length > 0) {
        landmarksWithEvents++;
      }
    }
    expect(landmarksWithEvents).toBeGreaterThan(0);

    // Mall string-hashed IDs resolve cleanly.
    const firstGem = [...gameData.mallGemDataTable][0];
    expect(firstGem).toBeDefined();
    expect(gameData.mallGemDataTable.get(javaStringHashCode(firstGem!.IdString))).toBe(firstGem);

    // StoryDef parses ItemParam's Tid/Qty JSON keys.
    expect(gameData.storyDataTable.get(100)?.rewards.get(2)).toBe(30);

    expect(gameData).toBeInstanceOf(GameData);
  });
});
