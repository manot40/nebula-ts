import { existsSync, readFileSync } from 'node:fs';
import { z } from 'zod/v4';
import type { ItemParam } from './collections';

export const DEFAULT_VERSIONS: Readonly<Record<string, number>> = {
  global: 155,
  kr: 164,
  jp: 157,
  tw: 162,
  cn: 155,
};

export const VersionsSchema = z.record(z.string(), z.number().int().positive());

export interface RegionKeys {
  serverMetaKey: string;
  serverGarbleKey: string;
}

export const REGION_KEYS: Readonly<Record<string, RegionKeys>> = {
  global: {
    serverMetaKey: 'ma5Dn2FhC*Xhxy%c',
    serverGarbleKey: 'xNdVF^XTa6T3HCUATMQ@sKMLzAw&%L!3',
  },
  kr: {
    serverMetaKey: 'U9cjHuwGDDx&$drn',
    serverGarbleKey: '25hdume9H#*6hHn@d9hSF7tekTwN#JYj',
  },
  jp: {
    serverMetaKey: 'ZnUFA@S9%4KyoryM',
    serverGarbleKey: 'yX5Gt64PVvVH6$qwBXaPJC*LZKoK5mYh',
  },
  tw: {
    serverMetaKey: 'owGYVDmfHrxi^4pm',
    serverGarbleKey: 'N&mfco452ZH5!nE3s&o5uxB57UGPENVo',
  },
  cn: {
    serverMetaKey: 'Xf&FRcsYm48cJ2A@',
    serverGarbleKey: 'QW*Wi7fKjLk!T82Qf2nEGZA%nSC!D9qV',
  },
};

export const RegionConfigSchema = z.object({
  name: z.string(),
  dataVersion: z.number().int(),
  serverMetaKey: z.string(),
  serverGarbleKey: z.string(),
});

export type RegionConfig = z.infer<typeof RegionConfigSchema>;

/** Looks up region crypto keys; unknown regions fall back to empty keys like Java. */
export function getRegionKeys(region: string): RegionKeys {
  const name = region.toLowerCase();
  return REGION_KEYS[name] ?? { serverMetaKey: '', serverGarbleKey: '' };
}

export function getRegionConfig(
  region: string,
  versions: Readonly<Record<string, number>> = DEFAULT_VERSIONS
): RegionConfig {
  const name = region.toLowerCase();
  const keys = getRegionKeys(name);
  return {
    name,
    dataVersion: versions[name] ?? 0,
    serverMetaKey: keys.serverMetaKey,
    serverGarbleKey: keys.serverGarbleKey,
  };
}

/** Loads `./versions.json` (external file first) and falls back to bundled defaults. */
export async function loadVersions(versionsPath = './versions.json'): Promise<Record<string, number>> {
  try {
    const file = Bun.file(versionsPath);
    if (await file.exists()) {
      const raw: unknown = await file.json();
      return VersionsSchema.parse(raw);
    }
  } catch {
    // Match Java: malformed external versions.json falls back to defaults.
  }
  return { ...DEFAULT_VERSIONS };
}

export async function loadRegionConfig(region: string, versionsPath?: string): Promise<RegionConfig> {
  const versions = await loadVersions(versionsPath);
  return getRegionConfig(region, versions);
}

