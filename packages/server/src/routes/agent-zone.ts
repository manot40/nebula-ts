import type { Server } from 'bun';
import { decodeMsgId, getMsgIdName } from '@nebula/proto';
import {
  KeyedLock,
  decrypt,
  decryptBasic,
  decryptGCM,
  encrypt,
  encryptBasic,
  encryptGCM,
} from '@nebula/shared';
import type { HttpContext } from '../context';
import { createHandlerRegistry } from '../handlers/registry';
import { requiresPlayer, requiresSession } from '../handlers/types';
import type { GameSession } from '../session';

type BunServer = Server<undefined>;

function agentResponse(body: Uint8Array, status: number): Response {
  // Bun.serve adds `Content-Type: application/octet-stream` to binary bodies;
  // a stream body preserves Java's omitted Content-Type header.
  const stream =
    body.length === 0
      ? null
      : new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(body);
            controller.close();
          },
        });
  return new Response(stream, {
    status,
    headers: { Server: 'agent' },
  });
}

function agentEmpty(status: number): Response {
  return agentResponse(new Uint8Array(0), status);
}

function getClientIp(request: Request, server: BunServer): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) {
      return first;
    }
  }
  return server.requestIP(request)?.address ?? '';
}

export function createAgentZoneHandler(ctx: HttpContext): {
  handle(request: Request, server: BunServer): Promise<Response>;
} {
  const handlers = createHandlerRegistry({
    gameContext: ctx.gameContext,
    log: ctx.log,
    gameData: ctx.gameData,
    config: ctx.config,
    accountStore: ctx.accountStore,
    playerModule: ctx.playerModule,
    banModule: ctx.banModule,
    tutorialModule: ctx.tutorialModule,
    gachaModule: ctx.gachaModule,
    jointDrillModule: ctx.jointDrillModule,
    activityModule: ctx.activityModule,
    scoreBossModule: ctx.scoreBossModule,
    traceHuntModule: ctx.traceHuntModule,
    payModule: ctx.payModule,
    commandManager: ctx.commandManager,
  });
  const log = ctx.log.child('AgentZone');
  const sessionLock = new KeyedLock<string>();

  return {
    async handle(request, server) {
      let session: GameSession | null = null;
      let sessionKey = ctx.crypto.garbleKey;
      let hasKey3 = false;
      let encryptMethod = 0;

      const token = request.headers.get('x-token');
      if (token !== null) {
        session = ctx.gameContext.getSessionByToken(token) ?? null;
        if (session === null || session.key === null) {
          return agentEmpty(500);
        }
        sessionKey = session.key;
        encryptMethod = session.encryptMethod;
        hasKey3 = true;
      }

      let data: Uint8Array;
      let msgId: number;
      try {
        const raw = new Uint8Array(await request.arrayBuffer());
        if (raw.length <= 12) {
          return agentEmpty(500);
        }

        let message: Uint8Array = raw;
        let offset = 0;

        if (hasKey3) {
          message = decrypt(message, sessionKey, encryptMethod);
          offset = 10;
        } else {
          message = decryptBasic(message, sessionKey);
          message = decryptGCM(message, sessionKey);
        }

        msgId = decodeMsgId(message.subarray(offset, offset + 2));
        offset += 2;
        data = message.subarray(offset);

        log.packet('RECV', msgId, data);
      } catch (error) {
        log.error('Failed to decrypt request', error);
        return agentEmpty(500);
      }

      if (session !== null) {
        session.updateLastActiveTime();
        session.updateIpAddress(getClientIp(request, server));
      }

      const runDispatch = async (): Promise<Response> => {
        const handler = handlers.get(msgId);
        let result: Uint8Array | null = null;

        try {
          if (handler === undefined) {
            log.warn(`Unhandled request: ${msgId}`);
          } else {
            let allowed = true;
            if (session === null) {
              if (requiresSession(handler)) {
                allowed = false;
              }
            } else if (session.player === null && requiresPlayer(handler)) {
              allowed = false;
            }

            if (allowed) {
              result = await handler.handle(session, data);
            }
          }
        } catch (error) {
          log.error(`Handler error for ${getMsgIdName(msgId)} (${msgId})`, error);
        }

        if (result === null) {
          return agentEmpty(500);
        }

        log.packet('SEND', decodeMsgId(result), result.subarray(2));

        let encrypted: Uint8Array;
        if (hasKey3) {
          encrypted = encrypt(result, sessionKey, encryptMethod);
        } else {
          encrypted = encryptGCM(result, sessionKey);
          encrypted = encryptBasic(encrypted, sessionKey);
        }

        if (session !== null) {
          try {
            await session.afterResponse();
          } catch (error) {
            log.error('Session afterResponse failed', error);
          }
        }

        return agentResponse(encrypted, 200);
      };

      if (session !== null && session.token !== null) {
        return sessionLock.withLock(session.token, runDispatch);
      }
      return runDispatch();
    },
  };
}
