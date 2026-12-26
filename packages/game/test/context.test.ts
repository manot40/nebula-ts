import { describe, expect, test } from 'bun:test';
import { GameContext, type SessionContext } from '../src/index';

function makeSession(
  token: string,
  overrides: Partial<SessionContext> & { resetCalls?: number; cleared?: boolean } = {}
): SessionContext & { resetCalls: number; cleared: boolean } {
  const state = {
    token,
    lastActiveTime: overrides.lastActiveTime ?? Date.now(),
    remove: overrides.remove ?? false,
    resetCalls: 0,
    cleared: false,
    generateToken() {
      state.token = `tok-${Math.random()}`;
      return state.token;
    },
    updateLastActiveTime() {
      state.lastActiveTime = Date.now();
    },
    clearPlayer() {
      state.cleared = true;
    },
    checkResetDailies() {
      state.resetCalls++;
    },
  };
  return state;
}

describe('GameContext tick loop and reset tracking', () => {
  test('updates reset periods and calls resetDailies on day rollover', () => {
    const ctx = new GameContext({ dailyResetHour: 4 });
    const session = makeSession('s1');
    ctx.addSession(session);

    const day1 = Math.floor(Date.UTC(2026, 0, 5, 12, 0, 0) / 1000);
    const day2 = Math.floor(Date.UTC(2026, 0, 6, 12, 0, 0) / 1000);

    let resetCount = 0;
    ctx.onResetDailies = () => {
      resetCount++;
    };

    ctx.tick(day1 * 1000);
    expect(ctx.resetDays).toBeGreaterThan(0);
    expect(ctx.resetWeeks).toBeGreaterThan(0);
    expect(ctx.resetMonths).toBeGreaterThan(0);
    expect(resetCount).toBe(1);

    // Same day does not trigger another rollover
    ctx.tick((day1 + 60) * 1000);
    expect(resetCount).toBe(1);

    // Next day triggers rollover
    ctx.tick(day2 * 1000);
    expect(resetCount).toBe(2);
  });

  test('cleanupInactiveSessions removes expired and flagged sessions', () => {
    const ctx = new GameContext({ sessionTimeoutSeconds: 10 });
    const now = 100_000;
    const stale = makeSession('stale', { lastActiveTime: now - 15_000 });
    const flagged = makeSession('flagged', { lastActiveTime: now, remove: true });
    const active = makeSession('active', { lastActiveTime: now - 1_000 });

    ctx.addSession(stale);
    ctx.addSession(flagged);
    ctx.addSession(active);

    ctx.cleanupInactiveSessions(10, now);

    expect(ctx.getSessionByToken('stale')).toBeUndefined();
    expect(ctx.getSessionByToken('flagged')).toBeUndefined();
    expect(ctx.getSessionByToken('active')).toBe(active);
    expect(stale.cleared).toBe(true);
    expect(flagged.cleared).toBe(true);
    expect(active.cleared).toBe(false);
  });

  test('start and stop manage the interval cleanly', () => {
    const ctx = new GameContext({ dailyResetHour: 4 });
    ctx.start();
    // Calling start twice is a no-op
    ctx.start();
    ctx.stop();
    ctx.stop();
    expect(ctx.resetDays).toBeGreaterThan(0);
  });
});
