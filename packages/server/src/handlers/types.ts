import type { GameSession } from '../session';

export interface NetHandler {
  readonly requireSession?: boolean;
  readonly requirePlayer?: boolean;
  readonly isDummy?: boolean;
  handle(session: GameSession | null, message: Uint8Array): Uint8Array | null | Promise<Uint8Array | null>;
}

export function requiresSession(handler: NetHandler): boolean {
  return handler.requireSession ?? true;
}

export function requiresPlayer(handler: NetHandler): boolean {
  return handler.requirePlayer ?? true;
}
