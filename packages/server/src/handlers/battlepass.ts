import { create } from '@bufbuild/protobuf';
import { MallOrderCollectResult, type PlayerChangeInfo } from '@nebula/game';
import { NetMsgId } from '@nebula/proto';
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
import type { AppServices } from '../context';
import { onPlayer, type PacketRoute } from '../packet/route';

export function battlePassRoutes(deps: AppServices): PacketRoute[] {
  return [
    onPlayer(NetMsgId.battle_pass_info_req, ({ session, player }) => {
      const info = player.battlePassManager.battlePass.toProto();
      return session.encodeMessage(NetMsgId.battle_pass_info_succeed_ack, BattlePassInfoSchema, info);
    }),

    onPlayer(NetMsgId.battle_pass_level_buy_req, UI32Schema, ({ session, player, req }) => {
      if (!player.battlePassManager.isUnlocked()) {
        return session.encodeMsg(NetMsgId.battle_pass_level_buy_failed_ack);
      }
      const bp = player.battlePassManager.battlePass;
      const change = bp.buyLevels(req.Value);
      if (!change) {
        return session.encodeMsg(NetMsgId.battle_pass_level_buy_failed_ack);
      }
      player.battlePassManager.updateState();
      return session.encodeMessage(
        NetMsgId.battle_pass_level_buy_succeed_ack,
        BattlePassLevelBuyRespSchema,
        create(BattlePassLevelBuyRespSchema, { Level: bp.level, Change: change.toProto() })
      );
    }),

    onPlayer(NetMsgId.battle_pass_order_req, BattlePassOrderReqSchema, ({ session, player, req }) => {
      const requestedMode = req.Mode;
      if (!player.battlePassManager.isUnlocked() || requestedMode < 1 || requestedMode > 2) {
        return session.encodeMsg(NetMsgId.battle_pass_order_failed_ack);
      }
      const bp = player.battlePassManager.battlePass;
      if (requestedMode <= bp.mode) {
        return session.encodeMsg(NetMsgId.battle_pass_order_failed_ack);
      }
      const data = deps.gameData.battlePassDataTable.get(bp.battlePassId);
      if (!data) {
        return session.encodeMsg(NetMsgId.battle_pass_order_failed_ack);
      }
      const order = deps.payModule.createBattlePassOrder(player, data, requestedMode);
      return session.encodeMessage(NetMsgId.battle_pass_order_succeed_ack, OrderInfoSchema, order);
    }),

    onPlayer(NetMsgId.battle_pass_order_collect_req, async ({ session, player }) => {
      if (!player.battlePassManager.isUnlocked()) {
        return session.encodeMsg(NetMsgId.battle_pass_order_collect_failed_ack);
      }
      const bp = player.battlePassManager.battlePass;
      let collectResult = await deps.payModule.consumePendingCollect(player.uid, player);
      if (!collectResult) {
        if (!bp.isPremium()) {
          return session.encodeMsg(NetMsgId.battle_pass_order_collect_failed_ack);
        }
        collectResult = MallOrderCollectResult.empty();
      }
      const collectResp = create(CollectRespSchema, { Status: 1 });
      if (collectResult.hasDisplayChange()) {
        collectResp.Items = collectResult.displayChange;
      }
      if (collectResult.hasStateChange()) {
        deps.payModule.pushInventoryNotifies(player, collectResult.stateChange);
      }
      return session.encodeMessage(
        NetMsgId.battle_pass_order_collect_succeed_ack,
        BattlePassOrderCollectRespSchema,
        create(BattlePassOrderCollectRespSchema, {
          Mode: bp.mode,
          Level: bp.level,
          Version: bp.battlePassId,
          CollectResp: collectResp,
        })
      );
    }),

    onPlayer(NetMsgId.battle_pass_quest_reward_receive_req, UI32Schema, ({ session, player, req }) => {
      if (!player.battlePassManager.isUnlocked()) {
        return session.encodeMsg(NetMsgId.battle_pass_quest_reward_receive_failed_ack);
      }
      const bp = player.battlePassManager.battlePass.receiveQuestReward(req.Value);
      if (!bp) {
        return session.encodeMsg(NetMsgId.battle_pass_quest_reward_receive_failed_ack);
      }
      player.battlePassManager.updateState();
      return session.encodeMessage(
        NetMsgId.battle_pass_quest_reward_receive_succeed_ack,
        BattlePassQuestRewardRespSchema,
        create(BattlePassQuestRewardRespSchema, {
          Level: bp.level,
          Exp: bp.exp,
          ExpThisWeek: bp.expWeek,
        })
      );
    }),

    onPlayer(
      NetMsgId.battle_pass_reward_receive_req,
      BattlePassRewardReceiveReqSchema,
      ({ session, player, req }) => {
        if (!player.battlePassManager.isUnlocked()) {
          return session.encodeMsg(NetMsgId.battle_pass_reward_receive_failed_ack);
        }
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
          return session.encodeMsg(NetMsgId.battle_pass_reward_receive_failed_ack);
        }
        player.battlePassManager.updateState();
        return session.encodeMessage(
          NetMsgId.battle_pass_reward_receive_succeed_ack,
          BattlePassRewardReceiveRespSchema,
          create(BattlePassRewardReceiveRespSchema, {
            BasicReward: bp.basicReward.toByteArray(),
            PremiumReward: bp.premiumReward.toByteArray(),
            Change: change.toProto(),
          })
        );
      }
    ),
  ];
}
