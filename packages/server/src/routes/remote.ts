import { timingSafeEqual } from 'node:crypto';
import { decodeInt32 } from '@nebula/model';
import type { HttpContext } from '../context';
import { asRecord, asString, readJsonBody } from './util';

function tokensEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

export async function handleRemoteCommand(request: Request, ctx: HttpContext): Promise<Response> {
  if (!ctx.config.remoteCommand.useRemoteServices) {
    return new Response('{"Code":403,"Msg":"RemoteServer not enable"}', { status: 403 });
  }

  const body = asRecord(await readJsonBody(request));
  const token = body === null ? null : asString(body.token);
  const command = body === null ? null : asString(body.command);
  if (body === null || token === null || command === null) {
    return new Response('{"Code":400,"Msg":"Invalid request"}', { status: 400 });
  }

  if (token.length === 0) {
    return new Response('{"Code":403,"Msg":"Invalid token"}', { status: 403 });
  }

  const log = ctx.log.child('Remote');
  const adminKey = ctx.config.remoteCommand.serverAdminKey;
  if (adminKey.length > 0 && tokensEqual(token, adminKey)) {
    const commandResult = await ctx.commandManager.invoke(null, command);
    log.warn(`\u001b[38;2;252;186;3mRemote Server (Using Admin Key) sent command: /${command}\u001b[0m`);
    return new Response(JSON.stringify({ Code: 200, Data: {}, Msg: commandResult.message }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const player = await ctx.db.gameDb
    .collection('players')
    .findOne({ remoteToken: token }, { projection: { _id: 1, remoteToken: 1 } });

  if (player !== null) {
    if (command.includes('@')) {
      return new Response('{"Code":403,"Msg":"Cross-player targeting is not allowed"}', { status: 403 });
    }
    const uid = decodeInt32(player._id);
    const sender = ctx.playerModule ? await ctx.playerModule.getPlayer(uid) : null;
    if (ctx.playerModule && sender === null) {
      return new Response('{"Code":403,"Msg":"Invalid token"}', { status: 403 });
    }
    const finalCommand = `${command} @${uid}`;
    log.info(`Remote Player Request [${uid}]: ${finalCommand}`);
    const commandResult = await ctx.commandManager.invoke(sender, finalCommand);
    return new Response(JSON.stringify({ Code: 200, Data: {}, Msg: commandResult.message }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  return new Response('{"Code":403,"Msg":"Invalid token"}', { status: 403 });
}
