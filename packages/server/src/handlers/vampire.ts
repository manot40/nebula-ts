import { create } from '@bufbuild/protobuf';
import { NetMsgId } from '@nebula/proto';
import { CardInfoSchema, ChangeInfoSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import {
  VampireSurvivorApplyReqSchema,
  VampireSurvivorApplyRespSchema,
} from '@nebula/proto/gen/VampireSurvivorApply_pb';
import { VampireSurvivorAreaChangeReqSchema } from '@nebula/proto/gen/VampireSurvivorAreaChange_pb';
import { VampireSurvivorInfoRespSchema } from '@nebula/proto/gen/VampireSurvivorInfo_pb';
import { VampireSurvivorQuestRewardReceiveReqSchema } from '@nebula/proto/gen/VampireSurvivorQuestRewardReceive_pb';
import {
  VampireSurvivorRewardChestReqSchema,
  VampireSurvivorRewardChestRespSchema,
} from '@nebula/proto/gen/VampireSurvivorRewardChest_pb';
import {
  VampireSurvivorRewardSelectReqSchema,
  VampireSurvivorRewardSelectRespSchema,
  VampireSurvivorRewardSelectResp_SuccessSchema,
} from '@nebula/proto/gen/VampireSurvivorRewardSelect_pb';
import {
  VampireSurvivorSettleReqSchema,
  VampireSurvivorSettleRespSchema,
  VampireSurvivorSettleResp_DefeatDataSchema,
  VampireSurvivorSettleResp_VictoryDataSchema,
} from '@nebula/proto/gen/VampireSurvivorSettle_pb';
import { VampireTalentDetailRespSchema } from '@nebula/proto/gen/VampireTalentDetail_pb';
import { onPlayer, type PacketRoute } from '../packet/route';

/** Registers all 13 Vampire Survivor packet handlers. */
export const vampireRoutes: readonly PacketRoute[] = [
  onPlayer(NetMsgId.vampire_survivor_apply_req, VampireSurvivorApplyReqSchema, ({ session, player, req }) => {
    const game = player.vampireSurvivorManager.apply(req.Id, req.Builds);
    if (!game) return session.encodeMsg(NetMsgId.vampire_survivor_apply_failed_ack);
    return session.encodeMessage(
      NetMsgId.vampire_survivor_apply_succeed_ack,
      VampireSurvivorApplyRespSchema,
      create(VampireSurvivorApplyRespSchema, {
        Reward: game.getRewardProto(),
        Select: game.getExtraRewardProto(),
      })
    );
  }),

  onPlayer(
    NetMsgId.vampire_survivor_area_change_req,
    VampireSurvivorAreaChangeReqSchema,
    ({ session, player, req }) => {
      const game = player.vampireSurvivorManager.game;
      if (!game) return session.encodeMsg(NetMsgId.vampire_survivor_area_change_failed_ack);

      game.settleArea(req.Time, req.KillCount);
      if (req.Events) player.achievementManager.handleClientEvents(req.Events);
      return session.encodeMsg(NetMsgId.vampire_survivor_area_change_succeed_ack);
    }
  ),

  onPlayer(
    NetMsgId.vampire_survivor_extra_reward_select_req,
    VampireSurvivorRewardSelectReqSchema,
    ({ session, player, req }) => {
      const game = player.vampireSurvivorManager.game;
      if (!game) return session.encodeMsg(NetMsgId.vampire_survivor_extra_reward_select_failed_ack);

      const result = game.selectExtraReward(req.Index, req.ReRoll);
      if (result < 0) return session.encodeMsg(NetMsgId.vampire_survivor_extra_reward_select_failed_ack);

      return session.encodeMessage(
        NetMsgId.vampire_survivor_extra_reward_select_succeed_ack,
        VampireSurvivorRewardSelectRespSchema,
        req.ReRoll
          ? create(VampireSurvivorRewardSelectRespSchema, {
              Pkg: game.getExtraRewardProto(),
            })
          : create(VampireSurvivorRewardSelectRespSchema, {
              Resp: create(VampireSurvivorRewardSelectResp_SuccessSchema, {
                FateCardId: result,
                Reward: game.getRewardProto(),
              }),
            })
      );
    }
  ),

  onPlayer(NetMsgId.vampire_survivor_info_req, ({ session, player }) => {
    const game = player.vampireSurvivorManager.game;
    if (!game) return session.encodeMsg(NetMsgId.vampire_survivor_info_failed_ack);
    return session.encodeMessage(
      NetMsgId.vampire_survivor_info_succeed_ack,
      VampireSurvivorInfoRespSchema,
      game.toInfoProto()
    );
  }),

  onPlayer(
    NetMsgId.vampire_survivor_quest_reward_receive_req,
    VampireSurvivorQuestRewardReceiveReqSchema,
    ({ session, player, req }) => {
      const change = player.questManager.claimVampireQuests(req.QuestType, req.QuestIds);
      if (!change) return session.encodeMsg(NetMsgId.vampire_survivor_quest_reward_receive_failed_ack);
      return session.encodeMessage(
        NetMsgId.vampire_survivor_quest_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    }
  ),

  onPlayer(NetMsgId.vampire_survivor_restart_req, ({ session, player }) => {
    const game = player.vampireSurvivorManager.game;
    if (!game) return session.encodeMsg(NetMsgId.vampire_survivor_restart_failed_ack);
    game.restart();
    return session.encodeMsg(NetMsgId.vampire_survivor_restart_succeed_ack);
  }),

  onPlayer(
    NetMsgId.vampire_survivor_reward_chest_req,
    VampireSurvivorRewardChestReqSchema,
    ({ session, player, req }) => {
      const game = player.vampireSurvivorManager.game;
      if (!game) return session.encodeMsg(NetMsgId.vampire_survivor_reward_chest_failed_ack);

      const chest = game.calcRewardChest(req.EventType, req.Number);
      return session.encodeMessage(
        NetMsgId.vampire_survivor_reward_chest_succeed_ack,
        VampireSurvivorRewardChestRespSchema,
        create(VampireSurvivorRewardChestRespSchema, {
          ChestCards: chest.map((id) => create(CardInfoSchema, { Id: id, New: game.isNewCard(id) })),
        })
      );
    }
  ),

  onPlayer(
    NetMsgId.vampire_survivor_reward_select_req,
    VampireSurvivorRewardSelectReqSchema,
    ({ session, player, req }) => {
      const game = player.vampireSurvivorManager.game;
      if (!game) return session.encodeMsg(NetMsgId.vampire_survivor_reward_select_failed_ack);

      const cardId = game.selectReward(req.Index, req.ReRoll);
      if (cardId <= 0) return session.encodeMsg(NetMsgId.vampire_survivor_reward_select_failed_ack);

      return session.encodeMessage(
        NetMsgId.vampire_survivor_reward_select_succeed_ack,
        VampireSurvivorRewardSelectRespSchema,
        create(VampireSurvivorRewardSelectRespSchema, {
          Resp: create(VampireSurvivorRewardSelectResp_SuccessSchema, {
            FateCardId: cardId,
            Reward: game.getRewardProto(),
          }),
        })
      );
    }
  ),

  onPlayer(
    NetMsgId.vampire_survivor_settle_req,
    VampireSurvivorSettleReqSchema,
    ({ session, player, req }) => {
      const game = player.vampireSurvivorManager.game;
      if (!game) return session.encodeMsg(NetMsgId.vampire_survivor_settle_failed_ack);

      game.settleArea(req.Time, req.KillCount);
      const victory = !req.Defeat;
      const score = game.getTotalScore();
      player.vampireSurvivorManager.settle(victory, score);
      if (req.Events) player.achievementManager.handleClientEvents(req.Events);

      return session.encodeMessage(
        NetMsgId.vampire_survivor_settle_succeed_ack,
        VampireSurvivorSettleRespSchema,
        victory
          ? create(VampireSurvivorSettleRespSchema, {
              Victory: create(VampireSurvivorSettleResp_VictoryDataSchema, {
                FinalScore: score,
                Infos: game.areas.map((a) => a.toProto()),
              }),
            })
          : create(VampireSurvivorSettleRespSchema, {
              Defeat: create(VampireSurvivorSettleResp_DefeatDataSchema, {
                FinalScore: score,
              }),
            })
      );
    }
  ),

  onPlayer(NetMsgId.vampire_talent_detail_req, ({ session, player }) => {
    const manager = player.vampireSurvivorManager;
    return session.encodeMessage(
      NetMsgId.vampire_talent_detail_succeed_ack,
      VampireTalentDetailRespSchema,
      create(VampireTalentDetailRespSchema, {
        Nodes: manager.talents.toByteArray(),
        ActiveCount: manager.progress.fateCards.size,
      })
    );
  }),

  onPlayer(NetMsgId.vampire_talent_reset_req, ({ session, player }) => {
    player.vampireSurvivorManager.resetTalents();
    return session.encodeMsg(NetMsgId.vampire_talent_reset_succeed_ack);
  }),

  onPlayer(NetMsgId.vampire_talent_show_req, ({ session }) =>
    session.encodeMsg(NetMsgId.vampire_talent_show_succeed_ack)
  ),

  onPlayer(NetMsgId.vampire_talent_unlock_req, UI32Schema, ({ session, player, req }) => {
    const ok = player.vampireSurvivorManager.unlockTalent(req.Value);
    return session.encodeMsg(
      ok ? NetMsgId.vampire_talent_unlock_succeed_ack : NetMsgId.vampire_talent_unlock_failed_ack
    );
  }),
];
