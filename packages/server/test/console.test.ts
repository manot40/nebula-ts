import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import type { CommandHandler, CommandManager } from '@nebula/game';
import { createLogger, type LogEntry } from '@nebula/shared';
import {
  commonPrefix,
  completeCommandLine,
  loadConsoleHistory,
  saveConsoleHistory,
  startServerConsole,
  suggestCommand,
} from '../src/console';
import { parseCliArgs, shouldStartConsole } from '../src/main';
import { ServerType } from '../src/context';

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

async function makeTempHistoryPath(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'nebula-console-test-'));
  tempDirs.push(dir);
  return path.join(dir, 'nested', '.nebula_history');
}

function makeFakeCommandManager(handlers: readonly CommandHandler[]): {
  manager: CommandManager;
  invoked: string[];
} {
  const labels = new Map<string, CommandHandler>();
  const commands = new Map<string, CommandHandler>();
  for (const h of handlers) {
    labels.set(h.label, h);
    commands.set(h.label, h);
    for (const alias of h.aliases) {
      commands.set(alias, h);
    }
  }
  const invoked: string[] = [];
  const manager = {
    labels,
    commands,
    async invoke(_sender: unknown, message: string) {
      invoked.push(message);
      const first = (message.trim().split(/\s+/)[0] ?? '').replace(/^[!/]/, '').toLowerCase();
      const handler = commands.get(first);
      if (!handler) {
        return { message: 'Invalid Command!' };
      }
      return { command: handler, message: `ok:${handler.label}` };
    },
  } as unknown as CommandManager;
  return { manager, invoked };
}

const SAMPLE_HANDLERS: readonly CommandHandler[] = [
  {
    label: 'account',
    aliases: [],
    desc: '!account create|delete|list',
    permission: 'admin.account',
    requireTarget: false,
    execute: () => 'ok',
  },
  {
    label: 'battlepass',
    aliases: ['bp'],
    desc: '!battlepass [free|premium]',
    permission: 'player.bp',
    requireTarget: false,
    execute: () => 'ok',
  },
  {
    label: 'give',
    aliases: ['g', 'item'],
    desc: '!give [item ids...] x(amount)',
    permission: 'player.give',
    requireTarget: true,
    execute: () => 'ok',
  },
  {
    label: 'giveall',
    aliases: ['ga'],
    desc: '!giveall [materials|discs|characters|skins]',
    permission: 'player.giveall',
    requireTarget: true,
    execute: () => 'ok',
  },
  {
    label: 'help',
    aliases: [],
    desc: '!help',
    permission: 'player.help',
    requireTarget: false,
    execute: () => 'ok',
  },
  {
    label: 'status',
    aliases: [],
    desc: '!status [@id]',
    permission: 'admin.status',
    requireTarget: false,
    execute: () => 'ok',
  },
];

function makeTestLogger(): { log: ReturnType<typeof createLogger>; entries: LogEntry[] } {
  const entries: LogEntry[] = [];
  const log = createLogger('ConsoleTest', {
    level: 'debug',
    sinks: [{ write: (entry) => entries.push(entry) }],
  });
  return { log, entries };
}

async function flushAsync(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 15));
}

