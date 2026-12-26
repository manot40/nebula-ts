import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { clearLine, cursorTo, emitKeypressEvents, moveCursor } from 'node:readline';
import type { CommandManager } from '@nebula/game';
import type { Logger } from '@nebula/shared';

export const DEFAULT_CONSOLE_PROMPT = 'nebula> ';
export const DEFAULT_HISTORY_PATH = './data/.nebula_history';
export const DEFAULT_HISTORY_SIZE = 200;

const ANSI_DIM = '\x1b[2m';
const ANSI_RESET = '\x1b[0m';
// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_PATTERN = /[\x00-\x1f\x7f]/;

const COMMAND_SUBCOMMANDS: Readonly<Record<string, readonly string[]>> = {
  account: ['create', 'delete', 'list'],
  arena: ['clear', 'generic', 'ignis', 'ventus', 'lux', 'aqua', 'terra', 'umbra'],
  ban: ['all', 'ip', 'uid'],
  battlepass: ['free', 'premium'],
  character: ['all'],
  clean: ['all', 'items', 'resources'],
  disc: ['all'],
  finale: ['unlockall', 'tickets'],
  giveall: ['materials', 'discs', 'characters', 'skins'],
  unban: ['all', 'ip', 'uid'],
};

interface KeyInfo {
  name?: string;
  ctrl?: boolean;
  meta?: boolean;
  shift?: boolean;
}

export interface ConsoleInput extends NodeJS.ReadableStream {
  setRawMode?(mode: boolean): unknown;
  resume(): this;
  pause(): this;
  on(event: string, listener: (...args: unknown[]) => void): this;
  once(event: string, listener: (...args: unknown[]) => void): this;
  off(event: string, listener: (...args: unknown[]) => void): this;
}

export interface ConsoleOutput extends NodeJS.WritableStream {
  columns?: number;
}

export interface CompletionResult {
  readonly matches: readonly string[];
  readonly replaceStart: number;
  readonly replaceEnd: number;
  readonly hint?: string;
  readonly appendSpace?: boolean;
}

export interface ServerConsoleOptions {
  readonly input?: ConsoleInput;
  readonly output?: ConsoleOutput;
  readonly commandManager: CommandManager;
  readonly log: Logger;
  readonly onSigint: () => void;
  readonly getOnlineUids?: () => readonly number[];
  readonly prompt?: string;
  readonly historyPath?: string;
  readonly historySize?: number;
}

export interface ServerConsole {
  readonly attached: boolean;
  writeLine(line: string): void;
  close(): Promise<void>;
}

/** Longest shared prefix of a non-empty string list. */
export function commonPrefix(values: readonly string[]): string {
  const first = values[0];
  if (!first) return '';
  let length = first.length;
  for (let i = 1; i < values.length; i++) {
    const value = values[i]!;
    length = Math.min(length, value.length);
    for (let j = 0; j < length; j++) {
      if (value[j] !== first[j]) {
        length = j;
        break;
      }
    }
    if (length === 0) return '';
  }
  return first.slice(0, length);
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  let prev = new Array<number>(b.length + 1);
  let curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    const ca = a[i - 1];
    for (let j = 1; j <= b.length; j++) {
      const cost = ca === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1]! + 1, prev[j]! + 1, prev[j - 1]! + cost);
    }
    const swap = prev;
    prev = curr;
    curr = swap;
  }

  return prev[b.length]!;
}

/** Returns the closest command label or alias when input is likely a typo. */
export function suggestCommand(input: string, commandManager: CommandManager): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const firstToken = trimmed.split(/\s+/)[0] ?? '';
  const hasPrefix = firstToken.startsWith('/') || firstToken.startsWith('!');
  const prefix = hasPrefix ? firstToken[0]! : '';
  const query = (hasPrefix ? firstToken.slice(1) : firstToken).toLowerCase();
  if (!query) return null;

  const maxDistance = query.length >= 6 ? 3 : 2;
  let best: string | null = null;
  let bestDist = maxDistance + 1;
  let bestIsLabel = false;

  for (const key of commandManager.commands.keys()) {
    const lowerKey = key.toLowerCase();
    if (lowerKey === query) continue;
    const dist = levenshtein(query, lowerKey);
    const isLabel = commandManager.labels.has(key);
    if (dist < bestDist || (dist === bestDist && isLabel && !bestIsLabel)) {
      best = key;
      bestDist = dist;
      bestIsLabel = isLabel;
    }
  }

  return best !== null ? `${prefix}${best}` : null;
}

