import { describe, expect, test } from 'bun:test';
import {
  CustomIntArray,
  ItemRewardList,
  ItemRewardParam,
  WeightedList,
  dateToMilliseconds,
  dateToSeconds,
  javaStringHashCode,
  randomChance,
  randomElement,
  randomRange,
  safeJsonDecode,
} from '../src';

describe('WeightedList', () => {
  test('ignores non-positive weights and tracks size and clear', () => {
    const list = new WeightedList<string>();
    list.add(0, 'zero').add(-5, 'negative').add(10, 'only');

    expect(list.size()).toBe(1);
    expect(list.next()).toBe('only');

    list.clear();
    expect(list.size()).toBe(0);
  });

  test('selects entries according to cumulative weight', () => {
    const list = new WeightedList<string>();
    list.add(1, 'a').add(3, 'b');

    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const value = list.next();
      expect(['a', 'b']).toContain(value);
      seen.add(value);
    }
    expect(seen).toEqual(new Set(['a', 'b']));
  });
});

describe('CustomIntArray', () => {
  test('add fills first zero slot before appending and counts non-zero values', () => {
    const arr = new CustomIntArray();
    arr.add(10);
    arr.add(20);
    arr.set(0, 0);
    arr.add(30);

    expect(arr.values).toEqual([30, 20]);
    expect(arr.getValueCount()).toBe(2);

    arr.set(1, 0);
    expect(arr.getValueCount()).toBe(1);
  });

  test('addAt zero-pads gaps and inserts at index', () => {
    const arr = new CustomIntArray();
    arr.addAt(2, 99);

    expect(arr.values).toEqual([0, 0, 99]);
    expect(arr.getValueCount()).toBe(1);

    arr.addAt(1, 42);
    expect(arr.values).toEqual([0, 42, 0, 99]);
    expect(arr.getValueCount()).toBe(2);
  });
});

describe('ItemRewardParam and ItemRewardList', () => {
  test('returns min when min equals max and inclusive range otherwise', () => {
    expect(new ItemRewardParam(1, 5, 5).getRandomCount()).toBe(5);

    const param = new ItemRewardParam(1, 2, 4);
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const count = param.getRandomCount();
      expect(Number.isInteger(count)).toBe(true);
      expect(count).toBeGreaterThanOrEqual(2);
      expect(count).toBeLessThanOrEqual(4);
      seen.add(count);
    }
    expect(seen).toEqual(new Set([2, 3, 4]));
  });

  test('generate aggregates duplicate item ids into ItemParamMap', () => {
    const list = new ItemRewardList([
      new ItemRewardParam(10, 3, 3),
      new ItemRewardParam(10, 2, 2),
      new ItemRewardParam(20, 7, 7),
    ]);
    const map = list.generate();

    expect(map.get(10)).toBe(5);
    expect(map.get(20)).toBe(7);
  });
});

describe('javaStringHashCode', () => {
  test('matches Java String.hashCode for empty, ASCII, and long strings', () => {
    expect(javaStringHashCode('')).toBe(0);
    expect(javaStringHashCode('abc')).toBe(96354);
    expect(javaStringHashCode('gem_1001')).toBe(1774216016);
  });
});

describe('date parsing helpers', () => {
  test('parses ISO offset datetime strings into ms and seconds', () => {
    expect(dateToMilliseconds('2025-10-20T04:00:00+00:00')).toBe(1760932800000);
    expect(dateToSeconds('2025-10-20T04:00:00+00:00')).toBe(1760932800);
    expect(dateToSeconds('2025-10-20T12:00:00+08:00')).toBe(1760932800);
  });

  test('dateToSeconds returns 0 on empty, blank, nullish, or invalid strings', () => {
    expect(dateToSeconds('')).toBe(0);
    expect(dateToSeconds('   ')).toBe(0);
    expect(dateToSeconds(null)).toBe(0);
    expect(dateToSeconds(undefined)).toBe(0);
    expect(dateToSeconds('not-a-date')).toBe(0);
  });
});

describe('random and JSON helpers', () => {
  test('randomRange is inclusive on both ends', () => {
    expect(randomRange(5, 5)).toBe(5);
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) {
      const value = randomRange(1, 10);
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(1);
      expect(value).toBeLessThanOrEqual(10);
      seen.add(value);
    }
    expect(seen.has(1)).toBe(true);
    expect(seen.has(10)).toBe(true);
  });

  test('randomChance returns false for non-positive chance', () => {
    expect(randomChance(0)).toBe(false);
    expect(randomChance(-0.5)).toBe(false);
    expect(randomChance(1)).toBe(true);
    const seen = new Set<boolean>();
    for (let i = 0; i < 200; i++) {
      seen.add(randomChance(0.5));
    }
    expect(seen).toEqual(new Set([true, false]));
  });

  test('randomElement returns undefined for empty array and element otherwise', () => {
    expect(randomElement([])).toBeUndefined();
    const values = [10, 20, 30];
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const value = randomElement(values);
      expect(value).toBeDefined();
      expect(values).toContain(value!);
      seen.add(value!);
    }
    expect(seen).toEqual(new Set(values));
  });

  test('safeJsonDecode returns null on null, undefined, or invalid JSON', () => {
    expect(safeJsonDecode(null)).toBeNull();
    expect(safeJsonDecode(undefined)).toBeNull();
    expect(safeJsonDecode('{bad')).toBeNull();
    expect(safeJsonDecode<number[]>('[1,2,3]')).toEqual([1, 2, 3]);
  });
});
