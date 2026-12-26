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

export const WelcomeMailAttachmentSchema = z.object({
  id: z.coerce.number().int(),
  count: z.coerce.number().int(),
});

export const WelcomeMailSchema = z.object({
  title: z.string(),
  sender: z.string(),
  content: z.string(),
  attachments: z.array(WelcomeMailAttachmentSchema).default([]),
});

export type WelcomeMail = z.infer<typeof WelcomeMailSchema>;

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

const envString = (fallback: string) =>
  z.preprocess((value) => (value === '' ? undefined : value), z.string().default(fallback));

const envOptionalString = () =>
  z.preprocess((value) => (value === '' ? undefined : value), z.string().optional());

const envBool = (fallback: boolean) =>
  z.preprocess((value) => (value === '' ? undefined : value), z.stringbool().default(fallback));

const envInt = (fallback: number) =>
  z.preprocess((value) => (value === '' ? undefined : value), z.coerce.number().int().default(fallback));

const envOptionalInt = () =>
  z.preprocess((value) => (value === '' ? undefined : value), z.coerce.number().int().optional());

const envNumber = (fallback: number) =>
  z.preprocess((value) => (value === '' ? undefined : value), z.coerce.number().default(fallback));

const LogLevelSchema = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.enum(['debug', 'info', 'warn', 'error']).default('info')
);

