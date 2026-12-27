import { NetMsgId } from '@nebula/proto';
import { AchievementRewardReqSchema } from '@nebula/proto/gen/AchievementRewardReceive_pb';
import { AchievementsSchema, ChangeInfoSchema } from '@nebula/proto/gen/Public_pb';
import { onPlayer, type PacketRoute } from '../packet/route';

export const achievementRoutes: readonly PacketRoute[] = [
  onPlayer(NetMsgId.achievement_info_req, ({ session, player }) => {
    const rsp = player.achievementManager.toProto();
    return session.encodeMessage(NetMsgId.achievement_info_succeed_ack, AchievementsSchema, rsp);
  }),

  onPlayer(
    NetMsgId.achievement_reward_receive_req,
    AchievementRewardReqSchema,
    ({ session, player, req }) => {
      const change = player.achievementManager.recvRewards(req.Ids);
      if (!change) {
        return session.encodeMsg(NetMsgId.achievement_reward_receive_failed_ack);
      }
      return session.encodeMessage(
        NetMsgId.achievement_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    }
  ),
];
