import { encodeMsg, NetMsgId } from '@nebula/proto';
import type { Logger } from '@nebula/shared';
import { createIkeHandler } from './ike';
import type { NetHandler } from './types';
import type { GameSession } from '../session';
import type { GameContext } from '@nebula/game';

export type HandlerRegistry = Map<number, NetHandler>;

export interface HandlerRegistryDependencies {
  readonly gameContext: GameContext<GameSession>;
  readonly log: Logger;
}

function createDummyHandler(failedAckId: number): NetHandler {
  return {
    handle(): Uint8Array {
      return encodeMsg(failedAckId);
    },
  };
}

export function createHandlerRegistry(deps: HandlerRegistryDependencies): HandlerRegistry {
  const handlers: HandlerRegistry = new Map();

  handlers.set(NetMsgId.ike_req, createIkeHandler({ gameContext: deps.gameContext }));
  deps.log.info(`Registered ${handlers.size} handlers`);

  let dummyCount = 0;
  const enumRecord = NetMsgId as unknown as Record<string, unknown>;
  for (const [name, value] of Object.entries(enumRecord)) {
    if (typeof value !== 'number') {
      continue;
    }
    if (!name.endsWith('_req')) {
      continue;
    }
    if (handlers.has(value)) {
      continue;
    }

    const failedAckName = `${name.slice(0, name.length - 3)}failed_ack`;
    const failedAckId = enumRecord[failedAckName];
    if (typeof failedAckId !== 'number') {
      continue;
    }

    handlers.set(value, createDummyHandler(failedAckId));
    dummyCount++;
  }

  deps.log.info(`Registered ${dummyCount} dummy handlers`);
  return handlers;
}
