import { createLogger, loadConfig, type AppConfig } from '@nebula/shared';
import { createApp } from './app';
import { parseCliArgs, shouldStartConsole } from './cli';

export async function main(args: readonly string[] = process.argv.slice(2)): Promise<void> {
  let config: AppConfig;
  try {
    config = loadConfig();
  } catch (error) {
    createLogger('Config').error('Invalid configuration', error);
    process.exit(1);
  }

  const options = parseCliArgs(args);
  const app = await createApp(options, config);

  const shutdown = (signal: string): void => {
    void app.stop(signal).finally(() => process.exit(0));
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  if (
    shouldStartConsole({
      stdinIsTTY: process.stdin.isTTY,
      stdoutIsTTY: process.stdout.isTTY,
      noHandbook: options.noHandbook,
      env: process.env,
    })
  ) {
    await app.startConsole(() => shutdown('SIGINT'));
  }
}

if (import.meta.main) {
  await main();
}