describe('console helpers', () => {
  test('commonPrefix finds shared prefix', () => {
    expect(commonPrefix(['give', 'giveall'])).toBe('give');
    expect(commonPrefix(['help', 'status'])).toBe('');
    expect(commonPrefix([])).toBe('');
  });

  test('completeCommandLine lists canonical labels on empty input and preserves prefix', () => {
    const { manager } = makeFakeCommandManager(SAMPLE_HANDLERS);
    const empty = completeCommandLine('', manager);
    expect(empty.matches).toEqual(['account', 'battlepass', 'give', 'giveall', 'help', 'status']);

    const bang = completeCommandLine('!gi', manager);
    expect(bang.matches).toEqual(['!give', '!giveall']);
    expect(bang.replaceStart).toBe(0);
    expect(bang.replaceEnd).toBe(3);

    const alias = completeCommandLine('/bp', manager);
    expect(alias.matches).toEqual(['/bp']);
  });

  test('completeCommandLine completes subcommands, online @uids, and provides usage hint', () => {
    const { manager } = makeFakeCommandManager(SAMPLE_HANDLERS);

    const sub = completeCommandLine('account d', manager);
    expect(sub.matches).toEqual(['delete']);

    const uid = completeCommandLine('status @1', manager, () => [200, 102, 101]);
    expect(uid.matches).toEqual(['@101', '@102']);

    const hintOnly = completeCommandLine('give ', manager);
    expect(hintOnly.matches).toEqual([]);
    expect(hintOnly.hint).toBe('!give [item ids...] x(amount)');
  });

  test('suggestCommand finds closest match and preserves prefix', () => {
    const { manager } = makeFakeCommandManager(SAMPLE_HANDLERS);
    expect(suggestCommand('stauts', manager)).toBe('status');
    expect(suggestCommand('!gvie 1001', manager)).toBe('!give');
    expect(suggestCommand('give', manager)).toBe('giveall');
    expect(suggestCommand('zzzzzzzzzz', manager)).toBeNull();
  });

  test('parseCliArgs and shouldStartConsole disable console in non-interactive or --nohandbook runs', () => {
    expect(parseCliArgs(['--game', '--nohandbook'])).toEqual({
      serverType: ServerType.GAME,
      noHandbook: true,
    });
    expect(parseCliArgs(['--login', '--skiphandbook'])).toEqual({
      serverType: ServerType.LOGIN,
      noHandbook: true,
    });
    expect(parseCliArgs(['-game', '-nohandbook'])).toEqual({
      serverType: ServerType.BOTH,
      noHandbook: false,
    });
    expect(parseCliArgs([])).toEqual({
      serverType: ServerType.BOTH,
      noHandbook: false,
    });

    expect(
      shouldStartConsole({ stdinIsTTY: true, stdoutIsTTY: true, noHandbook: false, env: { TERM: 'xterm' } })
    ).toBe(true);
    expect(
      shouldStartConsole({ stdinIsTTY: false, stdoutIsTTY: true, noHandbook: false, env: { TERM: 'xterm' } })
    ).toBe(false);
    expect(
      shouldStartConsole({ stdinIsTTY: true, stdoutIsTTY: false, noHandbook: false, env: { TERM: 'xterm' } })
    ).toBe(false);
    expect(
      shouldStartConsole({ stdinIsTTY: true, stdoutIsTTY: true, noHandbook: true, env: { TERM: 'xterm' } })
    ).toBe(false);
    expect(
      shouldStartConsole({ stdinIsTTY: true, stdoutIsTTY: true, noHandbook: false, env: { TERM: 'dumb' } })
    ).toBe(false);
    expect(
      shouldStartConsole({ stdinIsTTY: true, stdoutIsTTY: true, noHandbook: false, env: { CI: 'true' } })
    ).toBe(false);
  });

  test('history persistence round-trips deduplicated oldest-to-newest file', async () => {
    const historyPath = await makeTempHistoryPath();
    await saveConsoleHistory(historyPath, ['status', 'status', 'give 101', 'help', 'old'], 3);
    const raw = await readFile(historyPath, 'utf8');
    expect(raw).toBe('help\ngive 101\nstatus\n');

    const loaded = await loadConsoleHistory(historyPath, 10);
    expect(loaded).toEqual(['status', 'give 101', 'help']);
  });
});

