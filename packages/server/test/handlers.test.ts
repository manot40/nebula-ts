import { describe, expect, test } from 'bun:test';
import { NetMsgId, decodeMsg, encodeMsg } from '@nebula/proto';
import { createLogger } from '@nebula/shared';
import { GameContext } from '@nebula/game';
import { createHandlerRegistry } from '../src/handlers/registry';
import { requiresPlayer, requiresSession } from '../src/handlers/types';
import type { GameSession } from '../src/session';

function silentLog() {
  return createLogger('Test', { sinks: [], level: 'error' });
}

describe('handler registry', () => {
  test('registers the IKE handler and dummy *_failed_ack fallbacks', async () => {
    const gameContext = new GameContext<GameSession>();
    const log = silentLog();
    const handlers = createHandlerRegistry({ gameContext, log });

    expect(handlers.has(NetMsgId.ike_req)).toBe(true);
    expect(handlers.has(NetMsgId.none)).toBe(false);

    const ike = handlers.get(NetMsgId.ike_req)!;
    expect(requiresSession(ike)).toBe(false);
    expect(requiresPlayer(ike)).toBe(false);

    const dummy = handlers.get(NetMsgId.player_ping_req);
    expect(dummy).toBeDefined();
    expect(requiresSession(dummy!)).toBe(true);
    expect(requiresPlayer(dummy!)).toBe(true);

    const enumRecord = NetMsgId as unknown as Record<string, unknown>;
    const unimplementedEntry = Object.entries(enumRecord).find(
      ([name, value]) =>
        typeof value === 'number' &&
        name.endsWith('_req') &&
        name.startsWith('activity_cookie_quest_') &&
        typeof enumRecord[`${name.slice(0, -3)}failed_ack`] === 'number'
    );
    if (unimplementedEntry) {
      const [reqName, reqId] = unimplementedEntry as [string, number];
      const failedAckId = enumRecord[`${reqName.slice(0, -3)}failed_ack`] as number;
      const fallback = handlers.get(reqId)!;
      expect(fallback.handle(null, new Uint8Array(0))).toEqual(encodeMsg(failedAckId));
      const result = await fallback.handle(null, new Uint8Array(0));
      const decoded = decodeMsg(result!);
      expect(decoded.msgId).toBe(failedAckId);
      expect(decoded.payload.length).toBe(0);
    }
  });

  test('every *_req opcode without a real handler has a matching failed_ack fallback', () => {
    const gameContext = new GameContext<GameSession>();
    const handlers = createHandlerRegistry({ gameContext, log: silentLog() });
    const enumRecord = NetMsgId as unknown as Record<string, unknown>;

    for (const [name, value] of Object.entries(enumRecord)) {
      if (typeof value !== 'number' || !name.endsWith('_req')) {
        continue;
      }
      expect(handlers.has(value)).toBe(true);
    }
  });

  test('dating, dorm, story and archived story opcodes resolve to real handlers', () => {
    const gameContext = new GameContext<GameSession>();
    const handlers = createHandlerRegistry({ gameContext, log: silentLog() });
    const realOpcodes = [
      NetMsgId.char_dating_landmark_select_req,
      NetMsgId.char_dating_branch_a_select_req,
      NetMsgId.char_dating_branch_b_select_req,
      NetMsgId.char_dating_event_reward_receive_req,
      NetMsgId.char_dating_gift_send_req,
      NetMsgId.char_affinity_gift_send_req,
      NetMsgId.char_affinity_quest_reward_receive_req,
      NetMsgId.phone_contacts_info_req,
      NetMsgId.phone_contacts_report_req,
      NetMsgId.phone_contacts_top_req,
      NetMsgId.phone_set_dating_top_req,
      NetMsgId.dorm_achievement_reward_receive_req,
      NetMsgId.dorm_affinity_gift_send_req,
      NetMsgId.dorm_blocks_convert_req,
      NetMsgId.dorm_friend_like_req,
      NetMsgId.dorm_friend_list_req,
      NetMsgId.dorm_friend_visit_req,
      NetMsgId.dorm_furniture_build_dec_req,
      NetMsgId.dorm_bag_list_req,
      NetMsgId.dorm_furniture_preset_delete_req,
      NetMsgId.dorm_furniture_preset_list_req,
      NetMsgId.dorm_furniture_save_req,
      NetMsgId.dorm_get_change_data_req,
      NetMsgId.dorm_get_furniture_num_req,
      NetMsgId.dorm_info_list_req,
      NetMsgId.dorm_info_update_name_req,
      NetMsgId.dorm_invitation_role_req,
      NetMsgId.dorm_layout_reward_receive_req,
      NetMsgId.dorm_learn_req,
      NetMsgId.dorm_reward_receive_req,
      NetMsgId.dorm_role_interaction_req,
      NetMsgId.dorm_role_skin_wear_req,
      NetMsgId.dorm_room_bgm_req,
      NetMsgId.dorm_set_default_room_req,
      NetMsgId.dorm_set_room_scene_req,
      NetMsgId.dorm_update_preset_name_req,
      NetMsgId.quest_dorm_reward_receive_req,
      NetMsgId.player_last_read_update_req,
      NetMsgId.story_apply_req,
      NetMsgId.story_settle_req,
      NetMsgId.story_set_info_req,
      NetMsgId.story_set_reward_receive_req,
      NetMsgId.activity_archive_story_apply_req,
      NetMsgId.activity_archive_story_settle_req,
      NetMsgId.activity_archive_story_info_req,
      NetMsgId.activity_archive_story_chapter_pass_req,
      NetMsgId.activity_history_story_apply_req,
      NetMsgId.activity_history_story_settle_req,
      NetMsgId.activity_story_apply_req,
      NetMsgId.activity_story_settle_req,
      NetMsgId.disc_strengthen_req,
      NetMsgId.disc_promote_req,
      NetMsgId.disc_promote_auto_req,
      NetMsgId.disc_limit_break_req,
      NetMsgId.disc_all_limit_break_req,
      NetMsgId.disc_read_reward_receive_req,
    ];

    for (const opcode of realOpcodes) {
      const handler = handlers.get(opcode);
      expect(handler).toBeDefined();
      expect(handler!.isDummy).not.toBe(true);
    }
  });

  test('IKE handler rejects an already-authenticated session', async () => {
    const gameContext = new GameContext<GameSession>();
    const handlers = createHandlerRegistry({ gameContext, log: silentLog() });
    const ike = handlers.get(NetMsgId.ike_req)!;

    const { GameSession } = await import('../src/session');
    const session = new GameSession();
    const result = await ike.handle(session, new Uint8Array(0));
    expect(decodeMsg(result!).msgId).toBe(NetMsgId.ike_failed_ack);
  });
});
