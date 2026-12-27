import { ServerType } from './context';

export interface CliOptions {
  readonly serverType: ServerType;
  readonly noHandbook: boolean;
}

export interface ConsoleGateOptions {
  readonly stdinIsTTY: boolean;
  readonly stdoutIsTTY: boolean;
  readonly noHandbook: boolean;
  readonly env?: Readonly<Record<string, string | undefined>>;
}

export function parseCliArgs(args: readonly string[]): CliOptions {
  let serverType = ServerType.BOTH;
  let noHandbook = false;
  for (const arg of args) {
    if (arg === '--login') {
      serverType = ServerType.LOGIN;
    } else if (arg === '--game') {
      serverType = ServerType.GAME;
    } else if (arg === '--nohandbook' || arg === '--skiphandbook') {
      noHandbook = true;
    }
  }
  return { serverType, noHandbook };
}

export function parseServerType(args: readonly string[]): ServerType {
  return parseCliArgs(args).serverType;
}

export function shouldStartConsole(options: ConsoleGateOptions): boolean {
  if (!options.stdinIsTTY || !options.stdoutIsTTY) {
    return false;
  }
  if (options.noHandbook) {
    return false;
  }
  const env = options.env;
  if (env?.['TERM'] === 'dumb') {
    return false;
  }
  if (env?.['CI'] === 'true' || env?.['CI'] === '1') {
    return false;
  }
  return true;
}
