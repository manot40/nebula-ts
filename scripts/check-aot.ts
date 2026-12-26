import path from 'node:path';

const root = path.resolve(import.meta.dir, '..');

const entrypoints = [
  'packages/server/src/main.ts',
  'packages/server/src/index.ts',
  'packages/model/src/index.ts',
  'packages/game/src/index.ts',
  'packages/shared/src/index.ts',
  'packages/proto/src/index.ts',
];

const result = Bun.spawnSync([process.execPath, 'check', '--aot', '--no-script', ...entrypoints], {
  cwd: root,
  stdout: 'pipe',
  stderr: 'pipe',
});

process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
process.exit(result.exitCode ?? 1);
