import { describe, expect, test } from 'bun:test';
import { KeyedLock } from '../src/index';

describe('KeyedLock', () => {
  test('serializes concurrent operations sharing the same key', async () => {
    const lock = new KeyedLock<string>();
    const order: string[] = [];

    const first = lock.withLock('u1', async () => {
      order.push('a-start');
      await Bun.sleep(25);
      order.push('a-end');
      return 1;
    });

    const second = lock.withLock('u1', async () => {
      order.push('b-start');
      order.push('b-end');
      return 2;
    });

    const results = await Promise.all([first, second]);
    expect(results).toEqual([1, 2]);
    expect(order).toEqual(['a-start', 'a-end', 'b-start', 'b-end']);
  });

  test('runs operations on different keys concurrently', async () => {
    const lock = new KeyedLock<number>();
    const order: string[] = [];

    const first = lock.withLock(1, async () => {
      order.push('1-start');
      await Bun.sleep(25);
      order.push('1-end');
    });

    const second = lock.withLock(2, async () => {
      order.push('2-start');
      order.push('2-end');
    });

    await Promise.all([first, second]);
    expect(order[0]).toBe('1-start');
    expect(order[1]).toBe('2-start');
    expect(order[2]).toBe('2-end');
    expect(order[3]).toBe('1-end');
  });

  test('releases the lock when the callback throws', async () => {
    const lock = new KeyedLock<string>();

    await expect(
      lock.withLock('k', async () => {
        throw new Error('boom');
      })
    ).rejects.toThrow('boom');

    const next = await lock.withLock('k', async () => 'recovered');
    expect(next).toBe('recovered');
  });
});
