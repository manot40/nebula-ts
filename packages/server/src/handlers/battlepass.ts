import { create } from '@bufbuild/protobuf';
import { MallOrderCollectResult, type PayModule, type PlayerChangeInfo } from '@nebula/game';
import type { GameData } from '@nebula/model';
import { NetMsgId, decodeMessage } from '@nebula/proto';
import { BattlePassInfoSchema } from '@nebula/proto/gen/BattlePassInfoOuterClass_pb';
import { BattlePassLevelBuyRespSchema } from '@nebula/proto/gen/BattlePassLevelBuy_pb';
import { BattlePassOrderCollectRespSchema } from '@nebula/proto/gen/BattlePassOrderCollect_pb';
import { BattlePassOrderReqSchema } from '@nebula/proto/gen/BattlePassOrder_pb';
import { BattlePassQuestRewardRespSchema } from '@nebula/proto/gen/BattlePassQuestRewardReceive_pb';
import {
  BattlePassRewardReceiveReqSchema,
  BattlePassRewardReceiveRespSchema,
} from '@nebula/proto/gen/BattlePassRewardReceive_pb';
import { OrderInfoSchema } from '@nebula/proto/gen/MallGemOrder_pb';
import { CollectRespSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { getPlayer } from './helpers';
import type { NetHandler } from './types';

export interface BattlePassHandlerDeps {
  readonly gameData?: GameData;
  readonly payModule?: PayModule;
}

export function registerBattlePassHandlers(
  handlers: Map<number, NetHandler>,
  deps: BattlePassHandlerDeps
): void {
  handlers.set(NetMsgId.battle_pass_info_req, {
    handle(session) {
      const info = getPlayer(session).battlePassManager.battlePass.toProto();
      return session!.encodeMessage(NetMsgId.battle_pass_info_succeed_ack, BattlePassInfoSchema, info);
    },
  });

  handlers.set(NetMsgId.battle_pass_level_buy_req, {
    handle(session, message) {
      const player = getPlayer(session);
      if (!player.battlePassManager.isUnlocked()) {
        return session!.encodeMsg(NetMsgId.battle_pass_level_buy_failed_ack);
      }
      const req = decodeMessage(UI32Schema, message);
      const bp = player.battlePassManager.battlePass;
      const change = bp.buyLevels(req.Value);
      if (!change) {
        return session!.encodeMsg(NetMsgId.battle_pass_level_buy_failed_ack);
      }
      player.battlePassManager.updateState();
      return session!.encodeMessage(
        NetMsgId.battle_pass_level_buy_succeed_ack,
        BattlePassLevelBuyRespSchema,
        create(BattlePassLevelBuyRespSchema, { Level: bp.level, Change: change.toProto() })
      );
    },
  });

  handlers.set(NetMsgId.battle_pass_order_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(BattlePassOrderReqSchema, message);
      const requestedMode = req.Mode;
      if (!player.battlePassManager.isUnlocked() || requestedMode < 1 || requestedMode > 2) {
        return session!.encodeMsg(NetMsgId.battle_pass_order_failed_ack);
      }
      const bp = player.battlePassManager.battlePass;
      if (requestedMode <= bp.mode) {
        return session!.encodeMsg(NetMsgId.battle_pass_order_failed_ack);
      }
      const data = deps.gameData?.battlePassDataTable.get(bp.battlePassId);
      if (!data || !deps.payModule) {
        return session!.encodeMsg(NetMsgId.battle_pass_order_failed_ack);
      }
      const order = deps.payModule.createBattlePassOrder(player, data, requestedMode);
      return session!.encodeMessage(NetMsgId.battle_pass_order_succeed_ack, OrderInfoSchema, order);
    },
  });

  handlers.set(NetMsgId.battle_pass_order_collect_req, {
    async handle(session) {
      const player = getPlayer(session);
      if (!player.battlePassManager.isUnlocked()) {
        return session!.encodeMsg(NetMsgId.battle_pass_order_collect_failed_ack);
      }
      const bp = player.battlePassManager.battlePass;
      let collectResult = deps.payModule
        ? await deps.payModule.consumePendingCollect(player.uid, player)
        : null;
      if (!collectResult) {
        if (!bp.isPremium()) {
          return session!.encodeMsg(NetMsgId.battle_pass_order_collect_failed_ack);
        }
        collectResult = MallOrderCollectResult.empty();
      }
      const collectResp = create(CollectRespSchema, { Status: 1 });
      if (collectResult.hasDisplayChange()) {
        collectResp.Items = collectResult.displayChange;
      }
      if (collectResult.hasStateChange()) {
        deps.payModule?.pushInventoryNotifies(player, collectResult.stateChange);
      }
      return session!.encodeMessage(
        NetMsgId.battle_pass_order_collect_succeed_ack,
        BattlePassOrderCollectRespSchema,
        create(BattlePassOrderCollectRespSchema, {
          Mode: bp.mode,
          Level: bp.level,
          Version: bp.battlePassId,
          CollectResp: collectResp,
        })
      );
    },
  });

  handlers.set(NetMsgId.battle_pass_quest_reward_receive_req, {
    handle(session, message) {
      const player = getPlayer(session);
      if (!player.battlePassManager.isUnlocked()) {
        return session!.encodeMsg(NetMsgId.battle_pass_quest_reward_receive_failed_ack);
      }
      const req = decodeMessage(UI32Schema, message);
      const bp = player.battlePassManager.battlePass.receiveQuestReward(req.Value);
      if (!bp) {
        return session!.encodeMsg(NetMsgId.battle_pass_quest_reward_receive_failed_ack);
      }
      player.battlePassManager.updateState();
      return session!.encodeMessage(
        NetMsgId.battle_pass_quest_reward_receive_succeed_ack,
        BattlePassQuestRewardRespSchema,
        create(BattlePassQuestRewardRespSchema, {
          Level: bp.level,
          Exp: bp.exp,
          ExpThisWeek: bp.expWeek,
        })
      );
    },
  });

  handlers.set(NetMsgId.battle_pass_reward_receive_req, {
    handle(session, message) {
      const player = getPlayer(session);
      if (!player.battlePassManager.isUnlocked()) {
        return session!.encodeMsg(NetMsgId.battle_pass_reward_receive_failed_ack);
      }
      const req = decodeMessage(BattlePassRewardReceiveReqSchema, message);
      const bp = player.battlePassManager.battlePass;
      let change: PlayerChangeInfo | null = null;
      if (req.Premium > 0) {
        change = bp.receiveReward(true, req.Premium);
      } else if (req.Basic > 0) {
        change = bp.receiveReward(false, req.Basic);
      } else if (req.All) {
        change = bp.receiveAllRewards();
      }
      if (!change) {
        return session!.encodeMsg(NetMsgId.battle_pass_reward_receive_failed_ack);
      }
      player.battlePassManager.updateState();
      return session!.encodeMessage(
        NetMsgId.battle_pass_reward_receive_succeed_ack,
        BattlePassRewardReceiveRespSchema,
        create(BattlePassRewardReceiveRespSchema, {
          BasicReward: bp.basicReward.toByteArray(),
          PremiumReward: bp.premiumReward.toByteArray(),
          Change: change.toProto(),
        })
      );
    },
  });
}
