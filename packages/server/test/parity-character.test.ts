import { describe, expect, test } from 'bun:test';
import { create } from '@bufbuild/protobuf';
import { NetMsgId } from '@nebula/proto';
import {
  CharAffinityQuestRewardReceiveReqSchema,
  CharAffinityQuestRewardReceiveRespSchema,
} from '@nebula/proto/gen/CharAffinityQusetRewardReceive_pb';
import { CharDatingBranchASelectReqSchema } from '@nebula/proto/gen/CharDatingBranchASelect_pb';
import {
  CharDatingBranchBSelectReqSchema,
  CharDatingBranchBSelectRespSchema,
} from '@nebula/proto/gen/CharDatingBranchBSelect_pb';
import { CharDatingEventRewardReceiveReqSchema } from '@nebula/proto/gen/CharDatingEventRewardReceive_pb';
import { CharDatingLandmarkSelectReqSchema } from '@nebula/proto/gen/CharDatingLandmarkSelect_pb';
import {
  PhoneContactsInfoRespSchema,
  PhoneSetDatingTopReqSchema,
  PhoneSetDatingTopRespSchema,
} from '@nebula/proto/gen/PhoneContactsInfo_pb';
import { UI32Schema } from '@nebula/proto/gen/Public_pb';
import { TalentGroupUnlockRespSchema } from '@nebula/proto/gen/TalentGroupUnlock_pb';
import { PacketTestHarness, resolveResourceDir } from './harness';

const CHAR_ID = 103;
const TALENT_GROUP_ID = 10301;
const LIMITED_LANDMARK_ID = 8;
const LIMITED_EVENT_ID = 103301;
const LIMITED_BRANCH_TAG = 1;

const describeIfData = resolveResourceDir() ? describe : describe.skip;

function popcountBigInt(n: bigint): number {
  let x = n < 0n ? BigInt.asUintN(64, n) : n;
  let c = 0;
  while (x !== 0n) {
    c += Number(x & 1n);
    x >>= 1n;
  }
  return c;
}

