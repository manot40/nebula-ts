import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { create, fromBinary } from '@bufbuild/protobuf';
import { NetMsgId, decodeMsg, encodeMessage, encodeMsg } from '@nebula/proto';
import { IKEReqSchema, IKERespSchema } from '@nebula/proto/gen/Ike_pb';
import { ServerListMetaSchema } from '@nebula/proto/gen/Pb_pb';
import {
  createSessionKey,
  encodeInt32,
  DatabaseClient,
  type AccountRecord,
  type AccountStore,
} from '@nebula/model';
import { GameContext } from '@nebula/game';
import {
  calcEcdhSharedKey,
  createLogger,
  decrypt,
  decryptBasic,
  decryptCBC,
  decryptGCM,
  deriveSessionKey,
  encrypt,
  encryptBasic,
  encryptGCM,
  generateEcdhKeyPair,
  loadConfig,
  regionKeys,
  type AppConfig,
  type Logger,
} from '@nebula/shared';
import {
  PatchListManager,
  ServerType,
  createHttpServer,
  handleRemoteCommand,
  type CommandManager,
  type HttpContext,
} from '../src/index';
import { GameSession } from '../src/session';

class InMemoryAccountStore implements AccountStore {
  accounts = new Map<string, AccountRecord>();
  private counter = 0;

  private findByEmailInternal(email: string | null | undefined): AccountRecord | null {
    if (!email) {
      return null;
    }
    for (const account of this.accounts.values()) {
      if (account.email === email) {
        return account;
      }
    }
    return null;
  }

  async getByEmail(email: string | null | undefined): Promise<AccountRecord | null> {
    return this.findByEmailInternal(email);
  }

  async getByLoginToken(token: string | null | undefined): Promise<AccountRecord | null> {
    if (!token) {
      return null;
    }
    for (const account of this.accounts.values()) {
      if (account.loginToken === token) {
        return account;
      }
    }
    return null;
  }

  async create(email: string, reservedUid = 0): Promise<AccountRecord | null> {
    if (this.findByEmailInternal(email) !== null) {
      return null;
    }
    this.counter++;
    const account: AccountRecord = {
      uid: String(100000 + this.counter),
      email,
      code: null,
      nickname: '',
      picture: '',
      loginToken: null,
      gameToken: null,
      permissions: [],
      reservedPlayerUid: reservedUid,
      createdAt: Math.floor(Date.now() / 1000),
    };
    this.accounts.set(account.uid, account);
    return account;
  }

  async save(account: AccountRecord): Promise<void> {
    this.accounts.set(account.uid, account);
  }

  async generateLoginToken(account: AccountRecord): Promise<string> {
    account.loginToken = createSessionKey(account.uid);
    await this.save(account);
    return account.loginToken;
  }

  async generateGameToken(account: AccountRecord): Promise<string> {
    account.gameToken = createSessionKey(account.uid);
    await this.save(account);
    return account.gameToken;
  }

  async setNickname(account: AccountRecord, nickname: string): Promise<void> {
    account.nickname = nickname;
    await this.save(account);
  }

  async delete(account: AccountRecord): Promise<boolean> {
    return this.accounts.delete(account.uid);
  }

  async list(): Promise<AccountRecord[]> {
    return [...this.accounts.values()];
  }
}

interface LoginResponse {
  Code: number;
  Msg: string;
  Data: {
    AgeVerifyMethod: number;
    IsTestAccount: boolean;
    Keys: { ID: string; Type: string; Key: string; NickName: string; CreatedAt: number }[];
    ServerNowAt: number;
    UserInfo: {
      ID: string;
      UID2: number;
      PID: string;
      Token: string;
      Birthday: string;
      RegChannel: string;
      TransCode: string;
      State: number;
      DeviceID: string;
      CreatedAt: number;
    };
    Yostar: {
      ID: string;
      Country: string;
      Nickname: string;
      Picture: string;
      State: number;
      AgreeAd: number;
      CreatedAt: number;
    };
  };
}

