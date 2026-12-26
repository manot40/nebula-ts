import { describe, expect, test } from 'bun:test';
import { z } from 'zod/v4';
import {
  Bitset,
  EMPTY_ITEM_PARAM_MAP,
  ErrorCode,
  IntMap,
  ItemParamMap,
  NebulaError,
  PlayerErrorCode,
  String2IntMap,
  base64ToBytes,
  bytesToBase64,
  bytesToHex,
  configureLogging,
  createLogger,
  formatLogEntry,
  getDefaultLogLevel,
  hexToBytes,
  resetLogging,
} from '../src/index';
import type { LogEntry, LogSink } from '../src/index';

describe('bitset', () => {
  test('matches Java golden vectors', async () => {
    const vectors = (await Bun.file(`${import.meta.dir}/fixtures/crypto-vectors.json`).json()) as {
      bitset: {
        wordHex: string[];
        isSet1: boolean;
        isSet64: boolean;
        isSet65: boolean;
        isSet128: boolean;
        isSet2: boolean;
        toByteArrayHex: string;
        toBigEndianByteArrayHex: string;
      };
    };

    const bitset = new Bitset();
    bitset.setBit(1);
    bitset.setBit(64);
    bitset.setBit(65);
    bitset.setBit(128);
    bitset.unsetBit(64);

    expect(bitset.getData().map((word) => BigInt.asUintN(64, word).toString(16))).toEqual(
      vectors.bitset.wordHex
    );
    expect(bitset.isSet(1)).toBe(vectors.bitset.isSet1);
    expect(bitset.isSet(64)).toBe(vectors.bitset.isSet64);
    expect(bitset.isSet(65)).toBe(vectors.bitset.isSet65);
    expect(bitset.isSet(128)).toBe(vectors.bitset.isSet128);
    expect(bitset.isSet(2)).toBe(vectors.bitset.isSet2);
    expect(bytesToHex(bitset.toByteArray())).toBe(vectors.bitset.toByteArrayHex);
    expect(bytesToHex(bitset.toBigEndianByteArray())).toBe(vectors.bitset.toBigEndianByteArrayHex);
  });

  test('expands, clears and round-trips words', () => {
    const bitset = new Bitset([BigInt.asIntN(64, -1n)]);
    expect(bitset.isSet(1)).toBe(true);
    expect(bitset.isSet(64)).toBe(true);
    bitset.unsetBit(65);
    expect(bitset.getData().length).toBe(2);
    expect(bitset.isSet(65)).toBe(false);

    bitset.clear();
    expect(bitset.isEmpty()).toBe(true);
    expect(bitset.isSet(1)).toBe(false);
  });
});

describe('collections', () => {
  test('IntMap uses default-0 semantics and ordered iteration', () => {
    const map = new IntMap();
    expect(map.get(100)).toBe(0);
    expect(map.put(100, 5)).toBe(0);
    expect(map.put(100, 8)).toBe(5);
    expect(map.addTo(100, 3)).toBe(11);
    expect(map.get(100)).toBe(11);
    expect([...map.keys()]).toEqual([100]);
    expect(map.multiply(2).get(100)).toBe(22);
    expect(map.clone().get(100)).toBe(11);
  });

  test('ItemParamMap helpers match Java', () => {
    const map = ItemParamMap.of(1, 10, 2, 20);
    expect(map.get(1)).toBe(10);
    expect(map.get(2)).toBe(20);
    expect(map.add(3, 0)).toBe(0);
    expect(map.get(3)).toBe(0);
    expect(map.add(1, 5)).toBe(15);
    expect(map.toList()).toEqual([
      { id: 1, count: 15 },
      { id: 2, count: 20 },
    ]);
    expect(map.multiply(3).get(2)).toBe(60);
    expect(map.clone().get(1)).toBe(15);

    map.add(ItemParamMap.of(2, 5, 4, 7));
    expect(map.get(2)).toBe(25);
    expect(map.get(4)).toBe(7);

    expect(ItemParamMap.fromItemParams([{ id: 7, count: 2 }]).get(7)).toBe(2);
    expect(ItemParamMap.fromJsonString('{"5":10,"6":20}').toList()).toEqual([
      { id: 5, count: 10 },
      { id: 6, count: 20 },
    ]);
    expect(ItemParamMap.fromJsonString('not json').size).toBe(0);
  });

  test('EMPTY_ITEM_PARAM_MAP ignores mutation', () => {
    expect(EMPTY_ITEM_PARAM_MAP.put(1, 5)).toBe(0);
    expect(EMPTY_ITEM_PARAM_MAP.addTo(1, 5)).toBe(0);
    expect(EMPTY_ITEM_PARAM_MAP.add(1, 5)).toBe(0);
    expect(EMPTY_ITEM_PARAM_MAP.get(1)).toBe(0);
    expect(EMPTY_ITEM_PARAM_MAP.size).toBe(0);
    EMPTY_ITEM_PARAM_MAP.clear();
    expect(EMPTY_ITEM_PARAM_MAP.size).toBe(0);
  });

  test('String2IntMap uses default-0 semantics', () => {
    const map = new String2IntMap();
    expect(map.get('missing')).toBe(0);
    expect(map.put('a', 4)).toBe(0);
    expect(map.addTo('a', 2)).toBe(6);
    expect(map.clone().get('a')).toBe(6);
  });
});

