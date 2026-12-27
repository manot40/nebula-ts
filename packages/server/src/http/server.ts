import type { AppConfig, Logger } from '@nebula/shared';
import type { HttpRoute, RouteHandler } from './routes';
import { serveStatic } from './static';

export interface HttpServerOptions {
  readonly config: AppConfig;
  readonly log: Logger;
  readonly routes: readonly HttpRoute[];
}

function timed(log: Logger, { path, handle }: HttpRoute): RouteHandler {
  return async (request, server) => {
    const start = performance.now();
    const response = await handle(request, server);
    const elapsed = (performance.now() - start).toFixed(2);
    log.info(`${request.method} ${path} -> ${response.status} (${elapsed}ms)`);
    return response;
  };
}

/** Serves the given routes; any other request falls through to the static web files. */
export function createHttpServer({ config, log: rootLog, routes }: HttpServerOptions) {
  const log = rootLog.child('Server');

  return Bun.serve({
    hostname: config.httpServer.bindAddress,
    port: config.httpServer.bindPort,
    ...(config.httpServer.useSSL
      ? {
          tls: {
            cert: Bun.file(config.keystore.certPath),
            key: Bun.file(config.keystore.keyPath),
          },
        }
      : {}),
    routes: Object.fromEntries(
      routes.map((route) => [
        route.path,
        { [route.method]: config.logOptions.httpDebug ? timed(log, route) : route.handle },
      ])
    ),
    fetch(request) {
      return serveStatic(request, config.webFilesDir);
    },
    error(error) {
      log.error('Unhandled HTTP error', error);
      return new Response('{}', { status: 500 });
    },
  });
}