/** Computes tab-completion matches and optional usage hint for the cursor prefix. */
export function completeCommandLine(
  beforeCursor: string,
  commandManager: CommandManager,
  getOnlineUids: () => readonly number[] = () => []
): CompletionResult {
  const trimmedStart = beforeCursor.length - beforeCursor.trimStart().length;
  const content = beforeCursor.slice(trimmedStart);
  const firstSpace = content.indexOf(' ');

  if (firstSpace === -1) {
    const hasPrefix = content.startsWith('/') || content.startsWith('!');
    const prefix = hasPrefix ? content[0]! : '';
    const query = (hasPrefix ? content.slice(1) : content).toLowerCase();

    const labels = [...commandManager.labels.keys()].sort();
    const labelMatches = labels.filter((label) => label.toLowerCase().startsWith(query));
    let names = labelMatches;

    if (query.length > 0 && labelMatches.length === 0) {
      const aliases = [...commandManager.commands.keys()]
        .filter((key) => !commandManager.labels.has(key) && key.toLowerCase().startsWith(query))
        .sort();
      names = aliases;
    }

    return {
      matches: names.map((name) => `${prefix}${name}`),
      replaceStart: trimmedStart,
      replaceEnd: beforeCursor.length,
      appendSpace: true,
    };
  }

  const rawFirst = content.slice(0, firstSpace);
  const label = (
    rawFirst.startsWith('/') || rawFirst.startsWith('!') ? rawFirst.slice(1) : rawFirst
  ).toLowerCase();
  const handler = commandManager.commands.get(label);
  if (!handler) {
    return { matches: [], replaceStart: beforeCursor.length, replaceEnd: beforeCursor.length };
  }

  const afterFirst = content.slice(firstSpace);
  const tokenMatch = /(\S*)$/.exec(afterFirst);
  const partial = tokenMatch ? tokenMatch[1]! : '';
  const replaceStart = beforeCursor.length - partial.length;

  const priorArgsText = afterFirst.slice(0, afterFirst.length - partial.length).trim();
  const argIndex = priorArgsText.length === 0 ? 0 : priorArgsText.split(/\s+/).length;

  if (partial.startsWith('@')) {
    const uidPrefix = partial.slice(1);
    const uidMatches = [...new Set(getOnlineUids())]
      .sort((a, b) => a - b)
      .map((uid) => `@${uid}`)
      .filter((token) => token.slice(1).startsWith(uidPrefix));
    return {
      matches: uidMatches,
      replaceStart,
      replaceEnd: beforeCursor.length,
      hint: handler.desc,
      appendSpace: true,
    };
  }

  const subcommands = COMMAND_SUBCOMMANDS[handler.label];
  if (argIndex === 0 && subcommands) {
    const lowerPartial = partial.toLowerCase();
    const matches = subcommands.filter((sub) => sub.startsWith(lowerPartial));
    if (matches.length > 0) {
      return {
        matches,
        replaceStart,
        replaceEnd: beforeCursor.length,
        hint: handler.desc,
        appendSpace: true,
      };
    }
  }

  return {
    matches: [],
    replaceStart,
    replaceEnd: beforeCursor.length,
    hint: handler.desc,
  };
}

function normalizeHistory(entries: readonly string[], maxSize: number): string[] {
  const result: string[] = [];
  for (const raw of entries) {
    const line = raw.trim();
    if (!line) continue;
    if (result[result.length - 1] === line) continue;
    result.push(line);
    if (result.length >= maxSize) break;
  }
  return result;
}

/** Loads persisted command history from disk (returned newest-first). */
export async function loadConsoleHistory(
  historyPath: string,
  maxSize = DEFAULT_HISTORY_SIZE
): Promise<string[]> {
  try {
    const file = Bun.file(historyPath);
    if (!(await file.exists())) {
      return [];
    }
    const text = await file.text();
    const lines = text.split(/\r?\n/);
    // File is stored oldest-to-newest; reverse to newest-first for in-memory navigation.
    return normalizeHistory(lines.reverse(), maxSize);
  } catch {
    return [];
  }
}

/** Persists command history to disk (stored oldest-to-newest). */
export async function saveConsoleHistory(
  historyPath: string,
  historyNewestFirst: readonly string[],
  maxSize = DEFAULT_HISTORY_SIZE
): Promise<void> {
  try {
    const trimmed = normalizeHistory(historyNewestFirst, maxSize).reverse();
    await mkdir(path.dirname(historyPath), { recursive: true });
    const content = trimmed.length > 0 ? `${trimmed.join('\n')}\n` : '';
    await Bun.write(historyPath, content);
  } catch {
    // Best effort persistence; ignore I/O errors during shutdown/detach.
  }
}

