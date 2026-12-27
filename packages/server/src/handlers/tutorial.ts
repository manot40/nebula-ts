import { NetMsgId } from '@nebula/proto';
import { ChangeInfoSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import type { AppServices } from '../context';
import { onPlayer, type PacketRoute } from '../packet/route';

export function tutorialRoutes(deps: AppServices): PacketRoute[] {
  return [
    onPlayer(NetMsgId.tutorial_level_settle_req, UI32Schema, ({ session, player, req }) => {
      const ok = deps.tutorialModule.settle(
        {
          uid: player.uid,
          progress: player.progress,
          saveTutorialLog: (log) => player.progress.saveTutorialLog(log),
          addItem: (id, qty) => player.inventory.addItem(id, qty),
        },
        req.Value
      );
      return session.encodeMsg(
        ok ? NetMsgId.tutorial_level_settle_succeed_ack : NetMsgId.tutorial_level_settle_failed_ack
      );
    }),

    onPlayer(NetMsgId.tutorial_level_reward_receive_req, UI32Schema, ({ session, player, req }) => {
      const change = deps.tutorialModule.recvReward(
        {
          uid: player.uid,
          progress: player.progress,
          saveTutorialLog: (log) => player.progress.saveTutorialLog(log),
          addItem: (id, qty) => player.inventory.addItem(id, qty),
        },
        req.Value
      );
      if (!change) {
        return session.encodeMsg(NetMsgId.tutorial_level_reward_receive_failed_ack);
      }
      return session.encodeMessage(
        NetMsgId.tutorial_level_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    }),
  ];
}
