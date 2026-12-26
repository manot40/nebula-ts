import { create } from '@bufbuild/protobuf';
import type { AgentResult, Player, PlayerChangeInfo } from '@nebula/game';
import type { GameData } from '@nebula/model';
import { NetMsgId, decodeMessage } from '@nebula/proto';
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
import {
  NPCAffinityBookGetRespSchema,
  type NPCAffinityBookGetResp,
} from '@nebula/proto/gen/NpcAffinityBookGet_pb';
import { NPCAffinityPlotRewardReceiveRespSchema } from '@nebula/proto/gen/NpcAffinityPlotRewardReceive_pb';
import { ErrorSchema, ItemTplSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { PlayerErrorCode } from '@nebula/shared';
import { getPlayer } from './helpers';
import type { NetHandler } from './types';

export interface AgentHandlerDeps {
  readonly gameData?: GameData;
  readonly getNpcAffinities?: (player: Player) => NPCAffinityBookGetResp['Infos'];
  readonly receiveNpcAffinityPlotReward?: (player: Player, plotId: number) => PlayerChangeInfo | null;
}

export function registerAgentHandlers(handlers: Map<number, NetHandler>, deps: AgentHandlerDeps): void {
  handlers.set(NetMsgId.agent_apply_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(AgentApplyReqSchema, message);
      const infos = [];
      for (const apply of req.Apply) {
        const agent = player.agentManager.apply(apply.Id, apply.ProcessTime, apply.CharIds);
        if (!agent) continue;
        infos.push(create(AgentRespInfoSchema, { Id: agent.id, BeginTime: BigInt(agent.start) }));
      }
      if (infos.length > 0) {
        player.agentManager.save();
      }
      return session!.encodeMessage(
        NetMsgId.agent_apply_succeed_ack,
        AgentApplyRespSchema,
        create(AgentApplyRespSchema, { Infos: infos })
      );
    },
  });

  handlers.set(NetMsgId.agent_give_up_req, {
    handle(session, message) {
      const req = decodeMessage(AgentGiveUpReqSchema, message);
      const agent = getPlayer(session).agentManager.giveUp(req.Id);
      if (!agent) {
        return session!.encodeMsg(NetMsgId.agent_give_up_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.agent_give_up_succeed_ack,
        AgentGiveUpRespSchema,
        create(AgentGiveUpRespSchema, { CharIds: [...agent.charIds] })
      );
    },
  });

  handlers.set(NetMsgId.agent_reward_receive_req, {
    handle(session, message) {
      const req = decodeMessage(AgentRewardReceiveReqSchema, message);
      const change = getPlayer(session).agentManager.claim(req.Id);
      if (!change) {
        return session!.encodeMsg(NetMsgId.agent_reward_receive_failed_ack);
      }
      const results = (change.extraData as AgentResult[] | null) ?? [];
      const charIds: number[] = [];
      const rewardShows = [];
      for (const result of results) {
        charIds.push(...result.agent.charIds);
        rewardShows.push(
          create(AgentRewardShowSchema, {
            Id: result.agent.id,
            Rewards: [...result.getRewards().entries()].map(([Tid, Qty]) =>
              create(ItemTplSchema, { Tid, Qty })
            ),
            Bonus: [...result.getBonus().entries()].map(([Tid, Qty]) =>
              create(ItemTplSchema, { Tid, Qty })
            ),
          })
        );
      }
      return session!.encodeMessage(
        NetMsgId.agent_reward_receive_succeed_ack,
        AgentRewardReceiveRespSchema,
        create(AgentRewardReceiveRespSchema, {
          Change: change.toProto(),
          CharIds: charIds,
          RewardShows: rewardShows,
        })
      );
    },
  });

  handlers.set(NetMsgId.npc_affinity_book_get_req, {
    handle(session) {
      const infos = deps.getNpcAffinities ? deps.getNpcAffinities(getPlayer(session)) : [];
      return session!.encodeMessage(
        NetMsgId.npc_affinity_book_get_succeed_ack,
        NPCAffinityBookGetRespSchema,
        create(NPCAffinityBookGetRespSchema, { Infos: infos })
      );
    },
  });

  handlers.set(NetMsgId.npc_affinity_plot_reward_receive_req, {
    handle(session, message) {
      const req = decodeMessage(UI32Schema, message);
      const plot = deps.gameData?.npcAffinityPlotDataTable.get(req.Value);
      if (!plot || !deps.receiveNpcAffinityPlotReward) {
        return session!.encodeMsg(NetMsgId.npc_affinity_plot_reward_receive_failed_ack);
      }
      const change = deps.receiveNpcAffinityPlotReward(getPlayer(session), req.Value);
      if (!change) {
        return session!.encodeMsg(NetMsgId.npc_affinity_plot_reward_receive_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.npc_affinity_plot_reward_receive_succeed_ack,
        NPCAffinityPlotRewardReceiveRespSchema,
        create(NPCAffinityPlotRewardReceiveRespSchema, {
          Change: change.toProto(),
          Show: [create(ItemTplSchema, { Tid: plot.ItemId, Qty: plot.ItemQty })],
        })
      );
    },
  });

  handlers.set(NetMsgId.player_survey_req, {
    handle(session) {
      return session!.encodeMessage(
        NetMsgId.player_survey_failed_ack,
        ErrorSchema,
        create(ErrorSchema, { Code: PlayerErrorCode.ErrSurveyNotFound })
      );
    },
  });
}
