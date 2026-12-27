import { describe, expect, test } from 'bun:test';
import { DatabaseClient } from '@nebula/model';
import { createLogger, type AppConfig } from '@nebula/shared';
import { createApp } from '../src/app';
import { CleanupStack } from '../src/cleanup';
import { ServerType } from '../src/context';
import { testConfig } from '../../model/test/support';

const silent = createLogger('Test', { sinks: [], level: 'error' });
const options = { serverType: ServerType.BOTH, noHandbook: true };

/** Real client that never dials out and records when it is closed. */
function offlineDatabase(config: AppConfig, events: string[], connect: () => Promise<void> = async () => {}) {
  const db = new DatabaseClient(config);
  const close = db.close.bind(db);
  db.connect = connect;
  db.close = async () => {
    events.push('db closed');
    await close();
  };
  return db;
}

describe('CleanupStack', () => {
  test('releases in reverse order, once, and survives a failing task', async () => {
    const events: string[] = [];
    const cleanup = new CleanupStack(silent);
    cleanup.defer('first', () => events.push('first'));
    cleanup.defer('broken', () => {
      throw new Error('nope');
    });
    cleanup.defer('slow', async () => {
      await Bun.sleep(5);
      events.push('slow');
    });

    const a = cleanup.run();
    const b = cleanup.run();
    expect(b).toBe(a);
    await b;
    expect(events).toEqual(['slow', 'first']);
  });
});

describe('createApp', () => {
  test('serves requests, and a repeated stop waits for the first', async () => {
    const events: string[] = [];
    const app = await createApp(options, testConfig({ HOST: '127.0.0.1', PORT: '0' }, {}), {
      createDatabase: (config) => offlineDatabase(config, events),
      log: silent,
    });
    const url = `http://127.0.0.1:${app.port}/common/version`;
    expect((await fetch(url, { method: 'POST' })).status).toBe(200);

    void app.stop('first');
    await app.stop('second');
    expect(events).toEqual(['db closed']);
    await expect(fetch(url, { method: 'POST' })).rejects.toThrow();
  });

  test('login-only servers skip game data and answer 404 on game routes', async () => {
    const logged: string[] = [];
    const log = createLogger('Test', {
      level: 'info',
      sinks: [{ write: (entry) => logged.push(entry.message) }],
    });
    const app = await createApp(
      { serverType: ServerType.LOGIN, noHandbook: true },
      testConfig({ HOST: '127.0.0.1', PORT: '0' }, {}),
      { createDatabase: (config) => offlineDatabase(config, []), log }
    );
    try {
      const post = (path: string) => fetch(`http://127.0.0.1:${app.port}${path}`, { method: 'POST' });
      expect((await post('/common/config')).status).toBe(200);
      for (const path of ['/agent-zone-1/', '/api/command']) {
        const response = await post(path);
        expect(response.status).toBe(404);
        expect(await response.text()).toBe('{}');
      }
      expect(logged.some((line) => line.includes('game data') || line.includes('handlers'))).toBe(false);
    } finally {
      await app.stop('test');
    }
  });

  test('game-only servers do not serve login routes', async () => {
    const app = await createApp(
      { serverType: ServerType.GAME, noHandbook: true },
      testConfig({ HOST: '127.0.0.1', PORT: '0' }, {}),
      { createDatabase: (config) => offlineDatabase(config, []), log: silent }
    );
    try {
      const post = (path: string) => fetch(`http://127.0.0.1:${app.port}${path}`, { method: 'POST' });
      expect((await post('/user/login')).status).toBe(404);
      // Reaches the handlers: short packets and disabled remote commands are rejected by them, not by routing.
      expect((await post('/agent-zone-1/')).status).toBe(500);
      expect((await post('/api/command')).status).toBe(403);
    } finally {
      await app.stop('test');
    }
  });

  test('closes the database when connecting fails', async () => {
    const events: string[] = [];
    const boot = createApp(options, testConfig({}, {}), {
      createDatabase: (config) =>
        offlineDatabase(config, events, async () => {
          throw new Error('unreachable');
        }),
      log: silent,
    });
    await expect(boot).rejects.toThrow('unreachable');
    expect(events).toEqual(['db closed']);
  });

  test('closes the database when the port is already in use', async () => {
    const events: string[] = [];
    const blocker = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response() });
    try {
      const config = testConfig({ HOST: '127.0.0.1', PORT: String(blocker.port) }, {});
      const boot = createApp(options, config, {
        createDatabase: (c) => offlineDatabase(c, events),
        log: silent,
      });
      await expect(boot).rejects.toThrow();
      expect(events).toEqual(['db closed']);
    } finally {
      await blocker.stop(true);
    }
  });
});
