import { create } from '@bufbuild/protobuf';
import type { GachaModule } from '@nebula/game';
import { GachaBannerInfo, GachaMode } from '@nebula/game';
import type { GameData } from '@nebula/model';
import { NetMsgId, decodeMessage } from '@nebula/proto';
import { GachaHistoriesSchema } from '@nebula/proto/gen/GachaHistoriesOuterClass_pb';
import { GachaInformationRespSchema } from '@nebula/proto/gen/GachaInformation_pb';
import { GachaNewbieInfoRespSchema } from '@nebula/proto/gen/GachaNewbieInfoOuterClass_pb';
import { GachaNewbieObtainReqSchema } from '@nebula/proto/gen/GachaNewbieObtain_pb';
import { GachaNewbieSaveReqSchema } from '@nebula/proto/gen/GachaNewbieSave_pb';
import { GachaNewbieSpinRespSchema } from '@nebula/proto/gen/GachaNewbieSpin_pb';
import { GachaSpinReqSchema, GachaSpinRespSchema } from '@nebula/proto/gen/GachaSpin_pb';
import { ChangeInfoSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { getCurrentServerTime } from '@nebula/shared';
import { getPlayer } from './helpers';
import type { NetHandler } from './types';

export interface GachaHandlerDeps {
  readonly gameData?: GameData;
  readonly gachaModule?: GachaModule;
}

export function registerGachaHandlers(handlers: Map<number, NetHandler>, deps: GachaHandlerDeps): void {
  handlers.set(NetMsgId.gacha_information_req, {
    handle(session) {
      const player = getPlayer(session);
      const infos = [];
      if (deps.gameData) {
        const now = getCurrentServerTime();
        for (const data of deps.gameData.gachaDataTable) {
          if (!data.isActiveAt(now)) continue;
          const bannerInfo = player.gachaManager.findBannerInfo(data.Id) ?? new GachaBannerInfo(data.Id);
          const pityState = player.gachaManager.findPityState(data.StorageId);
          infos.push(bannerInfo.toProto(pityState, deps.gameData));
        }
      }
      return session!.encodeMessage(
        NetMsgId.gacha_information_succeed_ack,
        GachaInformationRespSchema,
        create(GachaInformationRespSchema, { Information: infos })
      );
    },
  });

  handlers.set(NetMsgId.gacha_spin_req, {
    handle(session, message) {
      const req = decodeMessage(GachaSpinReqSchema, message);
      const amount = GachaMode.getAmountByMode(req.Mode);
      if (amount === null || !deps.gachaModule || !deps.gameData) {
        return session!.encodeMsg(NetMsgId.gacha_spin_failed_ack);
      }
      const result = deps.gachaModule.spin(getPlayer(session), req.Id, amount);
      if (!result) {
        return session!.encodeMsg(NetMsgId.gacha_spin_failed_ack);
      }
      const gachaData = deps.gameData.gachaDataTable.get(req.Id);
      return session!.encodeMessage(
        NetMsgId.gacha_spin_succeed_ack,
        GachaSpinRespSchema,
        result.toSpinResp(gachaData, deps.gameData)
      );
    },
  });

  handlers.set(NetMsgId.gacha_histories_req, {
    async handle(session, message) {
      const req = decodeMessage(UI32Schema, message);
      if (!deps.gachaModule) {
        return session!.encodeMsg(NetMsgId.gacha_histories_failed_ack);
      }
      const logs = await deps.gachaModule.getHistories(getPlayer(session).uid, req.Value);
      if (logs === null) {
        return session!.encodeMsg(NetMsgId.gacha_histories_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.gacha_histories_succeed_ack,
        GachaHistoriesSchema,
        create(GachaHistoriesSchema, { List: logs.map((l) => l.toProto()) })
      );
    },
  });

  handlers.set(NetMsgId.gacha_reward_get_req, {
    handle(session, message) {
      const req = decodeMessage(UI32Schema, message);
      const change = deps.gachaModule?.recvReward(getPlayer(session), req.Value) ?? null;
      if (!change) {
        return session!.encodeMsg(NetMsgId.gacha_reward_get_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.gacha_reward_get_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.gacha_guarantee_reward_receive_req, {
    handle(session, message) {
      const req = decodeMessage(UI32Schema, message);
      const change = deps.gachaModule?.recvGuarantee(getPlayer(session), req.Value) ?? null;
      if (!change) {
        return session!.encodeMsg(NetMsgId.gacha_guarantee_reward_receive_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.gacha_guarantee_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.gacha_newbie_info_req, {
    handle(session) {
      const list = deps.gachaModule?.listNewbieInfos(getPlayer(session)) ?? [];
      return session!.encodeMessage(
        NetMsgId.gacha_newbie_info_succeed_ack,
        GachaNewbieInfoRespSchema,
        create(GachaNewbieInfoRespSchema, { List: list })
      );
    },
  });

  handlers.set(NetMsgId.gacha_newbie_spin_req, {
    handle(session, message) {
      const req = decodeMessage(GachaSpinReqSchema, message);
      const amount = GachaMode.getAmountByMode(req.Mode);
      if (amount === null || !deps.gachaModule) {
        return session!.encodeMsg(NetMsgId.gacha_newbie_spin_failed_ack);
      }
      const cards = deps.gachaModule.spinNewbie(getPlayer(session), req.Id);
      if (!cards) {
        return session!.encodeMsg(NetMsgId.gacha_newbie_spin_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.gacha_newbie_spin_succeed_ack,
        GachaNewbieSpinRespSchema,
        create(GachaNewbieSpinRespSchema, { Cards: cards })
      );
    },
  });

  handlers.set(NetMsgId.gacha_newbie_save_req, {
    handle(session, message) {
      const req = decodeMessage(GachaNewbieSaveReqSchema, message);
      // Note: Idx is optional in proto2; pass null when absent so saveNewbie appends a new slot.
      const hasIdx = Object.prototype.hasOwnProperty.call(req, 'Idx') && req.Idx !== undefined;
      const indexArg = hasIdx ? req.Idx : null;
      if (req.Id < 0 || (indexArg !== null && indexArg < 0) || !deps.gachaModule) {
        return session!.encodeMsg(NetMsgId.gacha_newbie_save_failed_ack);
      }
      const ok = deps.gachaModule.saveNewbie(getPlayer(session), req.Id, indexArg);
      return session!.encodeMsg(
        ok ? NetMsgId.gacha_newbie_save_succeed_ack : NetMsgId.gacha_newbie_save_failed_ack
      );
    },
  });

  handlers.set(NetMsgId.gacha_newbie_obtain_req, {
    handle(session, message) {
      const req = decodeMessage(GachaNewbieObtainReqSchema, message);
      if (req.Id < 0 || req.Idx < 0 || !deps.gachaModule) {
        return session!.encodeMsg(NetMsgId.gacha_newbie_obtain_failed_ack);
      }
      const change = deps.gachaModule.obtainNewbie(getPlayer(session), req.Id, req.Idx);
      if (!change) {
        return session!.encodeMsg(NetMsgId.gacha_newbie_obtain_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.gacha_newbie_obtain_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });
}
