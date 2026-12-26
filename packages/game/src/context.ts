/** Minimal session view required by GameContext (concrete GameSession lives in @nebula/server). */
export interface SessionContext {
  token: string | null;
  readonly lastActiveTime: number;
  readonly remove: boolean;
  generateToken(): string;
  updateLastActiveTime(): void;
  clearPlayer(): void;
}

/**
 * Owns active game sessions. Phase 1 provides the session registry; later
 * phases add the 1-second tick loop and global modules.
 */
export class GameContext<TSession extends SessionContext = SessionContext> {
  private readonly sessions = new Map<string, TSession>();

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

  cleanupInactiveSessions(sessionTimeoutSeconds: number, nowMs: number = Date.now()): void {
    const timeout = nowMs - sessionTimeoutSeconds * 1000;
    for (const [token, session] of this.sessions.entries()) {
      if (timeout > session.lastActiveTime || session.remove) {
        this.sessions.delete(token);
        session.clearPlayer();
      }
    }
  }
}
