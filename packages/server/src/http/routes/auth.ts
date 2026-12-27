import { create, toBinary } from '@bufbuild/protobuf';
import { ServerAgentSchema, ServerListMetaSchema } from '@nebula/proto/gen/Pb_pb';
import { encryptCBC, getDisplayAddress } from '@nebula/shared';
import type { LoginContext } from '../../context';
import { asRecord, asString, jsonResponse, readJsonBody } from './util';

export async function handleGetAuth(request: Request, ctx: LoginContext): Promise<Response> {
  const body = asRecord(await readJsonBody(request));
  const accountEmail = body === null ? null : asString(body.Account);
  const code = body === null ? null : asString(body.Code);

  if (body === null || accountEmail === null || accountEmail.length === 0 || code === null) {
    return jsonResponse('{"Code":100600,"Data":{},"Msg":"Error"}');
  }

  let account = await ctx.accountStore.getByEmail(accountEmail);
  if (account === null) {
    if (ctx.config.serverOptions.autoCreateAccount) {
      account = await ctx.accountStore.create(accountEmail, 0);
    }
  }
  // Java Account.verifyCode() always returns true (TODO upstream).

  if (account === null) {
    return jsonResponse('{"Code":100403,"Data":{},"Msg":"Error"}');
  }

  const token = await ctx.accountStore.generateLoginToken(account);
  const response = {
    Code: 200,
    Data: {
      UID: account.email,
      Token: token,
      Account: account.email,
    },
    Msg: 'OK',
  };
  return jsonResponse(JSON.stringify(response));
}

export function handleMetaServerlist(ctx: LoginContext): Response {
  const displayAddress = getDisplayAddress(ctx.config.httpServer);
  const list = create(ServerListMetaSchema, {
    version: BigInt(ctx.patchList.dataVersion),
    reportEndpoint: `${displayAddress}/report`,
    agent: [
      create(ServerAgentSchema, {
        name: 'Nebula',
        addr: `${displayAddress}/agent-zone-1/`,
        status: 1,
        zone: 1n,
      }),
    ],
  });
  const proto = toBinary(ServerListMetaSchema, list);
  const encrypted = encryptCBC(proto, ctx.crypto.metaKey);
  return new Response(encrypted, {
    status: 200,
    headers: { 'Content-Type': 'application/octet-stream' },
  });
}