export const EnvVarsSchema = z.object({
  // General & Paths
  NEBULA_REGION: envString('global'),
  NEBULA_LANGUAGE: envString('en_US'),
  NEBULA_CUSTOM_DATA_VERSION: envInt(0),
  NEBULA_RESOURCE_DIR: envString('./resources'),
  NEBULA_WEB_FILES_DIR: envString('./web'),
  NEBULA_PATCH_LIST_PATH: envString('./patchlist.json'),

  // Database
  NEBULA_USE_SAME_DATABASE: envBool(true),
  NEBULA_ACCOUNT_DB_URI: envString('mongodb://localhost:27017'),
  NEBULA_GAME_DB_URI: envString('mongodb://localhost:27017'),
  NEBULA_ACCOUNT_DB_NAME: envString('nebula'),
  NEBULA_GAME_DB_NAME: envString('nebula'),
  NEBULA_MONGODB_HOST: envOptionalString(),
  NEBULA_MONGODB_PORT: envOptionalInt(),

  // HTTP / Game Server & TLS
  NEBULA_HTTP_BIND_ADDRESS: envString('0.0.0.0'),
  NEBULA_HTTP_BIND_PORT: envInt(80),
  NEBULA_HTTP_USE_SSL: envBool(false),
  NEBULA_PUBLIC_HOST: envOptionalString(),
  NEBULA_PUBLIC_PORT: envOptionalInt(),
  NEBULA_TLS_CERT_PATH: envString('./cert.pem'),
  NEBULA_TLS_KEY_PATH: envString('./key.pem'),

  // Server Options & Rates
  NEBULA_DEFAULT_PERMISSIONS: envString('*'),
  NEBULA_AUTO_CREATE_ACCOUNT: envBool(true),
  NEBULA_SKIP_INTRO: envBool(false),
  NEBULA_UNLOCK_INSTANCES: envBool(true),
  NEBULA_UNLOCK_ALL_STORY_CGS: envBool(false),
  NEBULA_SHOW_ALL_SKIN_IN_MALL: envBool(true),
  NEBULA_SESSION_TIMEOUT: envInt(300),
  NEBULA_DAILY_RESET_HOUR: envInt(4),
  NEBULA_LEADERBOARD_REFRESH_TIME: envInt(60),
  NEBULA_FINALE_ECHOING_FORCE_OPEN: envBool(true),
  NEBULA_FINALE_ECHOING_SEASON_ID: envInt(0),
  NEBULA_FINALE_ECHOING_UNLOCK_ALL: envBool(true),
  NEBULA_WELCOME_MAIL_JSON: envOptionalString(),
  NEBULA_RATE_EXP: envNumber(1.0),

  // Logging & Remote GM
  NEBULA_LOG_LEVEL: LogLevelSchema,
  NEBULA_LOG_COMMANDS: envBool(true),
  NEBULA_LOG_PACKETS: envBool(false),
  NEBULA_LOG_HTTP_DEBUG: envBool(false),
  NEBULA_REMOTE_ENABLED: envBool(false),
  NEBULA_REMOTE_ADMIN_KEY: envString('HJHASDPIIQWEASDHHAN'),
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
  finaleEchoingForceOpen: boolean;
  finaleEchoingSeasonId: number;
  finaleEchoingUnlockAll: boolean;
  welcomeMail: WelcomeMail;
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
  logOptions: LogOptions;
  remoteCommand: RemoteCommandConfig;
}

export function getDisplayAddress(server: HttpServerConfig): string {
  return `${server.useSSL ? 'https' : 'http'}://${server.publicAddress}:${server.publicPort}`;
}

export const EnvConfigSchema = EnvVarsSchema.transform((env, ctx): AppConfig => {
  const mongoHost = env.NEBULA_MONGODB_HOST;
  let accountUri = env.NEBULA_ACCOUNT_DB_URI;
  let gameUri = env.NEBULA_GAME_DB_URI;
  if (mongoHost && mongoHost.length > 0) {
    const mongoPort = env.NEBULA_MONGODB_PORT ?? 27017;
    const override = `mongodb://${mongoHost}:${mongoPort}`;
    accountUri = override;
    gameUri = override;
  }

  let welcomeMail: WelcomeMail;
  if (env.NEBULA_WELCOME_MAIL_JSON && env.NEBULA_WELCOME_MAIL_JSON.trim().length > 0) {
    try {
      const raw: unknown = JSON.parse(env.NEBULA_WELCOME_MAIL_JSON);
      welcomeMail = WelcomeMailSchema.parse(raw);
    } catch (error) {
      ctx.addIssue({
        code: 'custom',
        message: `Invalid NEBULA_WELCOME_MAIL_JSON: ${error instanceof Error ? error.message : String(error)}`,
        path: ['NEBULA_WELCOME_MAIL_JSON'],
      });
      return z.NEVER;
    }
  } else {
    welcomeMail = defaultWelcomeMail();
  }

  const permissions = env.NEBULA_DEFAULT_PERMISSIONS.split(',')
    .map((permission) => permission.trim())
    .filter((permission) => permission.length > 0);

  return {
    region: env.NEBULA_REGION,
    language: env.NEBULA_LANGUAGE,
    customDataVersion: env.NEBULA_CUSTOM_DATA_VERSION,
    resourceDir: env.NEBULA_RESOURCE_DIR,
    webFilesDir: env.NEBULA_WEB_FILES_DIR,
    patchListPath: env.NEBULA_PATCH_LIST_PATH,
    useSameDatabase: env.NEBULA_USE_SAME_DATABASE,
    accountDatabase: {
      uri: accountUri,
      collection: env.NEBULA_ACCOUNT_DB_NAME,
    },
    gameDatabase: {
      uri: gameUri,
      collection: env.NEBULA_GAME_DB_NAME,
    },
    keystore: {
      certPath: env.NEBULA_TLS_CERT_PATH,
      keyPath: env.NEBULA_TLS_KEY_PATH,
    },
    httpServer: {
      bindAddress: env.NEBULA_HTTP_BIND_ADDRESS,
      bindPort: env.NEBULA_HTTP_BIND_PORT,
      useSSL: env.NEBULA_HTTP_USE_SSL,
      publicAddress: env.NEBULA_PUBLIC_HOST ?? '127.0.0.1',
      publicPort: env.NEBULA_PUBLIC_PORT ?? env.NEBULA_HTTP_BIND_PORT,
    },
    serverOptions: {
      defaultPermissions: permissions,
      autoCreateAccount: env.NEBULA_AUTO_CREATE_ACCOUNT,
      skipIntro: env.NEBULA_SKIP_INTRO,
      unlockInstances: env.NEBULA_UNLOCK_INSTANCES,
      unlockAllStoryCGs: env.NEBULA_UNLOCK_ALL_STORY_CGS,
      showAllSkinInMall: env.NEBULA_SHOW_ALL_SKIN_IN_MALL,
      sessionTimeout: env.NEBULA_SESSION_TIMEOUT,
      dailyResetHour: env.NEBULA_DAILY_RESET_HOUR,
      leaderboardRefreshTime: env.NEBULA_LEADERBOARD_REFRESH_TIME,
      finaleEchoingForceOpen: env.NEBULA_FINALE_ECHOING_FORCE_OPEN,
      finaleEchoingSeasonId: env.NEBULA_FINALE_ECHOING_SEASON_ID,
      finaleEchoingUnlockAll: env.NEBULA_FINALE_ECHOING_UNLOCK_ALL,
      welcomeMail,
    },
    serverRates: {
      exp: env.NEBULA_RATE_EXP,
    },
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
});

/** Parses `NEBULA_*` environment variables into a validated AppConfig. */
export function loadConfig(source: Readonly<Record<string, string | undefined>> = process.env): AppConfig {
  return EnvConfigSchema.parse(source);
}

export type EnvConfigInput = z.input<typeof EnvConfigSchema>;
