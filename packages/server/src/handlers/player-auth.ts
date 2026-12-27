import { create } from '@bufbuild/protobuf';
import type { Player } from '@nebula/game';
import type { AccountRecord } from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import { PlayerInfoSchema } from '@nebula/proto/gen/PlayerData_pb';
import { LoginReqSchema, LoginRespSchema } from '@nebula/proto/gen/PlayerLogin_pb';
import { PongSchema } from '@nebula/proto/gen/PlayerPing_pb';
import { PlayerRegSchema } from '@nebula/proto/gen/PlayerRegOuterClass_pb';
import { ErrorSchema, NewbieInfoSchema } from '@nebula/proto/gen/Public_pb';
import { PlayerErrorCode, getCurrentServerTime } from '@nebula/shared';
import type { SessionPlayer } from '../session';
import type { AppServices } from '../context';
import { onPlayer, onSession, type PacketRoute } from '../packet/route';

export function playerAuthRoutes(deps: AppServices): PacketRoute[] {
  return [
    onSession(NetMsgId.player_login_req, LoginReqSchema, async ({ session, req }) => {
      let loginToken = req.OfficialOverseas?.Token ?? '';
      if (!loginToken) {
        loginToken = req.Official?.Token ?? '';
      }

      if (await deps.banModule.isIpBanned(session.ipAddress)) {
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
      if (player !== null && (await deps.banModule.isPlayerBanned(player.uid))) {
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
    }),

    onSession(NetMsgId.player_reg_req, PlayerRegSchema, async ({ session, req }) => {
      if (session.account === null) {
        return session.encodeMsg(NetMsgId.player_reg_failed_ack);
      }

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
    }),

    onSession(NetMsgId.player_data_req, ({ session }) => {
      if (session.player === null) {
        return session.encodeMsg(NetMsgId.player_new_notify);
      }
      const player = session.player as Player;
      player.queueMallPackageStateNotify();
      return session.encodeMessage(NetMsgId.player_data_succeed_ack, PlayerInfoSchema, player.toProto());
    }),

    onPlayer(NetMsgId.player_ping_req, ({ session }) =>
      session.encodeMessage(
        NetMsgId.player_ping_succeed_ack,
        PongSchema,
        create(PongSchema, { ServerTs: BigInt(getCurrentServerTime()) })
      )
    ),

    onPlayer(NetMsgId.player_learn_req, NewbieInfoSchema, ({ session, player, req }) => {
      player.setNewbieInfo(req.GroupId, req.StepId);
      return session.encodeMsg(NetMsgId.player_learn_succeed_ack);
    }),
  ];
}
