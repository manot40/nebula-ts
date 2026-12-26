import { expect, test } from 'bun:test';
import {
  big,
  docArray,
  docEntries,
  mapToDoc,
  num,
  numArray,
  numEntries,
  toBitset,
  toIntSet,
  toString2IntMap,
} from '../src/doc';

test('document readers skip malformed values', () => {
  const raw = { 1: 5, x: 6, 2: 'no', 3: { a: 1 }, 4: null, 5: [1] };
  expect([...numEntries(raw)]).toEqual([[1, 5]]);
  expect([...docEntries(raw)]).toEqual([[3, { a: 1 }]]);
  for (const bad of [null, undefined, 3, 'x', [1]]) expect([...numEntries(bad)]).toEqual([]);
  expect(numArray([1, '2', null, 3])).toEqual([1, 3]);
  expect(numArray({ length: 1 })).toEqual([]);
  expect(docArray([{ a: 1 }, null, [1], 2])).toEqual([{ a: 1 }]);
  expect([num(0, 7), num('1', 7), num(undefined)]).toEqual([0, 7, 0]);
  expect([big(5n), big(5), big('5', 9n)]).toEqual([5n, 5n, 9n]);
});

test('mapToDoc round-trips through the entry readers', () => {
  const map = new Map([
    [1, 10],
    [2, 20],
  ]);
  expect(new Map(numEntries(mapToDoc(map)))).toEqual(map);
  expect(mapToDoc(map, (v) => [v])).toEqual({ 1: [10], 2: [20] });
});

test('collection readers fall back on malformed input', () => {
  expect(num(7n)).toBe(7);
  expect(numArray('x', [0, 0])).toEqual([0, 0]);
  expect(numArray([], [0, 0])).toEqual([]);
  expect(toIntSet([1, '2', 1])).toEqual(new Set([1]));
  expect(toBitset([5n, 3, 'x']).getData()).toEqual([5n, 3n, 0n]);
  expect(toBitset(null).getData()).toEqual([0n]);
  expect([...toString2IntMap({ 'gem.tier1': 2, bad: 'x' }).entries()]).toEqual([['gem.tier1', 2]]);
});
