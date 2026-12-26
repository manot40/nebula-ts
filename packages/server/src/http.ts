import { stat } from 'node:fs/promises';
import path from 'node:path';
import type { Server } from 'bun';
import { handleMetaServerlist, handleGetAuth } from './routes/auth';
import { createAgentZoneHandler } from './routes/agent-zone';
import {
  handleCommonClientCode,
  handleCommonConfig,
  handleCommonVersion,
  handleOkEmpty,
} from './routes/common';
import { handleRemoteCommand } from './routes/remote';
import { handleUserLogin, handleUserSetData } from './routes/user';
import type { HttpContext } from './context';
import { serverTypeRunsGame, serverTypeRunsLogin } from './context';

type BunServer = Server<undefined>;
type RouteResponse = Response | Promise<Response>;

function notFoundResponse(): Response {
  return new Response('{}', {
    status: 404,
    headers: { 'Content-Type': 'application/json' },
  });
}

function timed<Args extends unknown[]>(
  ctx: HttpContext,
  name: string,
  handler: (...args: Args) => RouteResponse
): (...args: Args) => RouteResponse {
  if (!ctx.config.logOptions.httpDebug) {
    return handler;
  }
  const log = ctx.log.child('Server');
  return async (...args) => {
    const start = performance.now();
    const response = await handler(...args);
    const request = args[0] instanceof Request ? args[0] : undefined;
    const elapsed = (performance.now() - start).toFixed(2);
    log.info(`${request?.method ?? '?'} ${name} -> ${response.status} (${elapsed}ms)`);
    return response;
  };
}

async function serveStatic(request: Request, ctx: HttpContext): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return notFoundResponse();
  }

  const url = new URL(request.url);
  let decoded: string;
  try {
    decoded = decodeURIComponent(url.pathname);
  } catch {
    return notFoundResponse();
  }
  if (decoded.includes('\0')) {
    return notFoundResponse();
  }

  const root = path.resolve(ctx.config.webFilesDir);
  const relative = decoded.replace(/^\/+/, '');
  const candidate = path.resolve(root, relative);
  if (candidate !== root && !candidate.startsWith(root + path.sep)) {
    return notFoundResponse();
  }

  try {
    const info = await stat(candidate);
    if (!info.isFile()) {
      return notFoundResponse();
    }
    return new Response(Bun.file(candidate));
  } catch {
    return notFoundResponse();
  }
}

export function createHttpServer(ctx: HttpContext) {
  const agentZone = createAgentZoneHandler(ctx);
  const loginOnly =
    <Args extends unknown[]>(handler: (...args: Args) => RouteResponse) =>
    (...args: Args): RouteResponse =>
      serverTypeRunsLogin(ctx.serverType) ? handler(...args) : notFoundResponse();
  const gameOnly =
    <Args extends unknown[]>(handler: (...args: Args) => RouteResponse) =>
    (...args: Args): RouteResponse =>
      serverTypeRunsGame(ctx.serverType) ? handler(...args) : notFoundResponse();

  const routes = {
    '/common/config': {
      POST: timed(
        ctx,
        '/common/config',
        loginOnly((request: Request) => handleCommonConfig(request, ctx))
      ),
    },
    '/common/client-code': {
      POST: timed(
        ctx,
        '/common/client-code',
        loginOnly(() => handleCommonClientCode())
      ),
    },
    '/common/version': {
      POST: timed(
        ctx,
        '/common/version',
        loginOnly(() => handleCommonVersion())
      ),
    },
    '/user/detail': {
      POST: timed(
        ctx,
        '/user/detail',
        loginOnly((request: Request) => handleUserLogin(request, ctx))
      ),
    },
    '/user/login': {
      POST: timed(
        ctx,
        '/user/login',
        loginOnly((request: Request) => handleUserLogin(request, ctx))
      ),
    },
    '/user/quick-login': {
      POST: timed(
        ctx,
        '/user/quick-login',
        loginOnly((request: Request) => handleUserLogin(request, ctx))
      ),
    },
    '/user/set': {
      POST: timed(
        ctx,
        '/user/set',
        loginOnly((request: Request) => handleUserSetData(request, ctx))
      ),
    },
    '/user/set-info': {
      POST: timed(
        ctx,
        '/user/set-info',
        loginOnly((request: Request) => handleUserSetData(request, ctx))
      ),
    },
    '/user/send-sms': {
      POST: timed(
        ctx,
        '/user/send-sms',
        loginOnly(() => handleOkEmpty())
      ),
    },
    '/yostar/get-auth': {
      POST: timed(
        ctx,
        '/yostar/get-auth',
        loginOnly((request: Request) => handleGetAuth(request, ctx))
      ),
    },
    '/yostar/send-code': {
      POST: timed(
        ctx,
        '/yostar/send-code',
        loginOnly(() => handleOkEmpty())
      ),
    },
    '/meta/serverlist.html': {
      GET: timed(
        ctx,
        '/meta/serverlist.html',
        loginOnly(() => handleMetaServerlist(ctx))
      ),
    },
    '/agent-zone-1/': {
      POST: timed(
        ctx,
        '/agent-zone-1/',
        gameOnly((request: Request, server: BunServer) => agentZone.handle(request, server))
      ),
    },
    '/api/command': {
      POST: timed(ctx, '/api/command', (request: Request) => handleRemoteCommand(request, ctx)),
    },
  };

  return Bun.serve({
    hostname: ctx.config.httpServer.bindAddress,
    port: ctx.config.httpServer.bindPort,
    ...(ctx.config.httpServer.useSSL
      ? {
          tls: {
            cert: Bun.file(ctx.config.keystore.certPath),
            key: Bun.file(ctx.config.keystore.keyPath),
          },
        }
      : {}),
    routes,
    fetch(request) {
      return serveStatic(request, ctx);
    },
    error(error) {
      ctx.log.child('Server').error('Unhandled HTTP error', error);
      return new Response('{}', { status: 500 });
    },
  });
}
