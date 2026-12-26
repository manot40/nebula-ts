import { describe, expect, test } from 'bun:test';
import { NetMsgId, decodeMsg, encodeMsg } from '@nebula/proto';
import { createLogger } from '@nebula/shared';
import { GameContext } from '@nebula/game';
import { createHandlerRegistry } from '../src/handlers/registry';
import { requiresPlayer, requiresSession } from '../src/handlers/types';
import type { GameSession } from '../src/session';

function silentLog() {
  return createLogger('Test', { sinks: [], level: 'error' });
}

describe('handler registry', () => {
  test('registers the IKE handler and dummy *_failed_ack fallbacks', async () => {
    const gameContext = new GameContext<GameSession>();
    const log = silentLog();
    const handlers = createHandlerRegistry({ gameContext, log });

    expect(handlers.has(NetMsgId.ike_req)).toBe(true);
    expect(handlers.has(NetMsgId.none)).toBe(false);

    const ike = handlers.get(NetMsgId.ike_req)!;
    expect(requiresSession(ike)).toBe(false);
    expect(requiresPlayer(ike)).toBe(false);

    const dummy = handlers.get(NetMsgId.dorm_info_list_req)!;
    expect(dummy).toBeDefined();
    expect(requiresSession(dummy)).toBe(true);
    expect(requiresPlayer(dummy)).toBe(true);
    expect(dummy.handle(null, new Uint8Array(0))).toEqual(encodeMsg(NetMsgId.dorm_info_list_failed_ack));

    const dorm = handlers.get(NetMsgId.dorm_info_list_req)!;
    const result = await dorm.handle(null, new Uint8Array(0));
    const decoded = decodeMsg(result!);
    expect(decoded.msgId).toBe(NetMsgId.dorm_info_list_failed_ack);
    expect(decoded.payload.length).toBe(0);
  });

  test('every *_req opcode without a real handler has a matching failed_ack fallback', () => {
    const gameContext = new GameContext<GameSession>();
    const handlers = createHandlerRegistry({ gameContext, log: silentLog() });
    const enumRecord = NetMsgId as unknown as Record<string, unknown>;

    for (const [name, value] of Object.entries(enumRecord)) {
      if (typeof value !== 'number' || !name.endsWith('_req')) {
        continue;
      }
      expect(handlers.has(value)).toBe(true);
    }
  });

  test('IKE handler rejects an already-authenticated session', async () => {
    const gameContext = new GameContext<GameSession>();
    const handlers = createHandlerRegistry({ gameContext, log: silentLog() });
    const ike = handlers.get(NetMsgId.ike_req)!;

    const { GameSession } = await import('../src/session');
    const session = new GameSession();
    const result = await ike.handle(session, new Uint8Array(0));
    expect(decodeMsg(result!).msgId).toBe(NetMsgId.ike_failed_ack);
  });
});
