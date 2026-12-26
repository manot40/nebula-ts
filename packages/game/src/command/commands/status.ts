import { cpus, loadavg, totalmem } from 'node:os';
import { GAME_VERSION } from '@nebula/shared';
import type { CommandHandler } from '../command-manager';

function formatUptime(ms: number): string {
  const s = Math.trunc(ms / 1000);
  const h = Math.trunc(s / 3600);
  const m = Math.trunc((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}h:${pad(m)}m:${pad(sec)}s`;
}

function getLoad(): string {
  const avg = loadavg()[0] ?? 0;
  if (avg <= 0) return '-';
  const cores = Math.max(cpus().length, 1);
  return `${(Math.min(1, avg / cores) * 100).toFixed(1)}%`;
}

/** Ported from emu.nebula.command.commands.StatusCommand. */
export const statusCommand: CommandHandler = {
  label: 'status',
  aliases: [],
  permission: 'admin.status',
  requireTarget: false,
  desc: '!status [@id] = Displays server runtime status, including uptime, CPU, memory, disk, and player count. Add @UID to verify that a player is online.',
  execute(args, ctx) {
    if (args.raw.includes('@')) {
      if (!args.target || !args.target.hasSession()) {
        return 'Error - Targeted player not found or offline';
      }
    }

    const uptimeMs = process.uptime() * 1000;
    const usedMem = process.memoryUsage().rss / 1_048_576;
    const maxMem = totalmem() / 1_048_576;
    const players = ctx.playerModule.getCachedPlayers().size;

    const http = ctx.getHttpInfo?.();
    const scheme = http?.scheme ?? 'http';
    const addr = http?.address ?? '-';
    const port = http?.port ?? 0;
    const gitHash = ctx.gitHash ?? '-';

    return [
      'Server Status',
      `Git: ${gitHash}`,
      `Game: ${GAME_VERSION}`,
      `HTTP: ${scheme}://${addr}:${port}`,
      `Uptime: ${formatUptime(uptimeMs)}`,
      'CPU: -',
      `Load: ${getLoad()}`,
      'Disk: -',
      `Memory: ${usedMem.toFixed(1)}MB (max ${maxMem.toFixed(1)}MB)`,
      `Players: ${players}`,
    ].join('\n');
  },
};
