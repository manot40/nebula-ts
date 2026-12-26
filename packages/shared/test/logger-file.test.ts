import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { FileLogSink, formatLogEntry, stripAnsi } from '../src/index';
import type { LogEntry } from '../src/index';

describe('FileLogSink', () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'nebula-logs-'));
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test('rotates latest.log on startup, writes uncolored lines and closes', async () => {
    const latestPath = path.join(dir, 'latest.log');
    await writeFile(latestPath, 'previous run\n', 'utf8');

    const sink = new FileLogSink({ dir, file: 'latest.log', flushIntervalMs: 60_000 });
    await sink.init();

    const filesAfterInit = await readdir(dir);
    const rotated = filesAfterInit.filter((name) => name !== 'latest.log');
    expect(rotated.length).toBe(1);
    expect(rotated[0]).toMatch(/^\d{4}-\d{2}-\d{2}-\d{6}\.log$/);
    expect(await readFile(path.join(dir, rotated[0]!), 'utf8')).toBe('previous run\n');

    const entry: LogEntry = {
      timestamp: new Date(2026, 0, 2, 3, 4, 5, 6),
      level: 'warn',
      scope: 'Test',
      message: 'persisted \u001b[32mgreen\u001b[0m text',
    };
    sink.write(entry);
    await sink.flush();
    await sink.close();

    const written = await readFile(latestPath, 'utf8');
    expect(written).toBe(`${stripAnsi(formatLogEntry(entry, { color: false }))}\n`);
    expect(written).toBe('[03:04:05.006] [WARN ] [Test] persisted green text\n');
    expect(written).not.toContain('\u001b[');
  });
});
