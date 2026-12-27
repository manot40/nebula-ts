import { create } from '@bufbuild/protobuf';
import { NetMsgId } from '@nebula/proto';
import {
  CharDatingBranchASelectReqSchema,
  CharDatingBranchASelectRespSchema,
} from '@nebula/proto/gen/CharDatingBranchASelect_pb';
import {
  CharDatingBranchBSelectReqSchema,
  CharDatingBranchBSelectRespSchema,
} from '@nebula/proto/gen/CharDatingBranchBSelect_pb';
import { CharDatingEventRewardReceiveReqSchema } from '@nebula/proto/gen/CharDatingEventRewardReceive_pb';
import {
  CharDatingGiftSendReqSchema,
  CharDatingGiftSendRespSchema,
} from '@nebula/proto/gen/CharDatingGiftSend_pb';
import {
  CharDatingLandmarkSelectReqSchema,
  CharDatingLandmarkSelectRespSchema,
} from '@nebula/proto/gen/CharDatingLandmarkSelect_pb';
import {
  PhoneContactsInfoRespSchema,
  PhoneSetDatingTopReqSchema,
  PhoneSetDatingTopRespSchema,
} from '@nebula/proto/gen/PhoneContactsInfo_pb';
import { PhoneContactsReportReqSchema } from '@nebula/proto/gen/PhoneContactsReport_pb';
import { ChangeInfoSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { randomElement } from '@nebula/shared';
import { itemParamsFromTemplates } from './helpers';
import type { AppServices } from '../context';
import { onPlayer, type PacketRoute } from '../packet/route';

export function datingPhoneRoutes(deps: AppServices): PacketRoute[] {
  return [
    onPlayer(
      NetMsgId.char_dating_landmark_select_req,
      CharDatingLandmarkSelectReqSchema,
      ({ session, player, req }) => {
        const ch = player.characters.getCharacterById(req.CharId);
        if (!ch) return session.encodeMsg(NetMsgId.char_dating_landmark_select_failed_ack);
        const game = player.datingManager.selectLandmark(ch, req.LandmarkId);
        if (!game) return session.encodeMsg(NetMsgId.char_dating_landmark_select_failed_ack);
        return session.encodeMessage(
          NetMsgId.char_dating_landmark_select_succeed_ack,
          CharDatingLandmarkSelectRespSchema,
          create(CharDatingLandmarkSelectRespSchema, {
            Info: ch.getAffinityProto(),
            BranchAOptionIds: [...game.branchOptionsA],
            Change: create(ChangeInfoSchema, {}),
          })
        );
      }
    ),

    onPlayer(
      NetMsgId.char_dating_branch_a_select_req,
      CharDatingBranchASelectReqSchema,
      ({ session, player, req }) => {
        const game = player.datingManager.game;
        if (!game || !game.selectDatingBranchA(req.OptionId)) {
          return session.encodeMsg(NetMsgId.char_dating_branch_a_select_failed_ack);
        }
        const landmarkEventIds: number[] = [];
        for (const events of game.landmark.landmarkEvents.values()) {
          const picked = randomElement(events);
          if (picked) landmarkEventIds.push(picked.getId());
        }
        return session.encodeMessage(
          NetMsgId.char_dating_branch_a_select_succeed_ack,
          CharDatingBranchASelectRespSchema,
          create(CharDatingBranchASelectRespSchema, {
            BranchBOptionIds: [...game.branchOptionsB],
            LandmarkEventIds: landmarkEventIds,
          })
        );
      }
    ),

    onPlayer(
      NetMsgId.char_dating_branch_b_select_req,
      CharDatingBranchBSelectReqSchema,
      ({ session, player, req }) => {
        const game = player.datingManager.game;
        if (!game || !game.selectDatingBranchB(req.OptionId)) {
          return session.encodeMsg(NetMsgId.char_dating_branch_b_select_failed_ack);
        }

        const limited = game.landmark.getLimitedEvent(game.character.charId, req.OptionId);
        let charEventId: number;
        if (limited) {
          charEventId = limited.Id;
          if (game.character.addDatingEvent?.(charEventId)) {
            game.character.save?.();
          }
        } else {
          charEventId = game.landmark.getRandomCharacterEventId();
        }
        const resp = create(CharDatingBranchBSelectRespSchema, {
          AfterBranchId: game.landmark.getRandomAfterBranchId(),
          CharacterEventId: charEventId,
          Info: game.character.getAffinityProto?.(),
          Change: create(ChangeInfoSchema, {}),
        });
        player.datingManager.endDatingGame();
        return session.encodeMessage(
          NetMsgId.char_dating_branch_b_select_succeed_ack,
          CharDatingBranchBSelectRespSchema,
          resp
        );
      }
    ),

    onPlayer(
      NetMsgId.char_dating_event_reward_receive_req,
      CharDatingEventRewardReceiveReqSchema,
      ({ session, player, req }) => {
        const ch = player.characters.getCharacterById(req.CharId);
        const eventDef = deps.gameData.datingCharacterEventDataTable.get(req.EventId);
        if (!ch || !eventDef) {
          return session.encodeMsg(NetMsgId.char_dating_event_reward_receive_failed_ack);
        }
        const change = ch.claimDatingEventReward(eventDef);
        if (!change) {
          return session.encodeMsg(NetMsgId.char_dating_event_reward_receive_failed_ack);
        }
        return session.encodeMessage(
          NetMsgId.char_dating_event_reward_receive_succeed_ack,
          ChangeInfoSchema,
          change.toProto()
        );
      }
    ),

    onPlayer(NetMsgId.char_dating_gift_send_req, CharDatingGiftSendReqSchema, ({ session, player, req }) => {
      const game = player.datingManager.game;
      if (!game || game.character.charId !== req.CharId) {
        return session.encodeMsg(NetMsgId.char_dating_gift_send_failed_ack);
      }
      const change = game.character.sendGift?.(itemParamsFromTemplates(req.Items));
      if (!change) {
        return session.encodeMsg(NetMsgId.char_affinity_gift_send_failed_ack);
      }
      return session.encodeMessage(
        NetMsgId.char_dating_gift_send_succeed_ack,
        CharDatingGiftSendRespSchema,
        create(CharDatingGiftSendRespSchema, {
          Change: change.toProto(),
          Info: game.character.getAffinityProto?.(),
        })
      );
    }),

    onPlayer(NetMsgId.phone_contacts_info_req, ({ session, player }) => {
      const list = [];
      const topDatingCharIds: number[] = [];
      for (const ch of player.characters.getCharacterCollection()) {
        list.push(ch.contact.toProto());
        if (ch.contact.datingTop) topDatingCharIds.push(ch.charId);
      }
      return session.encodeMessage(
        NetMsgId.phone_contacts_info_succeed_ack,
        PhoneContactsInfoRespSchema,
        create(PhoneContactsInfoRespSchema, { List: list, TopDatingCharIds: topDatingCharIds })
      );
    }),

    onPlayer(NetMsgId.phone_contacts_report_req, PhoneContactsReportReqSchema, ({ session, player, req }) => {
      const chatDef = deps.gameData.chatDataTable.get(req.ChatId);
      if (!chatDef) return session.encodeMsg(NetMsgId.phone_contacts_report_failed_ack);
      const ch = player.characters.getCharacterById(chatDef.AddressBookId);
      if (!ch) return session.encodeMsg(NetMsgId.phone_contacts_report_failed_ack);
      const change = ch.contact.report(chatDef, req.Process, req.Options, req.End);
      if (!change) return session.encodeMsg(NetMsgId.phone_contacts_report_failed_ack);
      return session.encodeMessage(
        NetMsgId.phone_contacts_report_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    }),

    onPlayer(NetMsgId.phone_contacts_top_req, UI32Schema, ({ session, player, req }) => {
      const ch = player.characters.getCharacterById(req.Value);
      if (!ch) return session.encodeMsg(NetMsgId.phone_contacts_top_failed_ack);
      ch.contact.toggleTop();
      return session.encodeMsg(NetMsgId.phone_contacts_top_succeed_ack);
    }),

    onPlayer(NetMsgId.phone_set_dating_top_req, PhoneSetDatingTopReqSchema, ({ session, player, req }) => {
      const ch = player.characters.getCharacterById(req.CharId);
      if (!ch) return session.encodeMsg(NetMsgId.phone_set_dating_top_failed_ack);
      // shortcut: server does not enforce PhoneChatTopLimit cap (client checks it before sending); add cap check if needed
      ch.contact.setDatingTop(req.IsTop);
      const topDatingCharIds: number[] = [];
      for (const c of player.characters.getCharacterCollection()) {
        if (c.contact.datingTop) topDatingCharIds.push(c.charId);
      }
      return session.encodeMessage(
        NetMsgId.phone_set_dating_top_succeed_ack,
        PhoneSetDatingTopRespSchema,
        create(PhoneSetDatingTopRespSchema, { TopDatingCharIds: topDatingCharIds })
      );
    }),
  ];
}
