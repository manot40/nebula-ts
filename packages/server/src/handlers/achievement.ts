import { NetMsgId, decodeMessage } from '@nebula/proto';
import { AchievementRewardReqSchema } from '@nebula/proto/gen/AchievementRewardReceive_pb';
import { AchievementsSchema, ChangeInfoSchema } from '@nebula/proto/gen/Public_pb';
import type { PlayerChangeInfo } from '@nebula/game';
import { getPlayer } from './helpers';
import type { NetHandler } from './types';

export function registerAchievementHandlers(handlers: Map<number, NetHandler>): void {
  handlers.set(NetMsgId.achievement_info_req, {
    handle(session) {
      const rsp = getPlayer(session).achievementManager.toProto();
      return session!.encodeMessage(NetMsgId.achievement_info_succeed_ack, AchievementsSchema, rsp);
    },
  });

  handlers.set(NetMsgId.achievement_reward_receive_req, {
    handle(session, message) {
      const req = decodeMessage(AchievementRewardReqSchema, message);
      const change = getPlayer(session).achievementManager.recvRewards<PlayerChangeInfo>(req.Ids);
      if (!change) {
        return session!.encodeMsg(NetMsgId.achievement_reward_receive_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.achievement_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });
}
