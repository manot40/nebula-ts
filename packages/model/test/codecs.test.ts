import { beforeAll, describe, expect, test } from 'bun:test';
import { BSON, Int32, Long } from 'mongodb';
import { Bitset, IntMap, ItemParamMap, String2IntMap, bytesToHex, hexToBytes } from '@nebula/shared';
import { decodeInt32, decodeInt64, encodeInt32, encodeInt64, fromBsonValue, toBsonValue } from '../src/index';

interface BsonVectors {
  goldenDocument: { json: string; hex: string };
  emptyDocument: { json: string; hex: string };
}

describe('Morphia BSON codec parity (Java Nebula.jar golden documents)', () => {
  let vectors: BsonVectors;

  beforeAll(async () => {
    vectors = (await Bun.file(`${import.meta.dir}/fixtures/bson-vectors.json`).json()) as BsonVectors;
  });

  test('encodes and decodes the Java golden document', () => {
    const encoded = toBsonValue({
      bitset: new Bitset([1n, -9223372036854775807n]),
      intMap: new IntMap([
        [5, -1],
        [500, 123456],
        [1001, 2147483647],
        [2002, -2147483648],
      ]),
      itemParamMap: new ItemParamMap([
        [5, 10],
        [999, 0],
        [12345, -7],
      ]),
      stringMap: new String2IntMap([
        ['gamma', -22],
        ['beta', 0],
        ['alpha', 11],
      ]),
      intList: [-1, 0, 42, 2147483647, -2147483648],
      intSet: new Set([10, 20, 30]),
    }) as BSON.Document;
    expect(bytesToHex(BSON.serialize(encoded))).toBe(vectors.goldenDocument.hex);

    expect(fromBsonValue(BSON.deserialize(hexToBytes(vectors.goldenDocument.hex)))).toEqual({
      bitset: [1, -9223372036854775807n],
      intMap: { 5: -1, 500: 123456, 1001: 2147483647, 2002: -2147483648 },
      itemParamMap: { 5: 10, 999: 0, 12345: -7 },
      stringMap: { gamma: -22, beta: 0, alpha: 11 },
      intList: [-1, 0, 42, 2147483647, -2147483648],
      intSet: [10, 20, 30],
    });
  });

  test('encodes and decodes Java empty collections (storeEmpties parity)', () => {
    const encoded = toBsonValue({
      emptyBitset: new Bitset(),
      emptyIntMap: new IntMap(),
      emptyItemParamMap: new ItemParamMap(),
      emptyStringMap: new String2IntMap(),
      emptyIntList: [],
      emptyIntSet: new Set(),
    }) as BSON.Document;
    expect(bytesToHex(BSON.serialize(encoded))).toBe(vectors.emptyDocument.hex);

    expect(fromBsonValue(BSON.deserialize(hexToBytes(vectors.emptyDocument.hex)))).toEqual({
      emptyBitset: [0],
      emptyIntMap: {},
      emptyItemParamMap: {},
      emptyStringMap: {},
      emptyIntList: [],
      emptyIntSet: [],
    });
  });

  test('rejects out-of-range integers', () => {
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
});
