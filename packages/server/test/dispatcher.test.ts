import { describe, expect, test } from 'bun:test';
import { createLogger } from '@nebula/shared';
import { indexRoutes } from '../src/handlers/registry';
import { createPacketDispatcher } from '../src/packet/dispatcher';
import { onPlayer, onPublic, onSession, type PacketRoute } from '../src/packet/route';
import { GameSession, type SessionPlayer } from '../src/session';

const log = createLogger('Test', { sinks: [], level: 'error' });
const body = new Uint8Array(0);
const reply = new Uint8Array([0, 1]);

function sessionWith(afterResponse?: () => Promise<void>): GameSession {
  const session = new GameSession();
  session.generateToken();
  if (afterResponse) {
    Object.defineProperty(session, 'player', { value: {} as SessionPlayer });
    session.afterResponse = afterResponse;
  }
  return session;
}

const dispatcherFor = (route: PacketRoute) => createPacketDispatcher(indexRoutes([route]), log);

describe('packet dispatcher', () => {
  test('enforces session and player requirements before calling the handler', async () => {
    let calls = 0;
    const handle = () => {
      calls++;
      return reply;
    };
    expect(await dispatcherFor(onPlayer(1, handle)).dispatch(null, 1, body)).toBeNull();
    expect(await dispatcherFor(onPlayer(1, handle)).dispatch(sessionWith(), 1, body)).toBeNull();
    expect(calls).toBe(0);

    expect(await dispatcherFor(onSession(1, handle)).dispatch(sessionWith(), 1, body)).toBe(reply);
    expect(await dispatcherFor(onPublic(1, handle)).dispatch(null, 1, body)).toBe(reply);
  });

  test('returns null for unknown packets and throwing handlers, without running deferred saves', async () => {
    let saves = 0;
    const session = sessionWith(async () => void saves++);
    const dispatcher = dispatcherFor(
      onPlayer(1, () => {
        throw new Error('boom');
      })
    );
    expect(await dispatcher.dispatch(session, 1, body)).toBeNull();
    expect(await dispatcher.dispatch(session, 2, body)).toBeNull();
    expect(saves).toBe(0);
  });

  test('runs packets of one session one at a time, saves included', async () => {
    const events: string[] = [];
    const session = sessionWith(async () => {
      await Bun.sleep(2);
      events.push('save');
    });
    const dispatcher = dispatcherFor(
      onPlayer(1, async () => {
        events.push('start');
        await Bun.sleep(2);
        events.push('end');
        return reply;
      })
    );
    await Promise.all([dispatcher.dispatch(session, 1, body), dispatcher.dispatch(session, 1, body)]);
    expect(events).toEqual(['start', 'end', 'save', 'start', 'end', 'save']);
  });

  test('rejects two handlers for one opcode', () => {
    const route = onPlayer(1, () => reply);
    expect(() => indexRoutes([route, route])).toThrow('Duplicate packet handler');
  });
});
