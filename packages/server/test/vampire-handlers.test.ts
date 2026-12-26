import { describe, expect, test } from 'bun:test';
import { create, fromBinary } from '@bufbuild/protobuf';
import { StarTowerBuild } from '@nebula/game';
import { decodeMsg, NetMsgId } from '@nebula/proto';
import { UI32Schema, UseBuildSchema } from '@nebula/proto/gen/Public_pb';
import { VampireSurvivorApplyReqSchema } from '@nebula/proto/gen/VampireSurvivorApply_pb';
import {
  VampireSurvivorRewardChestReqSchema,
  VampireSurvivorRewardChestRespSchema,
} from '@nebula/proto/gen/VampireSurvivorRewardChest_pb';
import {
  VampireSurvivorRewardSelectReqSchema,
  VampireSurvivorRewardSelectRespSchema,
} from '@nebula/proto/gen/VampireSurvivorRewardSelect_pb';
import {
  VampireSurvivorSettleReqSchema,
  VampireSurvivorSettleRespSchema,
} from '@nebula/proto/gen/VampireSurvivorSettle_pb';
import { VampireTalentDetailRespSchema } from '@nebula/proto/gen/VampireTalentDetail_pb';
import { PacketTestHarness } from './harness';

function findNextTalentNotify(nextBytes: Uint8Array) {
  let bytes: Uint8Array | null = nextBytes.length > 0 ? nextBytes : null;
  while (bytes && bytes.length > 0) {
    const pkt = decodeMsg(bytes);
    if (pkt.msgId === NetMsgId.vampire_survivor_talent_node_notify) {
      return fromBinary(VampireTalentDetailRespSchema, pkt.payload);
    }
    const asGeneric = fromBinary(VampireTalentDetailRespSchema, pkt.payload);
    bytes = asGeneric.NextPackage.length > 0 ? asGeneric.NextPackage : null;
  }
  return null;
}

