import { create } from '@bufbuild/protobuf';
import { QuestCondition, type GameData } from '@nebula/model';
import { NetMsgId, decodeMessage } from '@nebula/proto';
import { CharGemInstanceApplyReqSchema } from '@nebula/proto/gen/CharGemInstanceApply_pb';
import {
  CharGemInstanceSettleReqSchema,
  CharGemInstanceSettleRespSchema,
} from '@nebula/proto/gen/CharGemInstanceSettle_pb';
import {
  CharGemInstanceSweepReqSchema,
  CharGemInstanceSweepRespSchema,
  CharGemInstanceSweepRewardSchema,
} from '@nebula/proto/gen/CharGemInstanceSweep_pb';
import { DailyInstanceApplyReqSchema } from '@nebula/proto/gen/DailyInstanceApply_pb';
import {
  DailyInstanceRaidReqSchema,
  DailyInstanceRaidRespSchema,
  DailyInstanceRewardSchema,
} from '@nebula/proto/gen/DailyInstanceRaid_pb';
import {
  DailyInstanceSettleReqSchema,
  DailyInstanceSettleRespSchema,
} from '@nebula/proto/gen/DailyInstanceSettle_pb';
import { ItemSchema, ItemTplSchema } from '@nebula/proto/gen/Public_pb';
import { RegionBossLevelApplyReqSchema } from '@nebula/proto/gen/RegionBossLevelApply_pb';
import {
  RegionBossLevelSettleReqSchema,
  RegionBossLevelSettleRespSchema,
} from '@nebula/proto/gen/RegionBossLevelSettle_pb';
import {
  RegionBossLevelSweepReqSchema,
  RegionBossLevelSweepRespSchema,
  RegionBossLevelSweepRewardsSchema,
} from '@nebula/proto/gen/RegionBossLevelSweep_pb';
import { SkillInstanceApplyReqSchema } from '@nebula/proto/gen/SkillInstanceApply_pb';
import {
  SkillInstanceSettleReqSchema,
  SkillInstanceSettleRespSchema,
} from '@nebula/proto/gen/SkillInstanceSettle_pb';
import {
  SkillInstanceSweepReqSchema,
  SkillInstanceSweepRespSchema,
  SkillInstanceSweepRewardsSchema,
} from '@nebula/proto/gen/SkillInstanceSweep_pb';
import { WeekBossApplyReqSchema } from '@nebula/proto/gen/WeekBossApply_pb';
import { WeekBossLevelSettleRespSchema, WeekBossSettleReqSchema } from '@nebula/proto/gen/WeekBossSettle_pb';
import {
  WeekBossSweepReqSchema,
  WeekBossSweepRespSchema,
  WeekBossSweepRewardsSchema,
} from '@nebula/proto/gen/WeekBossSweep_pb';
import type { InstanceSettleData } from '@nebula/game';
import type { ItemParamMap } from '@nebula/shared';
import { getPlayer } from './helpers';
import type { NetHandler } from './types';

export interface InstanceHandlerDeps {
  readonly gameData?: GameData;
}

function toItemProtos(map: ItemParamMap | null) {
  if (!map) return [];
  return [...map.entries()].map(([Tid, Qty]) => create(ItemSchema, { Tid, Qty }));
}

function toItemTplProtos(map: ItemParamMap | null) {
  if (!map) return [];
  return [...map.entries()].map(([Tid, Qty]) => create(ItemTplSchema, { Tid, Qty }));
}

