import { create } from '@bufbuild/protobuf';
import { NetMsgId } from '@nebula/proto';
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
import type { AppServices } from '../context';
import { onPlayer, type PacketRoute } from '../packet/route';

export function playerProfileRoutes(deps: AppServices): PacketRoute[] {
  return [
    onPlayer(NetMsgId.player_name_edit_req, PlayerNameEditReqSchema, ({ session, player, req }) => {
      const ok = player.editName(req.Name);
      return session.encodeMsg(
        ok ? NetMsgId.player_name_edit_succeed_ack : NetMsgId.player_name_edit_failed_ack
      );
    }),

    onPlayer(NetMsgId.player_gender_edit_req, ({ session, player }) => {
      player.editGender();
      return session.encodeMsg(NetMsgId.player_gender_edit_succeed_ack);
    }),

    onPlayer(
      NetMsgId.player_signature_edit_req,
      PlayerSignatureEditReqSchema,
      async ({ session, player, req }) => {
        if (!req.Signature) {
          return session.encodeMsg(NetMsgId.player_signature_edit_failed_ack);
        }

        if (req.Signature.startsWith('!') || req.Signature.startsWith('/')) {
          const result = await deps.commandManager.invoke(player, req.Signature);
          return session.encodeMessage(
            NetMsgId.player_signature_edit_failed_ack,
            ErrorSchema,
            create(ErrorSchema, {
              Code: PlayerErrorCode.ErrConfig,
              Arguments: [`\nCommand Result: ${result.message}`],
            })
          );
        }

        player.editSignature(req.Signature);
        return session.encodeMsg(NetMsgId.player_signature_edit_succeed_ack);
      }
    ),

    onPlayer(NetMsgId.player_title_edit_req, PlayerTitleEditReqSchema, ({ session, player, req }) => {
      const ok = player.editTitle(req.TitlePrefix, req.TitleSuffix);
      return session.encodeMsg(
        ok ? NetMsgId.player_title_edit_succeed_ack : NetMsgId.player_title_edit_failed_ack
      );
    }),

    onPlayer(NetMsgId.player_head_icon_info_req, ({ session, player }) => {
      const icons = [...player.inventory.getAllHeadIcons()];
      return session.encodeMessage(
        NetMsgId.player_head_icon_info_succeed_ack,
        PlayerHeadIconInfoRespSchema,
        create(PlayerHeadIconInfoRespSchema, { List: icons })
      );
    }),

    onPlayer(NetMsgId.player_head_icon_set_req, PlayerHeadIconSetReqSchema, ({ session, player, req }) => {
      const ok = player.editHeadIcon(req.HeadIcon, req.AvatarFrame);
      return session.encodeMsg(
        ok ? NetMsgId.player_head_icon_set_succeed_ack : NetMsgId.player_head_icon_set_failed_ack
      );
    }),

    onPlayer(NetMsgId.player_avatar_frame_info_req, ({ session, player }) => {
      const frames = [...player.inventory.getAllAvatarFrames()];
      return session.encodeMessage(
        NetMsgId.player_avatar_frame_info_succeed_ack,
        UI32SSchema,
        create(UI32SSchema, { Values: frames })
      );
    }),

    onPlayer(NetMsgId.player_skin_show_req, PlayerSkinShowReqSchema, ({ session, player, req }) => {
      const ok = player.setSkin(req.SkinId);
      return session.encodeMsg(
        ok ? NetMsgId.player_skin_show_succeed_ack : NetMsgId.player_skin_show_failed_ack
      );
    }),

    onPlayer(NetMsgId.player_chars_show_req, PlayerCharsShowReqSchema, ({ session, player, req }) => {
      const ok = player.setShowChars(req.CharIds);
      return session.encodeMsg(
        ok ? NetMsgId.player_chars_show_succeed_ack : NetMsgId.player_chars_show_failed_ack
      );
    }),

    onPlayer(NetMsgId.player_honor_edit_req, PlayerHonorEditReqSchema, ({ session, player, req }) => {
      if (!player.setHonor(req.List)) {
        return session.encodeMsg(NetMsgId.player_honor_edit_failed_ack);
      }
      player.addNextPackage(
        NetMsgId.honor_change_notify,
        HonorChangeNotifySchema,
        create(HonorChangeNotifySchema, { Honors: player.honor.map((id) => player.getHonorInfo(id)) })
      );
      return session.encodeMessage(NetMsgId.player_honor_edit_succeed_ack, NilSchema, create(NilSchema, {}));
    }),

    onPlayer(NetMsgId.player_board_set_req, PlayerBoardSetReqSchema, ({ session, player, req }) => {
      const ok = player.setBoard(req.Ids);
      return session.encodeMsg(
        ok ? NetMsgId.player_board_set_succeed_ack : NetMsgId.player_board_set_failed_ack
      );
    }),

    onPlayer(NetMsgId.player_music_set_req, UI32SSchema, ({ session, player, req }) => {
      const ok = player.setMusicList(req.Values);
      return session.encodeMsg(
        ok ? NetMsgId.player_music_set_succeed_ack : NetMsgId.player_music_set_failed_ack
      );
    }),

    onPlayer(NetMsgId.player_world_class_advance_req, ({ session, player }) => {
      const change = player.advanceWorldClass();
      if (!change) {
        return session.encodeMsg(NetMsgId.player_world_class_advance_failed_ack);
      }
      return session.encodeMessage(
        NetMsgId.player_world_class_advance_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    }),

    onPlayer(
      NetMsgId.player_world_class_reward_receive_req,
      PlayerWorldClassRewardReqSchema,
      ({ session, player, req }) => {
        const change = player.receiveWorldClassReward(req.ClassX);
        if (!change) {
          return session.encodeMsg(NetMsgId.player_world_class_reward_receive_failed_ack);
        }
        return session.encodeMessage(
          NetMsgId.player_world_class_reward_receive_succeed_ack,
          ChangeInfoSchema,
          change.toProto()
        );
      }
    ),

    onPlayer(NetMsgId.dictionary_reward_receive_req, DictRewardReqSchema, ({ session, player, req }) => {
      const change = player.claimDictionaryReward(req.TabId, req.Index);
      if (!change) {
        return session.encodeMsg(NetMsgId.dictionary_reward_receive_failed_ack);
      }
      return session.encodeMessage(
        NetMsgId.dictionary_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    }),

    onPlayer(NetMsgId.player_formation_req, PlayerFormationReqSchema, ({ session, player, req }) => {
      if (!req.Formation) {
        return session.encodeMsg(NetMsgId.player_formation_failed_ack);
      }
      const ok = player.formations.updateFormation(req.Formation);
      return session.encodeMsg(
        ok ? NetMsgId.player_formation_succeed_ack : NetMsgId.player_formation_failed_ack
      );
    }),
  ];
}
