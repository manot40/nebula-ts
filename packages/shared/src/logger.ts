import { mkdir, rename } from 'node:fs/promises';
import path from 'node:path';
import { ZodError } from 'zod/v4';
import { bytesToHex } from './bytes';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export const LOG_LEVEL_SEVERITY: Readonly<Record<LogLevel, number>> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export interface LogEntry {
  timestamp: Date;
  level: LogLevel;
  scope: string;
  message: string;
}

export interface LogSink {
  write(entry: LogEntry): void;
  flush?(): Promise<void> | void;
  close?(): Promise<void> | void;
}

const LEVEL_LABEL: Readonly<Record<LogLevel, string>> = {
  debug: 'DEBUG',
  info: 'INFO',
  warn: 'WARN',
  error: 'ERROR',
};

const LEVEL_COLOR: Readonly<Record<LogLevel, string>> = {
  debug: '\x1b[90m',
  info: '\x1b[32m',
  warn: '\x1b[33m',
  error: '\x1b[31m',
};

const ANSI_RESET = '\x1b[0m';
// eslint-disable-next-line no-control-regex
const ANSI_PATTERN = /\x1b\[[0-9;]*m/g;

function pad(value: number, size: number): string {
  return String(value).padStart(size, '0');
}

export function formatLogTime(date: Date): string {
  return `${pad(date.getHours(), 2)}:${pad(date.getMinutes(), 2)}:${pad(date.getSeconds(), 2)}.${pad(date.getMilliseconds(), 3)}`;
}

export function formatLogEntry(entry: LogEntry, options: { color?: boolean } = {}): string {
  const time = formatLogTime(entry.timestamp);
  const label = LEVEL_LABEL[entry.level];
  const level = options.color ? `${LEVEL_COLOR[entry.level]}${label}${ANSI_RESET}` : label;
  return `[${time}] [${level}] [${entry.scope}] ${entry.message}`;
}

export function stripAnsi(value: string): string {
  return value.replace(ANSI_PATTERN, '');
}

function formatZodError(error: ZodError): string {
  return error.issues
    .map((issue) => {
      const issuePath = issue.path.join('.');
      const text =
        issuePath.length === 0 || issue.message.startsWith(issuePath)
          ? issue.message
          : `${issuePath}: ${issue.message}`;
      return `  - ${text}`;
    })
    .join('\n');
}

function formatValue(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  if (value instanceof ZodError) {
    return `\n${formatZodError(value)}`;
  }
  if (value instanceof Error) {
    return value.stack ?? `${value.name}: ${value.message}`;
  }
  if (typeof value === 'bigint') {
    return value.toString();
  }
  try {
    return Bun.inspect(value, { colors: false, depth: 4 });
  } catch {
    return String(value);
  }
}

function formatMessage(message: string, args: readonly unknown[]): string {
  if (args.length === 0) {
    return message;
  }

  let argIndex = 0;
  let formatted = message.replace(/\{\}/g, (match) => {
    if (argIndex >= args.length) {
      return match;
    }
    const value = args[argIndex];
    argIndex++;
    return formatValue(value);
  });

  if (argIndex < args.length) {
    const rest = args.slice(argIndex).map(formatValue).join(' ');
    formatted += rest.startsWith('\n') ? rest : ` ${rest}`;
  }

  return formatted;
}

export class ConsoleLogSink implements LogSink {
  constructor(
    private readonly writeLine: (line: string) => void = (line) => {
      process.stdout.write(`${line}\n`);
    }
  ) {}

  write(entry: LogEntry): void {
    this.writeLine(formatLogEntry(entry, { color: true }));
  }
}

interface WriterLike {
  write(chunk: string): number | Promise<number>;
  flush(): number | Promise<number>;
  end(error?: Error): number | Promise<number>;
  unref?(): void;
}

export interface FileLogSinkOptions {
  dir?: string;
  file?: string;
  flushIntervalMs?: number;
}

function formatRotationStamp(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}-${pad(date.getHours(), 2)}${pad(date.getMinutes(), 2)}${pad(date.getSeconds(), 2)}`;
}

export class FileLogSink implements LogSink {
  readonly dir: string;
  readonly file: string;
  private readonly flushIntervalMs: number;
  private writer: WriterLike | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private closing: Promise<void> | null = null;

  constructor(options: FileLogSinkOptions = {}) {
    this.dir = options.dir ?? './logs';
    this.file = options.file ?? 'latest.log';
    this.flushIntervalMs = options.flushIntervalMs ?? 1000;
  }

  async init(): Promise<void> {
    await mkdir(this.dir, { recursive: true });

    const latestPath = path.join(this.dir, this.file);
    const latestFile = Bun.file(latestPath);
    if (await latestFile.exists()) {
      const rotatedPath = path.join(this.dir, `${formatRotationStamp(new Date())}.log`);
      try {
        await rename(latestPath, rotatedPath);
      } catch {
        // Best effort rotation; continue appending if the file is locked.
      }
    }

    const writer = Bun.file(latestPath).writer({ highWaterMark: 64 * 1024 });
    writer.unref();
    this.writer = writer;
    this.timer = setInterval(() => {
      void this.flush();
    }, this.flushIntervalMs);
    (this.timer as { unref?: () => void }).unref?.();
  }

  write(entry: LogEntry): void {
    if (!this.writer) {
      return;
    }
    this.writer.write(`${stripAnsi(formatLogEntry(entry, { color: false }))}\n`);
  }

  async flush(): Promise<void> {
    if (!this.writer) {
      return;
    }
    try {
      await this.writer.flush();
    } catch {
      // Ignore transient flush errors.
    }
  }

  async close(): Promise<void> {
    if (this.closing) {
      await this.closing;
      return;
    }
    this.closing = (async () => {
      if (this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
      if (this.writer) {
        const writer = this.writer;
        this.writer = null;
        try {
          await writer.end();
        } catch {
          // Ignore close errors.
        }
      }
    })();
    await this.closing;
  }
}

export interface LoggerOptions {
  level?: LogLevel;
  sinks?: LogSink[];
  packets?: boolean;
  msgIdName?: (msgId: number) => string;
}

export interface Logger {
  readonly scope: string;
  debug(message: string, ...args: unknown[]): void;
  info(message: string, ...args: unknown[]): void;
  warn(message: string, ...args: unknown[]): void;
  error(message: string, ...args: unknown[]): void;
  packet(direction: 'RECV' | 'SEND', msgId: number, payload: Uint8Array): void;
  child(scope: string): Logger;
  flush(): Promise<void>;
  close(): Promise<void>;
}

interface ResolvedLoggerOptions {
  level: LogLevel;
  sinks: LogSink[];
  packets: boolean;
  msgIdName: (msgId: number) => string;
}

let defaultLoggerOptions: ResolvedLoggerOptions = {
  level: 'info',
  sinks: [new ConsoleLogSink()],
  packets: false,
  msgIdName: (msgId) => String(msgId),
};

export function configureLogging(options: LoggerOptions): void {
  defaultLoggerOptions = {
    level: options.level ?? defaultLoggerOptions.level,
    sinks: options.sinks ?? defaultLoggerOptions.sinks,
    packets: options.packets ?? defaultLoggerOptions.packets,
    msgIdName: options.msgIdName ?? defaultLoggerOptions.msgIdName,
  };
}

export function resetLogging(): void {
  defaultLoggerOptions = {
    level: 'info',
    sinks: [new ConsoleLogSink()],
    packets: false,
    msgIdName: (msgId) => String(msgId),
  };
}

export function getDefaultLogLevel(): LogLevel {
  return defaultLoggerOptions.level;
}

export function createLogger(scope: string, options: LoggerOptions = {}): Logger {
  const resolved: ResolvedLoggerOptions = {
    level: options.level ?? defaultLoggerOptions.level,
    sinks: options.sinks ?? defaultLoggerOptions.sinks,
    packets: options.packets ?? defaultLoggerOptions.packets,
    msgIdName: options.msgIdName ?? defaultLoggerOptions.msgIdName,
  };
  const threshold = LOG_LEVEL_SEVERITY[resolved.level];

  const write = (level: LogLevel, message: string, args: readonly unknown[]): void => {
    if (LOG_LEVEL_SEVERITY[level] < threshold) {
      return;
    }
    const entry: LogEntry = {
      timestamp: new Date(),
      level,
      scope,
      message: formatMessage(message, args),
    };
    for (const sink of resolved.sinks) {
      sink.write(entry);
    }
  };

  return {
    scope,
    debug(message, ...args) {
      write('debug', message, args);
    },
    info(message, ...args) {
      write('info', message, args);
    },
    warn(message, ...args) {
      write('warn', message, args);
    },
    error(message, ...args) {
      write('error', message, args);
    },
    packet(direction, msgId, payload) {
      if (!resolved.packets) {
        return;
      }
      const name = resolved.msgIdName(msgId);
      const header = `${direction}: ${name} (${msgId})`;
      const hex = payload.length > 0 ? `\n${bytesToHex(payload)}` : '';
      write('info', `${header}${hex}`, []);
    },
    child(childScope) {
      return createLogger(childScope, {
        level: resolved.level,
        sinks: resolved.sinks,
        packets: resolved.packets,
        msgIdName: resolved.msgIdName,
      });
    },
    async flush() {
      for (const sink of resolved.sinks) {
        await sink.flush?.();
      }
    },
    async close() {
      for (const sink of resolved.sinks) {
        await sink.close?.();
      }
    },
  };
}
