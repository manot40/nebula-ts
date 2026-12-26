import { describe, expect, test } from 'bun:test';
import { SNOWFLAKE_EPOCH_MS, Snowflake, toTimestamp } from '../src/index';

describe('Snowflake', () => {
  test('matches the Java timestamp << 4 layout', () => {
    const clockMs = Number(SNOWFLAKE_EPOCH_MS) + 1_767_225_600_000;
    const generator = new Snowflake(() => clockMs);
    const timestamp = Math.trunc((clockMs - Number(SNOWFLAKE_EPOCH_MS)) / 1000);

    const first = generator.newUid();
    const second = generator.newUid();
    const third = generator.newUid();

    expect(first).toBe(BigInt(timestamp) << 4n);
    expect(second).toBe((BigInt(timestamp) << 4n) + 1n);
    expect(third).toBe((BigInt(timestamp) << 4n) + 2n);
    expect(Snowflake.toTimestamp(first)).toBe(Math.floor(clockMs / 1000));
    expect(toTimestamp(second)).toBe(Math.floor(clockMs / 1000));
  });

  test('resets sequence when the second rolls over', () => {
    let now = Number(SNOWFLAKE_EPOCH_MS) + 1000 * 123_456_789;
    const generator = new Snowflake(() => now);
    const first = generator.newUid();
    generator.newUid();
    now += 1000;
    const nextSecond = generator.newUid();
    expect(nextSecond - first).toBe(16n);
    expect(nextSecond & 0xfn).toBe(0n);
  });
});