describeIfData('CharacterParityTest (Tier 1)', () => {
  test('talentGroupUnlock_usesCharGradeFragmentsQty', async () => {
    const client = await PacketTestHarness.createClient();
    const ch = client.player.characters.getCharacterById(CHAR_ID)!;
    expect(ch).toBeDefined();

    const fragId = ch.data.FragmentsId;
    const gradeDef = client.runtime.gameData.charGradeDataTable.get(ch.data.Grade)!;
    const costPerNode = gradeDef.FragmentsQty;
    const initialCount = client.player.inventory.getItemCount(fragId);
    client.player.inventory.addItem(fragId, costPerNode * 2);

    const resp = await client.send(
      NetMsgId.talent_group_unlock_req,
      UI32Schema,
      create(UI32Schema, { Value: TALENT_GROUP_ID })
    );
    expect(resp.msgId).toBe(NetMsgId.talent_group_unlock_succeed_ack);
    const ack = resp.parse(TalentGroupUnlockRespSchema);
    expect(ack.Nodes.length).toBe(2);

    const relogged = await client.relog();
    expect(relogged.inventory.getItemCount(fragId)).toBe(initialCount);
    const reloggedChar = relogged.characters.getCharacterById(CHAR_ID)!;
    const bits = reloggedChar.talents.getData().reduce((acc, w) => acc + popcountBigInt(w), 0);
    expect(bits).toBe(2);
  });

  test('phoneSetDatingTop_persistsAndAppearsInContactsInfo', async () => {
    const client = await PacketTestHarness.createClient();

    const setResp = await client.send(
      NetMsgId.phone_set_dating_top_req,
      PhoneSetDatingTopReqSchema,
      create(PhoneSetDatingTopReqSchema, { CharId: CHAR_ID, IsTop: true })
    );
    expect(setResp.msgId).toBe(NetMsgId.phone_set_dating_top_succeed_ack);
    expect(setResp.parse(PhoneSetDatingTopRespSchema).TopDatingCharIds).toContain(CHAR_ID);

    await client.relog();

    const infoResp = await client.send(NetMsgId.phone_contacts_info_req, UI32Schema, create(UI32Schema, {}));
    expect(infoResp.msgId).toBe(NetMsgId.phone_contacts_info_succeed_ack);
    expect(infoResp.parse(PhoneContactsInfoRespSchema).TopDatingCharIds).toContain(CHAR_ID);

    const unsetResp = await client.send(
      NetMsgId.phone_set_dating_top_req,
      PhoneSetDatingTopReqSchema,
      create(PhoneSetDatingTopReqSchema, { CharId: CHAR_ID, IsTop: false })
    );
    expect(unsetResp.msgId).toBe(NetMsgId.phone_set_dating_top_succeed_ack);
    expect(unsetResp.parse(PhoneSetDatingTopRespSchema).TopDatingCharIds).not.toContain(CHAR_ID);

    await client.relog();
    const infoResp2 = await client.send(NetMsgId.phone_contacts_info_req, UI32Schema, create(UI32Schema, {}));
    expect(infoResp2.parse(PhoneContactsInfoRespSchema).TopDatingCharIds).not.toContain(CHAR_ID);
  });

  test('datingEventReward_unlocksOnBranchBAndClaimsOnce', async () => {
    const client = await PacketTestHarness.createClient();
    const eventDef = client.runtime.gameData.datingCharacterEventDataTable.get(LIMITED_EVENT_ID)!;
    expect(eventDef).toBeDefined();
    const rewardItemId = eventDef.Reward[0]!;
    const rewardQty = eventDef.Reward[1]!;
    const beforeQty = client.player.inventory.getResourceCount(rewardItemId);

    const landResp = await client.send(
      NetMsgId.char_dating_landmark_select_req,
      CharDatingLandmarkSelectReqSchema,
      create(CharDatingLandmarkSelectReqSchema, { CharId: CHAR_ID, LandmarkId: LIMITED_LANDMARK_ID })
    );
    expect(landResp.msgId).toBe(NetMsgId.char_dating_landmark_select_succeed_ack);

    const branchAResp = await client.send(
      NetMsgId.char_dating_branch_a_select_req,
      CharDatingBranchASelectReqSchema,
      create(CharDatingBranchASelectReqSchema, { OptionId: 1 })
    );
    expect(branchAResp.msgId).toBe(NetMsgId.char_dating_branch_a_select_succeed_ack);

    const branchBResp = await client.send(
      NetMsgId.char_dating_branch_b_select_req,
      CharDatingBranchBSelectReqSchema,
      create(CharDatingBranchBSelectReqSchema, { OptionId: LIMITED_BRANCH_TAG })
    );
    expect(branchBResp.msgId).toBe(NetMsgId.char_dating_branch_b_select_succeed_ack);
    expect(branchBResp.parse(CharDatingBranchBSelectRespSchema).CharacterEventId).toBe(LIMITED_EVENT_ID);

    const relogged1 = await client.relog();
    const cp1 = relogged1.toProto().Chars.find((c) => c.Tid === CHAR_ID)!;
    expect(cp1.DatingEventIds).toContain(LIMITED_EVENT_ID);
    expect(cp1.DatingEventRewardIds).not.toContain(LIMITED_EVENT_ID);

    const claimResp = await client.send(
      NetMsgId.char_dating_event_reward_receive_req,
      CharDatingEventRewardReceiveReqSchema,
      create(CharDatingEventRewardReceiveReqSchema, { CharId: CHAR_ID, EventId: LIMITED_EVENT_ID })
    );
    expect(claimResp.msgId).toBe(NetMsgId.char_dating_event_reward_receive_succeed_ack);

    const dupResp = await client.send(
      NetMsgId.char_dating_event_reward_receive_req,
      CharDatingEventRewardReceiveReqSchema,
      create(CharDatingEventRewardReceiveReqSchema, { CharId: CHAR_ID, EventId: LIMITED_EVENT_ID })
    );
    expect(dupResp.msgId).toBe(NetMsgId.char_dating_event_reward_receive_failed_ack);

    const relogged2 = await client.relog();
    expect(relogged2.inventory.getResourceCount(rewardItemId)).toBe(beforeQty + rewardQty);
    const cp2 = relogged2.toProto().Chars.find((c) => c.Tid === CHAR_ID)!;
    expect(cp2.DatingEventRewardIds).toContain(LIMITED_EVENT_ID);
  });

  test('affinityQuestReward_progressesClaimsAllAndPersists', async () => {
    const client = await PacketTestHarness.createClient();
    const ch = client.player.characters.getCharacterById(CHAR_ID)!;
    const beforeExp = ch.affinityExp;
    const beforeLevel = ch.affinityLevel;

    ch.setAdvance(2);
    ch.skills[0] = 4;
    ch.incrementDatingCount();
    ch.save();

    const relogged1 = await client.relog();
    const cp1 = relogged1.toProto().Chars.find((c) => c.Tid === CHAR_ID)!;
    const statusOf = (id: number) => cp1.AffinityQuests?.List.find((q) => q.Id === id)?.Status;
    expect(statusOf(10302)).toBe(1);
    expect(statusOf(10303)).toBe(1);
    expect(statusOf(10304)).toBe(1);
    expect(statusOf(10301)).toBe(0);

    const claimResp = await client.send(
      NetMsgId.char_affinity_quest_reward_receive_req,
      CharAffinityQuestRewardReceiveReqSchema,
      create(CharAffinityQuestRewardReceiveReqSchema, { CharId: CHAR_ID, QuestId: 0 })
    );
    expect(claimResp.msgId).toBe(NetMsgId.char_affinity_quest_reward_receive_succeed_ack);
    const claimAck = claimResp.parse(CharAffinityQuestRewardReceiveRespSchema);
    expect(
      (claimAck.Info?.AffinityLevel ?? 0) > beforeLevel || (claimAck.Info?.AffinityExp ?? 0) > beforeExp
    ).toBe(true);

    const dupResp = await client.send(
      NetMsgId.char_affinity_quest_reward_receive_req,
      CharAffinityQuestRewardReceiveReqSchema,
      create(CharAffinityQuestRewardReceiveReqSchema, { CharId: CHAR_ID, QuestId: 0 })
    );
    expect(dupResp.msgId).toBe(NetMsgId.char_affinity_quest_reward_receive_failed_ack);

    const relogged2 = await client.relog();
    const cp2 = relogged2.toProto().Chars.find((c) => c.Tid === CHAR_ID)!;
    const status2 = (id: number) => cp2.AffinityQuests?.List.find((q) => q.Id === id)?.Status;
    expect(status2(10302)).toBe(2);
    expect(status2(10303)).toBe(2);
    expect(status2(10304)).toBe(2);
  });

  test('plotRewardReceive_unknownAndValidPlot', async () => {
    const client = await PacketTestHarness.createClient();
    const missing = await client.send(
      NetMsgId.plot_reward_receive_req,
      UI32Schema,
      create(UI32Schema, { Value: 999999 })
    );
    expect(missing.msgId).toBe(NetMsgId.plot_reward_receive_succeed_ack);

    const plot = [...client.runtime.gameData.plotDataTable.values()].find((p) =>
      client.player.characters.hasCharacter(p.Char)
    )!;
    expect(plot).toBeDefined();
    const resp = await client.send(
      NetMsgId.plot_reward_receive_req,
      UI32Schema,
      create(UI32Schema, { Value: plot.Id })
    );
    expect(resp.msgId).toBe(NetMsgId.plot_reward_receive_succeed_ack);
  });
});
