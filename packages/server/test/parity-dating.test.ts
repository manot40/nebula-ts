import { describe, expect, test } from 'bun:test';
import { create } from '@bufbuild/protobuf';
import { NetMsgId } from '@nebula/proto';
import {
  CharAffinityGiftSendReqSchema,
  CharAffinityGiftSendRespSchema,
} from '@nebula/proto/gen/CharAffinityGiftSend_pb';
import {
  CharAffinityQuestRewardReceiveReqSchema,
  CharAffinityQuestRewardReceiveRespSchema,
} from '@nebula/proto/gen/CharAffinityQusetRewardReceive_pb';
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
import { PhoneContactsReportReqSchema } from '@nebula/proto/gen/PhoneContactsReport_pb';
import {
  PhoneContactsInfoRespSchema,
  PhoneSetDatingTopReqSchema,
} from '@nebula/proto/gen/PhoneContactsInfo_pb';
import { ChangeInfoSchema, ItemTplSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { StarTowerBuild } from '@nebula/game';
import { PacketTestHarness } from './harness';

const CHAR_ID = 103;
const OTHER_CHAR_ID = 112;
const LANDMARK_ID = 8;

describe('dating, phone & affinity parity', () => {
  test('branch selects fail without an active dating game and landmark select persists datingCount', async () => {
    const fresh = await PacketTestHarness.createClient();
    expect(
      (
        await fresh.send(NetMsgId.char_dating_branch_a_select_req, CharDatingBranchASelectReqSchema, {
          OptionId: 1,
        })
      ).msgId
    ).toBe(NetMsgId.char_dating_branch_a_select_failed_ack);
    expect(
      (
        await fresh.send(NetMsgId.char_dating_branch_b_select_req, CharDatingBranchBSelectReqSchema, {
          OptionId: 1,
        })
      ).msgId
    ).toBe(NetMsgId.char_dating_branch_b_select_failed_ack);

    const client = await PacketTestHarness.createClient();
    const ch = client.player.characters.getCharacterById(CHAR_ID)!;
    const before = ch.datingCount;

    expect(
      (
        await client.send(NetMsgId.char_dating_landmark_select_req, CharDatingLandmarkSelectReqSchema, {
          CharId: 999999,
          LandmarkId: LANDMARK_ID,
        })
      ).msgId
    ).toBe(NetMsgId.char_dating_landmark_select_failed_ack);
    expect(
      (
        await client.send(NetMsgId.char_dating_landmark_select_req, CharDatingLandmarkSelectReqSchema, {
          CharId: CHAR_ID,
          LandmarkId: 999999,
        })
      ).msgId
    ).toBe(NetMsgId.char_dating_landmark_select_failed_ack);

    const ok = await client.send(
      NetMsgId.char_dating_landmark_select_req,
      CharDatingLandmarkSelectReqSchema,
      { CharId: CHAR_ID, LandmarkId: LANDMARK_ID }
    );
    expect(ok.msgId).toBe(NetMsgId.char_dating_landmark_select_succeed_ack);
    const ack = ok.parse(CharDatingLandmarkSelectRespSchema);
    expect(ack.BranchAOptionIds.length).toBe(2);
    expect(new Set(ack.BranchAOptionIds).size).toBe(2);
    for (const id of ack.BranchAOptionIds) {
      expect(id).toBeGreaterThanOrEqual(1);
      expect(id).toBeLessThanOrEqual(5);
    }
    expect(ack.Info?.CharId).toBe(CHAR_ID);
    expect(ch.datingCount).toBe(before + 1);

    // Branch B before Branch A fails
    expect(
      (
        await client.send(NetMsgId.char_dating_branch_b_select_req, CharDatingBranchBSelectReqSchema, {
          OptionId: 1,
        })
      ).msgId
    ).toBe(NetMsgId.char_dating_branch_b_select_failed_ack);

    // Invalid Branch A option fails
    expect(
      (
        await client.send(NetMsgId.char_dating_branch_a_select_req, CharDatingBranchASelectReqSchema, {
          OptionId: 99,
        })
      ).msgId
    ).toBe(NetMsgId.char_dating_branch_a_select_failed_ack);

    // Valid Branch A returns BranchBOptionIds containing limited event BranchTag (1 for char 103 @ landmark 8)
    const branchA = await client.send(
      NetMsgId.char_dating_branch_a_select_req,
      CharDatingBranchASelectReqSchema,
      { OptionId: ack.BranchAOptionIds[0]! }
    );
    expect(branchA.msgId).toBe(NetMsgId.char_dating_branch_a_select_succeed_ack);
    const branchAAck = branchA.parse(CharDatingBranchASelectRespSchema);
    expect(branchAAck.BranchBOptionIds.length).toBe(2);
    expect(branchAAck.BranchBOptionIds).toContain(1);

    // Invalid Branch B option fails
    expect(
      (
        await client.send(NetMsgId.char_dating_branch_b_select_req, CharDatingBranchBSelectReqSchema, {
          OptionId: 99,
        })
      ).msgId
    ).toBe(NetMsgId.char_dating_branch_b_select_failed_ack);

    // Valid Branch B populates Info + Change and ends the game
    const branchB = await client.send(
      NetMsgId.char_dating_branch_b_select_req,
      CharDatingBranchBSelectReqSchema,
      { OptionId: 1 }
    );
    expect(branchB.msgId).toBe(NetMsgId.char_dating_branch_b_select_succeed_ack);
    const branchBAck = branchB.parse(CharDatingBranchBSelectRespSchema);
    expect(branchBAck.Info?.CharId).toBe(CHAR_ID);
    expect(branchBAck.Change).toBeDefined();
    expect(branchBAck.CharacterEventId).toBe(103301);

    // Second Branch B fails because game ended
    expect(
      (
        await client.send(NetMsgId.char_dating_branch_b_select_req, CharDatingBranchBSelectReqSchema, {
          OptionId: 1,
        })
      ).msgId
    ).toBe(NetMsgId.char_dating_branch_b_select_failed_ack);

    const relogged = await client.relog();
    expect(relogged.characters.getCharacterById(CHAR_ID)!.datingCount).toBe(before + 1);
  });

  test('dating gift send applies prefer multiplier and mirrors Java error acks', async () => {
    const client = await PacketTestHarness.createClient();
    const inv = client.player.inventory;
    inv.addItem(33011, 2); // tag 1, base 150 (no preference for char 103)
    inv.addItem(33021, 1); // tag 2, base 150, x1.5 prefer for char 103
    const ch = client.player.characters.getCharacterById(CHAR_ID)!;

    const noGame = await client.send(NetMsgId.char_dating_gift_send_req, CharDatingGiftSendReqSchema, {
      CharId: CHAR_ID,
      Items: [create(ItemTplSchema, { Tid: 33011, Qty: 1 })],
    });
    expect(noGame.msgId).toBe(NetMsgId.char_dating_gift_send_failed_ack);

    expect(
      (
        await client.send(NetMsgId.char_dating_landmark_select_req, CharDatingLandmarkSelectReqSchema, {
          CharId: CHAR_ID,
          LandmarkId: LANDMARK_ID,
        })
      ).msgId
    ).toBe(NetMsgId.char_dating_landmark_select_succeed_ack);

    const wrongChar = await client.send(NetMsgId.char_dating_gift_send_req, CharDatingGiftSendReqSchema, {
      CharId: OTHER_CHAR_ID,
      Items: [create(ItemTplSchema, { Tid: 33011, Qty: 1 })],
    });
    expect(wrongChar.msgId).toBe(NetMsgId.char_dating_gift_send_failed_ack);

    const first = await client.send(NetMsgId.char_dating_gift_send_req, CharDatingGiftSendReqSchema, {
      CharId: CHAR_ID,
      Items: [create(ItemTplSchema, { Tid: 33011, Qty: 1 })],
    });
    expect(first.msgId).toBe(NetMsgId.char_dating_gift_send_succeed_ack);
    expect(ch.affinityLevel).toBe(1);
    expect(ch.affinityExp).toBe(50);

    const second = await client.send(NetMsgId.char_dating_gift_send_req, CharDatingGiftSendReqSchema, {
      CharId: CHAR_ID,
      Items: [create(ItemTplSchema, { Tid: 33021, Qty: 1 })],
    });
    expect(second.msgId).toBe(NetMsgId.char_dating_gift_send_succeed_ack);
    const secondAck = second.parse(CharDatingGiftSendRespSchema);
    expect(secondAck.Info?.AffinityLevel).toBe(2);
    expect(secondAck.Info?.AffinityExp).toBe(75);
    expect(inv.getItemCount(33011)).toBe(1);
    expect(inv.getItemCount(33021)).toBe(0);

    // Java returns the affinity gift failed ack when sendGift itself fails.
    const insufficient = await client.send(NetMsgId.char_dating_gift_send_req, CharDatingGiftSendReqSchema, {
      CharId: CHAR_ID,
      Items: [create(ItemTplSchema, { Tid: 33011, Qty: 2 })],
    });
    expect(insufficient.msgId).toBe(NetMsgId.char_affinity_gift_send_failed_ack);

    const unknownCharAffinity = await client.send(
      NetMsgId.char_affinity_gift_send_req,
      CharAffinityGiftSendReqSchema,
      { CharId: 999999, Items: [create(ItemTplSchema, { Tid: 33011, Qty: 1 })] }
    );
    expect(unknownCharAffinity.msgId).toBe(NetMsgId.char_affinity_gift_send_failed_ack);

    inv.addItem(33011, 1);
    const affinity = await client.send(NetMsgId.char_affinity_gift_send_req, CharAffinityGiftSendReqSchema, {
      CharId: CHAR_ID,
      Items: [create(ItemTplSchema, { Tid: 33011, Qty: 1 })],
    });
    expect(affinity.msgId).toBe(NetMsgId.char_affinity_gift_send_succeed_ack);
    expect(affinity.parse(CharAffinityGiftSendRespSchema).Info).toBeDefined();
    expect(ch.affinityExp).toBe(75 + 150);
  });

  test('phone contact report unlocks next chat, rewards, chains notify, and persists', async () => {
    const client = await PacketTestHarness.createClient();
    const ch = client.player.characters.getCharacterById(CHAR_ID)!;
    const starter = ch.data.chats.find((def) => def.PreChatId === 0 && ch.contact.chats.has(def.Id))!;
    const nextChat = ch.data.chats.find((def) => !ch.contact.chats.has(def.Id))!;
    const beforeReward = client.player.inventory.getResourceCount(starter.Reward1);

    expect(
      (
        await client.send(NetMsgId.phone_contacts_report_req, PhoneContactsReportReqSchema, {
          ChatId: 999999,
          End: true,
        })
      ).msgId
    ).toBe(NetMsgId.phone_contacts_report_failed_ack);

    const report = await client.send(NetMsgId.phone_contacts_report_req, PhoneContactsReportReqSchema, {
      ChatId: starter.Id,
      Process: 3,
      Options: [1, 2],
      End: true,
    });
    expect(report.msgId).toBe(NetMsgId.phone_contacts_report_succeed_ack);
    expect(report.parse(ChangeInfoSchema).NextPackage.length).toBeGreaterThan(0);
    expect(ch.contact.getChatById(starter.Id)?.end).toBe(true);
    expect(ch.contact.getChatById(starter.Id)?.options).toEqual([1, 2]);
    expect(ch.contact.chats.has(nextChat.Id)).toBe(true);
    expect(client.player.inventory.getResourceCount(starter.Reward1)).toBe(beforeReward + starter.RewardQty1);

    const relogged = await client.relog();
    const reloggedChar = relogged.characters.getCharacterById(CHAR_ID)!;
    expect(reloggedChar.contact.getChatById(starter.Id)?.end).toBe(true);
    expect(reloggedChar.contact.chats.has(nextChat.Id)).toBe(true);
  });

  test('phone contact top toggles and persists; set dating top rejects unknown character', async () => {
    const client = await PacketTestHarness.createClient();
    expect((await client.send(NetMsgId.phone_contacts_top_req, UI32Schema, { Value: 999999 })).msgId).toBe(
      NetMsgId.phone_contacts_top_failed_ack
    );
    expect(
      (
        await client.send(NetMsgId.phone_set_dating_top_req, PhoneSetDatingTopReqSchema, {
          CharId: 999999,
          IsTop: true,
        })
      ).msgId
    ).toBe(NetMsgId.phone_set_dating_top_failed_ack);

    expect((await client.send(NetMsgId.phone_contacts_top_req, UI32Schema, { Value: CHAR_ID })).msgId).toBe(
      NetMsgId.phone_contacts_top_succeed_ack
    );

    await client.relog();
    const info = (await client.send(NetMsgId.phone_contacts_info_req, UI32Schema, {})).parse(
      PhoneContactsInfoRespSchema
    );
    const contact = info.List.find((c) => c.CharId === CHAR_ID)!;
    expect(contact.Top).toBe(true);
    expect(contact.Chats.length).toBeGreaterThan(0);
  });

  test('dating event reward rejects unknown/unearned events and unknown character', async () => {
    const client = await PacketTestHarness.createClient();
    expect(
      (
        await client.send(
          NetMsgId.char_dating_event_reward_receive_req,
          CharDatingEventRewardReceiveReqSchema,
          { CharId: CHAR_ID, EventId: 999999 }
        )
      ).msgId
    ).toBe(NetMsgId.char_dating_event_reward_receive_failed_ack);
    expect(
      (
        await client.send(
          NetMsgId.char_dating_event_reward_receive_req,
          CharDatingEventRewardReceiveReqSchema,
          { CharId: 999999, EventId: 103301 }
        )
      ).msgId
    ).toBe(NetMsgId.char_dating_event_reward_receive_failed_ack);
    expect(
      (
        await client.send(
          NetMsgId.char_dating_event_reward_receive_req,
          CharDatingEventRewardReceiveReqSchema,
          { CharId: CHAR_ID, EventId: 103301 }
        )
      ).msgId
    ).toBe(NetMsgId.char_dating_event_reward_receive_failed_ack);
  });

  test('affinity quest conditions 78/79/525/526 and single-quest reward claims', async () => {
    const client = await PacketTestHarness.createClient();
    const ch = client.player.characters.getCharacterById(CHAR_ID)!;
    const { gameData } = client.runtime;
    const def = (id: number) => gameData.affinityQuestDataTable.get(id)!;

    expect(ch.getAffinityQuestProgress(def(10301))).toEqual([0, 1]);
    ch.towerCount = 1;
    expect(ch.getAffinityQuestProgress(def(10301))).toEqual([1, 1]);

    expect(ch.getAffinityQuestProgress(def(10307))).toEqual([1, 4]);
    ch.skills = [4, 4, 4, 4, 1];
    expect(ch.getAffinityQuestProgress(def(10307))).toEqual([4, 4]);

    for (let i = 0; i < 16; i++) ch.seenPotentials.set(99010301 + i, 1);
    expect(ch.getAffinityQuestProgress(def(10309))).toEqual([16, 16]);

    const build = new StarTowerBuild(client.player.starTowerManager);
    build.score = 2300;
    build.charIds = [CHAR_ID, 0, 0];
    client.player.starTowerManager.getBuilds().set(build.uid, build);
    expect(ch.getAffinityQuestProgress(def(10305))).toEqual([1, 1]);

    ch.setAdvance(2); // completes quest 10303 (cond 13, target 2) but not 10306 (target 5)
    const claim = await client.send(
      NetMsgId.char_affinity_quest_reward_receive_req,
      CharAffinityQuestRewardReceiveReqSchema,
      { CharId: CHAR_ID, QuestId: 10303 }
    );
    expect(claim.msgId).toBe(NetMsgId.char_affinity_quest_reward_receive_succeed_ack);
    expect(claim.parse(CharAffinityQuestRewardReceiveRespSchema).Info).toBeDefined();
    expect(ch.claimedAffinityQuests.has(10303)).toBe(true);
    expect(ch.claimedAffinityQuests.has(10306)).toBe(false);

    expect(
      (
        await client.send(
          NetMsgId.char_affinity_quest_reward_receive_req,
          CharAffinityQuestRewardReceiveReqSchema,
          { CharId: CHAR_ID, QuestId: 10303 }
        )
      ).msgId
    ).toBe(NetMsgId.char_affinity_quest_reward_receive_failed_ack);
    expect(
      (
        await client.send(
          NetMsgId.char_affinity_quest_reward_receive_req,
          CharAffinityQuestRewardReceiveReqSchema,
          { CharId: CHAR_ID, QuestId: 10306 }
        )
      ).msgId
    ).toBe(NetMsgId.char_affinity_quest_reward_receive_failed_ack);
    expect(
      (
        await client.send(
          NetMsgId.char_affinity_quest_reward_receive_req,
          CharAffinityQuestRewardReceiveReqSchema,
          { CharId: 999999, QuestId: 0 }
        )
      ).msgId
    ).toBe(NetMsgId.char_affinity_quest_reward_receive_failed_ack);
  });
});