describe('bytes', () => {
  test('hex and base64 round-trip', () => {
    const bytes = new Uint8Array([0, 1, 127, 128, 255]);
    expect(bytesToHex(bytes)).toBe('00017f80ff');
    expect(hexToBytes('00017f80ff')).toEqual(bytes);
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
  });
});

describe('errors', () => {
  test('error code enums match Java values', () => {
    expect(ErrorCode.SERVER_ERROR).toBe(110105);
    expect(PlayerErrorCode.ErrLogin).toBe(100110);
    expect(PlayerErrorCode.ErrDataUpdated).toBe(119914);
  });

  test('NebulaError carries code and args', () => {
    const error = new NebulaError(PlayerErrorCode.ErrBan, '2026', 'reason');
    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe(110205);
    expect(error.args).toEqual(['2026', 'reason']);
    expect(error.errorArgs).toEqual(['2026', 'reason']);
  });
});

class MemorySink implements LogSink {
  entries: LogEntry[] = [];
  flushCount = 0;
  closeCount = 0;

  write(entry: LogEntry): void {
    this.entries.push(entry);
  }

  flush(): void {
    this.flushCount++;
  }

  close(): void {
    this.closeCount++;
  }
}

describe('logger', () => {
  test('formats console and file lines', () => {
    const entry: LogEntry = {
      timestamp: new Date(2026, 0, 2, 3, 4, 5, 6),
      level: 'info',
      scope: 'AgentZone',
      message: 'hello',
    };
    expect(formatLogEntry(entry, { color: false })).toBe('[03:04:05.006] [INFO] [AgentZone] hello');
    const colored = formatLogEntry(entry, { color: true });
    expect(colored).toContain('\u001b[32mINFO\u001b[0m');
  });

  test('respects level, formats args, packets and lifecycle', async () => {
    const sink = new MemorySink();
    const log = createLogger('Test', { level: 'warn', sinks: [sink], packets: false });
    log.debug('hidden');
    log.info('hidden {}', 1);
    log.warn('value {}', 42, 'extra');
    log.packet('RECV', 1, new Uint8Array([1, 2]));

    expect(sink.entries.length).toBe(1);
    expect(sink.entries[0]!.message).toBe('value 42 extra');

    const packetSink = new MemorySink();
    const packetLog = createLogger('Packet', {
      level: 'info',
      sinks: [packetSink],
      packets: true,
      msgIdName: () => 'ike_req',
    });
    packetLog.packet('RECV', 1, new Uint8Array([0xaa, 0xbb]));
    expect(packetSink.entries[0]!.message).toBe('RECV: ike_req (1)\naabb');

    const child = log.child('Child');
    child.error('child error');
    expect(sink.entries[1]!.scope).toBe('Child');

    const parsed = z
      .object({
        NEBULA_DB_ACCOUNT_URL: z.string({ error: 'NEBULA_DB_ACCOUNT_URL is required' }),
        PORT: z.number(),
      })
      .safeParse({ PORT: 'bad' });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      log.error('Invalid configuration', parsed.error);
      const formatted = sink.entries[2]!.message;
      expect(formatted).toContain('  - NEBULA_DB_ACCOUNT_URL is required');
      expect(formatted).toContain('  - PORT: ');
      expect(formatted).not.toContain('"code"');
    }

    await log.flush();
    await log.close();
    expect(sink.flushCount).toBe(1);
    expect(sink.closeCount).toBe(1);
  });

  test('global configure and reset', () => {
    const previous = getDefaultLogLevel();
    configureLogging({ level: 'debug' });
    expect(getDefaultLogLevel()).toBe('debug');
    resetLogging();
    expect(getDefaultLogLevel()).toBe('info');
    configureLogging({ level: previous });
    resetLogging();
  });
});