describe('startServerConsole', () => {
  test('handles Ctrl+C immediately via onSigint', async () => {
    const historyPath = await makeTempHistoryPath();
    const { manager } = makeFakeCommandManager(SAMPLE_HANDLERS);
    const { log } = makeTestLogger();
    const input = new PassThrough();
    const output = new PassThrough();
    let sigints = 0;

    const consoleCtrl = await startServerConsole({
      input,
      output,
      commandManager: manager,
      log,
      historyPath,
      onSigint: () => {
        sigints++;
      },
    });

    input.write('\x03');
    expect(sigints).toBe(1);
    expect(consoleCtrl.attached).toBe(true);

    await consoleCtrl.close();
    expect(consoleCtrl.attached).toBe(false);
  });

  test('detaches on Ctrl+D with empty line without calling onSigint and saves history', async () => {
    const historyPath = await makeTempHistoryPath();
    const { manager, invoked } = makeFakeCommandManager(SAMPLE_HANDLERS);
    const { log, entries } = makeTestLogger();
    const input = new PassThrough();
    const output = new PassThrough();
    let sigints = 0;

    const consoleCtrl = await startServerConsole({
      input,
      output,
      commandManager: manager,
      log,
      historyPath,
      onSigint: () => {
        sigints++;
      },
    });

    input.write('status\r');
    await flushAsync();
    input.write('\x04');
    await flushAsync();

    expect(invoked).toEqual(['status']);
    expect(sigints).toBe(0);
    expect(consoleCtrl.attached).toBe(false);
    expect(entries.some((e) => e.message.includes('Console detached'))).toBe(true);

    const saved = await loadConsoleHistory(historyPath);
    expect(saved).toEqual(['status']);
  });

  test('navigates persisted history with Up/Down arrows and restores draft', async () => {
    const historyPath = await makeTempHistoryPath();
    await saveConsoleHistory(historyPath, ['help', 'status']);

    const { manager, invoked } = makeFakeCommandManager(SAMPLE_HANDLERS);
    const { log } = makeTestLogger();
    const input = new PassThrough();
    const output = new PassThrough();

    const consoleCtrl = await startServerConsole({
      input,
      output,
      commandManager: manager,
      log,
      historyPath,
      onSigint: () => {},
    });

    input.write('draft');
    input.write('\x1b[A'); // -> help
    input.write('\x1b[A'); // -> status
    input.write('\r');
    await flushAsync();
    expect(invoked).toEqual(['status']);

    input.write('wip');
    input.write('\x1b[A'); // -> status
    input.write('\x1b[B'); // -> wip
    input.write('\r');
    await flushAsync();
    expect(invoked).toEqual(['status', 'wip']);

    await consoleCtrl.close();
  });

  test('does not append Did you mean for command errors without command ref', async () => {
    const historyPath = await makeTempHistoryPath();
    const { manager } = makeFakeCommandManager(SAMPLE_HANDLERS);
    manager.invoke = async () => ({
      message: 'Error - Targeted player not found or offline',
    });
    const { log, entries } = makeTestLogger();
    const input = new PassThrough();
    const output = new PassThrough();

    const consoleCtrl = await startServerConsole({
      input,
      output,
      commandManager: manager,
      log,
      historyPath,
      onSigint: () => {},
    });

    input.write('give 1001\r');
    await flushAsync();
    const last = entries.at(-1)?.message;
    expect(last).toBe('Error - Targeted player not found or offline');

    await consoleCtrl.close();
  });

  test('completes commands on Tab, shows hints, suggests typos, and redraws prompt after logs', async () => {
    const historyPath = await makeTempHistoryPath();
    const { manager, invoked } = makeFakeCommandManager(SAMPLE_HANDLERS);
    const { log, entries } = makeTestLogger();
    const input = new PassThrough();
    const output = new PassThrough();
    let written = '';
    output.on('data', (chunk: Buffer) => {
      written += chunk.toString('utf8');
    });

    const consoleCtrl = await startServerConsole({
      input,
      output,
      commandManager: manager,
      log,
      historyPath,
      onSigint: () => {},
    });

    input.write('he\t');
    consoleCtrl.writeLine('[INFO] background log');
    expect(written).toContain('[INFO] background log');
    expect(written.endsWith('nebula> help ')).toBe(true);

    input.write('\r');
    await flushAsync();
    expect(invoked).toEqual(['help']);

    input.write('give \t');
    expect(written).toContain('!give [item ids...] x(amount)');

    input.write('\x15'); // Ctrl+U clear
    input.write('stauts\r');
    await flushAsync();
    expect(entries.some((e) => e.message.includes("Did you mean 'status'?"))).toBe(true);

    await consoleCtrl.close();
  });
});
