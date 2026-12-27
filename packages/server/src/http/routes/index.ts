import type { Server } from 'bun';
import type { GameHttpContext, LoginContext } from '../../context';
import { createAgentZoneHandler } from './agent-zone';
import { handleGetAuth, handleMetaServerlist } from './auth';
import { handleCommonClientCode, handleCommonConfig, handleCommonVersion, handleOkEmpty } from './common';
import { handleRemoteCommand } from './remote';
import { handleUserLogin, handleUserSetData } from './user';

export type RouteHandler = (request: Request, server: Server<undefined>) => Response | Promise<Response>;

export interface HttpRoute {
  readonly method: 'GET' | 'POST';
  readonly path: string;
  readonly handle: RouteHandler;
}

const get = (path: string, handle: RouteHandler): HttpRoute => ({ method: 'GET', path, handle });
const post = (path: string, handle: RouteHandler): HttpRoute => ({ method: 'POST', path, handle });

export const HEALTHZ = get('/healthz', () => new Response('OK'));

/** Account, SDK and server-list endpoints. */
export function loginRoutes(ctx: LoginContext): HttpRoute[] {
  const login: RouteHandler = (request) => handleUserLogin(request, ctx);
  const setData: RouteHandler = (request) => handleUserSetData(request, ctx);
  return [
    post('/common/config', (request) => handleCommonConfig(request, ctx)),
    post('/common/client-code', handleCommonClientCode),
    post('/common/version', handleCommonVersion),
    post('/user/detail', login),
    post('/user/login', login),
    post('/user/quick-login', login),
    post('/user/set', setData),
    post('/user/set-info', setData),
    post('/user/send-sms', handleOkEmpty),
    post('/yostar/get-auth', (request) => handleGetAuth(request, ctx)),
    post('/yostar/send-code', handleOkEmpty),
    get('/meta/serverlist.html', () => handleMetaServerlist(ctx)),
  ];
}

/** Game packets, plus remote commands since those act on loaded players. */
export function gameRoutes(ctx: GameHttpContext): HttpRoute[] {
  return [
    post('/agent-zone-1/', createAgentZoneHandler(ctx).handle),
    post('/api/command', (request) => handleRemoteCommand(request, ctx)),
  ];
}
