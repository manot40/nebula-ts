import { create } from '@bufbuild/protobuf';
import { PlayerChangeInfo } from '@nebula/game';
import { NetMsgId, decodeMessage } from '@nebula/proto';
import { EnergyBuyRespSchema } from '@nebula/proto/gen/EnergyBuy_pb';
import { ItemProductReqSchema } from '@nebula/proto/gen/ItemProduct_pb';
import { ItemGrowthReqSchema } from '@nebula/proto/gen/ItemQuickGrowth_pb';
import { ItemUseReqSchema } from '@nebula/proto/gen/ItemUse_pb';
import { ChangeInfoSchema, EnergySchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { getPlayer } from './helpers';
import type { NetHandler } from './types';

export function registerInventoryHandlers(handlers: Map<number, NetHandler>): void {
  handlers.set(NetMsgId.energy_info_req, {
    handle(session) {
      return session!.encodeMessage(
        NetMsgId.energy_info_succeed_ack,
        EnergySchema,
        getPlayer(session).getEnergyProto()
      );
    },
  });

  handlers.set(NetMsgId.energy_buy_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(UI32Schema, message);
      const change = player.inventory.buyEnergy(req.Value);
      if (!change) {
        return session!.encodeMsg(NetMsgId.energy_buy_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.energy_buy_succeed_ack,
        EnergyBuyRespSchema,
        create(EnergyBuyRespSchema, {
          Change: change.toProto(),
          Count: player.energyBuyCount,
        })
      );
    },
  });

  handlers.set(NetMsgId.energy_extract_req, {
    handle(session, message) {
      const req = decodeMessage(UI32Schema, message);
      const change = getPlayer(session).extractEnergyBattery(req.Value);
      if (!change) {
        return session!.encodeMsg(NetMsgId.energy_extract_failed_ack);
      }
      return session!.encodeMessage(NetMsgId.energy_extract_succeed_ack, ChangeInfoSchema, change.toProto());
    },
  });

  handlers.set(NetMsgId.fragments_convert_req, {
    handle(session) {
      const change = getPlayer(session).inventory.convertOverFragments();
      if (!change) {
        return session!.encodeMsg(NetMsgId.fragments_convert_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.fragments_convert_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.gem_convert_req, {
    handle(session, message) {
      const req = decodeMessage(UI32Schema, message);
      if (req.Value <= 0) {
        return session!.encodeMsg(NetMsgId.gem_convert_failed_ack);
      }
      const change = getPlayer(session).inventory.convertStellaniteLuminaToDust(req.Value);
      if (!change) {
        return session!.encodeMsg(NetMsgId.gem_convert_failed_ack);
      }
      return session!.encodeMessage(NetMsgId.gem_convert_succeed_ack, ChangeInfoSchema, change.toProto());
    },
  });

  handlers.set(NetMsgId.item_use_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(ItemUseReqSchema, message);
      if (!req.Use && !req.Pick) {
        return session!.encodeMsg(NetMsgId.item_use_failed_ack);
      }
      const change = new PlayerChangeInfo();
      for (const param of req.Use?.List ?? []) {
        player.inventory.useItem(param.Tid, param.Qty, 0, change);
      }
      for (const param of req.Pick?.List ?? []) {
        player.inventory.useItem(param.Tid, param.Qty, param.SelectTid, change);
      }
      return session!.encodeMessage(NetMsgId.item_use_succeed_ack, ChangeInfoSchema, change.toProto());
    },
  });

  handlers.set(NetMsgId.item_product_req, {
    handle(session, message) {
      const req = decodeMessage(ItemProductReqSchema, message);
      const change = getPlayer(session).inventory.produce(req.Id, req.Num);
      if (change.isEmpty()) {
        return session!.encodeMsg(NetMsgId.item_product_failed_ack);
      }
      return session!.encodeMessage(NetMsgId.item_product_succeed_ack, ChangeInfoSchema, change.toProto());
    },
  });

  handlers.set(NetMsgId.item_quick_growth_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(ItemGrowthReqSchema, message);
      const change = new PlayerChangeInfo();
      for (const item of req.List) {
        if (item.Product) {
          player.inventory.produce(item.Product.Id, item.Product.Num, change);
        }
        for (const pick of item.Pick?.List ?? []) {
          player.inventory.useItem(pick.Tid, pick.Qty, pick.SelectTid, change);
        }
      }
      if (change.isEmpty()) {
        return session!.encodeMsg(NetMsgId.item_quick_growth_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.item_quick_growth_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });
}
