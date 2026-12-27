import { create } from '@bufbuild/protobuf';
import { GachaBannerInfo, GachaMode } from '@nebula/game';
import { NetMsgId } from '@nebula/proto';
import { GachaHistoriesSchema } from '@nebula/proto/gen/GachaHistoriesOuterClass_pb';
import { GachaInformationRespSchema } from '@nebula/proto/gen/GachaInformation_pb';
import { GachaNewbieInfoRespSchema } from '@nebula/proto/gen/GachaNewbieInfoOuterClass_pb';
import { GachaNewbieObtainReqSchema } from '@nebula/proto/gen/GachaNewbieObtain_pb';
import { GachaNewbieSaveReqSchema } from '@nebula/proto/gen/GachaNewbieSave_pb';
import { GachaNewbieSpinRespSchema } from '@nebula/proto/gen/GachaNewbieSpin_pb';
import { GachaSpinReqSchema, GachaSpinRespSchema } from '@nebula/proto/gen/GachaSpin_pb';
import { ChangeInfoSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { getCurrentServerTime } from '@nebula/shared';
import type { AppServices } from '../context';
import { onPlayer, type PacketRoute } from '../packet/route';

export function gachaRoutes(deps: AppServices): PacketRoute[] {
  return [
    onPlayer(NetMsgId.gacha_information_req, ({ session, player }) => {
      const infos = [];
      const now = getCurrentServerTime();
      for (const data of deps.gameData.gachaDataTable) {
        if (!data.isActiveAt(now)) continue;
        const bannerInfo = player.gachaManager.findBannerInfo(data.Id) ?? new GachaBannerInfo(data.Id);
        const pityState = player.gachaManager.findPityState(data.StorageId);
        infos.push(bannerInfo.toProto(pityState, deps.gameData));
      }
      return session.encodeMessage(
        NetMsgId.gacha_information_succeed_ack,
        GachaInformationRespSchema,
        create(GachaInformationRespSchema, { Information: infos })
      );
    }),

    onPlayer(NetMsgId.gacha_spin_req, GachaSpinReqSchema, ({ session, player, req }) => {
      const amount = GachaMode.getAmountByMode(req.Mode);
      if (amount === null) {
        return session.encodeMsg(NetMsgId.gacha_spin_failed_ack);
      }
      const result = deps.gachaModule.spin(player, req.Id, amount);
      if (!result) {
        return session.encodeMsg(NetMsgId.gacha_spin_failed_ack);
      }
      const gachaData = deps.gameData.gachaDataTable.get(req.Id);
      return session.encodeMessage(
        NetMsgId.gacha_spin_succeed_ack,
        GachaSpinRespSchema,
        result.toSpinResp(gachaData, deps.gameData)
      );
    }),

    onPlayer(NetMsgId.gacha_histories_req, UI32Schema, async ({ session, player, req }) => {
      const logs = await deps.gachaModule.getHistories(player.uid, req.Value);
      if (logs === null) {
        return session.encodeMsg(NetMsgId.gacha_histories_failed_ack);
      }
      return session.encodeMessage(
        NetMsgId.gacha_histories_succeed_ack,
        GachaHistoriesSchema,
        create(GachaHistoriesSchema, { List: logs.map((l) => l.toProto()) })
      );
    }),

    onPlayer(NetMsgId.gacha_reward_get_req, UI32Schema, ({ session, player, req }) => {
      const change = deps.gachaModule.recvReward(player, req.Value);
      if (!change) {
        return session.encodeMsg(NetMsgId.gacha_reward_get_failed_ack);
      }
      return session.encodeMessage(NetMsgId.gacha_reward_get_succeed_ack, ChangeInfoSchema, change.toProto());
    }),

    onPlayer(NetMsgId.gacha_guarantee_reward_receive_req, UI32Schema, ({ session, player, req }) => {
      const change = deps.gachaModule.recvGuarantee(player, req.Value);
      if (!change) {
        return session.encodeMsg(NetMsgId.gacha_guarantee_reward_receive_failed_ack);
      }
      return session.encodeMessage(
        NetMsgId.gacha_guarantee_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    }),

    onPlayer(NetMsgId.gacha_newbie_info_req, ({ session, player }) => {
      const list = deps.gachaModule.listNewbieInfos(player) ?? [];
      return session.encodeMessage(
        NetMsgId.gacha_newbie_info_succeed_ack,
        GachaNewbieInfoRespSchema,
        create(GachaNewbieInfoRespSchema, { List: list })
      );
    }),

    onPlayer(NetMsgId.gacha_newbie_spin_req, GachaSpinReqSchema, ({ session, player, req }) => {
      const amount = GachaMode.getAmountByMode(req.Mode);
      if (amount === null) {
        return session.encodeMsg(NetMsgId.gacha_newbie_spin_failed_ack);
      }
      const cards = deps.gachaModule.spinNewbie(player, req.Id);
      if (!cards) {
        return session.encodeMsg(NetMsgId.gacha_newbie_spin_failed_ack);
      }
      return session.encodeMessage(
        NetMsgId.gacha_newbie_spin_succeed_ack,
        GachaNewbieSpinRespSchema,
        create(GachaNewbieSpinRespSchema, { Cards: cards })
      );
    }),

    onPlayer(NetMsgId.gacha_newbie_save_req, GachaNewbieSaveReqSchema, ({ session, player, req }) => {
      // Note: Idx is optional in proto2; pass null when absent so saveNewbie appends a new slot.
      const hasIdx = Object.prototype.hasOwnProperty.call(req, 'Idx') && req.Idx !== undefined;
      const indexArg = hasIdx ? req.Idx : null;
      if (req.Id < 0 || (indexArg !== null && indexArg < 0)) {
        return session.encodeMsg(NetMsgId.gacha_newbie_save_failed_ack);
      }
      const ok = deps.gachaModule.saveNewbie(player, req.Id, indexArg);
      return session.encodeMsg(
        ok ? NetMsgId.gacha_newbie_save_succeed_ack : NetMsgId.gacha_newbie_save_failed_ack
      );
    }),

    onPlayer(NetMsgId.gacha_newbie_obtain_req, GachaNewbieObtainReqSchema, ({ session, player, req }) => {
      if (req.Id < 0 || req.Idx < 0) {
        return session.encodeMsg(NetMsgId.gacha_newbie_obtain_failed_ack);
      }
      const change = deps.gachaModule.obtainNewbie(player, req.Id, req.Idx);
      if (!change) {
        return session.encodeMsg(NetMsgId.gacha_newbie_obtain_failed_ack);
      }
      return session.encodeMessage(
        NetMsgId.gacha_newbie_obtain_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    }),
  ];
}
