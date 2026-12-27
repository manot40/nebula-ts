import { getMsgIdName } from '@nebula/proto';
import { KeyedLock, type Logger } from '@nebula/shared';
import type { HandlerRegistry } from '../handlers/registry';
import { requiresPlayer, requiresSession } from '../handlers/types';
import type { GameSession } from '../session';

export interface PacketDispatcher {
  /**
   * Runs one decoded packet through its handler and the session's deferred saves.
   * Resolves to null when the packet is unhandled, not allowed, or its handler failed.
   */
  dispatch(session: GameSession | null, msgId: number, data: Uint8Array): Promise<Uint8Array | null>;
}

/** Packet pipeline without transport concerns, shared by the agent-zone route and the test harness. */
export function createPacketDispatcher(handlers: HandlerRegistry, log: Logger): PacketDispatcher {
  const sessionLock = new KeyedLock<string>();

  const run = async (
    session: GameSession | null,
    msgId: number,
    data: Uint8Array
  ): Promise<Uint8Array | null> => {
    const handler = handlers.get(msgId);
    if (handler === undefined) {
      log.warn(`Unhandled request: ${msgId}`);
      return null;
    }
    if (session === null ? requiresSession(handler) : session.player === null && requiresPlayer(handler)) {
      return null;
    }

    let result: Uint8Array | null;
    try {
      result = await handler.handle(session, data);
    } catch (error) {
      log.error(`Handler error for ${getMsgIdName(msgId)} (${msgId})`, error);
      return null;
    }

    if (result !== null && session !== null) {
      try {
        await session.afterResponse();
      } catch (error) {
        log.error('Session afterResponse failed', error);
      }
    }
    return result;
  };

  return {
    dispatch(session, msgId, data) {
      // Packets of one session run one at a time.
      if (session !== null && session.token !== null) {
        return sessionLock.withLock(session.token, () => run(session, msgId, data));
      }
      return run(session, msgId, data);
    },
  };
}
