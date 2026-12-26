import { Int32, Long } from 'mongodb';
import type { Bitset, IntMap, String2IntMap } from '@nebula/shared';

const INT32_MIN = -2_147_483_648;
const INT32_MAX = 2_147_483_647;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasToBigInt(value: unknown): value is { toBigInt(): bigint } {
  return isRecord(value) && typeof value.toBigInt === 'function';
}

function assertInt32(value: number): number {
  if (!Number.isInteger(value)) {
    throw new Error(`Expected an int32, got non-integer ${value}`);
  }
  if (value < INT32_MIN || value > INT32_MAX) {
    throw new Error(`Int32 value out of range: ${value}`);
  }
  return value;
}

export function encodeInt32(value: number): Int32 {
  return new Int32(assertInt32(value));
}

export function decodeInt32(value: unknown): number {
  if (typeof value === 'number') {
    return assertInt32(value);
  }
  if (typeof value === 'bigint') {
    return assertInt32(Number(value));
  }
  if (value instanceof Int32) {
    return assertInt32(value.value);
  }
  if (isRecord(value)) {
    if (value._bsontype === 'Int32' && typeof value.value === 'number') {
      return assertInt32(value.value);
    }
    if (hasToBigInt(value)) {
      return assertInt32(Number(value.toBigInt()));
    }
  }
  throw new Error(`Cannot decode BSON value as Int32: ${String(value)}`);
}

export function encodeInt64(value: bigint | number): Long {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) {
      throw new Error(`Expected a safe integer for Int64, got ${value}`);
    }
    return Long.fromBigInt(BigInt(value));
  }
  return Long.fromBigInt(value);
}

export function decodeInt64(value: unknown): bigint {
  if (typeof value === 'bigint') {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isInteger(value)) {
      throw new Error(`Expected an integer for Int64, got ${value}`);
    }
    return BigInt(value);
  }
  if (value instanceof Long) {
    return value.toBigInt();
  }
  if (value instanceof Int32) {
    return BigInt(value.value);
  }
  if (hasToBigInt(value)) {
    return value.toBigInt();
  }
  if (isRecord(value) && value._bsontype === 'Int32' && typeof value.value === 'number') {
    return BigInt(value.value);
  }
  throw new Error(`Cannot decode BSON value as Int64: ${String(value)}`);
}

export function decodeInt64Number(value: unknown): number {
  const bigintValue = decodeInt64(value);
  const asNumber = Number(bigintValue);
  if (!Number.isSafeInteger(asNumber)) {
    throw new Error(`Int64 value exceeds the safe number range: ${bigintValue.toString()}`);
  }
  return asNumber;
}

// Bitset (BitsetCodec): array of Int64 words

export function encodeBitset(bitset: Bitset): Long[] {
  return bitset.getData().map((word) => Long.fromBigInt(word));
}

// IntMap (Int2IntMapCodec): document of decimal integer keys -> Int32

export function encodeIntMap(map: IntMap): Record<string, Int32> {
  const out: Record<string, Int32> = {};
  for (const [key, value] of map.entries()) {
    out[String(key)] = encodeInt32(value);
  }
  return out;
}

// String2IntMap (String2IntMapCodec): document of string keys -> Int32

export function encodeString2IntMap(map: String2IntMap): Record<string, Int32> {
  const out: Record<string, Int32> = {};
  for (const [key, value] of map.entries()) {
    out[key] = encodeInt32(value);
  }
  return out;
}
