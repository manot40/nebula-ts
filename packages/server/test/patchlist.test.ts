import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fromBinary } from '@bufbuild/protobuf';
import { ClientDiffSchema } from '@nebula/proto/gen/Pb_pb';
import { PatchListManager, encodePatchListDiff } from '../src/patchlist';

describe('PatchListManager', () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'nebula-patch-'));
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test('caches version, serializes ClientDiff and falls back to empty diff', async () => {
    const patchPath = path.join(dir, 'patchlist.json');
    await writeFile(
      patchPath,
      JSON.stringify({
        version: 155,
        files: [
          { name: 'a.bin', hash: 'abc', version: 12, additionalPath: 'cdn' },
          { name: 'b.bin', hash: 'def', version: 99, additionalPath: '' },
        ],
      }),
      'utf8'
    );

    const manager = new PatchListManager(patchPath, 100);
    await manager.reload();
    expect(manager.dataVersion).toBe(155);

    const diff = fromBinary(ClientDiffSchema, manager.clientDiff);
    expect(diff.diff.length).toBe(2);
    expect(diff.diff[0]!.fileName).toBe('a.bin');
    expect(diff.diff[0]!.hash).toBe('abc');
    // Java PatchList.toProto sets every FileDiff.Version from the patchlist version.
    expect(diff.diff[0]!.version).toBe(155n);
    expect(diff.diff[0]!.additionalPath).toBe('cdn');
    expect(diff.diff[1]!.fileName).toBe('b.bin');
    expect(diff.diff[1]!.version).toBe(155n);

    const missing = new PatchListManager(path.join(dir, 'missing.json'), 100);
    await missing.reload();
    expect(missing.dataVersion).toBe(100);
    expect(missing.clientDiff.length).toBe(0);

    const invalidPath = path.join(dir, 'invalid.json');
    await writeFile(invalidPath, JSON.stringify({ version: 'not-a-number', files: [] }), 'utf8');
    const invalid = new PatchListManager(invalidPath, 100);
    await invalid.reload();
    expect(invalid.dataVersion).toBe(100);
    expect(invalid.clientDiff.length).toBe(0);
  });

  test("encodePatchListDiff matches Java's proto layout", () => {
    const encoded = encodePatchListDiff({
      version: 7,
      files: [{ name: 'f', hash: 'h', version: 1, additionalPath: '' }],
    });
    const decoded = fromBinary(ClientDiffSchema, encoded);
    expect(decoded.diff.length).toBe(1);
    expect(decoded.diff[0]!.fileName).toBe('f');
    expect(decoded.diff[0]!.hash).toBe('h');
    expect(decoded.diff[0]!.version).toBe(7n);
    expect(decoded.diff[0]!.additionalPath).toBe('');
  });
});
