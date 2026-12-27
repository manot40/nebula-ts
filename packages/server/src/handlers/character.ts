import { create } from '@bufbuild/protobuf';
import type { CharacterGem } from '@nebula/game';
import { NetMsgId } from '@nebula/proto';
import { CharAdvanceAutoReqSchema, CharAdvanceAutoRespSchema } from '@nebula/proto/gen/CharAdvanceAuto_pb';
import {
  CharAffinityGiftSendReqSchema,
  CharAffinityGiftSendRespSchema,
} from '@nebula/proto/gen/CharAffinityGiftSend_pb';
import {
  CharAffinityQuestRewardReceiveReqSchema,
  CharAffinityQuestRewardReceiveRespSchema,
} from '@nebula/proto/gen/CharAffinityQusetRewardReceive_pb';
import { CharArchiveRewardReceiveReqSchema } from '@nebula/proto/gen/CharArchive_pb';
import { CharGemEquipGemReqSchema } from '@nebula/proto/gen/CharGemEquipGem_pb';
import { CharGemGenerateReqSchema, CharGemGenerateRespSchema } from '@nebula/proto/gen/CharGemGenerate_pb';
import { CharGemRefreshReqSchema, CharGemRefreshRespSchema } from '@nebula/proto/gen/CharGemRefresh_pb';
import { CharGemRenamePresetReqSchema } from '@nebula/proto/gen/CharGemRenamePreset_pb';
import { CharGemReplaceAttributeReqSchema } from '@nebula/proto/gen/CharGemReplaceAttribute_pb';
import { CharGemUpdateGemLockStatusReqSchema } from '@nebula/proto/gen/CharGemUpdateGemLockStatus_pb';
import { CharGemOverlockReqSchema } from '@nebula/proto/gen/CharGemUseOverlock_pb';
import { CharGemOverlockRevertReqSchema } from '@nebula/proto/gen/CharGemUseOverlockRevert_pb';
import { CharGemUsePresetReqSchema } from '@nebula/proto/gen/CharGemUsePreset_pb';
import { CharSkillUpgradeReqSchema } from '@nebula/proto/gen/CharSkillUpgrade_pb';
import { CharSkinSetReqSchema } from '@nebula/proto/gen/CharSkinSet_pb';
import { CharUpgradeReqSchema, CharUpgradeRespSchema } from '@nebula/proto/gen/CharUpgrade_pb';
import { ChangeInfoSchema, ErrorSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { TalentGroupUnlockRespSchema } from '@nebula/proto/gen/TalentGroupUnlock_pb';
import { NebulaError } from '@nebula/shared';
import { itemParamsFromTemplates } from './helpers';
import type { AppServices } from '../context';
import { onPlayer, type PacketRoute } from '../packet/route';

function errorProto(err: NebulaError) {
  return create(ErrorSchema, { Code: err.code, Arguments: [...err.args] });
}

export function characterRoutes(deps: AppServices): PacketRoute[] {
  return [
    onPlayer(NetMsgId.char_upgrade_req, CharUpgradeReqSchema, ({ session, player, req }) => {
      const ch = player.characters.getCharacterById(req.CharId);
      if (!ch) return session.encodeMsg(NetMsgId.char_upgrade_failed_ack);
      const change = ch.upgrade(itemParamsFromTemplates(req.Items));
      if (!change) return session.encodeMsg(NetMsgId.char_upgrade_failed_ack);
      return session.encodeMessage(
        NetMsgId.char_upgrade_succeed_ack,
        CharUpgradeRespSchema,
        create(CharUpgradeRespSchema, {
          Change: change.toProto(),
          Level: ch.level,
          Exp: ch.exp,
        })
      );
    }),

    onPlayer(NetMsgId.char_advance_req, UI32Schema, ({ session, player, req }) => {
      const ch = player.characters.getCharacterById(req.Value);
      if (!ch) return session.encodeMsg(NetMsgId.char_advance_failed_ack);
      const change = ch.advance();
      if (!change) return session.encodeMsg(NetMsgId.char_advance_failed_ack);
      return session.encodeMessage(NetMsgId.char_advance_succeed_ack, ChangeInfoSchema, change.toProto());
    }),

    onPlayer(NetMsgId.char_advance_auto_req, CharAdvanceAutoReqSchema, ({ session, player, req }) => {
      const ch = player.characters.getCharacterById(req.CharId);
      if (!ch) return session.encodeMsg(NetMsgId.char_advance_auto_failed_ack);
      const change = ch.advanceAuto(itemParamsFromTemplates(req.Items));
      if (!change) return session.encodeMsg(NetMsgId.char_advance_auto_failed_ack);
      return session.encodeMessage(
        NetMsgId.char_advance_auto_succeed_ack,
        CharAdvanceAutoRespSchema,
        create(CharAdvanceAutoRespSchema, {
          Change: change.toProto(),
          Level: ch.level,
          Exp: ch.exp,
          Advance: ch.advanceLevel,
        })
      );
    }),

    onPlayer(NetMsgId.char_skill_upgrade_req, CharSkillUpgradeReqSchema, ({ session, player, req }) => {
      const ch = player.characters.getCharacterById(req.CharId);
      if (!ch) return session.encodeMsg(NetMsgId.char_skill_upgrade_failed_ack);
      const change = ch.upgradeSkill(req.Index - 1);
      if (!change) return session.encodeMsg(NetMsgId.char_skill_upgrade_failed_ack);
      return session.encodeMessage(
        NetMsgId.char_skill_upgrade_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    }),

    onPlayer(NetMsgId.char_skin_set_req, CharSkinSetReqSchema, ({ session, player, req }) => {
      const ch = player.characters.getCharacterById(req.CharId);
      if (!ch || !ch.setSkin(req.SkinId)) {
        return session.encodeMsg(NetMsgId.char_skin_set_failed_ack);
      }
      return session.encodeMsg(NetMsgId.char_skin_set_succeed_ack);
    }),

    onPlayer(NetMsgId.char_favorite_set_req, UI32Schema, ({ session, player, req }) => {
      const ch = player.characters.getCharacterById(req.Value);
      if (!ch) return session.encodeMsg(NetMsgId.char_favorite_set_failed_ack);
      ch.favorite = !ch.favorite;
      ch.save();
      return session.encodeMsg(NetMsgId.char_favorite_set_succeed_ack);
    }),

    onPlayer(
      NetMsgId.char_archive_reward_receive_req,
      CharArchiveRewardReceiveReqSchema,
      ({ session, player, req }) => {
        const archive = deps.gameData.characterArchiveDataTable.get(req.ArchiveId);
        if (!archive) return session.encodeMsg(NetMsgId.char_archive_reward_receive_failed_ack);
        const ch = player.characters.getCharacterById(archive.CharacterId);
        if (!ch) return session.encodeMsg(NetMsgId.char_archive_reward_receive_failed_ack);
        const change = ch.recvArchiveReward(archive);
        if (!change) return session.encodeMsg(NetMsgId.char_archive_reward_receive_failed_ack);
        return session.encodeMessage(
          NetMsgId.char_archive_reward_receive_succeed_ack,
          ChangeInfoSchema,
          change.toProto()
        );
      }
    ),

    onPlayer(
      NetMsgId.char_affinity_gift_send_req,
      CharAffinityGiftSendReqSchema,
      ({ session, player, req }) => {
        const ch = player.characters.getCharacterById(req.CharId);
        if (!ch) return session.encodeMsg(NetMsgId.char_affinity_gift_send_failed_ack);
        const change = ch.sendGift(itemParamsFromTemplates(req.Items));
        if (!change) return session.encodeMsg(NetMsgId.char_affinity_gift_send_failed_ack);
        return session.encodeMessage(
          NetMsgId.char_affinity_gift_send_succeed_ack,
          CharAffinityGiftSendRespSchema,
          create(CharAffinityGiftSendRespSchema, {
            Change: change.toProto(),
            Info: ch.getAffinityProto(),
          })
        );
      }
    ),

    onPlayer(
      NetMsgId.char_affinity_quest_reward_receive_req,
      CharAffinityQuestRewardReceiveReqSchema,
      ({ session, player, req }) => {
        const ch = player.characters.getCharacterById(req.CharId);
        if (!ch) return session.encodeMsg(NetMsgId.char_affinity_quest_reward_receive_failed_ack);
        const change = ch.receiveAffinityQuestReward(req.QuestId);
        if (!change) return session.encodeMsg(NetMsgId.char_affinity_quest_reward_receive_failed_ack);
        return session.encodeMessage(
          NetMsgId.char_affinity_quest_reward_receive_succeed_ack,
          CharAffinityQuestRewardReceiveRespSchema,
          create(CharAffinityQuestRewardReceiveRespSchema, {
            Info: ch.getAffinityProto(),
            Change: change.toProto(),
          })
        );
      }
    ),

    onPlayer(NetMsgId.talent_group_unlock_req, UI32Schema, ({ session, player, req }) => {
      const talentGroup = deps.gameData.talentGroupDataTable.get(req.Value);
      if (!talentGroup) return session.encodeMsg(NetMsgId.talent_group_unlock_failed_ack);
      const ch = player.characters.getCharacterById(talentGroup.CharId);
      if (!ch) return session.encodeMsg(NetMsgId.talent_group_unlock_failed_ack);
      const change = ch.unlockTalent(talentGroup);
      if (!change) return session.encodeMsg(NetMsgId.talent_group_unlock_failed_ack);
      const nodes = Array.isArray(change.extraData) ? (change.extraData as number[]) : [];
      return session.encodeMessage(
        NetMsgId.talent_group_unlock_succeed_ack,
        TalentGroupUnlockRespSchema,
        create(TalentGroupUnlockRespSchema, {
          Change: change.toProto(),
          Nodes: nodes,
        })
      );
    }),

    // Gems

    onPlayer(NetMsgId.char_gem_generate_req, CharGemGenerateReqSchema, ({ session, player, req }) => {
      const ch = player.characters.getCharacterById(req.CharId);
      if (!ch) return session.encodeMsg(NetMsgId.char_gem_generate_failed_ack);
      try {
        const change = ch.generateGem(req.SlotId);
        const gem = change.extraData as CharacterGem;
        return session.encodeMessage(
          NetMsgId.char_gem_generate_succeed_ack,
          CharGemGenerateRespSchema,
          create(CharGemGenerateRespSchema, {
            ChangeInfo: change.toProto(),
            CharGem: gem.toProto(),
          })
        );
      } catch (error) {
        if (error instanceof NebulaError) {
          return session.encodeMessage(NetMsgId.char_gem_generate_failed_ack, ErrorSchema, errorProto(error));
        }
        throw error;
      }
    }),

    onPlayer(NetMsgId.char_gem_equip_gem_req, CharGemEquipGemReqSchema, ({ session, player, req }) => {
      const ch = player.characters.getCharacterById(req.CharId);
      if (!ch || !ch.equipGem(req.PresetId, req.SlotId, req.GemIndex)) {
        return session.encodeMsg(NetMsgId.char_gem_equip_gem_failed_ack);
      }
      return session.encodeMsg(NetMsgId.char_gem_equip_gem_succeed_ack);
    }),

    onPlayer(NetMsgId.char_gem_refresh_req, CharGemRefreshReqSchema, ({ session, player, req }) => {
      const ch = player.characters.getCharacterById(req.CharId);
      if (!ch) return session.encodeMsg(NetMsgId.char_gem_refresh_failed_ack);
      try {
        const change = ch.refreshGem(req.SlotId, req.GemIndex, req.LockAttrs);
        if (!change) return session.encodeMsg(NetMsgId.char_gem_refresh_failed_ack);
        const gem = change.extraData as CharacterGem;
        return session.encodeMessage(
          NetMsgId.char_gem_refresh_succeed_ack,
          CharGemRefreshRespSchema,
          create(CharGemRefreshRespSchema, {
            ChangeInfo: change.toProto(),
            Attributes: [...gem.alterAttributes],
            OverlockCount: [...gem.alterOverlock],
          })
        );
      } catch (error) {
        if (error instanceof NebulaError) {
          return session.encodeMessage(NetMsgId.char_gem_refresh_failed_ack, ErrorSchema, errorProto(error));
        }
        throw error;
      }
    }),

    onPlayer(
      NetMsgId.char_gem_replace_attribute_req,
      CharGemReplaceAttributeReqSchema,
      ({ session, player, req }) => {
        const ch = player.characters.getCharacterById(req.CharId);
        if (!ch || !ch.replaceGemAttributes(req.SlotId, req.GemIndex)) {
          return session.encodeMsg(NetMsgId.char_gem_replace_attribute_failed_ack);
        }
        return session.encodeMsg(NetMsgId.char_gem_replace_attribute_succeed_ack);
      }
    ),

    onPlayer(
      NetMsgId.char_gem_update_gem_lock_status_req,
      CharGemUpdateGemLockStatusReqSchema,
      ({ session, player, req }) => {
        const ch = player.characters.getCharacterById(req.CharId);
        if (!ch || !ch.lockGem(req.SlotId, req.GemIndex, req.Lock)) {
          return session.encodeMsg(NetMsgId.char_gem_update_gem_lock_status_failed_ack);
        }
        return session.encodeMsg(NetMsgId.char_gem_update_gem_lock_status_succeed_ack);
      }
    ),

    onPlayer(NetMsgId.char_gem_use_preset_req, CharGemUsePresetReqSchema, ({ session, player, req }) => {
      const ch = player.characters.getCharacterById(req.CharId);
      if (!ch || !ch.setCurrentGemPreset(req.PresetId)) {
        return session.encodeMsg(NetMsgId.char_gem_use_preset_failed_ack);
      }
      return session.encodeMsg(NetMsgId.char_gem_use_preset_succeed_ack);
    }),

    onPlayer(
      NetMsgId.char_gem_rename_preset_req,
      CharGemRenamePresetReqSchema,
      ({ session, player, req }) => {
        const ch = player.characters.getCharacterById(req.CharId);
        if (!ch || !ch.renameGemPreset(req.PresetId, req.NewName)) {
          return session.encodeMsg(NetMsgId.char_gem_rename_preset_failed_ack);
        }
        return session.encodeMsg(NetMsgId.char_gem_rename_preset_succeed_ack);
      }
    ),

    onPlayer(NetMsgId.char_gem_overlock_req, CharGemOverlockReqSchema, ({ session, player, req }) => {
      const ch = player.characters.getCharacterById(req.CharId);
      if (!ch) return session.encodeMsg(NetMsgId.char_gem_overlock_failed_ack);
      const change = ch.overlockGem(req.SlotId, req.GemIndex, req.AttrIndex);
      if (!change) return session.encodeMsg(NetMsgId.char_gem_overlock_failed_ack);
      return session.encodeMessage(
        NetMsgId.char_gem_overlock_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    }),

    onPlayer(
      NetMsgId.char_gem_overlock_revert_req,
      CharGemOverlockRevertReqSchema,
      ({ session, player, req }) => {
        const ch = player.characters.getCharacterById(req.CharId);
        if (!ch) return session.encodeMsg(NetMsgId.char_gem_overlock_revert_failed_ack);
        const change = ch.revertOverlockGem(req.SlotId, req.GemIndex, req.AttrIndex);
        if (!change) return session.encodeMsg(NetMsgId.char_gem_overlock_revert_failed_ack);
        return session.encodeMessage(
          NetMsgId.char_gem_overlock_revert_succeed_ack,
          ChangeInfoSchema,
          change.toProto()
        );
      }
    ),

    onPlayer(NetMsgId.plot_reward_receive_req, UI32Schema, ({ session, player, req }) => {
      const plot = deps.gameData.plotDataTable.get(req.Value);
      if (!plot) {
        return session.encodeMessage(
          NetMsgId.plot_reward_receive_succeed_ack,
          ChangeInfoSchema,
          create(ChangeInfoSchema)
        );
      }
      const ch = player.characters.getCharacterById(plot.Char);
      if (!ch) {
        return session.encodeMessage(
          NetMsgId.plot_reward_receive_succeed_ack,
          ChangeInfoSchema,
          create(ChangeInfoSchema)
        );
      }
      const change = ch.recvPlotReward(plot.Id);
      return session.encodeMessage(
        NetMsgId.plot_reward_receive_succeed_ack,
        ChangeInfoSchema,
        change ? change.toProto() : create(ChangeInfoSchema)
      );
    }),
  ];
}
