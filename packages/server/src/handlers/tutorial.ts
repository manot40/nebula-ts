import { NetMsgId, decodeMessage } from '@nebula/proto';
import { ChangeInfoSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import type { TutorialModule } from '@nebula/game';
import { getPlayer } from './helpers';
import type { NetHandler } from './types';

export interface TutorialHandlerDeps {
  readonly tutorialModule?: TutorialModule;
}

export function registerTutorialHandlers(handlers: Map<number, NetHandler>, deps: TutorialHandlerDeps): void {
  handlers.set(NetMsgId.tutorial_level_settle_req, {
    handle(session, message) {
      if (!deps.tutorialModule) {
        return session!.encodeMsg(NetMsgId.tutorial_level_settle_failed_ack);
      }
      const player = getPlayer(session);
      const req = decodeMessage(UI32Schema, message);
      const ok = deps.tutorialModule.settle(
        {
          uid: player.uid,
          progress: player.progress,
          saveTutorialLog: (log) => player.progress.saveTutorialLog(log),
          addItem: (id, qty) => player.inventory.addItem(id, qty),
        },
        req.Value
      );
      return session!.encodeMsg(
        ok ? NetMsgId.tutorial_level_settle_succeed_ack : NetMsgId.tutorial_level_settle_failed_ack
      );
    },
  });

  handlers.set(NetMsgId.tutorial_level_reward_receive_req, {
    handle(session, message) {
      if (!deps.tutorialModule) {
        return session!.encodeMsg(NetMsgId.tutorial_level_reward_receive_failed_ack);
      }
      const player = getPlayer(session);
      const req = decodeMessage(UI32Schema, message);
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
        return session!.encodeMsg(NetMsgId.tutorial_level_reward_receive_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.tutorial_level_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });
}
