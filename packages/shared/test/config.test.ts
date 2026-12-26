import { describe, expect, test } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  EnvConfigSchema,
  getDisplayAddress,
  getRegionConfig,
  getRegionKeys,
  loadConfig,
  loadRegionConfig,
  loadVersions,
} from '../src/index';

describe('config', () => {
  test('defaults match Java Config.java', () => {
    const config = loadConfig({});
    expect(config.region).toBe('global');
    expect(config.language).toBe('en_US');
    expect(config.customDataVersion).toBe(0);
    expect(config.resourceDir).toBe('./resources');
    expect(config.webFilesDir).toBe('./web');
    expect(config.patchListPath).toBe('./patchlist.json');
    expect(config.useSameDatabase).toBe(true);
    expect(config.accountDatabase).toEqual({ uri: 'mongodb://localhost:27017', collection: 'nebula' });
    expect(config.gameDatabase).toEqual({ uri: 'mongodb://localhost:27017', collection: 'nebula' });
    expect(config.httpServer).toEqual({
      bindAddress: '0.0.0.0',
      bindPort: 80,
      useSSL: false,
      publicAddress: '127.0.0.1',
      publicPort: 80,
    });
    expect(config.serverOptions.defaultPermissions).toEqual(['*']);
    expect(config.serverOptions.autoCreateAccount).toBe(true);
    expect(config.serverOptions.skipIntro).toBe(false);
    expect(config.serverOptions.unlockInstances).toBe(true);
    expect(config.serverOptions.unlockAllStoryCGs).toBe(false);
    expect(config.serverOptions.showAllSkinInMall).toBe(true);
    expect(config.serverOptions.sessionTimeout).toBe(300);
    expect(config.serverOptions.dailyResetHour).toBe(4);
    expect(config.serverOptions.leaderboardRefreshTime).toBe(60);
    expect(config.serverOptions.finaleEchoingForceOpen).toBe(true);
    expect(config.serverOptions.finaleEchoingSeasonId).toBe(0);
    expect(config.serverOptions.finaleEchoingUnlockAll).toBe(true);
    expect(config.serverOptions.welcomeMail.title).toBe('Welcome to a Nebula server');
    expect(config.serverOptions.welcomeMail.attachments).toEqual([
      { id: 86009, count: 1 },
      { id: 86002, count: 1 },
      { id: 1, count: 1_000_000 },
      { id: 2, count: 30_000 },
    ]);
    expect(config.serverRates.exp).toBe(1.0);
    expect(config.logOptions).toEqual({
      level: 'info',
      commands: true,
      packets: false,
      httpDebug: false,
    });
    expect(config.remoteCommand).toEqual({
      useRemoteServices: false,
      serverAdminKey: 'HJHASDPIIQWEASDHHAN',
    });
    expect(getDisplayAddress(config.httpServer)).toBe('http://127.0.0.1:80');
  });

  test('parses env overrides and permission list', () => {
    const config = loadConfig({
      NEBULA_REGION: 'jp',
      NEBULA_HTTP_BIND_PORT: '5000',
      NEBULA_HTTP_USE_SSL: 'true',
      NEBULA_PUBLIC_HOST: 'example.com',
      NEBULA_PUBLIC_PORT: '443',
      NEBULA_DEFAULT_PERMISSIONS: 'player.*, gm.admin ,,',
      NEBULA_USE_SAME_DATABASE: 'false',
      NEBULA_ACCOUNT_DB_URI: 'mongodb://account:27017',
      NEBULA_GAME_DB_URI: 'mongodb://game:27017',
      NEBULA_ACCOUNT_DB_NAME: 'acc',
      NEBULA_GAME_DB_NAME: 'game',
      NEBULA_LOG_LEVEL: 'debug',
      NEBULA_SESSION_TIMEOUT: '120',
      NEBULA_RATE_EXP: '1.5',
      NEBULA_REMOTE_ENABLED: 'true',
      NEBULA_REMOTE_ADMIN_KEY: 'secret',
      NEBULA_UNKNOWN_VARIABLE: 'ignored',
    });

    expect(config.region).toBe('jp');
    expect(config.httpServer).toEqual({
      bindAddress: '0.0.0.0',
      bindPort: 5000,
      useSSL: true,
      publicAddress: 'example.com',
      publicPort: 443,
    });
    expect(getDisplayAddress(config.httpServer)).toBe('https://example.com:443');
    expect(config.serverOptions.defaultPermissions).toEqual(['player.*', 'gm.admin']);
    expect(config.useSameDatabase).toBe(false);
    expect(config.accountDatabase).toEqual({ uri: 'mongodb://account:27017', collection: 'acc' });
    expect(config.gameDatabase).toEqual({ uri: 'mongodb://game:27017', collection: 'game' });
    expect(config.logOptions.level).toBe('debug');
    expect(config.serverOptions.sessionTimeout).toBe(120);
    expect(config.serverRates.exp).toBe(1.5);
    expect(config.remoteCommand).toEqual({ useRemoteServices: true, serverAdminKey: 'secret' });
  });

  test('NEBULA_MONGODB_HOST overrides both database URIs', () => {
    const config = loadConfig({
      NEBULA_MONGODB_HOST: 'mongo',
      NEBULA_MONGODB_PORT: '27018',
      NEBULA_ACCOUNT_DB_URI: 'mongodb://ignored:1',
      NEBULA_GAME_DB_URI: 'mongodb://ignored:2',
    });
    expect(config.accountDatabase.uri).toBe('mongodb://mongo:27018');
    expect(config.gameDatabase.uri).toBe('mongodb://mongo:27018');

    const defaultPort = loadConfig({ NEBULA_MONGODB_HOST: 'mongo' });
    expect(defaultPort.accountDatabase.uri).toBe('mongodb://mongo:27017');
  });

  test('publicPort falls back to bindPort when unset', () => {
    const config = loadConfig({ NEBULA_HTTP_BIND_PORT: '8080' });
    expect(config.httpServer.publicPort).toBe(8080);
  });

  test('welcome mail JSON override and invalid JSON failures', () => {
    const config = loadConfig({
      NEBULA_WELCOME_MAIL_JSON:
        '{"title":"Hello","sender":"GM","content":"Welcome","attachments":[{"id":9,"count":2}]}',
    });
    expect(config.serverOptions.welcomeMail).toEqual({
      title: 'Hello',
      sender: 'GM',
      content: 'Welcome',
      attachments: [{ id: 9, count: 2 }],
    });

    const result = EnvConfigSchema.safeParse({ NEBULA_WELCOME_MAIL_JSON: '{bad json' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toContain('NEBULA_WELCOME_MAIL_JSON');
    }
  });

  test('regions expose the Java server keys and data versions', async () => {
    expect(getRegionKeys('global').serverGarbleKey).toBe('xNdVF^XTa6T3HCUATMQ@sKMLzAw&%L!3');
    expect(getRegionKeys('JP').serverMetaKey).toBe('ZnUFA@S9%4KyoryM');
    expect(getRegionKeys('unknown')).toEqual({ serverMetaKey: '', serverGarbleKey: '' });

    const versions = await loadVersions(`${import.meta.dir}/missing-versions.json`);
    expect(versions).toEqual({ global: 155, kr: 164, jp: 157, tw: 162, cn: 155 });
    expect(getRegionConfig('kr', versions)).toEqual({
      name: 'kr',
      dataVersion: 164,
      serverMetaKey: 'U9cjHuwGDDx&$drn',
      serverGarbleKey: '25hdume9H#*6hHn@d9hSF7tekTwN#JYj',
    });
    expect(getRegionConfig('unknown', versions).dataVersion).toBe(0);

    const region = await loadRegionConfig('tw', `${import.meta.dir}/missing-versions.json`);
    expect(region.name).toBe('tw');
    expect(region.dataVersion).toBe(162);
  });

  test('external versions.json replaces the bundled default map like Java', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'nebula-versions-'));
    try {
      const file = path.join(dir, 'versions.json');
      await writeFile(file, JSON.stringify({ kr: 999 }), 'utf8');
      const versions = await loadVersions(file);
      expect(versions).toEqual({ kr: 999 });
      expect(getRegionConfig('global', versions).dataVersion).toBe(0);
      expect(getRegionConfig('kr', versions).dataVersion).toBe(999);

      await writeFile(file, '{"kr": "bad"}', 'utf8');
      expect(await loadVersions(file)).toEqual({ global: 155, kr: 164, jp: 157, tw: 162, cn: 155 });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
