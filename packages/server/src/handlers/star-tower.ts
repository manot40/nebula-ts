import { create, fromBinary } from '@bufbuild/protobuf';
import {
  PlayerChangeInfo,
  type StarTowerBuild,
  type StarTowerGame,
  type StarTowerPotentialPreset,
} from '@nebula/game';
import type { GameData, StarTowerBookFateCardQuestDef } from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import { PotentialPreselectionDeleteReqSchema } from '@nebula/proto/gen/PotentialPreselectionDelete_pb';
import { PotentialPreselectionImportReqSchema } from '@nebula/proto/gen/PotentialPreselectionImport_pb';
import { PotentialPreselectionListSchema } from '@nebula/proto/gen/PotentialPreselectionListOuterClass_pb';
import { PotentialPreselectionNameSetReqSchema } from '@nebula/proto/gen/PotentialPreselectionNameSet_pb';
import { PotentialPreselectionPreferenceSetReqSchema } from '@nebula/proto/gen/PotentialPreselectionPreferenceSet_pb';
import { PotentialPreselectionUpdateReqSchema } from '@nebula/proto/gen/PotentialPreselectionUpdate_pb';
import {
  PotentialPreselectionSchema,
  StarTowerBookCharPotentialBriefSchema,
  StarTowerBookPotentialSchema,
} from '@nebula/proto/gen/PublicStarTower_pb';
import { ChangeInfoSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { StarTowerApplyReqSchema, StarTowerApplyRespSchema } from '@nebula/proto/gen/StarTowerApply_pb';
import { StarTowerBookPotentialGetRespSchema } from '@nebula/proto/gen/StarTowerBookCharPotentialGet_pb';
import { StarTowerBookEventRewardReceiveRespSchema } from '@nebula/proto/gen/StarTowerBookEventRewardReceive_pb';
import { StarTowerBookPotentialBriefListRespSchema } from '@nebula/proto/gen/StarTowerBookPotentialBriefListGet_pb';
import { StarTowerBookPotentialRewardReceiveRespSchema } from '@nebula/proto/gen/StarTowerBookPotentialRewardReceive_pb';
import { StarTowerBuildBriefListGetRespSchema } from '@nebula/proto/gen/StarTowerBuildBriefListGet_pb';
import {
  StarTowerBuildDeleteReqSchema,
  StarTowerBuildDeleteRespSchema,
} from '@nebula/proto/gen/StarTowerBuildDelete_pb';
import {
  StarTowerBuildDetailGetReqSchema,
  StarTowerBuildDetailGetRespSchema,
} from '@nebula/proto/gen/StarTowerBuildDetailGet_pb';
import { StarTowerBuildDiscardReqSchema } from '@nebula/proto/gen/StarTowerBuildDiscard_pb';
import {
  StarTowerBuildGeneratorReqSchema,
  StarTowerBuildGeneratorRespSchema,
} from '@nebula/proto/gen/StarTowerBuildGenerator_pb';
import { StarTowerBuildLockUnlockReqSchema } from '@nebula/proto/gen/StarTowerBuildLockUnlock_pb';
import { StarTowerBuildNameSetReqSchema } from '@nebula/proto/gen/StarTowerBuildNameSet_pb';
import {
  StarTowerBuildNoteModifyReqSchema,
  StarTowerBuildNoteModifyRespSchema,
} from '@nebula/proto/gen/StarTowerBuildNoteModify_pb';
import {
  StarTowerBuildPotentialModifyReqSchema,
  StarTowerBuildPotentialModifyRespSchema,
} from '@nebula/proto/gen/StarTowerBuildPotentialModify_pb';
import { StarTowerBuildPreferenceSetReqSchema } from '@nebula/proto/gen/StarTowerBuildPreferenceSet_pb';
import {
  StarTowerBuildWhetherSaveReqSchema,
  StarTowerBuildWhetherSaveRespSchema,
} from '@nebula/proto/gen/StarTowerBuildWhetherSave_pb';
import { StarTowerGiveUpRespSchema } from '@nebula/proto/gen/StarTowerGiveUp_pb';
import { StarTowerInfoSchema } from '@nebula/proto/gen/PublicStarTower_pb';
import {
  StarTowerInteractReqSchema,
  StarTowerInteractRespSchema,
} from '@nebula/proto/gen/StarTowerInteract_pb';
import { TowerBookFateCardDetailRespSchema } from '@nebula/proto/gen/TowerBookFateCardDetail_pb';
import { TowerBookFateCardRewardReqSchema } from '@nebula/proto/gen/TowerBookFateCardRewardReceive_pb';
import { TowerGrowthDetailRespSchema } from '@nebula/proto/gen/TowerGrowthDetail_pb';
import { TowerGrowthGroupNodeUnlockRespSchema } from '@nebula/proto/gen/TowerGrowthGroupNodeUnlock_pb';
import { TowerVitaEnergyBuyRespSchema } from '@nebula/proto/gen/TowerVitaEnergyBuy_pb';
import { TowerVitaProjectListRespSchema } from '@nebula/proto/gen/TowerVitaProjectList_pb';
import { TowerVitaProjectNameUpdateRepSchema } from '@nebula/proto/gen/TowerVitaProjectNameUpdate_pb';
import { TowerVitaProjectSetRepSchema } from '@nebula/proto/gen/TowerVitaProjectSet_pb';
import { TowerVitaProjectUpdateRepSchema } from '@nebula/proto/gen/TowerVitaProjectUpdate_pb';
import { ItemParamMap, TOWER_COIN_ITEM_ID } from '@nebula/shared';
import type { AppServices } from '../context';
import { onPlayer, type PacketRoute } from '../packet/route';

function isFateCardQuestComplete(
  q: StarTowerBookFateCardQuestDef,
  fateCards: ReadonlySet<number>,
  gameData: GameData
): boolean {
  const params = q.finishParams;
  if (!params || params.length === 0) return false;
  if (q.FinishType === 1) {
    if (params.length < 2) return false;
    const required = params[0]!;
    const bundleId = params[1]!;
    let owned = 0;
    for (const cardId of fateCards) {
      const def = gameData.starTowerBookFateCardDataTable.get(cardId);
      if (def && def.BundleId === bundleId) owned++;
    }
    return owned >= required;
  }
  if (q.FinishType === 2) {
    for (const cardId of params) {
      if (!fateCards.has(cardId)) return false;
    }
    return true;
  }
  return false;
}

/** Registers all 35 StarTower, Tower, and PotentialPreselection packet handlers. */
export function starTowerRoutes(deps: AppServices): PacketRoute[] {
  // Potential Preselection (6)
  return [
    onPlayer(
      NetMsgId.potential_preselection_delete_req,
      PotentialPreselectionDeleteReqSchema,
      ({ session, player, req }) => {
        const mgr = player.starTowerManager;
        const presets = new Set<StarTowerPotentialPreset>();
        for (const id of req.Ids) {
          const preset = mgr.getPresetById(id);
          if (!preset) return session.encodeMsg(NetMsgId.potential_preselection_delete_failed_ack);
          presets.add(preset);
        }
        for (const preset of presets) mgr.deletePreset(preset);
        return session.encodeMsg(NetMsgId.potential_preselection_delete_succeed_ack);
      }
    ),

    onPlayer(
      NetMsgId.potential_preselection_import_req,
      PotentialPreselectionImportReqSchema,
      ({ session, player, req }) => {
        const mgr = player.starTowerManager;
        const preset = mgr.importPreset(req.Name, req.Preference, req.CharPotentials);
        if (!preset) return session.encodeMsg(NetMsgId.potential_preselection_import_failed_ack);
        return session.encodeMessage(
          NetMsgId.potential_preselection_import_succeed_ack,
          PotentialPreselectionSchema,
          preset.toProto()
        );
      }
    ),

    onPlayer(NetMsgId.potential_preselection_list_req, ({ session, player }) => {
      const mgr = player.starTowerManager;
      return session.encodeMessage(
        NetMsgId.potential_preselection_list_succeed_ack,
        PotentialPreselectionListSchema,
        create(PotentialPreselectionListSchema, {
          List: [...mgr.getPresets().values()].map((p) => p.toProto()),
        })
      );
    }),

    onPlayer(
      NetMsgId.potential_preselection_name_set_req,
      PotentialPreselectionNameSetReqSchema,
      ({ session, player, req }) => {
        const preset = player.starTowerManager.getPresetById(req.Id);
        if (!preset) return session.encodeMsg(NetMsgId.potential_preselection_name_set_failed_ack);
        preset.setName(req.Name);
        return session.encodeMsg(NetMsgId.potential_preselection_name_set_succeed_ack);
      }
    ),

    onPlayer(
      NetMsgId.potential_preselection_preference_set_req,
      PotentialPreselectionPreferenceSetReqSchema,
      ({ session, player, req }) => {
        const mgr = player.starTowerManager;
        const checkIn = new Set<StarTowerPotentialPreset>();
        const checkOut = new Set<StarTowerPotentialPreset>();
        for (const id of req.CheckInIds) {
          const preset = mgr.getPresetById(id);
          if (!preset) return session.encodeMsg(NetMsgId.potential_preselection_preference_set_failed_ack);
          checkIn.add(preset);
        }
        for (const id of req.CheckOutIds) {
          const preset = mgr.getPresetById(id);
          if (!preset) return session.encodeMsg(NetMsgId.potential_preselection_preference_set_failed_ack);
          checkOut.add(preset);
        }
        for (const preset of checkIn) preset.setPreference(true);
        for (const preset of checkOut) preset.setPreference(false);
        return session.encodeMsg(NetMsgId.potential_preselection_preference_set_succeed_ack);
      }
    ),

    onPlayer(
      NetMsgId.potential_preselection_update_req,
      PotentialPreselectionUpdateReqSchema,
      ({ session, player, req }) => {
        const preset = player.starTowerManager.getPresetById(req.Id);
        if (!preset) return session.encodeMsg(NetMsgId.potential_preselection_update_failed_ack);
        preset.updatePotentials(req.CharPotentials);
        preset.save();
        return session.encodeMessage(
          NetMsgId.potential_preselection_update_succeed_ack,
          PotentialPreselectionSchema,
          preset.toProto()
        );
      }
    ),

    // StarTower (19)
    onPlayer(NetMsgId.star_tower_apply_req, StarTowerApplyReqSchema, ({ session, player, req }) => {
      const change = player.starTowerManager.apply(req);
      if (!change) return session.encodeMsg(NetMsgId.star_tower_apply_failed_ack);
      const game = change.extraData as StarTowerGame;
      return session.encodeMessage(
        NetMsgId.star_tower_apply_succeed_ack,
        StarTowerApplyRespSchema,
        create(StarTowerApplyRespSchema, {
          LastId: req.Id,
          CoinQty: game.getResCount(TOWER_COIN_ITEM_ID),
          Info: game.toProto(),
          Change: change.toProto(),
        })
      );
    }),

    onPlayer(NetMsgId.star_tower_book_char_potential_get_req, UI32Schema, ({ session, player, req }) => {
      const ch = player.characters.getCharacterById(req.Value);
      const def = deps.gameData.charPotentialDataTable.get(req.Value);
      if (!ch || !def) return session.encodeMsg(NetMsgId.star_tower_book_char_potential_get_failed_ack);

      const allIds = [
        ...def.MasterSpecificPotentialIds,
        ...def.AssistSpecificPotentialIds,
        ...def.CommonPotentialIds,
        ...def.MasterNormalPotentialIds,
        ...def.AssistNormalPotentialIds,
      ];
      const potentials = [];
      for (const potId of allIds) {
        const level = ch.getSeenPotentialLevel(potId);
        if (level > 0) potentials.push(create(StarTowerBookPotentialSchema, { Id: potId, Level: level }));
      }
      return session.encodeMessage(
        NetMsgId.star_tower_book_char_potential_get_succeed_ack,
        StarTowerBookPotentialGetRespSchema,
        create(StarTowerBookPotentialGetRespSchema, {
          Potentials: potentials,
          ReceivedIds: [...ch.receivedPotentialRewards],
        })
      );
    }),

    onPlayer(NetMsgId.star_tower_book_event_reward_receive_req, UI32Schema, ({ session, player, req }) => {
      const change = player.questManager.receiveStarTowerBookEventReward(req.Value);
      if (!change) return session.encodeMsg(NetMsgId.star_tower_book_event_reward_receive_failed_ack);
      const received = Array.isArray(change.extraData) ? (change.extraData as number[]) : [];
      return session.encodeMessage(
        NetMsgId.star_tower_book_event_reward_receive_succeed_ack,
        StarTowerBookEventRewardReceiveRespSchema,
        create(StarTowerBookEventRewardReceiveRespSchema, {
          Change: change.toProto(),
          ReceivedIds: received,
        })
      );
    }),

    onPlayer(NetMsgId.star_tower_book_potential_brief_list_get_req, ({ session, player }) => {
      const chars = [...player.characters.getCharacterCollection()];
      return session.encodeMessage(
        NetMsgId.star_tower_book_potential_brief_list_get_succeed_ack,
        StarTowerBookPotentialBriefListRespSchema,
        create(StarTowerBookPotentialBriefListRespSchema, {
          Infos: chars.map((ch) =>
            create(StarTowerBookCharPotentialBriefSchema, {
              CharId: ch.charId,
              Count: ch.getTotalSeenPotentials(),
            })
          ),
        })
      );
    }),

    onPlayer(NetMsgId.star_tower_book_potential_reward_receive_req, ({ session, player, body }) => {
      const charId = fromBinary(UI32Schema, body).Value;
      let change;
      if (charId > 0) {
        const ch = player.characters.getCharacterById(charId);
        if (!ch) return session.encodeMsg(NetMsgId.star_tower_book_potential_reward_receive_failed_ack);
        change = ch.claimPotentialBookRewards();
      } else {
        change = player.characters.claimAllPotentialBookRewards();
      }
      if (!change) return session.encodeMsg(NetMsgId.star_tower_book_potential_reward_receive_failed_ack);
      const received = Array.isArray(change.extraData) ? (change.extraData as number[]) : [];
      return session.encodeMessage(
        NetMsgId.star_tower_book_potential_reward_receive_succeed_ack,
        StarTowerBookPotentialRewardReceiveRespSchema,
        create(StarTowerBookPotentialRewardReceiveRespSchema, {
          Change: change.toProto(),
          ReceivedIds: received,
        })
      );
    }),

    onPlayer(NetMsgId.star_tower_build_brief_list_get_req, ({ session, player }) => {
      const mgr = player.starTowerManager;
      return session.encodeMessage(
        NetMsgId.star_tower_build_brief_list_get_succeed_ack,
        StarTowerBuildBriefListGetRespSchema,
        create(StarTowerBuildBriefListGetRespSchema, {
          Briefs: [...mgr.getBuilds().values()].map((b) => b.toBriefProto()),
        })
      );
    }),

    onPlayer(
      NetMsgId.star_tower_build_delete_req,
      StarTowerBuildDeleteReqSchema,
      ({ session, player, req }) => {
        let change = new PlayerChangeInfo();
        for (const id of req.BuildIds) {
          change = player.starTowerManager.deleteBuild(id, change);
        }
        return session.encodeMessage(
          NetMsgId.star_tower_build_delete_succeed_ack,
          StarTowerBuildDeleteRespSchema,
          create(StarTowerBuildDeleteRespSchema, {
            Ticket: player.progress.towerTickets,
            Change: change.toProto(),
          })
        );
      }
    ),

    onPlayer(
      NetMsgId.star_tower_build_detail_get_req,
      StarTowerBuildDetailGetReqSchema,
      ({ session, player, req }) => {
        const build = player.starTowerManager.getBuildById(req.BuildId);
        if (!build) return session.encodeMsg(NetMsgId.star_tower_build_detail_get_failed_ack);
        return session.encodeMessage(
          NetMsgId.star_tower_build_detail_get_succeed_ack,
          StarTowerBuildDetailGetRespSchema,
          create(StarTowerBuildDetailGetRespSchema, { Detail: build.toDetailProto() })
        );
      }
    ),

    onPlayer(
      NetMsgId.star_tower_build_discard_req,
      StarTowerBuildDiscardReqSchema,
      ({ session, player, req }) => {
        const build = player.starTowerManager.getBuildById(req.BuildId);
        if (!build) return session.encodeMsg(NetMsgId.star_tower_build_discard_failed_ack);
        if (req.Discard && (build.lock || build.preference)) {
          return session.encodeMsg(NetMsgId.star_tower_build_discard_failed_ack);
        }
        build.setDiscard(req.Discard);
        return session.encodeMsg(NetMsgId.star_tower_build_discard_succeed_ack);
      }
    ),

    onPlayer(
      NetMsgId.star_tower_build_generator_req,
      StarTowerBuildGeneratorReqSchema,
      ({ session, player, req }) => {
        const change = player.starTowerManager.generateBuild(req);
        if (!change) return session.encodeMsg(NetMsgId.star_tower_build_generator_failed_ack);
        const build = change.extraData as StarTowerBuild;
        return session.encodeMessage(
          NetMsgId.star_tower_build_generator_succeed_ack,
          StarTowerBuildGeneratorRespSchema,
          create(StarTowerBuildGeneratorRespSchema, {
            Change: change.toProto(),
            Info: build.toProto(),
          })
        );
      }
    ),

    onPlayer(
      NetMsgId.star_tower_build_lock_unlock_req,
      StarTowerBuildLockUnlockReqSchema,
      ({ session, player, req }) => {
        const build = player.starTowerManager.getBuildById(req.BuildId);
        if (!build) return session.encodeMsg(NetMsgId.star_tower_build_lock_unlock_failed_ack);
        build.setLock(req.Lock);
        return session.encodeMsg(NetMsgId.star_tower_build_lock_unlock_succeed_ack);
      }
    ),

    onPlayer(
      NetMsgId.star_tower_build_name_set_req,
      StarTowerBuildNameSetReqSchema,
      ({ session, player, req }) => {
        if (!req.Name) return session.encodeMsg(NetMsgId.star_tower_build_name_set_failed_ack);
        const build = player.starTowerManager.getBuildById(req.BuildId);
        if (!build) return session.encodeMsg(NetMsgId.star_tower_build_name_set_failed_ack);
        build.setName(req.Name);
        return session.encodeMsg(NetMsgId.star_tower_build_name_set_succeed_ack);
      }
    ),

    onPlayer(
      NetMsgId.star_tower_build_note_modify_req,
      StarTowerBuildNoteModifyReqSchema,
      ({ session, player, req }) => {
        const change = player.starTowerManager.modifyBuildNotes(req.BuildId, req.NoteChange);
        if (!change) return session.encodeMsg(NetMsgId.star_tower_build_note_modify_failed_ack);
        const build = change.extraData as StarTowerBuild;
        return session.encodeMessage(
          NetMsgId.star_tower_build_note_modify_succeed_ack,
          StarTowerBuildNoteModifyRespSchema,
          create(StarTowerBuildNoteModifyRespSchema, {
            Change: change.toProto(),
            Info: build.toProto(),
          })
        );
      }
    ),

    onPlayer(
      NetMsgId.star_tower_build_potential_modify_req,
      StarTowerBuildPotentialModifyReqSchema,
      ({ session, player, req }) => {
        const change = player.starTowerManager.modifyBuildPotentials(req.BuildId, req.PotentialChange);
        if (!change) return session.encodeMsg(NetMsgId.star_tower_build_potential_modify_failed_ack);
        const build = change.extraData as StarTowerBuild;
        return session.encodeMessage(
          NetMsgId.star_tower_build_potential_modify_succeed_ack,
          StarTowerBuildPotentialModifyRespSchema,
          create(StarTowerBuildPotentialModifyRespSchema, {
            Change: change.toProto(),
            Info: build.toProto(),
          })
        );
      }
    ),

    onPlayer(
      NetMsgId.star_tower_build_preference_set_req,
      StarTowerBuildPreferenceSetReqSchema,
      ({ session, player, req }) => {
        const mgr = player.starTowerManager;
        for (const id of req.CheckInIds) mgr.getBuildById(id)?.setPreference(true);
        for (const id of req.CheckOutIds) mgr.getBuildById(id)?.setPreference(false);
        return session.encodeMsg(NetMsgId.star_tower_build_preference_set_succeed_ack);
      }
    ),

    onPlayer(
      NetMsgId.star_tower_build_whether_save_req,
      StarTowerBuildWhetherSaveReqSchema,
      ({ session, player, req }) => {
        const change = player.starTowerManager.saveBuild(req.Delete, req.BuildName, req.Lock);
        if (!change) return session.encodeMsg(NetMsgId.star_tower_build_whether_save_failed_ack);
        return session.encodeMessage(
          NetMsgId.star_tower_build_whether_save_succeed_ack,
          StarTowerBuildWhetherSaveRespSchema,
          create(StarTowerBuildWhetherSaveRespSchema, {
            Ticket: player.progress.towerTickets,
            Change: change.toProto(),
          })
        );
      }
    ),

    onPlayer(NetMsgId.star_tower_give_up_req, ({ session, player }) => {
      const game = player.starTowerManager.settleGame(false);
      if (!game) return session.encodeMsg(NetMsgId.star_tower_give_up_failed_ack);
      return session.encodeMessage(
        NetMsgId.star_tower_give_up_succeed_ack,
        StarTowerGiveUpRespSchema,
        create(StarTowerGiveUpRespSchema, {
          NpcInteraction: game.npcInteractions,
          Build: game.getBuild().toProto(),
          PotentialCnt: game.getTotalPotentialCount(),
          Floor: game.floorCount,
          Reward: game.getNpcAffinityRewards(),
          Change: create(ChangeInfoSchema),
        })
      );
    }),

    onPlayer(NetMsgId.star_tower_info_req, ({ session, player }) => {
      const game = player.starTowerManager.game;
      if (!game) return session.encodeMsg(NetMsgId.star_tower_info_failed_ack);
      return session.encodeMessage(NetMsgId.star_tower_info_succeed_ack, StarTowerInfoSchema, game.toProto());
    }),

    onPlayer(NetMsgId.star_tower_interact_req, StarTowerInteractReqSchema, ({ session, player, req }) => {
      const game = player.starTowerManager.game;
      if (!game) return session.encodeMsg(NetMsgId.star_tower_interact_failed_ack);
      return session.encodeMessage(
        NetMsgId.star_tower_interact_succeed_ack,
        StarTowerInteractRespSchema,
        game.handleInteract(req)
      );
    }),

    // Tower (10)
    onPlayer(NetMsgId.tower_book_fate_card_detail_req, ({ session, player }) => {
      const progress = player.progress;
      return session.encodeMessage(
        NetMsgId.tower_book_fate_card_detail_succeed_ack,
        TowerBookFateCardDetailRespSchema,
        create(TowerBookFateCardDetailRespSchema, {
          Cards: [...progress.fateCards],
          Quests: [...progress.claimedFateCardQuests],
        })
      );
    }),

    onPlayer(
      NetMsgId.tower_book_fate_card_reward_receive_req,
      TowerBookFateCardRewardReqSchema,
      ({ session, player, req }) => {
        const table = deps.gameData.starTowerBookFateCardQuestDataTable;

        const candidates: StarTowerBookFateCardQuestDef[] = [];
        if (req.QuestId > 0) {
          const q = table.get(req.QuestId);
          if (q && (req.CardBundleId === 0 || q.BundleId === req.CardBundleId)) {
            candidates.push(q);
          }
        } else if (req.CardBundleId > 0) {
          for (const q of table) {
            if (q.BundleId === req.CardBundleId) candidates.push(q);
          }
        } else {
          for (const q of table) candidates.push(q);
        }

        const newlyClaimed: number[] = [];
        const rewards = new ItemParamMap();
        for (const q of candidates) {
          if (player.progress.claimedFateCardQuests.has(q.Id)) continue;
          if (!isFateCardQuestComplete(q, player.progress.fateCards, deps.gameData)) continue;
          newlyClaimed.push(q.Id);
          if (q.Tid1 > 0 && q.Qty1 > 0) rewards.add(q.Tid1, q.Qty1);
        }

        if (newlyClaimed.length === 0) {
          return session.encodeMsg(NetMsgId.tower_book_fate_card_reward_receive_failed_ack);
        }

        player.progress.addClaimedFateCardQuests(newlyClaimed);
        const change = player.inventory.addItems(rewards);
        return session.encodeMessage(
          NetMsgId.tower_book_fate_card_reward_receive_succeed_ack,
          ChangeInfoSchema,
          change.toProto()
        );
      }
    ),

    onPlayer(NetMsgId.tower_growth_detail_req, ({ session, player }) => {
      const progress = player.progress;
      return session.encodeMessage(
        NetMsgId.tower_growth_detail_succeed_ack,
        TowerGrowthDetailRespSchema,
        create(TowerGrowthDetailRespSchema, { Detail: [...progress.starTowerGrowth] })
      );
    }),

    onPlayer(NetMsgId.tower_growth_group_node_unlock_req, UI32Schema, ({ session, player, req }) => {
      const change = player.starTowerManager.unlockGrowthNodeGroup(req.Value);
      const unlocked = Array.isArray(change.extraData) ? (change.extraData as number[]) : [];
      return session.encodeMessage(
        NetMsgId.tower_growth_group_node_unlock_succeed_ack,
        TowerGrowthGroupNodeUnlockRespSchema,
        create(TowerGrowthGroupNodeUnlockRespSchema, {
          ChangeInfo: change.toProto(),
          Nodes: unlocked,
        })
      );
    }),

    onPlayer(NetMsgId.tower_growth_node_unlock_req, UI32Schema, ({ session, player, req }) => {
      const change = player.starTowerManager.unlockGrowthNode(req.Value);
      if (!change) return session.encodeMsg(NetMsgId.tower_growth_node_unlock_failed_ack);
      return session.encodeMessage(
        NetMsgId.tower_growth_node_unlock_succeed_ack,
        ChangeInfoSchema,
        change.toProto()
      );
    }),

    onPlayer(NetMsgId.tower_vita_energy_buy_req, UI32Schema, ({ session, player, req }) => {
      const data = player.starTowerManager.getVitaData();
      const change = data.buyEnergy(req.Value);
      if (!change) return session.encodeMsg(NetMsgId.tower_vita_energy_buy_failed_ack);
      return session.encodeMessage(
        NetMsgId.tower_vita_energy_buy_succeed_ack,
        TowerVitaEnergyBuyRespSchema,
        create(TowerVitaEnergyBuyRespSchema, {
          Energy: data.getEnergy(),
          Change: change.toProto(),
        })
      );
    }),

    onPlayer(NetMsgId.tower_vita_project_list_req, ({ session, player }) => {
      const mgr = player.starTowerManager;
      return session.encodeMessage(
        NetMsgId.tower_vita_project_list_succeed_ack,
        TowerVitaProjectListRespSchema,
        create(TowerVitaProjectListRespSchema, {
          UseId: mgr.getVitaData().getSelectedProjectId(),
          Projects: mgr.getVitaProjects().map((p) => p.toProto()),
        })
      );
    }),

    onPlayer(
      NetMsgId.tower_vita_project_name_update_req,
      TowerVitaProjectNameUpdateRepSchema,
      ({ session, player, req }) => {
        if (req.Id <= 0) return session.encodeMsg(NetMsgId.tower_vita_project_name_update_failed_ack);
        const project = player.starTowerManager.renameVitaProject(req.Id, req.Name);
        if (!project) return session.encodeMsg(NetMsgId.tower_vita_project_name_update_failed_ack);
        return session.encodeMsg(NetMsgId.tower_vita_project_name_update_succeed_ack);
      }
    ),

    onPlayer(
      NetMsgId.tower_vita_project_set_req,
      TowerVitaProjectSetRepSchema,
      ({ session, player, req }) => {
        if (!player.starTowerManager.selectVitaProject(req.Id)) {
          return session.encodeMsg(NetMsgId.tower_vita_project_set_failed_ack);
        }
        return session.encodeMsg(NetMsgId.tower_vita_project_set_succeed_ack);
      }
    ),

    onPlayer(
      NetMsgId.tower_vita_project_update_req,
      TowerVitaProjectUpdateRepSchema,
      ({ session, player, req }) => {
        if (!req.Projects) return session.encodeMsg(NetMsgId.tower_vita_project_update_failed_ack);
        const project = player.starTowerManager.updateVitaProject(req.Projects);
        if (!project) return session.encodeMsg(NetMsgId.tower_vita_project_update_failed_ack);
        return session.encodeMessage(
          NetMsgId.tower_vita_project_update_succeed_ack,
          TowerVitaProjectUpdateRepSchema,
          create(TowerVitaProjectUpdateRepSchema, { Projects: project.toProto() })
        );
      }
    ),
  ];
}
