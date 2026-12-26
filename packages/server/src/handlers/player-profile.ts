import { create } from '@bufbuild/protobuf';
import { NetMsgId, decodeMessage } from '@nebula/proto';
import { DictRewardReqSchema } from '@nebula/proto/gen/DictionaryRewardReceive_pb';
import { HonorChangeNotifySchema } from '@nebula/proto/gen/Notify_pb';
import { PlayerBoardSetReqSchema } from '@nebula/proto/gen/PlayerBoard_pb';
import { PlayerCharsShowReqSchema } from '@nebula/proto/gen/PlayerCharsShow_pb';
import { PlayerFormationReqSchema } from '@nebula/proto/gen/PlayerFormation_pb';
import { PlayerHeadIconInfoRespSchema } from '@nebula/proto/gen/PlayerHeadInfo_pb';
import { PlayerHeadIconSetReqSchema } from '@nebula/proto/gen/PlayerHeadiconSet_pb';
import { PlayerHonorEditReqSchema } from '@nebula/proto/gen/PlayerHonorEdit_pb';
import { PlayerNameEditReqSchema } from '@nebula/proto/gen/PlayerNameEdit_pb';
import { PlayerSignatureEditReqSchema } from '@nebula/proto/gen/PlayerSignatureEdit_pb';
import { PlayerSkinShowReqSchema } from '@nebula/proto/gen/PlayerSkinShow_pb';
import { PlayerTitleEditReqSchema } from '@nebula/proto/gen/PlayerTitleEdit_pb';
import { PlayerWorldClassRewardReqSchema } from '@nebula/proto/gen/PlayerWorldClassRewardReceive_pb';
import { ChangeInfoSchema, ErrorSchema, NilSchema, UI32SSchema } from '@nebula/proto/gen/Public_pb';
import { PlayerErrorCode } from '@nebula/shared';
import type { CommandManager } from '../context';
import { getPlayer } from './helpers';
import type { NetHandler } from './types';

export interface PlayerProfileHandlerDeps {
  readonly commandManager?: CommandManager;
}

