import type { AccountRecord } from '@nebula/model';
import type { LoginContext } from '../../context';
import {
  asRecord,
  asString,
  jsonResponse,
  parseAuthorization,
  readJsonBody,
  type AuthorizationData,
} from './util';

const TOKEN_AUTH_FAILED = '{"Code":100403,"Data":{},"Msg":"Error"}';
const VALID_FAIL = '{"Code":100110,"Data":{},"Msg":"Error"}';

async function getAccountFromHeader(
  auth: AuthorizationData | null,
  ctx: LoginContext
): Promise<AccountRecord | null> {
  const token = auth?.Head?.Token;
  if (token === undefined) {
    return null;
  }
  return ctx.accountStore.getByLoginToken(token);
}

async function getAccountFromBody(request: Request, ctx: LoginContext): Promise<AccountRecord | null> {
  const body = asRecord(await readJsonBody(request));
  if (body === null) {
    return null;
  }
  const openId = asString(body.OpenID);
  const token = asString(body.Token);
  if (openId === null || token === null) {
    return null;
  }

  let account = await ctx.accountStore.getByLoginToken(token);
  if (account !== null) {
    return account;
  }

  account = await ctx.accountStore.getByEmail(openId);
  if (account === null) {
    if (ctx.config.serverOptions.autoCreateAccount) {
      account = await ctx.accountStore.create(openId, 0);
    }
  }
  // Java Account.verifyCode() is currently a TODO that always returns true.
  return account;
}

function buildOverseaLoginJson(account: AccountRecord, token: string): string {
  const response = {
    Code: 200,
    Data: {
      AgeVerifyMethod: 0,
      IsTestAccount: false,
      Keys: [
        {
          ID: account.uid,
          Type: 'yostar',
          Key: account.email,
          NickName: account.email,
          CreatedAt: account.createdAt,
        },
      ],
      ServerNowAt: 0,
      UserInfo: {
        ID: account.uid,
        UID2: 0,
        PID: 'NEBULA',
        Token: token,
        Birthday: '',
        RegChannel: 'pc',
        TransCode: '',
        State: 1,
        DeviceID: '',
        CreatedAt: account.createdAt,
      },
      Yostar: {
        ID: account.uid,
        Country: 'US',
        Nickname: account.nickname,
        Picture: account.picture,
        State: 1,
        AgreeAd: 0,
        CreatedAt: account.createdAt,
      },
    },
    Msg: 'OK',
  };
  return JSON.stringify(response);
}

function buildChinaLoginJson(account: AccountRecord, token: string): string {
  const uid = Number(account.uid);
  const response = {
    Code: 200,
    Data: {
      IsNew: false,
      IsTestAccount: false,
      Keys: [
        {
          Type: 'mobile',
          NickName: account.email,
          NickNameEnc: '',
        },
      ],
      User: {
        ID: uid,
        PID: 'NEBULA',
        Token: token,
        State: 1,
        RegChannel: 'pc_official',
        DestroyState: 0,
      },
      Pass: {
        ID: uid,
        NickName: account.nickname,
        Picture: account.picture,
        State: 1,
        CreatedAt: account.createdAt,
        DefaultNickName: '',
      },
      Identity: {
        Type: 0,
        RealName: '***',
        IDCard: '******************',
        Underage: false,
        PI: '',
        BirthDate: '',
        State: 1,
      },
      Destroy: { DestroyAt: 0 },
      PassDestroy: { DestroyAt: 0 },
    },
    Msg: 'OK',
  };
  return JSON.stringify(response);
}

async function buildLoginResult(
  channel: string,
  ctx: LoginContext,
  account: AccountRecord | null
): Promise<string> {
  if (account === null) {
    return TOKEN_AUTH_FAILED;
  }

  let token = account.loginToken;
  if (token === null || token.length === 0) {
    token = await ctx.accountStore.generateLoginToken(account);
  }

  if (account.nickname.length === 0) {
    account.nickname = account.email;
  }

  return channel === 'official' ? buildChinaLoginJson(account, token) : buildOverseaLoginJson(account, token);
}

export async function handleUserLogin(request: Request, ctx: LoginContext): Promise<Response> {
  const auth = parseAuthorization(request);
  let account = await getAccountFromHeader(auth, ctx);
  if (account === null) {
    account = await getAccountFromBody(request, ctx);
  }
  const channel = auth?.Head?.Channel ?? '';
  return jsonResponse(await buildLoginResult(channel, ctx, account));
}

export async function handleUserSetData(request: Request, ctx: LoginContext): Promise<Response> {
  const account = await getAccountFromHeader(parseAuthorization(request), ctx);
  if (account === null) {
    return jsonResponse(TOKEN_AUTH_FAILED);
  }

  const body = asRecord(await readJsonBody(request));
  const key = body === null ? null : asString(body.Key);
  const value = body === null ? null : asString(body.Value);
  if (key === null || value === null) {
    return jsonResponse(VALID_FAIL);
  }

  if (key === 'Nickname' || key === 'nickname') {
    await ctx.accountStore.setNickname(account, value);
  }

  return jsonResponse('{"Code":200,"Data":{},"Msg":"OK"}');
}
