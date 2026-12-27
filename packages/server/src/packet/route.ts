import type { DescMessage, MessageShape } from '@bufbuild/protobuf';
import type { Player } from '@nebula/game';
import { decodeMessage } from '@nebula/proto';
import type { GameSession } from '../session';

export type PacketReply = Uint8Array | null | Promise<Uint8Array | null>;

/** Who may send a packet: anyone, a client with a session, or one with a loaded player. */
export type PacketAccess = 'public' | 'session' | 'player';

export interface PacketRoute {
  readonly id: number;
  readonly access: PacketAccess;
  /** True for the generated `*_failed_ack` reply of an unimplemented packet. */
  readonly isDummy?: boolean;
  /** Resolves to null when the sender does not meet `access`. */
  handle(session: GameSession | null, body: Uint8Array): PacketReply;
}

export interface SessionContext {
  readonly session: GameSession;
  /** Undecoded payload, for packets whose empty or malformed body needs special treatment. */
  readonly body: Uint8Array;
}

export interface PlayerContext extends SessionContext {
  readonly player: Player;
}

type WithRequest<Context, Desc extends DescMessage> = Context & { readonly req: MessageShape<Desc> };

type RouteArgs<Context, Desc extends DescMessage> =
  | [handle: (ctx: Context) => PacketReply]
  | [schema: Desc, handle: (ctx: WithRequest<Context, Desc>) => PacketReply];

/** Decodes the body first when the route declares a request schema. */
function invoke<Context extends SessionContext, Desc extends DescMessage>(
  args: RouteArgs<Context, Desc>,
  ctx: Context
): PacketReply {
  if (args.length === 1) {
    return args[0](ctx);
  }
  const [schema, handle] = args;
  return handle({ ...ctx, req: decodeMessage(schema, ctx.body) });
}

/** Handles a packet that needs a logged-in player. */
export function onPlayer(id: number, handle: (ctx: PlayerContext) => PacketReply): PacketRoute;
export function onPlayer<Desc extends DescMessage>(
  id: number,
  schema: Desc,
  handle: (ctx: WithRequest<PlayerContext, Desc>) => PacketReply
): PacketRoute;
export function onPlayer<Desc extends DescMessage>(
  id: number,
  ...args: RouteArgs<PlayerContext, Desc>
): PacketRoute {
  return {
    id,
    access: 'player',
    handle(session, body) {
      if (session === null || session.player === null) {
        return null;
      }
      return invoke(args, { session, body, player: session.player as Player });
    },
  };
}

/** Handles a packet that needs a session, but not yet a player (login and registration). */
export function onSession(id: number, handle: (ctx: SessionContext) => PacketReply): PacketRoute;
export function onSession<Desc extends DescMessage>(
  id: number,
  schema: Desc,
  handle: (ctx: WithRequest<SessionContext, Desc>) => PacketReply
): PacketRoute;
export function onSession<Desc extends DescMessage>(
  id: number,
  ...args: RouteArgs<SessionContext, Desc>
): PacketRoute {
  return {
    id,
    access: 'session',
    handle: (session, body) => (session === null ? null : invoke(args, { session, body })),
  };
}

/** Handles a packet that may arrive before a session exists (key exchange). */
export function onPublic(
  id: number,
  handle: (session: GameSession | null, body: Uint8Array) => PacketReply
): PacketRoute {
  return { id, access: 'public', handle };
}