function formatColumns(items: readonly string[], maxWidth: number): string {
  const width = Math.max(20, maxWidth);
  const longest = items.reduce((max, item) => Math.max(max, item.length), 0);
  const colWidth = longest + 2;
  const cols = Math.max(1, Math.floor(width / colWidth));
  const lines: string[] = [];
  for (let i = 0; i < items.length; i += cols) {
    const row = items.slice(i, i + cols);
    lines.push(row.map((item, idx) => (idx === row.length - 1 ? item : item.padEnd(colWidth))).join(''));
  }
  return lines.join('\n');
}

/** Starts an interactive raw-mode console with prompt, history, tab completion, and log-safe redraw. */
export async function startServerConsole(options: ServerConsoleOptions): Promise<ServerConsole> {
  const input: ConsoleInput = options.input ?? process.stdin;
  const output: ConsoleOutput = options.output ?? process.stdout;
  const prompt = options.prompt ?? DEFAULT_CONSOLE_PROMPT;
  const historyPath = options.historyPath ?? DEFAULT_HISTORY_PATH;
  const historySize = options.historySize ?? DEFAULT_HISTORY_SIZE;
  const { commandManager, log, onSigint, getOnlineUids } = options;

  const history = await loadConsoleHistory(historyPath, historySize);
  let historyIndex = -1;
  let draftLine = '';

  let buffer = '';
  let cursor = 0;
  let attached = true;
  let closed = false;
  let busy = false;
  let queue: Promise<void> = Promise.resolve();

  const renderPrompt = (): void => {
    if (!attached) return;
    cursorTo(output, 0);
    clearLine(output, 0);
    output.write(`${prompt}${buffer}`);
    const back = buffer.length - cursor;
    if (back > 0) {
      moveCursor(output, -back, 0);
    }
  };

  const writeAbovePrompt = (text: string): void => {
    if (attached && !busy) {
      clearLine(output, 0);
      cursorTo(output, 0);
      output.write(`${text}\n`);
      renderPrompt();
      return;
    }
    output.write(`${text}\n`);
  };

  const pushHistory = (line: string): void => {
    if (!line) return;
    if (history[0] !== line) {
      history.unshift(line);
      if (history.length > historySize) {
        history.length = historySize;
      }
    }
    historyIndex = -1;
    draftLine = '';
  };

  const replaceRange = (start: number, end: number, text: string): void => {
    buffer = `${buffer.slice(0, start)}${text}${buffer.slice(end)}`;
    cursor = start + text.length;
  };

  const handleTab = (): void => {
    const result = completeCommandLine(buffer.slice(0, cursor), commandManager, getOnlineUids);
    if (result.matches.length === 1) {
      const match = result.matches[0]!;
      const shouldAddSpace = result.appendSpace === true && cursor === buffer.length;
      replaceRange(result.replaceStart, result.replaceEnd, shouldAddSpace ? `${match} ` : match);
      renderPrompt();
      return;
    }

    if (result.matches.length > 1) {
      const prefix = commonPrefix(result.matches);
      const current = buffer.slice(result.replaceStart, result.replaceEnd);
      if (prefix.length > current.length) {
        replaceRange(result.replaceStart, result.replaceEnd, prefix);
        renderPrompt();
        return;
      }
      writeAbovePrompt(formatColumns(result.matches, output.columns ?? 80));
      return;
    }

    if (result.hint) {
      writeAbovePrompt(`${ANSI_DIM}${result.hint}${ANSI_RESET}`);
    }
  };

  const submitLine = (): void => {
    const line = buffer.trim();
    buffer = '';
    cursor = 0;
    historyIndex = -1;
    draftLine = '';
    output.write('\n');

    if (!line) {
      renderPrompt();
      return;
    }

    pushHistory(line);
    busy = true;
    queue = queue
      .then(async () => {
        const result = await commandManager.invoke(null, line);
        let message = result.message;

        if (!result.command && result.message === 'Invalid Command!') {
          const suggestion = suggestCommand(line, commandManager);
          if (suggestion) message = `${message} Did you mean '${suggestion}'?`;
        }

        const error = /error|invalid/.test(message.toLowerCase());
        error ? log.error(message) : log.info(message);
      })
      .finally(() => {
        busy = false;
        if (attached) {
          renderPrompt();
        }
      });
  };

  const cleanup = (notifyDetach: boolean): Promise<void> => {
    if (closed) {
      return Promise.resolve();
    }
    closed = true;
    attached = false;

    input.off('keypress', onKeypress);
    input.off('end', onEnd);
    input.setRawMode?.(false);
    input.pause();

    if (notifyDetach) {
      output.write('\n');
      log.info('Console detached (server still running; send SIGTERM or SIGINT to stop).');
    }

    return saveConsoleHistory(historyPath, history, historySize);
  };

  const onEnd = (): void => {
    void cleanup(true);
  };

  const onKeypress = (rawStr: unknown, rawKey: unknown): void => {
    if (!attached) return;
    const str = typeof rawStr === 'string' ? rawStr : '';
    const key = (rawKey ?? {}) as KeyInfo;

    if (key.ctrl && key.name === 'c') {
      output.write('\n');
      onSigint();
      return;
    }

    if (key.ctrl && key.name === 'd') {
      if (buffer.length === 0) {
        void cleanup(true);
      } else if (cursor < buffer.length) {
        buffer = `${buffer.slice(0, cursor)}${buffer.slice(cursor + 1)}`;
        renderPrompt();
      }
      return;
    }

    if (key.name === 'return' || key.name === 'enter') {
      submitLine();
      return;
    }

    if (key.name === 'tab') {
      handleTab();
      return;
    }

    if (key.name === 'up') {
      if (history.length === 0 || historyIndex >= history.length - 1) return;
      if (historyIndex === -1) {
        draftLine = buffer;
      }
      historyIndex++;
      buffer = history[historyIndex]!;
      cursor = buffer.length;
      renderPrompt();
      return;
    }

    if (key.name === 'down') {
      if (historyIndex === -1) return;
      historyIndex--;
      buffer = historyIndex === -1 ? draftLine : history[historyIndex]!;
      cursor = buffer.length;
      renderPrompt();
      return;
    }

    if (key.name === 'left') {
      if (cursor > 0) {
        cursor--;
        moveCursor(output, -1, 0);
      }
      return;
    }

    if (key.name === 'right') {
      if (cursor < buffer.length) {
        cursor++;
        moveCursor(output, 1, 0);
      }
      return;
    }

    if (key.name === 'home' || (key.ctrl && key.name === 'a')) {
      if (cursor > 0) {
        const move = cursor;
        cursor = 0;
        moveCursor(output, -move, 0);
      }
      return;
    }

    if (key.name === 'end' || (key.ctrl && key.name === 'e')) {
      if (cursor < buffer.length) {
        const move = buffer.length - cursor;
        cursor = buffer.length;
        moveCursor(output, move, 0);
      }
      return;
    }

    if (key.name === 'backspace') {
      if (cursor > 0) {
        buffer = `${buffer.slice(0, cursor - 1)}${buffer.slice(cursor)}`;
        cursor--;
        renderPrompt();
      }
      return;
    }

    if (key.name === 'delete') {
      if (cursor < buffer.length) {
        buffer = `${buffer.slice(0, cursor)}${buffer.slice(cursor + 1)}`;
        renderPrompt();
      }
      return;
    }

    if (key.ctrl && key.name === 'u') {
      if (buffer.length > 0) {
        buffer = '';
        cursor = 0;
        renderPrompt();
      }
      return;
    }

    if (key.ctrl && key.name === 'w') {
      if (cursor > 0) {
        let start = cursor;
        while (start > 0 && buffer[start - 1] === ' ') start--;
        while (start > 0 && buffer[start - 1] !== ' ') start--;
        buffer = `${buffer.slice(0, start)}${buffer.slice(cursor)}`;
        cursor = start;
        renderPrompt();
      }
      return;
    }

    if (key.ctrl && key.name === 'l') {
      output.write('\x1b[2J\x1b[H');
      renderPrompt();
      return;
    }

    if (key.ctrl || key.meta || str.length === 0 || CONTROL_CHAR_PATTERN.test(str)) {
      return;
    }

    buffer = `${buffer.slice(0, cursor)}${str}${buffer.slice(cursor)}`;
    cursor += str.length;
    renderPrompt();
  };

  emitKeypressEvents(input);
  input.setRawMode?.(true);
  input.on('keypress', onKeypress);
  input.once('end', onEnd);
  input.resume();
  renderPrompt();

  return {
    get attached() {
      return attached;
    },
    writeLine(line: string) {
      writeAbovePrompt(line);
    },
    close() {
      return cleanup(false);
    },
  };
}
