import { encodeMsg, getMsgIdName, NetMsgId } from '@nebula/proto';
import type { AppServices } from '../context';
import { onPlayer, type PacketRoute } from '../packet/route';
import { achievementRoutes } from './achievement';
import { activityRoutes } from './activity';
import { agentRoutes } from './agent';
import { battlePassRoutes } from './battlepass';
import { characterRoutes } from './character';
import { datingPhoneRoutes } from './dating-phone';
import { discRoutes } from './disc';
import { dormRoutes } from './dorm';
import { friendRoutes } from './friends';
import { gachaRoutes } from './gacha';
import { ikeRoutes } from './ike';
import { infinityTowerRoutes } from './infinity-tower';
import { instanceRoutes } from './instance';
import { inventoryRoutes } from './inventory';
import { jointDrillRoutes } from './joint-drill';
import { mailRoutes } from './mail';
import { mallRoutes } from './mall';
import { playerAuthRoutes } from './player-auth';
import { playerProfileRoutes } from './player-profile';
import { questRoutes } from './quest';
import { scoreBossRoutes } from './score-boss';
import { soldierRoutes } from './soldier';
import { starTowerRoutes } from './star-tower';
import { storyRoutes } from './story';
import { traceHuntRoutes } from './trace-hunt';
import { tutorialRoutes } from './tutorial';
import { vampireRoutes } from './vampire';

export type HandlerRegistry = ReadonlyMap<number, PacketRoute>;

function allRoutes(deps: AppServices): PacketRoute[] {
  return [
    ...ikeRoutes(deps),
    ...playerAuthRoutes(deps),
    ...playerProfileRoutes(deps),
    ...inventoryRoutes,
    ...mailRoutes,
    ...achievementRoutes,
    ...questRoutes,
    ...storyRoutes(deps),
    ...instanceRoutes(deps),
    ...gachaRoutes(deps),
    ...mallRoutes(deps),
    ...battlePassRoutes(deps),
    ...friendRoutes(deps),
    ...agentRoutes(deps),
    ...characterRoutes(deps),
    ...discRoutes,
    ...dormRoutes,
    ...infinityTowerRoutes,
    ...vampireRoutes,
    ...scoreBossRoutes(deps),
    ...soldierRoutes,
    ...starTowerRoutes(deps),
    ...traceHuntRoutes,
    ...activityRoutes(deps),
    ...jointDrillRoutes(deps),
    ...datingPhoneRoutes(deps),
    ...tutorialRoutes(deps),
  ];
}

/** Indexes routes by opcode. Throws when two handlers claim the same one. */
export function indexRoutes(routes: readonly PacketRoute[]): Map<number, PacketRoute> {
  const byId = new Map<number, PacketRoute>();
  for (const route of routes) {
    if (byId.has(route.id)) {
      throw new Error(`Duplicate packet handler for ${getMsgIdName(route.id)} (${route.id})`);
    }
    byId.set(route.id, route);
  }
  return byId;
}

export function createHandlerRegistry(deps: AppServices): HandlerRegistry {
  const routes = indexRoutes(allRoutes(deps));

  const log = deps.log.child('Handlers');
  log.info(`Registered ${routes.size} handlers`);

  let dummyCount = 0;
  const enumRecord = NetMsgId as unknown as Record<string, unknown>;
  for (const [name, value] of Object.entries(enumRecord)) {
    if (typeof value !== 'number') {
      continue;
    }
    if (!name.endsWith('_req')) {
      continue;
    }
    if (routes.has(value)) {
      continue;
    }

    const failedAckName = `${name.slice(0, name.length - 3)}failed_ack`;
    const failedAckId = enumRecord[failedAckName];
    if (typeof failedAckId !== 'number') {
      continue;
    }

    routes.set(value, {
      ...onPlayer(value, () => encodeMsg(failedAckId)),
      isDummy: true,
    });
    dummyCount++;
  }

  log.info(`Registered ${dummyCount} dummy handlers`);
  return routes;
}