export function registerInstanceHandlers(handlers: Map<number, NetHandler>, deps: InstanceHandlerDeps): void {
  // Daily instance
  handlers.set(NetMsgId.daily_instance_apply_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(DailyInstanceApplyReqSchema, message);
      const data = deps.gameData?.dailyInstanceDataTable.get(req.Id);
      if (!data || !player.instanceManager.hasEnergy(data)) {
        return session!.encodeMsg(NetMsgId.daily_instance_apply_failed_ack);
      }
      if (!data.getRewardGroup(req.RewardType, deps.gameData!)) {
        return session!.encodeMsg(NetMsgId.daily_instance_apply_failed_ack);
      }
      player.instanceManager.setCurInstanceId(req.Id, req.RewardType);
      return session!.encodeMsg(NetMsgId.daily_instance_apply_succeed_ack);
    },
  });

  handlers.set(NetMsgId.daily_instance_settle_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const data = deps.gameData?.dailyInstanceDataTable.get(player.instanceManager.curInstanceId);
      if (!data || !player.instanceManager.hasEnergy(data)) {
        return session!.encodeMsg(NetMsgId.daily_instance_settle_failed_ack);
      }
      const req = decodeMessage(DailyInstanceSettleReqSchema, message);
      const changes = player.instanceManager.settleInstance(
        data,
        QuestCondition.DailyInstanceClearTotal,
        player.progress.dailyInstanceLog,
        'dailyInstanceLog',
        req.Star
      );
      const settleData = changes.extraData as InstanceSettleData;
      if (req.Events) player.achievementManager.handleClientEvents(req.Events);
      return session!.encodeMessage(
        NetMsgId.daily_instance_settle_succeed_ack,
        DailyInstanceSettleRespSchema,
        create(DailyInstanceSettleRespSchema, {
          Exp: settleData.exp,
          Change: changes.toProto(),
          Select: toItemProtos(settleData.rewards),
          First: toItemProtos(settleData.firstRewards),
        })
      );
    },
  });

  handlers.set(NetMsgId.daily_instance_raid_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(DailyInstanceRaidReqSchema, message);
      const data = deps.gameData?.dailyInstanceDataTable.get(req.Id);
      if (!data || !data.getRewardGroup(req.RewardType, deps.gameData!)) {
        return session!.encodeMsg(NetMsgId.daily_instance_raid_failed_ack);
      }
      const change = player.instanceManager.sweepInstance(
        data,
        QuestCondition.DailyInstanceClearTotal,
        player.progress.dailyInstanceLog,
        req.RewardType,
        req.Times
      );
      if (!change) {
        return session!.encodeMsg(NetMsgId.daily_instance_raid_failed_ack);
      }
      const list = (change.extraData as ItemParamMap[] | null) ?? [];
      return session!.encodeMessage(
        NetMsgId.daily_instance_raid_succeed_ack,
        DailyInstanceRaidRespSchema,
        create(DailyInstanceRaidRespSchema, {
          Change: change.toProto(),
          Rewards: list.map((rewards) =>
            create(DailyInstanceRewardSchema, {
              Exp: data.getEnergyConsume(),
              Select: toItemProtos(rewards),
            })
          ),
        })
      );
    },
  });

  // Region boss
  handlers.set(NetMsgId.region_boss_level_apply_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(RegionBossLevelApplyReqSchema, message);
      const data = deps.gameData?.regionBossLevelDataTable.get(req.Id);
      if (!data || !player.instanceManager.hasEnergy(data)) {
        return session!.encodeMsg(NetMsgId.region_boss_level_apply_failed_ack);
      }
      player.instanceManager.setCurInstanceId(req.Id);
      return session!.encodeMsg(NetMsgId.region_boss_level_apply_succeed_ack);
    },
  });

  handlers.set(NetMsgId.region_boss_level_settle_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const data = deps.gameData?.regionBossLevelDataTable.get(player.instanceManager.curInstanceId);
      if (!data || !player.instanceManager.hasEnergy(data)) {
        return session!.encodeMsg(NetMsgId.region_boss_level_settle_failed_ack);
      }
      const req = decodeMessage(RegionBossLevelSettleReqSchema, message);
      const changes = player.instanceManager.settleInstance(
        data,
        QuestCondition.RegionBossClearTotal,
        player.progress.regionBossLog,
        'regionBossLog',
        req.Star
      );
      const settleData = changes.extraData as InstanceSettleData;
      if (req.Events) player.achievementManager.handleClientEvents(req.Events);
      return session!.encodeMessage(
        NetMsgId.region_boss_level_settle_succeed_ack,
        RegionBossLevelSettleRespSchema,
        create(RegionBossLevelSettleRespSchema, {
          Exp: settleData.exp,
          ThreeStar: req.Star === 7,
          Change: changes.toProto(),
          AwardItems: toItemTplProtos(settleData.rewards),
          FirstItems: toItemTplProtos(settleData.firstRewards),
        })
      );
    },
  });

  handlers.set(NetMsgId.region_boss_level_sweep_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(RegionBossLevelSweepReqSchema, message);
      const data = deps.gameData?.regionBossLevelDataTable.get(req.Id);
      if (!data) {
        return session!.encodeMsg(NetMsgId.region_boss_level_sweep_failed_ack);
      }
      const change = player.instanceManager.sweepInstance(
        data,
        QuestCondition.RegionBossClearTotal,
        player.progress.regionBossLog,
        0,
        req.Times
      );
      if (!change) {
        return session!.encodeMsg(NetMsgId.region_boss_level_sweep_failed_ack);
      }
      const list = (change.extraData as ItemParamMap[] | null) ?? [];
      return session!.encodeMessage(
        NetMsgId.region_boss_level_sweep_succeed_ack,
        RegionBossLevelSweepRespSchema,
        create(RegionBossLevelSweepRespSchema, {
          Change: change.toProto(),
          Rewards: list.map((rewards) =>
            create(RegionBossLevelSweepRewardsSchema, {
              Exp: data.getEnergyConsume(),
              AwardItems: toItemTplProtos(rewards),
            })
          ),
        })
      );
    },
  });

  // Skill instance
  handlers.set(NetMsgId.skill_instance_apply_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(SkillInstanceApplyReqSchema, message);
      const data = deps.gameData?.skillInstanceDataTable.get(req.Id);
      if (!data || !player.instanceManager.hasEnergy(data)) {
        return session!.encodeMsg(NetMsgId.skill_instance_apply_failed_ack);
      }
      player.instanceManager.setCurInstanceId(req.Id);
      return session!.encodeMsg(NetMsgId.skill_instance_apply_succeed_ack);
    },
  });

  handlers.set(NetMsgId.skill_instance_settle_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const data = deps.gameData?.skillInstanceDataTable.get(player.instanceManager.curInstanceId);
      if (!data || !player.instanceManager.hasEnergy(data)) {
        return session!.encodeMsg(NetMsgId.skill_instance_settle_failed_ack);
      }
      const req = decodeMessage(SkillInstanceSettleReqSchema, message);
      const changes = player.instanceManager.settleInstance(
        data,
        QuestCondition.SkillInstanceClearTotal,
        player.progress.skillInstanceLog,
        'skillInstanceLog',
        req.Star
      );
      const settleData = changes.extraData as InstanceSettleData;
      if (req.Events) player.achievementManager.handleClientEvents(req.Events);
      return session!.encodeMessage(
        NetMsgId.skill_instance_settle_succeed_ack,
        SkillInstanceSettleRespSchema,
        create(SkillInstanceSettleRespSchema, {
          Exp: settleData.exp,
          ThreeStar: req.Star === 7,
          Change: changes.toProto(),
          AwardItems: toItemTplProtos(settleData.rewards),
          FirstItems: toItemTplProtos(settleData.firstRewards),
        })
      );
    },
  });

  handlers.set(NetMsgId.skill_instance_sweep_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(SkillInstanceSweepReqSchema, message);
      const data = deps.gameData?.skillInstanceDataTable.get(req.Id);
      if (!data) {
        return session!.encodeMsg(NetMsgId.skill_instance_sweep_failed_ack);
      }
      const change = player.instanceManager.sweepInstance(
        data,
        QuestCondition.SkillInstanceClearTotal,
        player.progress.skillInstanceLog,
        0,
        req.Times
      );
      if (!change) {
        return session!.encodeMsg(NetMsgId.skill_instance_sweep_failed_ack);
      }
      const list = (change.extraData as ItemParamMap[] | null) ?? [];
      return session!.encodeMessage(
        NetMsgId.skill_instance_sweep_succeed_ack,
        SkillInstanceSweepRespSchema,
        create(SkillInstanceSweepRespSchema, {
          Change: change.toProto(),
          Rewards: list.map((rewards) =>
            create(SkillInstanceSweepRewardsSchema, {
              Exp: data.getEnergyConsume(),
              AwardItems: toItemTplProtos(rewards),
            })
          ),
        })
      );
    },
  });

  // Char gem instance
  handlers.set(NetMsgId.char_gem_instance_apply_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(CharGemInstanceApplyReqSchema, message);
      const data = deps.gameData?.charGemInstanceDataTable.get(req.Id);
      if (!data || !player.instanceManager.hasEnergy(data)) {
        return session!.encodeMsg(NetMsgId.char_gem_instance_apply_failed_ack);
      }
      if (data.DropId > 0 && !data.getRewardGroup(req.RewardType, deps.gameData!)) {
        return session!.encodeMsg(NetMsgId.char_gem_instance_apply_failed_ack);
      }
      player.instanceManager.setCurInstanceId(req.Id, req.RewardType);
      return session!.encodeMsg(NetMsgId.char_gem_instance_apply_succeed_ack);
    },
  });

  handlers.set(NetMsgId.char_gem_instance_settle_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const data = deps.gameData?.charGemInstanceDataTable.get(player.instanceManager.curInstanceId);
      if (!data || !player.instanceManager.hasEnergy(data)) {
        return session!.encodeMsg(NetMsgId.char_gem_instance_settle_failed_ack);
      }
      const req = decodeMessage(CharGemInstanceSettleReqSchema, message);
      const changes = player.instanceManager.settleInstance(
        data,
        QuestCondition.CharGemInstanceClearTotal,
        player.progress.charGemLog,
        'charGemLog',
        req.Star
      );
      const settleData = changes.extraData as InstanceSettleData;
      if (req.Events) player.achievementManager.handleClientEvents(req.Events);
      return session!.encodeMessage(
        NetMsgId.char_gem_instance_settle_succeed_ack,
        CharGemInstanceSettleRespSchema,
        create(CharGemInstanceSettleRespSchema, {
          Exp: settleData.exp,
          ThreeStar: req.Star === 7,
          Change: changes.toProto(),
          AwardItems: toItemTplProtos(settleData.rewards),
          FirstItems: toItemTplProtos(settleData.firstRewards),
        })
      );
    },
  });

  handlers.set(NetMsgId.char_gem_instance_sweep_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(CharGemInstanceSweepReqSchema, message);
      const data = deps.gameData?.charGemInstanceDataTable.get(req.Id);
      if (!data) {
        return session!.encodeMsg(NetMsgId.char_gem_instance_sweep_failed_ack);
      }
      if (data.DropId > 0 && !data.getRewardGroup(req.RewardType, deps.gameData!)) {
        return session!.encodeMsg(NetMsgId.char_gem_instance_sweep_failed_ack);
      }
      const change = player.instanceManager.sweepInstance(
        data,
        QuestCondition.CharGemInstanceClearTotal,
        player.progress.charGemLog,
        req.RewardType,
        req.Times
      );
      if (!change) {
        return session!.encodeMsg(NetMsgId.char_gem_instance_sweep_failed_ack);
      }
      const list = (change.extraData as ItemParamMap[] | null) ?? [];
      return session!.encodeMessage(
        NetMsgId.char_gem_instance_sweep_succeed_ack,
        CharGemInstanceSweepRespSchema,
        create(CharGemInstanceSweepRespSchema, {
          Change: change.toProto(),
          Rewards: list.map((rewards) =>
            create(CharGemInstanceSweepRewardSchema, {
              Exp: data.getEnergyConsume(),
              AwardItems: toItemTplProtos(rewards),
            })
          ),
        })
      );
    },
  });

  // Week boss
  handlers.set(NetMsgId.week_boss_apply_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(WeekBossApplyReqSchema, message);
      const data = deps.gameData?.weekBossLevelDataTable.get(req.Id);
      if (!data || !player.instanceManager.hasEnergy(data)) {
        return session!.encodeMsg(NetMsgId.week_boss_apply_failed_ack);
      }
      player.instanceManager.setCurInstanceId(req.Id);
      return session!.encodeMsg(NetMsgId.week_boss_apply_succeed_ack);
    },
  });

  handlers.set(NetMsgId.week_boss_settle_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const data = deps.gameData?.weekBossLevelDataTable.get(player.instanceManager.curInstanceId);
      if (!data || !player.instanceManager.hasEnergy(data)) {
        return session!.encodeMsg(NetMsgId.week_boss_settle_failed_ack);
      }
      const req = decodeMessage(WeekBossSettleReqSchema, message);
      const changes = player.instanceManager.settleWeekly(data, req.Result);
      const settleData = changes.extraData as InstanceSettleData;
      if (req.Events) player.achievementManager.handleClientEvents(req.Events);
      return session!.encodeMessage(
        NetMsgId.week_boss_settle_succeed_ack,
        WeekBossLevelSettleRespSchema,
        create(WeekBossLevelSettleRespSchema, {
          First: settleData.isFirst,
          Change: changes.toProto(),
          AwardItems: toItemTplProtos(settleData.rewards),
          FirstItems: toItemTplProtos(settleData.firstRewards),
        })
      );
    },
  });

  handlers.set(NetMsgId.week_boss_sweep_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(WeekBossSweepReqSchema, message);
      const data = deps.gameData?.weekBossLevelDataTable.get(req.Id);
      if (!data) {
        return session!.encodeMsg(NetMsgId.week_boss_sweep_failed_ack);
      }
      const change = player.instanceManager.sweepWeekly(data, req.Times);
      if (!change) {
        return session!.encodeMsg(NetMsgId.week_boss_sweep_failed_ack);
      }
      if (req.Events) player.achievementManager.handleClientEvents(req.Events);
      const list = (change.extraData as ItemParamMap[] | null) ?? [];
      return session!.encodeMessage(
        NetMsgId.week_boss_sweep_succeed_ack,
        WeekBossSweepRespSchema,
        create(WeekBossSweepRespSchema, {
          Change: change.toProto(),
          Rewards: list.map((rewards) =>
            create(WeekBossSweepRewardsSchema, {
              AwardItems: toItemTplProtos(rewards),
            })
          ),
        })
      );
    },
  });
}
