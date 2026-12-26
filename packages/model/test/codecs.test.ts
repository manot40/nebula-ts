import { beforeAll, describe, expect, test } from 'bun:test';
import { BSON, Int32, Long } from 'mongodb';
import { bytesToHex, hexToBytes, Bitset } from '@nebula/shared';
import {
  decodeBitset,
  decodeInt32,
  decodeInt64,
  decodeIntList,
  decodeIntMap,
  decodeIntSet,
  decodeItemParamMap,
  decodeString2IntMap,
  encodeBitset,
  encodeInt32,
  encodeInt64,
  encodeIntList,
  encodeIntMap,
  encodeIntSet,
  encodeItemParamMap,
  encodeString2IntMap,
} from '../src/index';

interface BsonVectors {
  goldenDocument: { json: string; hex: string };
  emptyDocument: { json: string; hex: string };
}

describe('Morphia BSON codec parity (Java Nebula.jar golden documents)', () => {
  let vectors: BsonVectors;

  beforeAll(async () => {
    vectors = (await Bun.file(`${import.meta.dir}/fixtures/bson-vectors.json`).json()) as BsonVectors;
  });

  test('decodes Java golden document and re-encodes to byte-identical BSON', () => {
    const bytes = hexToBytes(vectors.goldenDocument.hex);
    const doc = BSON.deserialize(bytes) as Record<string, unknown>;

    const bitset = decodeBitset(doc.bitset);
    expect(bitset.getData()).toEqual([1n, -9223372036854775807n]);
    expect(bitset.isSet(1)).toBe(true);
    expect(bitset.isSet(65)).toBe(true);
    expect(bitset.isSet(128)).toBe(true);

    const intMap = decodeIntMap(doc.intMap);
    expect(intMap.size).toBe(4);
    expect(intMap.get(5)).toBe(-1);
    expect(intMap.get(500)).toBe(123456);
    expect(intMap.get(1001)).toBe(2147483647);
    expect(intMap.get(2002)).toBe(-2147483648);

    const itemParamMap = decodeItemParamMap(doc.itemParamMap);
    expect(itemParamMap.get(5)).toBe(10);
    expect(itemParamMap.has(999)).toBe(true);
    expect(itemParamMap.get(999)).toBe(0);
    expect(itemParamMap.get(12345)).toBe(-7);

    const stringMap = decodeString2IntMap(doc.stringMap);
    expect([...stringMap.entries()]).toEqual([
      ['gamma', -22],
      ['beta', 0],
      ['alpha', 11],
    ]);

    const intList = decodeIntList(doc.intList);
    expect(intList).toEqual([-1, 0, 42, 2147483647, -2147483648]);

    const intSet = decodeIntSet(doc.intSet);
    expect([...intSet]).toEqual([10, 20, 30]);

    const reencoded = {
      bitset: encodeBitset(bitset),
      intMap: encodeIntMap(intMap),
      itemParamMap: encodeItemParamMap(itemParamMap),
      stringMap: encodeString2IntMap(stringMap),
      intList: encodeIntList(intList),
      intSet: encodeIntSet(intSet),
    };
    expect(bytesToHex(BSON.serialize(reencoded))).toBe(vectors.goldenDocument.hex);
  });

  test('decodes and re-encodes Java empty collections (storeEmpties parity)', () => {
    const bytes = hexToBytes(vectors.emptyDocument.hex);
    const doc = BSON.deserialize(bytes) as Record<string, unknown>;

    const bitset = decodeBitset(doc.emptyBitset);
    expect(bitset.getData()).toEqual([0n]);
    expect(bitset.isEmpty()).toBe(true);

    const intMap = decodeIntMap(doc.emptyIntMap);
    const itemParamMap = decodeItemParamMap(doc.emptyItemParamMap);
    const stringMap = decodeString2IntMap(doc.emptyStringMap);
    const intList = decodeIntList(doc.emptyIntList);
    const intSet = decodeIntSet(doc.emptyIntSet);

    expect(intMap.size).toBe(0);
    expect(itemParamMap.size).toBe(0);
    expect(stringMap.size).toBe(0);
    expect(intList).toEqual([]);
    expect(intSet.size).toBe(0);

    const reencoded = {
      emptyBitset: encodeBitset(bitset),
      emptyIntMap: encodeIntMap(intMap),
      emptyItemParamMap: encodeItemParamMap(itemParamMap),
      emptyStringMap: encodeString2IntMap(stringMap),
      emptyIntList: encodeIntList(intList),
      emptyIntSet: encodeIntSet(intSet),
    };
    expect(bytesToHex(BSON.serialize(reencoded))).toBe(vectors.emptyDocument.hex);
  });

  test('rejects malformed map keys and out-of-range integers', () => {
    expect(() => decodeIntMap({ abc: 1 })).toThrow(/Invalid integer map key/);
    expect(() => decodeIntMap({ 2147483648: 1 })).toThrow(/out of range/);
    expect(() => encodeInt32(2147483648)).toThrow(/out of range/);
    expect(() => decodeInt32('not-a-number')).toThrow(/Cannot decode BSON value/);
  });
});

describe('BSON primitive helpers', () => {
  test('Int32/Int64 encode/decode preserves BSON widths', () => {
    expect(encodeInt32(-5)).toBeInstanceOf(Int32);
    expect(encodeInt64(1234567890123)).toBeInstanceOf(Long);

    expect(decodeInt32(new Int32(17))).toBe(17);
    expect(decodeInt32(17)).toBe(17);
    expect(decodeInt32(Long.fromInt(19))).toBe(19);
    expect(decodeInt64(Long.fromBigInt(-9223372036854775807n))).toBe(-9223372036854775807n);
    expect(decodeInt64(42)).toBe(42n);
    expect(decodeInt64(new Int32(3))).toBe(3n);
  });

  test('Bitset encode/decode preserves signed 64-bit words', () => {
    const bitset = new Bitset([BigInt.asIntN(64, -1n), 5n]);
    const encoded = encodeBitset(bitset);
    expect(encoded[0]).toBeInstanceOf(Long);
    expect(decodeBitset(encoded).getData()).toEqual(bitset.getData());
  });
});
