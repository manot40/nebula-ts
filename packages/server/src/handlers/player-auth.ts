import { create } from '@bufbuild/protobuf';
import type { AccountRecord, AccountStore } from '@nebula/model';
import type { BanModule, GameContext, PlayerModule } from '@nebula/game';
import { NetMsgId, decodeMessage } from '@nebula/proto';
import { PlayerInfoSchema } from '@nebula/proto/gen/PlayerData_pb';
import { LoginReqSchema, LoginRespSchema } from '@nebula/proto/gen/PlayerLogin_pb';
import { PongSchema } from '@nebula/proto/gen/PlayerPing_pb';
import { PlayerRegSchema } from '@nebula/proto/gen/PlayerRegOuterClass_pb';
import { ErrorSchema, NewbieInfoSchema } from '@nebula/proto/gen/Public_pb';
import { PlayerErrorCode, getCurrentServerTime, type AppConfig } from '@nebula/shared';
import type { GameSession, SessionPlayer } from '../session';
import { getPlayer } from './helpers';
import type { NetHandler } from './types';

export interface PlayerAuthHandlerDeps {
  readonly gameContext: GameContext<GameSession>;
  readonly accountStore?: AccountStore;
  readonly playerModule?: PlayerModule;
  readonly banModule?: BanModule;
  readonly config?: AppConfig;
}

export function registerPlayerAuthHandlers(
  handlers: Map<number, NetHandler>,
  deps: PlayerAuthHandlerDeps
): void {
  handlers.set(NetMsgId.player_login_req, {
    requirePlayer: false,
    async handle(session, message) {
      if (session === null || !deps.accountStore || !deps.playerModule || !deps.config) {
        return session ? session.encodeMsg(NetMsgId.player_login_failed_ack) : null;
      }

      const req = decodeMessage(LoginReqSchema, message);
      let loginToken = req.OfficialOverseas?.Token ?? '';
      if (!loginToken) {
        loginToken = req.Official?.Token ?? '';
      }

      if (deps.banModule && (await deps.banModule.isIpBanned(session.ipAddress))) {
        const banInfo = await deps.banModule.getIpBanInfo(session.ipAddress);
        if (banInfo) {
          return session.encodeMessage(NetMsgId.player_login_failed_ack, ErrorSchema, banInfo.toProto());
        }
      }

      const ok = await session.login(loginToken, {
        accountStore: deps.accountStore,
        playerModule: deps.playerModule,
        config: deps.config,
      });
      if (!ok) {
        return session.encodeMessage(
          NetMsgId.player_login_failed_ack,
          ErrorSchema,
          create(ErrorSchema, { Code: PlayerErrorCode.ErrLogin })
        );
      }

      const player = session.player as unknown as { uid: number } | null;
      if (player !== null && deps.banModule && (await deps.banModule.isPlayerBanned(player.uid))) {
        const banInfo = await deps.banModule.getPlayerBanInfo(player.uid);
        if (banInfo) {
          session.clearPlayer();
          session.account = null;
          return session.encodeMessage(NetMsgId.player_login_failed_ack, ErrorSchema, banInfo.toProto());
        }
      }

      session.setPlatform(req.Platform);
      deps.gameContext.generateSessionToken(session);

      return session.encodeMessage(
        NetMsgId.player_login_succeed_ack,
        LoginRespSchema,
        create(LoginRespSchema, { Token: session.token ?? '' })
      );
    },
  });

  handlers.set(NetMsgId.player_reg_req, {
    requirePlayer: false,
    async handle(session, message) {
      if (session === null || session.account === null || !deps.playerModule) {
        return session ? session.encodeMsg(NetMsgId.player_reg_failed_ack) : null;
      }

      const req = decodeMessage(PlayerRegSchema, message);
      if (!req.Nickname) {
        return session.encodeMsg(NetMsgId.player_reg_failed_ack);
      }

      const account = session.account as AccountRecord;
      const player = await deps.playerModule.createPlayer(account, req.Nickname, req.Gender);
      if (player === null) {
        return session.encodeMsg(NetMsgId.player_reg_failed_ack);
      }

      await session.setPlayer(player as unknown as SessionPlayer);
      return session.encodeMessage(NetMsgId.player_data_succeed_ack, PlayerInfoSchema, player.toProto());
    },
  });

  handlers.set(NetMsgId.player_data_req, {
    requirePlayer: false,
    handle(session) {
      if (session === null) {
        return null;
      }
      if (session.player === null) {
        return session.encodeMsg(NetMsgId.player_new_notify);
      }
      const player = getPlayer(session);
      player.queueMallPackageStateNotify();
      return session.encodeMessage(NetMsgId.player_data_succeed_ack, PlayerInfoSchema, player.toProto());
    },
  });

  handlers.set(NetMsgId.player_ping_req, {
    handle(session) {
      if (session === null) return null;
      return session.encodeMessage(
        NetMsgId.player_ping_succeed_ack,
        PongSchema,
        create(PongSchema, { ServerTs: BigInt(getCurrentServerTime()) })
      );
    },
  });

  handlers.set(NetMsgId.player_learn_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(NewbieInfoSchema, message);
      player.setNewbieInfo(req.GroupId, req.StepId);
      return session!.encodeMsg(NetMsgId.player_learn_succeed_ack);
    },
  });
}
