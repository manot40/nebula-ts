import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dir, '..');

function findJavaRepo(): string {
  const candidates = [
    process.env.NEBULA_JAVA_REPO,
    root,
    path.dirname(root),
    path.join(path.dirname(root), 'Nebula'),
  ].filter((value): value is string => Boolean(value));

  for (const candidate of candidates) {
    const script = path.join(
      candidate,
      '.agents',
      'skills',
      'nebula-packet-re',
      'scripts',
      'export_protos.py'
    );
    if (existsSync(script)) {
      return candidate;
    }
  }

  throw new Error(
    'Could not locate export_protos.py. Set NEBULA_JAVA_REPO to the Java Nebula repository root.'
  );
}

function run(label: string, argv: string[], cwd: string): string {
  const result = Bun.spawnSync(argv, { cwd, stdout: 'pipe', stderr: 'pipe' });
  const stdout = result.stdout?.toString() ?? '';
  const stderr = result.stderr?.toString() ?? '';

  if (stdout.trim()) {
    process.stdout.write(stdout);
  }
  if (stderr.trim()) {
    process.stderr.write(stderr);
  }
  if (result.exitCode !== 0) {
    throw new Error(`${label} failed with exit code ${result.exitCode}`);
  }

  return stdout;
}

function findPlugin(): string {
  const exe = process.platform === 'win32' ? 'protoc-gen-es.exe' : 'protoc-gen-es';
  const local = path.join(root, 'node_modules', '.bin', exe);
  if (existsSync(local)) {
    return local;
  }

  const which = Bun.which('protoc-gen-es');
  if (which) {
    return which;
  }

  throw new Error('protoc-gen-es not found. Run `bun install` first.');
}

async function main(): Promise<void> {
  const javaRepo = findJavaRepo();
  const exportScript = path.join(
    javaRepo,
    '.agents',
    'skills',
    'nebula-packet-re',
    'scripts',
    'export_protos.py'
  );

  const protoDir = path.join(root, 'proto');
  const genDir = path.join(root, 'packages', 'proto', 'src', 'gen');
  const python = process.env.NEBULA_PYTHON ?? 'python';

  console.log(`[proto] Exporting .proto files from ${javaRepo}`);
  run('export_protos.py', [python, exportScript, '--no-java-options', '--out', protoDir, '--validate'], root);

  const protoc = Bun.which('protoc');
  if (!protoc) {
    throw new Error('protoc was not found on PATH.');
  }

  const protoFiles = (await readdir(protoDir)).filter((file) => file.endsWith('.proto')).sort();
  if (protoFiles.length === 0) {
    throw new Error(`No .proto files found in ${protoDir}`);
  }

  await rm(genDir, { recursive: true, force: true });
  await mkdir(genDir, { recursive: true });

  const argDir = mkdtempSync(path.join(tmpdir(), 'nebula-proto-'));
  const argFile = path.join(argDir, 'files.txt');
  writeFileSync(argFile, `${protoFiles.join('\n')}\n`, 'utf8');

  try {
    console.log(`[proto] Generating protobuf-es output for ${protoFiles.length} schemas`);
    run(
      'protoc',
      [
        protoc,
        `--plugin=protoc-gen-es=${findPlugin()}`,
        `--es_out=${genDir}`,
        '--es_opt=target=ts',
        `-I=${protoDir}`,
        `@${argFile}`,
      ],
      protoDir
    );
  } finally {
    rmSync(argDir, { recursive: true, force: true });
  }

  const generated = (await readdir(genDir)).filter((file) => file.endsWith('.ts'));
  console.log(`[proto] Generated ${generated.length} TypeScript files in ${genDir}`);
}

await main();
