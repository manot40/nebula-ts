import { describe, expect, test } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  getDisplayAddress,
  getRegionConfig,
  getRegionKeys,
  loadConfig,
  loadGameConfigFile,
  loadRegionConfig,
  loadVersions,
  parseMongoDatabaseName,
} from '../src/index';

const BASE_ENV = {
  NEBULA_DB_ACCOUNT_URL: 'mongodb://localhost:27017/nebula',
  NEBULA_DB_GAME_URL: 'mongodb://localhost:27017/nebula',
};

describe('config', () => {
  test('defaults match new env and config.toml layout', () => {
    const config = loadConfig(BASE_ENV, {});
    expect(config.region).toBe('global');
    expect(config.language).toBe('en_US');
    expect(config.customDataVersion).toBe(0);
    expect(config.resourceDir).toBe('./resources');
    expect(config.webFilesDir).toBe('./web');
    expect(config.patchListPath).toBe('./patchlist.json');
    expect(config.useSameDatabase).toBe(true);
    expect(config.accountDatabase).toEqual({ uri: 'mongodb://localhost:27017/nebula', collection: 'nebula' });
    expect(config.gameDatabase).toEqual({ uri: 'mongodb://localhost:27017/nebula', collection: 'nebula' });
    expect(config.httpServer).toEqual({
      bindAddress: '127.0.0.1',
      bindPort: 3121,
      useSSL: false,
      publicAddress: '127.0.0.1',
      publicPort: 3121,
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
    expect(config.serverOptions.welcome.title).toBe('Welcome to a Nebula server');
    expect(config.serverOptions.welcome.attachments).toEqual([
      { id: 86009, count: 1 },
      { id: 86002, count: 1 },
      { id: 1, count: 1_000_000 },
      { id: 2, count: 30_000 },
    ]);
    expect(config.raid).toEqual({ seasonId: 0, forceOpen: true, unlockAll: true });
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
    expect(getDisplayAddress(config.httpServer)).toBe('http://127.0.0.1:3121');
  });

  test('requires both MongoDB URLs with database names and infers same database', () => {
    expect(() => loadConfig({}, {})).toThrow();
    expect(() => loadConfig({ NEBULA_DB_ACCOUNT_URL: 'mongodb://localhost:27017/nebula' }, {})).toThrow();
    expect(() =>
      loadConfig(
        {
          NEBULA_DB_ACCOUNT_URL: 'mongodb://localhost:27017',
          NEBULA_DB_GAME_URL: 'mongodb://localhost:27017/nebula',
        },
        {}
      )
    ).toThrow();

    expect(parseMongoDatabaseName('mongodb://u:p@h1:27017,h2:27017/my_db?replicaSet=rs0')).toBe('my_db');
    expect(parseMongoDatabaseName('mongodb+srv://cluster.example.net/prod')).toBe('prod');
    expect(parseMongoDatabaseName('mongodb://localhost:27017/')).toBeUndefined();
    expect(parseMongoDatabaseName('http://localhost:27017/db')).toBeUndefined();

    const split = loadConfig(
      {
        NEBULA_DB_ACCOUNT_URL: 'mongodb://account:27017/acc',
        NEBULA_DB_GAME_URL: 'mongodb://game:27017/game',
      },
      {}
    );
    expect(split.useSameDatabase).toBe(false);
    expect(split.accountDatabase).toEqual({ uri: 'mongodb://account:27017/acc', collection: 'acc' });
    expect(split.gameDatabase).toEqual({ uri: 'mongodb://game:27017/game', collection: 'game' });
  });

  test('uses unprefixed HOST, PORT, and paired TLS paths', () => {
    const config = loadConfig(
      {
        ...BASE_ENV,
        HOST: '0.0.0.0',
        PORT: '8443',
        TLS_CERT_PATH: './cert.pem',
        TLS_KEY_PATH: './key.pem',
        NEBULA_REGION: 'jp',
        NEBULA_LOG_LEVEL: 'debug',
        NEBULA_REMOTE_ENABLED: 'true',
        NEBULA_REMOTE_ADMIN_KEY: 'secret',
      },
      {}
    );
    expect(config.httpServer).toEqual({
      bindAddress: '0.0.0.0',
      bindPort: 8443,
      useSSL: true,
      publicAddress: '0.0.0.0',
      publicPort: 8443,
    });
    expect(config.keystore).toEqual({ certPath: './cert.pem', keyPath: './key.pem' });
    expect(getDisplayAddress(config.httpServer)).toBe('https://0.0.0.0:8443');

    expect(() => loadConfig({ ...BASE_ENV, TLS_CERT_PATH: './cert.pem' }, {})).toThrow();
    expect(() => loadConfig({ ...BASE_ENV, TLS_KEY_PATH: './key.pem' }, {})).toThrow();
  });

  test('loads native TOML config with [game], fine-tuned [welcome], and [raid]', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'nebula-toml-'));
    try {
      const missing = loadGameConfigFile(path.join(dir, 'missing.toml'));
      expect(missing.raid).toEqual({ seasonId: 0, forceOpen: true, unlockAll: true });

      const file = path.join(dir, 'config.toml');
      await writeFile(
        file,
        `
[game]
autoCreateAccount = false
leaderboardRefreshTime = 120
rateExp = 2.5
unlockAllStoryCgs = true
unlockInstances = false
showAllSkinInMall = false
skipIntro = true

[welcome]
title = "Custom Welcome"
attachments = []

[raid]
seasonId = 7
forceOpen = false
unlockAll = false
`,
        'utf8'
      );

      const config = loadConfig(BASE_ENV, file);
      expect(config.serverOptions.autoCreateAccount).toBe(false);
      expect(config.serverOptions.leaderboardRefreshTime).toBe(120);
      expect(config.serverRates.exp).toBe(2.5);
      expect(config.serverOptions.unlockAllStoryCGs).toBe(true);
      expect(config.serverOptions.unlockInstances).toBe(false);
      expect(config.serverOptions.showAllSkinInMall).toBe(false);
      expect(config.serverOptions.skipIntro).toBe(true);
      expect(config.serverOptions.welcome).toEqual({
        title: 'Custom Welcome',
        sender: 'Server',
        content: 'Welcome to Nebula! Please take these items as a starter gift.',
        attachments: [],
      });
      expect(config.raid).toEqual({ seasonId: 7, forceOpen: false, unlockAll: false });
    } finally {
      await rm(dir, { recursive: true, force: true });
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