describe('VampireHandlersTest', () => {
  test('vampire_talent_detail_req encodes Nodes in Java toByteArray order', async () => {
    const client = await PacketTestHarness.createClient();
    const player = client.player;
    const root = [...client.runtime.gameData.vampireTalentDataTable].find(
      (t) => t.Prev.length === 0 && (t.Id - 1) % 64 < 56
    );
    expect(root).toBeDefined();

    // Seed enough fate cards so getTalentPoints() >= root.Point
    const neededCards = Math.ceil(root!.Point / 5);
    for (let i = 0; i < neededCards; i++) {
      player.progress.fateCards.add(900000 + i);
    }
    expect(player.vampireSurvivorManager.unlockTalent(root!.Id)).toBe(true);

    const detailResp = await client.send(NetMsgId.vampire_talent_detail_req);
    expect(detailResp.msgId).toBe(NetMsgId.vampire_talent_detail_succeed_ack);
    const detail = detailResp.parse(VampireTalentDetailRespSchema);
    const expected = player.vampireSurvivorManager.talents.toByteArray();
    const reversed = player.vampireSurvivorManager.talents.toBigEndianByteArray();
    expect(detail.Nodes).toEqual(expected);
    expect(detail.Nodes).not.toEqual(reversed);
  });

  test('vampire_survivor_talent_node_notify encodes Nodes in Java toByteArray order', async () => {
    const client = await PacketTestHarness.createClient();
    const player = client.player;
    player.level = 20;

    const root = [...client.runtime.gameData.vampireTalentDataTable].find(
      (t) => t.Prev.length === 0 && (t.Id - 1) % 64 < 56
    );
    expect(root).toBeDefined();
    const neededCards = Math.ceil(root!.Point / 5);
    for (let i = 0; i < neededCards; i++) {
      player.progress.fateCards.add(900000 + i);
    }
    expect(player.vampireSurvivorManager.unlockTalent(root!.Id)).toBe(true);

    const vs = [...client.runtime.gameData.vampireSurvivorDataTable].find(
      (d) => d.Mode === 1 && d.FateCardBundle.length > 0
    );
    expect(vs).toBeDefined();

    const build = new StarTowerBuild(player.starTowerManager);
    player.starTowerManager.addBuild(build);
    const buildId = build.uid;

    const applyResp = await client.send(NetMsgId.vampire_survivor_apply_req, VampireSurvivorApplyReqSchema, {
      Id: vs!.Id,
      Builds: [create(UseBuildSchema, { BuildId: buildId, Type: 1 })],
    });
    expect(applyResp.msgId).toBe(NetMsgId.vampire_survivor_apply_succeed_ack);
    const game = player.vampireSurvivorManager.game!;
    game.selectReward(0, false);

    const settleResp = await client.send(
      NetMsgId.vampire_survivor_settle_req,
      VampireSurvivorSettleReqSchema,
      {
        Defeat: true,
        Time: 10,
        KillCount: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      }
    );
    expect(settleResp.msgId).toBe(NetMsgId.vampire_survivor_settle_succeed_ack);
    const parsed = settleResp.parse(VampireSurvivorSettleRespSchema);
    const notify = findNextTalentNotify(parsed.NextPackage);
    expect(notify).not.toBeNull();
    expect(notify!.Nodes).toEqual(player.vampireSurvivorManager.talents.toByteArray());
  });

  test('vampire talent unlock, duplicate, show, reset and relog persistence', async () => {
    const client = await PacketTestHarness.createClient();
    const player = client.player;
    const root = [...client.runtime.gameData.vampireTalentDataTable].find((t) => t.Prev.length === 0);
    expect(root).toBeDefined();

    // Insufficient points
    expect(
      (await client.send(NetMsgId.vampire_talent_unlock_req, UI32Schema, { Value: root!.Id })).msgId
    ).toBe(NetMsgId.vampire_talent_unlock_failed_ack);

    const neededCards = Math.ceil(root!.Point / 5);
    for (let i = 0; i < neededCards; i++) player.progress.fateCards.add(910000 + i);
    player.progress.save();

    expect(
      (await client.send(NetMsgId.vampire_talent_unlock_req, UI32Schema, { Value: root!.Id })).msgId
    ).toBe(NetMsgId.vampire_talent_unlock_succeed_ack);
    // Duplicate rejected
    expect(
      (await client.send(NetMsgId.vampire_talent_unlock_req, UI32Schema, { Value: root!.Id })).msgId
    ).toBe(NetMsgId.vampire_talent_unlock_failed_ack);
    expect((await client.send(NetMsgId.vampire_talent_show_req)).msgId).toBe(
      NetMsgId.vampire_talent_show_succeed_ack
    );

    await client.relog();
    const afterUnlock = (await client.send(NetMsgId.vampire_talent_detail_req)).parse(
      VampireTalentDetailRespSchema
    );
    expect(afterUnlock.ActiveCount).toBe(neededCards);
    expect(afterUnlock.Nodes).toEqual(client.player.vampireSurvivorManager.talents.toByteArray());
    expect(client.player.vampireSurvivorManager.talents.isSet(root!.Id)).toBe(true);

    expect((await client.send(NetMsgId.vampire_talent_reset_req)).msgId).toBe(
      NetMsgId.vampire_talent_reset_succeed_ack
    );
    await client.relog();
    expect(client.player.vampireSurvivorManager.getUsedTalentPoints()).toBe(0);
  });

  test('vampire reward_select and reward_chest handlers', async () => {
    const client = await PacketTestHarness.createClient();
    const player = client.player;
    player.level = 20;

    // Fails without active game
    expect(
      (
        await client.send(NetMsgId.vampire_survivor_reward_select_req, VampireSurvivorRewardSelectReqSchema, {
          Index: 0,
          ReRoll: false,
        })
      ).msgId
    ).toBe(NetMsgId.vampire_survivor_reward_select_failed_ack);
    expect(
      (
        await client.send(NetMsgId.vampire_survivor_reward_chest_req, VampireSurvivorRewardChestReqSchema, {
          EventType: 1,
          Number: 1,
        })
      ).msgId
    ).toBe(NetMsgId.vampire_survivor_reward_chest_failed_ack);

    const vs = [...client.runtime.gameData.vampireSurvivorDataTable].find(
      (d) => d.Mode === 1 && d.FateCardBundle.length > 0
    );
    expect(vs).toBeDefined();
    const build = new StarTowerBuild(player.starTowerManager);
    player.starTowerManager.addBuild(build);
    expect(
      (
        await client.send(NetMsgId.vampire_survivor_apply_req, VampireSurvivorApplyReqSchema, {
          Id: vs!.Id,
          Builds: [create(UseBuildSchema, { BuildId: build.uid, Type: 1 })],
        })
      ).msgId
    ).toBe(NetMsgId.vampire_survivor_apply_succeed_ack);

    const selectResp = await client.send(
      NetMsgId.vampire_survivor_reward_select_req,
      VampireSurvivorRewardSelectReqSchema,
      { Index: 0, ReRoll: false }
    );
    expect(selectResp.msgId).toBe(NetMsgId.vampire_survivor_reward_select_succeed_ack);
    expect(selectResp.parse(VampireSurvivorRewardSelectRespSchema).Resp?.FateCardId ?? 0).toBeGreaterThan(0);

    const chestResp = await client.send(
      NetMsgId.vampire_survivor_reward_chest_req,
      VampireSurvivorRewardChestReqSchema,
      { EventType: 1, Number: 1 }
    );
    expect(chestResp.msgId).toBe(NetMsgId.vampire_survivor_reward_chest_succeed_ack);
    expect(chestResp.parse(VampireSurvivorRewardChestRespSchema).ChestCards.length).toBeGreaterThan(0);
  });
});
