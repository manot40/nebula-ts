import { ResetCycle, getResetEpochDay, getResetPeriodIndex } from '@nebula/shared';

/** Minimal session view required by GameContext (concrete GameSession lives in @nebula/server). */
export interface SessionContext {
  token: string | null;
  readonly lastActiveTime: number;
  readonly remove: boolean;
  generateToken(): string;
  updateLastActiveTime(): void;
  clearPlayer(): void;
  readonly player?: { checkResetDailies?(): void } | null | undefined;
}

export interface GameContextOptions {
  dailyResetHour?: number;
  sessionTimeoutSeconds?: number;
  timeZone?: string | undefined;
}

/**
 * Owns active game sessions, global reset tracking, and the 1-second tick loop.
 * Mirrors emu.nebula.game.GameContext.
 */
export class GameContext<TSession extends SessionContext = SessionContext> {
  private readonly sessions = new Map<string, TSession>();
  private readonly dailyResetHour: number;
  private readonly sessionTimeoutSeconds: number;
  private readonly timeZone: string | undefined;
  private timer: ReturnType<typeof setInterval> | null = null;

  resetDays = 0;
  resetWeeks = 0;
  resetMonths = 0;

  onResetDailies: (() => void) | null = null;
  onDayRollover: (() => void) | null = null;

  constructor(options: GameContextOptions = {}) {
    this.dailyResetHour = options.dailyResetHour ?? 4;
    this.sessionTimeoutSeconds = options.sessionTimeoutSeconds ?? 300;
    this.timeZone = options.timeZone;
  }

  getSessions(): ReadonlyMap<string, TSession> {
    return this.sessions;
  }

  getSessionByToken(token: string): TSession | undefined {
    return this.sessions.get(token);
  }

  addSession(session: TSession): void {
    if (session.token === null) {
      throw new Error('Cannot add a session without a token');
    }
    this.sessions.set(session.token, session);
  }

  generateSessionToken(session: TSession): string {
    if (session.token !== null) {
      this.sessions.delete(session.token);
    }

    let token: string;
    do {
      token = session.generateToken();
    } while (this.sessions.has(token));

    this.sessions.set(token, session);
    return token;
  }

  cleanupInactiveSessions(
    sessionTimeoutSeconds: number = this.sessionTimeoutSeconds,
    nowMs: number = Date.now()
  ): void {
    const timeout = nowMs - sessionTimeoutSeconds * 1000;
    for (const [token, session] of this.sessions.entries()) {
      if (timeout > session.lastActiveTime || session.remove) {
        this.sessions.delete(token);
        session.clearPlayer();
      }
    }
  }

  tick(nowMs: number = Date.now()): void {
    const nowSeconds = Math.floor(nowMs / 1000);
    const lastResetDays = this.resetDays;
    this.resetDays = getResetEpochDay(nowSeconds, this.dailyResetHour, this.timeZone);

    if (this.resetDays > lastResetDays) {
      this.resetWeeks = getResetPeriodIndex(
        ResetCycle.WEEKLY,
        nowSeconds,
        this.dailyResetHour,
        this.timeZone
      );
      this.resetMonths = getResetPeriodIndex(
        ResetCycle.MONTHLY,
        nowSeconds,
        this.dailyResetHour,
        this.timeZone
      );
      this.onDayRollover?.();
      this.resetDailies();
    }

    this.cleanupInactiveSessions(this.sessionTimeoutSeconds, nowMs);
  }

  resetDailies(): void {
    if (this.onResetDailies !== null) {
      this.onResetDailies();
      return;
    }
    for (const session of this.sessions.values()) {
      session.player?.checkResetDailies?.();
    }
  }

  start(): void {
    if (this.timer !== null) {
      return;
    }
    this.tick();
    this.timer = setInterval(() => {
      this.tick();
    }, 1000);
    if (typeof this.timer === 'object' && 'unref' in this.timer) {
      this.timer.unref();
    }
  }

  stop(): void {
    if (this.timer === null) {
      return;
    }
    clearInterval(this.timer);
    this.timer = null;
  }
}