interface ChinaLoginResponse {
  Code: number;
  Msg: string;
  Data: {
    IsNew: boolean;
    IsTestAccount: boolean;
    Keys: { Type: string; NickName: string; NickNameEnc: string }[];
    User: {
      ID: number;
      PID: string;
      Token: string;
      State: number;
      RegChannel: string;
      DestroyState: number;
    };
    Pass: { NickName: string; Picture: string; CreatedAt: number };
    Identity: { Type: number; RealName: string; IDCard: string };
    Destroy: { DestroyAt: number };
    PassDestroy: { DestroyAt: number };
  };
}

function binaryBody(bytes: Uint8Array): RequestInit['body'] {
  return bytes as unknown as RequestInit['body'];
}

describe('HTTP server + AgentZone integration', () => {
  let config: AppConfig;
  let db: DatabaseClient;
  let accountStore: InMemoryAccountStore;
  let gameContext: GameContext<GameSession>;
  let ctx: HttpContext;
  let server: ReturnType<typeof createHttpServer>;
  let baseUrl: string;
  let webDir: string;
  let log: Logger;
  let commandManager: CommandManager;

  beforeAll(async () => {
    webDir = await mkdtemp(path.join(tmpdir(), 'nebula-web-'));
    await writeFile(path.join(webDir, 'hello.txt'), 'hello static', 'utf8');
    config = loadConfig(
      {
        HOST: '127.0.0.1',
        PORT: '0',
        NEBULA_DB_ACCOUNT_URL: 'mongodb://localhost:27017/nebula',
        NEBULA_DB_GAME_URL: 'mongodb://localhost:27017/nebula',
        NEBULA_LOG_LEVEL: 'error',
        NEBULA_WEB_FILES_DIR: webDir,
      },
      {}
    );
    log = createLogger('Test', { sinks: [], level: 'error' });
    db = new DatabaseClient(config);
    accountStore = new InMemoryAccountStore();
    gameContext = new GameContext<GameSession>();
    const patchList = new PatchListManager('./nonexistent-patchlist.json', 155, log);
    await patchList.reload();
    commandManager = {
      invoke(_sender, command) {
        return { message: `ran ${command}` };
      },
    };
    ctx = {
      serverType: ServerType.BOTH,
      config,
      db,
      accountStore,
      gameContext,
      commandManager,
      patchList,
      log,
      crypto: regionKeys('global'),
    };
    server = createHttpServer(ctx);
    baseUrl = `http://127.0.0.1:${server.port}`;
  });

  afterAll(async () => {
    config.remoteCommand.useRemoteServices = false;
    await server.stop(true);
    await db.close();
    await rm(webDir, { recursive: true, force: true });
  });

  test('login/SDK routes respond with Java-compatible payloads', async () => {
    const os = await fetch(`${baseUrl}/common/config`, { method: 'POST' });
    expect(os.status).toBe(200);
    expect(os.headers.get('content-type')).toContain('application/json');
    const osText = await os.text();
    expect(osText).toContain('"Code":200');
    expect(osText).toContain('http://127.0.0.1:0/meta/serverlist.html');
    expect(osText).toContain('"YOSTAR_PREFIX":"yoyo"');

    const cn = await fetch(`${baseUrl}/common/config`, {
      method: 'POST',
      headers: { Authorization: JSON.stringify({ Head: { Channel: 'official' } }) },
    });
    const cnText = await cn.text();
    expect(cnText).toContain('"Captcha":{"AppID":191947906');
    expect(cnText).toContain('http://127.0.0.1:0/meta/serverlist.html');

    const clientCode = (await (await fetch(`${baseUrl}/common/client-code`, { method: 'POST' })).json()) as {
      Code: number;
      Data: { CodeList: unknown[] };
    };
    expect(clientCode.Code).toBe(200);
    expect(clientCode.Data.CodeList.length).toBeGreaterThan(100);

    const version = (await (await fetch(`${baseUrl}/common/version`, { method: 'POST' })).json()) as {
      Code: number;
      Data: { ErrorCode: string };
    };
    expect(version.Code).toBe(200);
    expect(version.Data.ErrorCode).toBe('4.4');

    for (const route of ['/user/send-sms', '/yostar/send-code']) {
      const res = await fetch(`${baseUrl}${route}`, { method: 'POST' });
      expect(await res.text()).toBe('{"Code":200,"Data":{},"Msg":"OK"}');
    }
  });

  test('user login auto-creates accounts and returns OS/CN responses', async () => {
    const login = await fetch(`${baseUrl}/user/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ OpenID: 'os@example.com', Token: 'verify-code' }),
    });
    expect(login.status).toBe(200);
    const body = (await login.json()) as LoginResponse;
    expect(body.Code).toBe(200);
    expect(body.Msg).toBe('OK');
    expect(body.Data.AgeVerifyMethod).toBe(0);
    expect(body.Data.IsTestAccount).toBe(false);
    expect(body.Data.ServerNowAt).toBe(0);
    expect(body.Data.UserInfo.PID).toBe('NEBULA');
    expect(body.Data.UserInfo.RegChannel).toBe('pc');
    expect(body.Data.UserInfo.State).toBe(1);
    expect(body.Data.UserInfo.ID).toMatch(/^\d+$/);
    expect(body.Data.UserInfo.Token.length).toBe(88);
    expect(body.Data.Yostar.Nickname).toBe('os@example.com');
    expect(body.Data.Keys).toEqual([
      {
        ID: body.Data.UserInfo.ID,
        Type: 'yostar',
        Key: 'os@example.com',
        NickName: 'os@example.com',
        CreatedAt: body.Data.UserInfo.CreatedAt,
      },
    ]);

    const stored = await accountStore.getByEmail('os@example.com');
    expect(stored?.loginToken).toBe(body.Data.UserInfo.Token);

    const headerLogin = await fetch(`${baseUrl}/user/quick-login`, {
      method: 'POST',
      headers: { Authorization: JSON.stringify({ Head: { Token: body.Data.UserInfo.Token } }) },
    });
    const headerBody = (await headerLogin.json()) as LoginResponse;
    expect(headerBody.Code).toBe(200);
    expect(headerBody.Data.UserInfo.Token).toBe(body.Data.UserInfo.Token);

    const cnLogin = await fetch(`${baseUrl}/user/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: JSON.stringify({ Head: { Channel: 'official' } }),
      },
      body: JSON.stringify({ OpenID: 'cn@example.com', Token: '654321' }),
    });
    const cnBody = (await cnLogin.json()) as ChinaLoginResponse;
    expect(cnBody.Code).toBe(200);
    expect(cnBody.Data.IsNew).toBe(false);
    expect(cnBody.Data.User.PID).toBe('NEBULA');
    expect(cnBody.Data.User.RegChannel).toBe('pc_official');
    expect(cnBody.Data.User.DestroyState).toBe(0);
    expect(cnBody.Data.Pass.NickName).toBe('cn@example.com');
    expect(cnBody.Data.Keys).toEqual([{ Type: 'mobile', NickName: 'cn@example.com', NickNameEnc: '' }]);
    expect(cnBody.Data.Identity.RealName).toBe('***');
    expect(cnBody.Data.Identity.IDCard).toBe('******************');
    expect(cnBody.Data.Destroy.DestroyAt).toBe(0);
    expect(cnBody.Data.PassDestroy.DestroyAt).toBe(0);

    const failed = await fetch(`${baseUrl}/user/login`, { method: 'POST' });
    expect(await failed.text()).toBe('{"Code":100403,"Data":{},"Msg":"Error"}');
  });

  test('user set updates nickname and rejects invalid requests', async () => {
    const account = await accountStore.getByEmail('os@example.com');
    const token = account!.loginToken!;

    const missing = await fetch(`${baseUrl}/user/set`, {
      method: 'POST',
      headers: { Authorization: JSON.stringify({ Head: { Token: token } }) },
      body: JSON.stringify({ Key: 'Nickname' }),
    });
    expect(await missing.text()).toBe('{"Code":100110,"Data":{},"Msg":"Error"}');

    const unauth = await fetch(`${baseUrl}/user/set`, {
      method: 'POST',
      body: JSON.stringify({ Key: 'Nickname', Value: 'x' }),
    });
    expect(await unauth.text()).toBe('{"Code":100403,"Data":{},"Msg":"Error"}');

    const ok = await fetch(`${baseUrl}/user/set`, {
      method: 'POST',
      headers: { Authorization: JSON.stringify({ Head: { Token: token } }) },
      body: JSON.stringify({ Key: 'Nickname', Value: 'Alice' }),
    });
    expect(await ok.text()).toBe('{"Code":200,"Data":{},"Msg":"OK"}');

    const login = await fetch(`${baseUrl}/user/set-info`, {
      method: 'POST',
      headers: { Authorization: JSON.stringify({ Head: { Token: token } }) },
      body: JSON.stringify({ Key: 'nickname', Value: 'Bob' }),
    });
    expect(await login.text()).toBe('{"Code":200,"Data":{},"Msg":"OK"}');
    expect((await accountStore.getByEmail('os@example.com'))?.nickname).toBe('Bob');
  });

  test('yostar get-auth creates accounts and issues login tokens', async () => {
    const res = await fetch(`${baseUrl}/yostar/get-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ Account: 'auth@example.com', Code: '123456' }),
    });
    const body = (await res.json()) as {
      Code: number;
      Data: { UID: string; Token: string; Account: string };
      Msg: string;
    };
    expect(body.Code).toBe(200);
    expect(body.Msg).toBe('OK');
    expect(body.Data.UID).toBe('auth@example.com');
    expect(body.Data.Account).toBe('auth@example.com');
    expect(body.Data.Token.length).toBe(88);

    const stored = await accountStore.getByEmail('auth@example.com');
    expect(stored?.loginToken).toBe(body.Data.Token);

    const bad = await fetch(`${baseUrl}/yostar/get-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ Account: 'x@example.com' }),
    });
    expect(await bad.text()).toBe('{"Code":100600,"Data":{},"Msg":"Error"}');
  });

  test('meta/serverlist.html serves CBC-encrypted ServerListMeta', async () => {
    const res = await fetch(`${baseUrl}/meta/serverlist.html`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/octet-stream');

    const wire = new Uint8Array(await res.arrayBuffer());
    const plain = decryptCBC(wire, regionKeys('global').metaKey);
    const meta = fromBinary(ServerListMetaSchema, plain);
    expect(meta.version).toBe(155n);
    expect(meta.reportEndpoint).toBe('http://127.0.0.1:0/report');
    expect(meta.agent.length).toBe(1);
    expect(meta.agent[0]!.name).toBe('Nebula');
    expect(meta.agent[0]!.addr).toBe('http://127.0.0.1:0/agent-zone-1/');
    expect(meta.agent[0]!.status).toBe(1);
    expect(meta.agent[0]!.zone).toBe(1n);
  });

  test('static webFilesDir fallback and 404 JSON', async () => {
    const hello = await fetch(`${baseUrl}/hello.txt`);
    expect(hello.status).toBe(200);
    expect(await hello.text()).toBe('hello static');

    const missing = await fetch(`${baseUrl}/missing.txt`);
    expect(missing.status).toBe(404);
    expect(missing.headers.get('content-type')).toContain('application/json');
    expect(await missing.text()).toBe('{}');

    const traversal = await fetch(`${baseUrl}/..%2F..%2Fsecret.txt`);
    expect(traversal.status).toBe(404);
  });

  test('remote command API gating and admin key execution', async () => {
    const disabled = await fetch(`${baseUrl}/api/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'x', command: 'status' }),
    });
    expect(disabled.status).toBe(403);
    expect(await disabled.text()).toBe('{"Code":403,"Msg":"RemoteServer not enable"}');

    config.remoteCommand.useRemoteServices = true;
    config.remoteCommand.serverAdminKey = 'admin-key';

    const invalid = await fetch(`${baseUrl}/api/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'admin-key' }),
    });
    expect(invalid.status).toBe(400);
    expect(await invalid.text()).toBe('{"Code":400,"Msg":"Invalid request"}');

    const ok = await fetch(`${baseUrl}/api/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'admin-key', command: 'status' }),
    });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toContain('application/json');
    expect(await ok.json()).toEqual({ Code: 200, Data: {}, Msg: 'ran status' });

    config.remoteCommand.useRemoteServices = false;
  });

  test('remote command API rejects invalid tokens and executes player token commands', async () => {
    const fakeDb = {
      gameDb: {
        collection(name: string) {
          expect(name).toBe('players');
          return {
            async findOne(filter: { remoteToken?: string }) {
              return filter.remoteToken === 'player-tok'
                ? { _id: encodeInt32(10042), remoteToken: 'player-tok' }
                : null;
            },
          };
        },
      },
    };
    const remoteCtx: HttpContext = { ...ctx, db: fakeDb as unknown as DatabaseClient };
    const call = (token: string, command = 'status') =>
      handleRemoteCommand(
        new Request('http://127.0.0.1/api/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, command }),
        }),
        remoteCtx
      );

    config.remoteCommand.useRemoteServices = true;
    config.remoteCommand.serverAdminKey = 'admin-key';
    try {
      const wrongLen = await call('short');
      expect(wrongLen.status).toBe(403);
      expect(await wrongLen.text()).toBe('{"Code":403,"Msg":"Invalid token"}');

      const sameLen = await call('admin-kez');
      expect(sameLen.status).toBe(403);
      expect(await sameLen.text()).toBe('{"Code":403,"Msg":"Invalid token"}');

      const emptyToken = await call('');
      expect(emptyToken.status).toBe(403);
      expect(await emptyToken.text()).toBe('{"Code":403,"Msg":"Invalid token"}');

      const crossTarget = await call('player-tok', 'give 1 @99999');
      expect(crossTarget.status).toBe(403);

      const prevAdminKey = config.remoteCommand.serverAdminKey;
      config.remoteCommand.serverAdminKey = '';
      try {
        const emptyAdmin = await call('');
        expect(emptyAdmin.status).toBe(403);
      } finally {
        config.remoteCommand.serverAdminKey = prevAdminKey;
      }

      const playerOk = await call('player-tok', 'status');
      expect(playerOk.status).toBe(200);
      expect(await playerOk.json()).toEqual({ Code: 200, Data: {}, Msg: 'ran status @10042' });
    } finally {
      config.remoteCommand.useRemoteServices = false;
    }
  });

  test('AgentZone handshake (pre-session) and authenticated request', async () => {
    const crypto = regionKeys('global');
    const client = generateEcdhKeyPair();
    const request = create(IKEReqSchema, {
      ProtoVersion: 1,
      ClientTs: 0n,
      PubKey: client.publicKey,
    });
    const frame = encodeMessage(NetMsgId.ike_req, IKEReqSchema, request);
    const preSessionBody = encryptBasic(encryptGCM(frame, crypto.garbleKey), crypto.garbleKey);

    const handshake = await fetch(`${baseUrl}/agent-zone-1/`, {
      method: 'POST',
      body: binaryBody(preSessionBody),
    });
    expect(handshake.status).toBe(200);
    expect(handshake.headers.get('server')).toBe('agent');
    expect(handshake.headers.get('content-type')).toBeNull();

    const responseWire = new Uint8Array(await handshake.arrayBuffer());
    const responsePlain = decryptGCM(decryptBasic(responseWire, crypto.garbleKey), crypto.garbleKey);
    const packet = decodeMsg(responsePlain);
    expect(packet.msgId).toBe(NetMsgId.ike_succeed_ack);

    const response = fromBinary(IKERespSchema, packet.payload);
    expect(response.Token.length).toBe(88);
    expect([0, 1]).toContain(response.Cipher);
    expect(response.PubKey.length).toBe(65);
    expect(response.PubKey[0]).toBe(0x04);
    expect(Math.abs(Number(response.ServerTs) - Math.floor(Date.now() / 1000))).toBeLessThan(10);

    const session = gameContext.getSessionByToken(response.Token);
    expect(session).toBeDefined();
    expect(session!.token).toBe(response.Token);
    expect(session!.key).not.toBeNull();

    const shared = calcEcdhSharedKey(response.PubKey, client.privateKey);
    const clientSessionKey = deriveSessionKey(shared, client.publicKey, response.PubKey);
    expect(session!.key).toEqual(clientSessionKey);

    const authFrame = encodeMsg(NetMsgId.ike_req);
    const prefixed = new Uint8Array(10 + authFrame.length);
    prefixed.set(authFrame, 10);
    const authBody = encrypt(prefixed, clientSessionKey, response.Cipher);

    const authenticated = await fetch(`${baseUrl}/agent-zone-1/`, {
      method: 'POST',
      headers: { 'X-Token': response.Token },
      body: binaryBody(authBody),
    });
    expect(authenticated.status).toBe(200);
    expect(authenticated.headers.get('server')).toBe('agent');

    const authPlain = decrypt(
      new Uint8Array(await authenticated.arrayBuffer()),
      clientSessionKey,
      response.Cipher
    );
    const authPacket = decodeMsg(authPlain);
    expect(authPacket.msgId).toBe(NetMsgId.ike_failed_ack);
    expect(authPacket.payload.length).toBe(0);
  });

  test('AgentZone error responses match Java status/header behavior', async () => {
    const headersExpect = async (res: Response, status: number) => {
      expect(res.status).toBe(status);
      expect(res.headers.get('server')).toBe('agent');
      expect((await res.arrayBuffer()).byteLength).toBe(0);
    };

    const tooShort = await fetch(`${baseUrl}/agent-zone-1/`, {
      method: 'POST',
      body: binaryBody(new Uint8Array(12)),
    });
    await headersExpect(tooShort, 500);

    const badToken = await fetch(`${baseUrl}/agent-zone-1/`, {
      method: 'POST',
      headers: { 'X-Token': 'bogus-token' },
      body: binaryBody(new Uint8Array(16)),
    });
    await headersExpect(badToken, 500);

    const crypto = regionKeys('global');
    const garbage = new Uint8Array(16).fill(1);
    const badCipher = await fetch(`${baseUrl}/agent-zone-1/`, {
      method: 'POST',
      body: binaryBody(garbage),
    });
    await headersExpect(badCipher, 500);

    const unhandledFrame = encodeMsg(NetMsgId.player_ping_req);
    const unhandledBody = encryptBasic(encryptGCM(unhandledFrame, crypto.garbleKey), crypto.garbleKey);
    const unhandled = await fetch(`${baseUrl}/agent-zone-1/`, {
      method: 'POST',
      body: binaryBody(unhandledBody),
    });
    await headersExpect(unhandled, 500);
  });

  test('LOGIN-only servers gate game routes with 404', async () => {
    const loginCtx: HttpContext = {
      ...ctx,
      serverType: ServerType.LOGIN,
    };
    const loginServer = createHttpServer(loginCtx);
    try {
      const loginBase = `http://127.0.0.1:${loginServer.port}`;
      const configRes = await fetch(`${loginBase}/common/config`, { method: 'POST' });
      expect(configRes.status).toBe(200);
      const agentRes = await fetch(`${loginBase}/agent-zone-1/`, { method: 'POST' });
      expect(agentRes.status).toBe(404);
      expect(await agentRes.text()).toBe('{}');
    } finally {
      await loginServer.stop(true);
    }
  });
});