export function registerPlayerProfileHandlers(
  handlers: Map<number, NetHandler>,
  deps: PlayerProfileHandlerDeps
): void {
  handlers.set(NetMsgId.player_name_edit_req, {
    handle(session, message) {
      const req = decodeMessage(PlayerNameEditReqSchema, message);
      const ok = getPlayer(session).editName(req.Name);
      return session!.encodeMsg(
        ok ? NetMsgId.player_name_edit_succeed_ack : NetMsgId.player_name_edit_failed_ack
      );
    },
  });

  handlers.set(NetMsgId.player_gender_edit_req, {
    handle(session) {
      getPlayer(session).editGender();
      return session!.encodeMsg(NetMsgId.player_gender_edit_succeed_ack);
    },
  });

  handlers.set(NetMsgId.player_signature_edit_req, {
    async handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(PlayerSignatureEditReqSchema, message);
      if (!req.Signature) {
        return session!.encodeMsg(NetMsgId.player_signature_edit_failed_ack);
      }

      if (req.Signature.startsWith('!') || req.Signature.startsWith('/')) {
        const result = deps.commandManager
          ? await deps.commandManager.invoke(player, req.Signature)
          : { message: 'Command manager unavailable' };
        return session!.encodeMessage(
          NetMsgId.player_signature_edit_failed_ack,
          ErrorSchema,
          create(ErrorSchema, {
            Code: PlayerErrorCode.ErrConfig,
            Arguments: [`\nCommand Result: ${result.message}`],
          })
        );
      }

      player.editSignature(req.Signature);
      return session!.encodeMsg(NetMsgId.player_signature_edit_succeed_ack);
    },
  });

  handlers.set(NetMsgId.player_title_edit_req, {
    handle(session, message) {
      const req = decodeMessage(PlayerTitleEditReqSchema, message);
      const ok = getPlayer(session).editTitle(req.TitlePrefix, req.TitleSuffix);
      return session!.encodeMsg(
        ok ? NetMsgId.player_title_edit_succeed_ack : NetMsgId.player_title_edit_failed_ack
      );
    },
  });

  handlers.set(NetMsgId.player_head_icon_info_req, {
    handle(session) {
      const icons = [...getPlayer(session).inventory.getAllHeadIcons()];
      return session!.encodeMessage(
        NetMsgId.player_head_icon_info_succeed_ack,
        PlayerHeadIconInfoRespSchema,
        create(PlayerHeadIconInfoRespSchema, { List: icons })
      );
    },
  });

  handlers.set(NetMsgId.player_head_icon_set_req, {
    handle(session, message) {
      const req = decodeMessage(PlayerHeadIconSetReqSchema, message);
      const ok = getPlayer(session).editHeadIcon(req.HeadIcon, req.AvatarFrame);
      return session!.encodeMsg(
        ok ? NetMsgId.player_head_icon_set_succeed_ack : NetMsgId.player_head_icon_set_failed_ack
      );
    },
  });

  handlers.set(NetMsgId.player_avatar_frame_info_req, {
    handle(session) {
      const frames = [...getPlayer(session).inventory.getAllAvatarFrames()];
      return session!.encodeMessage(
        NetMsgId.player_avatar_frame_info_succeed_ack,
        UI32SSchema,
        create(UI32SSchema, { Values: frames })
      );
    },
  });

  handlers.set(NetMsgId.player_skin_show_req, {
    handle(session, message) {
      const req = decodeMessage(PlayerSkinShowReqSchema, message);
      const ok = getPlayer(session).setSkin(req.SkinId);
      return session!.encodeMsg(
        ok ? NetMsgId.player_skin_show_succeed_ack : NetMsgId.player_skin_show_failed_ack
      );
    },
  });

  handlers.set(NetMsgId.player_chars_show_req, {
    handle(session, message) {
      const req = decodeMessage(PlayerCharsShowReqSchema, message);
      const ok = getPlayer(session).setShowChars(req.CharIds);
      return session!.encodeMsg(
        ok ? NetMsgId.player_chars_show_succeed_ack : NetMsgId.player_chars_show_failed_ack
      );
    },
  });

  handlers.set(NetMsgId.player_honor_edit_req, {
    handle(session, message) {
      const player = getPlayer(session);
      const req = decodeMessage(PlayerHonorEditReqSchema, message);
      if (!player.setHonor(req.List)) {
        return session!.encodeMsg(NetMsgId.player_honor_edit_failed_ack);
      }
      player.addNextPackage(
        NetMsgId.honor_change_notify,
        HonorChangeNotifySchema,
        create(HonorChangeNotifySchema, { Honors: player.honor.map((id) => player.getHonorInfo(id)) })
      );
      return session!.encodeMessage(NetMsgId.player_honor_edit_succeed_ack, NilSchema, create(NilSchema, {}));
    },
  });

  handlers.set(NetMsgId.player_board_set_req, {
    handle(session, message) {
      const req = decodeMessage(PlayerBoardSetReqSchema, message);
      const ok = getPlayer(session).setBoard(req.Ids);
      return session!.encodeMsg(
        ok ? NetMsgId.player_board_set_succeed_ack : NetMsgId.player_board_set_failed_ack
      );
    },
  });

  handlers.set(NetMsgId.player_music_set_req, {
    handle(session, message) {
      const req = decodeMessage(UI32SSchema, message);
      const ok = getPlayer(session).setMusicList(req.Values);
      return session!.encodeMsg(
        ok ? NetMsgId.player_music_set_succeed_ack : NetMsgId.player_music_set_failed_ack
      );
    },
  });

  handlers.set(NetMsgId.player_world_class_advance_req, {
    handle(session) {
      const change = getPlayer(session).advanceWorldClass();
      if (!change) {
        return session!.encodeMsg(NetMsgId.player_world_class_advance_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.player_world_class_advance_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.player_world_class_reward_receive_req, {
    handle(session, message) {
      const req = decodeMessage(PlayerWorldClassRewardReqSchema, message);
      const player = getPlayer(session);
      const change = player.receiveWorldClassReward(req.ClassX);
      if (!change) {
        return session!.encodeMsg(NetMsgId.player_world_class_reward_receive_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.player_world_class_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.dictionary_reward_receive_req, {
    handle(session, message) {
      const req = decodeMessage(DictRewardReqSchema, message);
      const change = getPlayer(session).claimDictionaryReward(req.TabId, req.Index);
      if (!change) {
        return session!.encodeMsg(NetMsgId.dictionary_reward_receive_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.dictionary_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    },
  });

  handlers.set(NetMsgId.player_formation_req, {
    handle(session, message) {
      const req = decodeMessage(PlayerFormationReqSchema, message);
      if (!req.Formation) {
        return session!.encodeMsg(NetMsgId.player_formation_failed_ack);
      }
      const ok = getPlayer(session).formations.updateFormation(req.Formation);
      return session!.encodeMsg(
        ok ? NetMsgId.player_formation_succeed_ack : NetMsgId.player_formation_failed_ack
      );
    },
  });
}
