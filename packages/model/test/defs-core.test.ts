import { describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { z } from 'zod/v4';
import { ItemRewardList } from '@nebula/shared';
import {
  AchievementParamCond,
  BaseDef,
  DataTable,
  DatingEventType,
  ElementType,
  ItemSubType,
  ItemType,
  LoadPriority,
  QuestCondition,
  QuestType,
  RoomType,
  loadDefSpecs,
  type DefTableSpec,
} from '../src/defs';

class TestDef extends BaseDef {
  Id = 0;
  SubId = 0;
  Label = '';
  Secondary = false;

  override getId(): number {
    return this.Id;
  }

  override getSecondaryId(): number {
    return this.SubId;
  }

  override hasSecondaryKey(): boolean {
    return this.Secondary;
  }
}

describe('BaseDef.parseRewards', () => {
  test('splits 2-, 3-, and 4-element preview tuples and handles min = -1', () => {
    const def = new TestDef();
    const first = new ItemRewardList();
    const regular = new ItemRewardList();

    def.parseRewards(
      JSON.stringify([
        [100],
        [101, 5],
        [102, 3, 1],
        [103, 2, 0],
        [104, 10, 20, 1],
        [105, 4, 8, 0],
        [106, -1, 1],
      ]),
      first,
      regular
    );

    expect(first.map((r) => [r.id, r.min, r.max])).toEqual([
      [102, 3, 3],
      [104, 10, 20],
      [106, 0, 1],
    ]);
    expect(regular.map((r) => [r.id, r.min, r.max])).toEqual([
      [101, 5, 5],
      [103, 2, 2],
      [105, 4, 8],
    ]);
  });

  test('leaves lists untouched for null, undefined, or malformed preview JSON', () => {
    const def = new TestDef();
    const first = new ItemRewardList();
    const regular = new ItemRewardList();

    def.parseRewards(null, first, regular);
    def.parseRewards(undefined, first, regular);
    def.parseRewards('{invalid', first, regular);

    expect(first.length).toBe(0);
    expect(regular.length).toBe(0);
  });
});

describe('DataTable', () => {
  test('stores and retrieves primary and composite secondary keys', () => {
    const table = new DataTable<TestDef>();
    const a = Object.assign(new TestDef(), { Id: 10, Label: 'a' });
    const b = Object.assign(new TestDef(), { Id: 20, SubId: 3, Secondary: true, Label: 'b' });

    table.add(a);
    table.add(b);

    expect(table.size()).toBe(2);
    expect(table.contains(10)).toBe(true);
    expect(table.has(10)).toBe(true);
    expect(table.get(10)).toBe(a);
    expect(table.get(20, 3)).toBe(b);
    expect(table.get(999)).toBeUndefined();
    expect([...table]).toEqual([a, b]);
    expect([...table.keys()]).toEqual([10, (20 << 16) + 3]);
    expect([...table.values()]).toEqual([a, b]);
  });
});

describe('Enums', () => {
  test('match Java enum values and AchievementParamCond operators', () => {
    expect(LoadPriority.LOWEST).toBe(0);
    expect(LoadPriority.LOW).toBe(1);
    expect(LoadPriority.NORMAL).toBe(2);
    expect(LoadPriority.HIGH).toBe(3);
    expect(LoadPriority.HIGHEST).toBe(4);

    expect(ElementType.AQUA.value).toBe(1);
    expect([...ElementType.AQUA.gemAttrTypes]).toEqual([17, 23]);
    expect(ElementType.isElementSubNote(90018)).toBe(true);
    expect(ElementType.isElementSubNote(1)).toBe(false);

    expect(ItemType.Res).toBe(1);
    expect(ItemType.AvatarFrame).toBe(22);
    expect(ItemSubType.CharShard).toBe(6);
    expect(ItemSubType.AvatarFrame).toBe(59);

    expect(DatingEventType.LimitedLandmark).toBe(5);
    expect(RoomType.UnifyBattleRoom).toBe(15);
    expect(QuestType.GuideMission).toBe(16);
    expect(QuestCondition.BattleTotal).toBe(3);
    expect(QuestCondition.TowerBattleWithPartner).toBe(541);

    expect(AchievementParamCond.getByValue(0).test(5, 5)).toBe(true);
    expect(AchievementParamCond.getByValue(1).test(5, 999)).toBe(true);
    expect(AchievementParamCond.getByValue(2).test(5, 4)).toBe(true);
    expect(AchievementParamCond.getByValue(3).test(5, 6)).toBe(true);
    expect(AchievementParamCond.getByValue(4).test(5, 5)).toBe(true);
    expect(AchievementParamCond.getByValue(5).test(5, 4)).toBe(true);
    expect(AchievementParamCond.getByValue(6).test(5, 5)).toBe(true);
    expect(AchievementParamCond.getByValue(999)).toBe(AchievementParamCond.EQUALS);
  });
});

describe('loadDefSpecs', () => {
  test('sorts by descending LoadPriority, validates internal zod schemas, and invokes onLoad', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'nebula-defs-test-'));
    try {
      const binDir = path.join(dir, 'bin');
      const defsDir = path.join(dir, 'defs');
      Bun.spawnSync(['cmd', '/c', 'mkdir', binDir, defsDir]);

      writeFileSync(path.join(binDir, 'Ext.json'), JSON.stringify({ '1': { Id: 1, Label: 'ext-one' } }));
      writeFileSync(path.join(defsDir, 'Int.json'), JSON.stringify([{ Id: 2, Label: 'int-two' }]));

      const order: string[] = [];
      const extTable = new DataTable<TestDef>();
      const specs: DefTableSpec<object, BaseDef>[] = [
        {
          name: 'Int.json',
          useInternal: true,
          loadPriority: LoadPriority.LOW,
          schema: z.object({ Id: z.number().int(), Label: z.string() }),
          hydrate: (raw) => {
            const d = Object.assign(new TestDef(), raw);
            const orig = d.onLoad.bind(d);
            d.onLoad = () => {
              order.push(`int:${d.Id}`);
              orig(undefined);
            };
            return d;
          },
        },
        {
          name: 'Ext.json',
          loadPriority: LoadPriority.HIGH,
          getTable: () => extTable,
          hydrate: (raw) => {
            const d = Object.assign(new TestDef(), raw);
            const orig = d.onLoad.bind(d);
            d.onLoad = () => {
              order.push(`ext:${d.Id}`);
              orig(undefined);
            };
            return d;
          },
        },
      ];

      await loadDefSpecs({}, specs, { resourceDir: dir, defsDir });

      expect(order).toEqual(['ext:1', 'int:2']);
      expect(extTable.get(1)?.Label).toBe('ext-one');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('throws on invalid internal zod schema row', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'nebula-defs-bad-'));
    try {
      const defsDir = path.join(dir, 'defs');
      Bun.spawnSync(['cmd', '/c', 'mkdir', defsDir]);
      writeFileSync(path.join(defsDir, 'Bad.json'), JSON.stringify([{ Id: 'not-a-num' }]));

      const specs: DefTableSpec<object, BaseDef>[] = [
        {
          name: 'Bad.json',
          useInternal: true,
          loadPriority: LoadPriority.NORMAL,
          schema: z.object({ Id: z.number().int() }),
          hydrate: (raw) => Object.assign(new TestDef(), raw),
        },
      ];

      await expect(loadDefSpecs({}, specs, { resourceDir: dir, defsDir })).rejects.toThrow();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
