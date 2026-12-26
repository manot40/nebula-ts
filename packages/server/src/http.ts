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
type RouteHandler = (request: Request, server: BunServer) => Response | Promise<Response>;

function notFoundResponse(): Response {
  return new Response('{}', {
    status: 404,
    headers: { 'Content-Type': 'application/json' },
  });
}

function timed(ctx: HttpContext, name: string, handler: RouteHandler): RouteHandler {
  if (!ctx.config.logOptions.httpDebug) {
    return handler;
  }
  const log = ctx.log.child('Server');
  return async (request, server) => {
    const start = performance.now();
    const response = await handler(request, server);
    const elapsed = (performance.now() - start).toFixed(2);
    log.info(`${request.method} ${name} -> ${response.status} (${elapsed}ms)`);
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
  const login = (request: Request) => handleUserLogin(request, ctx);
  const setData = (request: Request) => handleUserSetData(request, ctx);
  const runsLogin = serverTypeRunsLogin(ctx.serverType);
  const runsGame = serverTypeRunsGame(ctx.serverType);

  const route = (
    method: 'GET' | 'POST',
    path: string,
    enabled: boolean,
    handler: RouteHandler
  ): [string, Partial<Record<'GET' | 'POST', RouteHandler>>] => [
    path,
    { [method]: timed(ctx, path, enabled ? handler : notFoundResponse) },
  ];
  const routes = Object.fromEntries([
    route('POST', '/common/config', runsLogin, (request) => handleCommonConfig(request, ctx)),
    route('POST', '/common/client-code', runsLogin, handleCommonClientCode),
    route('POST', '/common/version', runsLogin, handleCommonVersion),
    route('POST', '/user/detail', runsLogin, login),
    route('POST', '/user/login', runsLogin, login),
    route('POST', '/user/quick-login', runsLogin, login),
    route('POST', '/user/set', runsLogin, setData),
    route('POST', '/user/set-info', runsLogin, setData),
    route('POST', '/user/send-sms', runsLogin, handleOkEmpty),
    route('POST', '/yostar/get-auth', runsLogin, (request) => handleGetAuth(request, ctx)),
    route('POST', '/yostar/send-code', runsLogin, handleOkEmpty),
    route('GET', '/meta/serverlist.html', runsLogin, () => handleMetaServerlist(ctx)),
    route('POST', '/agent-zone-1/', runsGame, agentZone.handle),
    route('POST', '/api/command', true, (request) => handleRemoteCommand(request, ctx)),
  ]);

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
