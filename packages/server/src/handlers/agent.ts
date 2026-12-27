import { create } from '@bufbuild/protobuf';
import type { AgentResult } from '@nebula/game';
import { toItemTpls } from '@nebula/game';
import { NetMsgId } from '@nebula/proto';
import {
  AgentApplyReqSchema,
  AgentApplyRespSchema,
  AgentRespInfoSchema,
} from '@nebula/proto/gen/AgentApply_pb';
import { AgentGiveUpReqSchema, AgentGiveUpRespSchema } from '@nebula/proto/gen/AgentGiveUp_pb';
import {
  AgentRewardReceiveReqSchema,
  AgentRewardReceiveRespSchema,
  AgentRewardShowSchema,
} from '@nebula/proto/gen/AgentRewardReceive_pb';
import { NPCAffinityBookGetRespSchema } from '@nebula/proto/gen/NpcAffinityBookGet_pb';
import { NPCAffinityPlotRewardReceiveRespSchema } from '@nebula/proto/gen/NpcAffinityPlotRewardReceive_pb';
import { ErrorSchema, ItemTplSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { PlayerErrorCode } from '@nebula/shared';
import type { AppServices } from '../context';
import { onPlayer, type PacketRoute } from '../packet/route';

export function agentRoutes(deps: AppServices): PacketRoute[] {
  return [
    onPlayer(NetMsgId.agent_apply_req, AgentApplyReqSchema, ({ session, player, req }) => {
      const infos = [];
      for (const apply of req.Apply) {
        const agent = player.agentManager.apply(apply.Id, apply.ProcessTime, apply.CharIds);
        if (!agent) continue;
        infos.push(create(AgentRespInfoSchema, { Id: agent.id, BeginTime: BigInt(agent.start) }));
      }
      if (infos.length > 0) {
        player.agentManager.save();
      }
      return session.encodeMessage(
        NetMsgId.agent_apply_succeed_ack,
        AgentApplyRespSchema,
        create(AgentApplyRespSchema, { Infos: infos })
      );
    }),

    onPlayer(NetMsgId.agent_give_up_req, AgentGiveUpReqSchema, ({ session, player, req }) => {
      const agent = player.agentManager.giveUp(req.Id);
      if (!agent) {
        return session.encodeMsg(NetMsgId.agent_give_up_failed_ack);
      }
      return session.encodeMessage(
        NetMsgId.agent_give_up_succeed_ack,
        AgentGiveUpRespSchema,
        create(AgentGiveUpRespSchema, { CharIds: [...agent.charIds] })
      );
    }),

    onPlayer(NetMsgId.agent_reward_receive_req, AgentRewardReceiveReqSchema, ({ session, player, req }) => {
      const change = player.agentManager.claim(req.Id);
      if (!change) {
        return session.encodeMsg(NetMsgId.agent_reward_receive_failed_ack);
      }
      const results = (change.extraData as AgentResult[] | null) ?? [];
      const charIds: number[] = [];
      const rewardShows = [];
      for (const result of results) {
        charIds.push(...result.agent.charIds);
        rewardShows.push(
          create(AgentRewardShowSchema, {
            Id: result.agent.id,
            Rewards: toItemTpls(result.getRewards()),
            Bonus: toItemTpls(result.getBonus()),
          })
        );
      }
      return session.encodeMessage(
        NetMsgId.agent_reward_receive_succeed_ack,
        AgentRewardReceiveRespSchema,
        create(AgentRewardReceiveRespSchema, {
          Change: change.toProto(),
          CharIds: charIds,
          RewardShows: rewardShows,
        })
      );
    }),

    onPlayer(NetMsgId.npc_affinity_book_get_req, ({ session, player }) => {
      const infos = player.starTowerManager.getNpcAffinities().map((n) => n.toProto());
      return session.encodeMessage(
        NetMsgId.npc_affinity_book_get_succeed_ack,
        NPCAffinityBookGetRespSchema,
        create(NPCAffinityBookGetRespSchema, { Infos: infos })
      );
    }),

    onPlayer(NetMsgId.npc_affinity_plot_reward_receive_req, UI32Schema, ({ session, player, req }) => {
      const plot = deps.gameData.npcAffinityPlotDataTable.get(req.Value);
      if (!plot) {
        return session.encodeMsg(NetMsgId.npc_affinity_plot_reward_receive_failed_ack);
      }
      const change = player.starTowerManager.receiveNpcAffinityPlotReward(req.Value);
      if (!change) {
        return session.encodeMsg(NetMsgId.npc_affinity_plot_reward_receive_failed_ack);
      }
      return session.encodeMessage(
        NetMsgId.npc_affinity_plot_reward_receive_succeed_ack,
        NPCAffinityPlotRewardReceiveRespSchema,
        create(NPCAffinityPlotRewardReceiveRespSchema, {
          Change: change.toProto(),
          Show: [create(ItemTplSchema, { Tid: plot.ItemId, Qty: plot.ItemQty })],
        })
      );
    }),

    onPlayer(NetMsgId.player_survey_req, ({ session }) => {
      // shortcut: external Yostar survey portal is N/A on private server; always returns ErrSurveyNotFound
      return session.encodeMessage(
        NetMsgId.player_survey_failed_ack,
        ErrorSchema,
        create(ErrorSchema, { Code: PlayerErrorCode.ErrSurveyNotFound })
      );
    }),
  ];
}
