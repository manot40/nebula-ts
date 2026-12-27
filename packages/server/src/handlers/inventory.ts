import { create } from '@bufbuild/protobuf';
import { PlayerChangeInfo } from '@nebula/game';
import { NetMsgId } from '@nebula/proto';
import { EnergyBuyRespSchema } from '@nebula/proto/gen/EnergyBuy_pb';
import { ItemProductReqSchema } from '@nebula/proto/gen/ItemProduct_pb';
import { ItemGrowthReqSchema } from '@nebula/proto/gen/ItemQuickGrowth_pb';
import { ItemUseReqSchema } from '@nebula/proto/gen/ItemUse_pb';
import { ChangeInfoSchema, EnergySchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { onPlayer, type PacketRoute } from '../packet/route';

export const inventoryRoutes: readonly PacketRoute[] = [
  onPlayer(NetMsgId.energy_info_req, ({ session, player }) =>
    session.encodeMessage(NetMsgId.energy_info_succeed_ack, EnergySchema, player.getEnergyProto())
  ),

  onPlayer(NetMsgId.energy_buy_req, UI32Schema, ({ session, player, req }) => {
    const change = player.inventory.buyEnergy(req.Value);
    if (!change) {
      return session.encodeMsg(NetMsgId.energy_buy_failed_ack);
    }
    return session.encodeMessage(
      NetMsgId.energy_buy_succeed_ack,
      EnergyBuyRespSchema,
      create(EnergyBuyRespSchema, {
        Change: change.toProto(),
        Count: player.energyBuyCount,
      })
    );
  }),

  onPlayer(NetMsgId.energy_extract_req, UI32Schema, ({ session, player, req }) => {
    const change = player.extractEnergyBattery(req.Value);
    if (!change) {
      return session.encodeMsg(NetMsgId.energy_extract_failed_ack);
    }
    return session.encodeMessage(NetMsgId.energy_extract_succeed_ack, ChangeInfoSchema, change.toProto());
  }),

  onPlayer(NetMsgId.fragments_convert_req, ({ session, player }) => {
    const change = player.inventory.convertOverFragments();
    if (!change) {
      return session.encodeMsg(NetMsgId.fragments_convert_failed_ack);
    }
    return session.encodeMessage(NetMsgId.fragments_convert_succeed_ack, ChangeInfoSchema, change.toProto());
  }),

  onPlayer(NetMsgId.gem_convert_req, UI32Schema, ({ session, player, req }) => {
    if (req.Value <= 0) {
      return session.encodeMsg(NetMsgId.gem_convert_failed_ack);
    }
    const change = player.inventory.convertStellaniteLuminaToDust(req.Value);
    if (!change) {
      return session.encodeMsg(NetMsgId.gem_convert_failed_ack);
    }
    return session.encodeMessage(NetMsgId.gem_convert_succeed_ack, ChangeInfoSchema, change.toProto());
  }),

  onPlayer(NetMsgId.item_use_req, ItemUseReqSchema, ({ session, player, req }) => {
    const change = new PlayerChangeInfo();
    for (const param of req.Use?.List ?? []) {
      player.inventory.useItem(param.Tid, param.Qty, 0, change);
    }
    for (const param of req.Pick?.List ?? []) {
      player.inventory.useItem(param.Tid, param.Qty, param.SelectTid, change);
    }
    return session.encodeMessage(NetMsgId.item_use_succeed_ack, ChangeInfoSchema, change.toProto());
  }),

  onPlayer(NetMsgId.item_product_req, ItemProductReqSchema, ({ session, player, req }) => {
    const change = player.inventory.produce(req.Id, req.Num);
    if (change.isEmpty()) {
      return session.encodeMsg(NetMsgId.item_product_failed_ack);
    }
    return session.encodeMessage(NetMsgId.item_product_succeed_ack, ChangeInfoSchema, change.toProto());
  }),

  onPlayer(NetMsgId.item_quick_growth_req, ItemGrowthReqSchema, ({ session, player, req }) => {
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
      return session.encodeMsg(NetMsgId.item_quick_growth_failed_ack);
    }
    return session.encodeMessage(NetMsgId.item_quick_growth_succeed_ack, ChangeInfoSchema, change.toProto());
  }),
];