/** Extracts the database name from a `mongodb://` or `mongodb+srv://` URL (including replica sets). */
export function parseMongoDatabaseName(url: string): string | undefined {
  if (!/^mongodb(\+srv)?:\/\//.test(url)) return undefined;
  const afterScheme = url.slice(url.indexOf('://') + 3);
  const slashIdx = afterScheme.indexOf('/');
  if (slashIdx === -1) return undefined;
  const pathPart =
    afterScheme
      .slice(slashIdx + 1)
      .split(/[?#]/, 1)[0]
      ?.trim() ?? '';
  if (pathPart.length === 0) return undefined;
  try {
    return decodeURIComponent(pathPart);
  } catch {
    return undefined;
  }
}

export const WelcomeMailAttachmentSchema = z.object({
  id: z.coerce.number().int(),
  count: z.coerce.number().int(),
});

export function defaultWelcomeMail(): WelcomeMail {
  const attachments: ItemParam[] = [
    { id: 86009, count: 1 },
    { id: 86002, count: 1 },
    { id: 1, count: 1_000_000 },
    { id: 2, count: 30_000 },
  ];
  return {
    title: 'Welcome to a Nebula server',
    sender: 'Server',
    content: 'Welcome to Nebula! Please take these items as a starter gift.',
    attachments,
  };
}

export const WelcomeMailSchema = z.object({
  title: z.string().default(() => defaultWelcomeMail().title),
  sender: z.string().default(() => defaultWelcomeMail().sender),
  content: z.string().default(() => defaultWelcomeMail().content),
  attachments: z.array(WelcomeMailAttachmentSchema).default(() => defaultWelcomeMail().attachments),
});

export interface WelcomeMail {
  title: string;
  sender: string;
  content: string;
  attachments: ItemParam[];
}

export const GameSectionSchema = z.object({
  defaultPermissions: z.array(z.string()).default(['*']),
  autoCreateAccount: z.boolean().default(true),
  skipIntro: z.boolean().default(false),
  unlockInstances: z.boolean().default(true),
  unlockAllStoryCgs: z.boolean().default(false),
  showAllSkinInMall: z.boolean().default(true),
  sessionTimeout: z.number().int().default(300),
  dailyResetHour: z.number().int().default(4),
  leaderboardRefreshTime: z.number().int().default(60),
  rateExp: z.number().default(1.0),
});

export const RaidConfigSchema = z.object({
  seasonId: z.number().int().default(0),
  forceOpen: z.boolean().default(true),
  unlockAll: z.boolean().default(true),
});

export type RaidConfig = z.infer<typeof RaidConfigSchema>;

export const GameConfigFileSchema = z.object({
  game: GameSectionSchema.default(() => GameSectionSchema.parse({})),
  welcome: WelcomeMailSchema.optional(),
  raid: RaidConfigSchema.default(() => RaidConfigSchema.parse({})),
});

export type GameConfigFile = z.infer<typeof GameConfigFileSchema>;
export type GameConfigFileInput = z.input<typeof GameConfigFileSchema>;

const envString = (fallback: string) =>
  z.preprocess((value) => (value === '' ? undefined : value), z.string().default(fallback));

const envOptionalString = () =>
  z.preprocess((value) => (value === '' ? undefined : value), z.string().optional());

const envBool = (fallback: boolean) =>
  z.preprocess((value) => (value === '' ? undefined : value), z.stringbool().default(fallback));

const envInt = (fallback: number) =>
  z.preprocess((value) => (value === '' ? undefined : value), z.coerce.number().int().default(fallback));

const envMongoUrl = (label: string) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(1, `${label} is required`)
    .refine(
      (value) => parseMongoDatabaseName(value) !== undefined,
      `${label} must be a valid mongodb:// or mongodb+srv:// URL including a database name`
    );

const LogLevelSchema = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.enum(['debug', 'info', 'warn', 'error']).default('info')
);

export const EnvVarsSchema = z
  .object({
    // HTTP / Game Server & TLS
    HOST: envString('127.0.0.1'),
    PORT: envInt(3121),
    TLS_CERT_PATH: envOptionalString(),
    TLS_KEY_PATH: envOptionalString(),

    // General & Paths
    NEBULA_REGION: envString('global'),
    NEBULA_LANGUAGE: envString('en_US'),
    NEBULA_CUSTOM_DATA_VERSION: envInt(0),
    NEBULA_RESOURCE_DIR: envString('./resources'),
    NEBULA_WEB_FILES_DIR: envString('./web'),
    NEBULA_PATCH_LIST_PATH: envString('./patchlist.json'),

    // Database (mandatory URLs with database name)
    NEBULA_DB_ACCOUNT_URL: envMongoUrl('NEBULA_DB_ACCOUNT_URL'),
    NEBULA_DB_GAME_URL: envMongoUrl('NEBULA_DB_GAME_URL'),

    // Logging & Remote GM
    NEBULA_LOG_LEVEL: LogLevelSchema,
    NEBULA_LOG_COMMANDS: envBool(true),
    NEBULA_LOG_PACKETS: envBool(false),
    NEBULA_LOG_HTTP_DEBUG: envBool(false),
    NEBULA_REMOTE_ENABLED: envBool(false),
    NEBULA_REMOTE_ADMIN_KEY: envString('HJHASDPIIQWEASDHHAN'),
  })
  .superRefine((env, ctx) => {
    const hasCert = Boolean(env.TLS_CERT_PATH);
    const hasKey = Boolean(env.TLS_KEY_PATH);
    if (hasCert !== hasKey) {
      ctx.addIssue({
        code: 'custom',
        message: 'TLS_CERT_PATH and TLS_KEY_PATH must both be set to enable TLS',
        path: [hasCert ? 'TLS_KEY_PATH' : 'TLS_CERT_PATH'],
      });
    }
  });

export type LogLevelName = z.infer<typeof LogLevelSchema>;

export interface DatabaseConfig {
  uri: string;
  collection: string;
}

export interface KeystoreConfig {
  certPath: string;
  keyPath: string;
}

export interface HttpServerConfig {
  bindAddress: string;
  bindPort: number;
  useSSL: boolean;
  publicAddress: string;
  publicPort: number;
}

export interface ServerOptions {
  defaultPermissions: string[];
  autoCreateAccount: boolean;
  skipIntro: boolean;
  unlockInstances: boolean;
  unlockAllStoryCGs: boolean;
  showAllSkinInMall: boolean;
  sessionTimeout: number;
  dailyResetHour: number;
  leaderboardRefreshTime: number;
  welcome: WelcomeMail;
}

export interface ServerRates {
  exp: number;
}

export interface LogOptions {
  level: LogLevelName;
  commands: boolean;
  packets: boolean;
  httpDebug: boolean;
}

export interface RemoteCommandConfig {
  useRemoteServices: boolean;
  serverAdminKey: string;
}

export interface AppConfig {
  region: string;
  language: string;
  customDataVersion: number;
  resourceDir: string;
  webFilesDir: string;
  patchListPath: string;
  useSameDatabase: boolean;
  accountDatabase: DatabaseConfig;
  gameDatabase: DatabaseConfig;
  keystore: KeystoreConfig;
  httpServer: HttpServerConfig;
  serverOptions: ServerOptions;
  serverRates: ServerRates;
  raid: RaidConfig;
  logOptions: LogOptions;
  remoteCommand: RemoteCommandConfig;
}

export function getDisplayAddress(server: HttpServerConfig): string {
  return `${server.useSSL ? 'https' : 'http'}://${server.publicAddress}:${server.publicPort}`;
}

/** Loads and validates `config.toml` using Bun's native TOML parser; returns defaults if missing. */
export function loadGameConfigFile(configPath = './config.toml'): GameConfigFile {
  if (!existsSync(configPath)) {
    return GameConfigFileSchema.parse({});
  }
  const raw: unknown = Bun.TOML.parse(readFileSync(configPath, 'utf8'));
  return GameConfigFileSchema.parse(raw);
}

/** Parses env vars and `config.toml` (or an explicit object/path override) into a validated AppConfig. */
export function loadConfig(
  source: Readonly<Record<string, string | undefined>> = process.env,
  gameConfig?: string | GameConfigFileInput
): AppConfig {
  const env = EnvVarsSchema.parse(source);
  const toml =
    typeof gameConfig === 'object' && gameConfig !== null
      ? GameConfigFileSchema.parse(gameConfig)
      : loadGameConfigFile(gameConfig);

  const accountDbName = parseMongoDatabaseName(env.NEBULA_DB_ACCOUNT_URL)!;
  const gameDbName = parseMongoDatabaseName(env.NEBULA_DB_GAME_URL)!;
  const useSSL = Boolean(env.TLS_CERT_PATH && env.TLS_KEY_PATH);

  return {
    region: env.NEBULA_REGION,
    language: env.NEBULA_LANGUAGE,
    customDataVersion: env.NEBULA_CUSTOM_DATA_VERSION,
    resourceDir: env.NEBULA_RESOURCE_DIR,
    webFilesDir: env.NEBULA_WEB_FILES_DIR,
    patchListPath: env.NEBULA_PATCH_LIST_PATH,
    useSameDatabase: env.NEBULA_DB_ACCOUNT_URL === env.NEBULA_DB_GAME_URL,
    accountDatabase: {
      uri: env.NEBULA_DB_ACCOUNT_URL,
      collection: accountDbName,
    },
    gameDatabase: {
      uri: env.NEBULA_DB_GAME_URL,
      collection: gameDbName,
    },
    keystore: {
      certPath: env.TLS_CERT_PATH ?? '',
      keyPath: env.TLS_KEY_PATH ?? '',
    },
    httpServer: {
      bindAddress: env.HOST,
      bindPort: env.PORT,
      useSSL,
      publicAddress: env.HOST,
      publicPort: env.PORT,
    },
    serverOptions: {
      defaultPermissions: toml.game.defaultPermissions,
      autoCreateAccount: toml.game.autoCreateAccount,
      skipIntro: toml.game.skipIntro,
      unlockInstances: toml.game.unlockInstances,
      unlockAllStoryCGs: toml.game.unlockAllStoryCgs,
      showAllSkinInMall: toml.game.showAllSkinInMall,
      sessionTimeout: toml.game.sessionTimeout,
      dailyResetHour: toml.game.dailyResetHour,
      leaderboardRefreshTime: toml.game.leaderboardRefreshTime,
      welcome: toml.welcome ?? defaultWelcomeMail(),
    },
    serverRates: {
      exp: toml.game.rateExp,
    },
    raid: toml.raid,
    logOptions: {
      level: env.NEBULA_LOG_LEVEL,
      commands: env.NEBULA_LOG_COMMANDS,
      packets: env.NEBULA_LOG_PACKETS,
      httpDebug: env.NEBULA_LOG_HTTP_DEBUG,
    },
    remoteCommand: {
      useRemoteServices: env.NEBULA_REMOTE_ENABLED,
      serverAdminKey: env.NEBULA_REMOTE_ADMIN_KEY,
    },
  };
}

export type EnvConfigInput = z.input<typeof EnvVarsSchema>;
