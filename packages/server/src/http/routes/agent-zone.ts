import type { Server } from 'bun';
import { decodeMsgId } from '@nebula/proto';
import { decryptBasic, decryptGCM, encryptBasic, encryptGCM } from '@nebula/shared';
import type { GameHttpContext } from '../../context';
import { createHandlerRegistry } from '../../handlers/registry';
import { createPacketDispatcher } from '../../packet/dispatcher';
import type { GameSession } from '../../session';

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

export function createAgentZoneHandler(ctx: GameHttpContext): {
  handle(request: Request, server: BunServer): Promise<Response>;
} {
  const log = ctx.log.child('AgentZone');
  const dispatcher = createPacketDispatcher(createHandlerRegistry(ctx), log);

  return {
    async handle(request, server) {
      let session: GameSession | null = null;
      let sessionKey = ctx.crypto.garbleKey;
      let hasKey3 = false;

      const token = request.headers.get('x-token');
      if (token !== null) {
        session = ctx.gameContext.getSessionByToken(token) ?? null;
        if (session === null || session.key === null) {
          return agentEmpty(500);
        }
        sessionKey = session.key;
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
          offset = 10;
        } else {
          message = decryptBasic(message, sessionKey);
        }
        message = decryptGCM(message, sessionKey);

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

      const result = await dispatcher.dispatch(session, msgId, data);
      if (result === null) {
        return agentEmpty(500);
      }

      log.packet('SEND', decodeMsgId(result), result.subarray(2));

      let encrypted = encryptGCM(result, sessionKey);
      if (!hasKey3) {
        encrypted = encryptBasic(encrypted, sessionKey);
      }
      return agentResponse(encrypted, 200);
    },
  };
}
