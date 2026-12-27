import { describe, expect, test } from 'bun:test';
import { create } from '@bufbuild/protobuf';
import { StarTowerEventDef } from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import {
  StarTowerBookCharPotentialSchema,
  StarTowerBookPotentialSchema,
} from '@nebula/proto/gen/PublicStarTower_pb';
import { FormationInfoSchema } from '@nebula/proto/gen/Public_pb';
import { StarTowerApplyReqSchema } from '@nebula/proto/gen/StarTowerApply_pb';
import { StarTowerBuildGeneratorReqSchema } from '@nebula/proto/gen/StarTowerBuildGenerator_pb';
import {
  StarTowerInteractReqSchema,
  StarTowerInteractRespSchema,
} from '@nebula/proto/gen/StarTowerInteract_pb';
import { StarTowerNpcEventCase } from '@nebula/game';
import { TOWER_COIN_ITEM_ID, TOWER_EXPRESS_PASS_ID } from '@nebula/shared';
import { PacketTestHarness } from './harness';

function makeNpcEventCase(optionId: number, eventId = 103): StarTowerNpcEventCase {
  const def = new StarTowerEventDef();
  def.Id = eventId;
  const evt = new StarTowerNpcEventCase(9133, def);
  evt.options.length = 0;
  evt.options.push(optionId);
  return evt;
}

async function startTowerRun() {
  const client = await PacketTestHarness.createClient();
  const player = client.player;
  const towerId = [...client.runtime.gameData.starTowerDataTable][0]!.Id;
  const chars = [...player.characters.getCharacterCollection()].slice(0, 3).map((c) => c.charId);
  const discs = [...player.characters.getDiscCollection()].slice(0, 3).map((d) => d.discId);
  expect(
    player.formations.updateFormation(
      create(FormationInfoSchema, {
        Number: 1,
        CharIds: chars,
        DiscIds: discs,
      })
    )
  ).toBe(true);
  expect(
    player.starTowerManager.apply(
      create(StarTowerApplyReqSchema, {
        Id: towerId,
        FormationId: 1,
        Sweep: false,
      })
    )
  ).not.toBeNull();
  return player.starTowerManager.game!;
}

describe('Star Tower NPC event options and build generator caps', () => {
  test('option 10301 spends 5 sub notes for 150 coins and fails when insufficient', async () => {
    const game = await startTowerRun();
    const room = game.room;
    const evt = makeNpcEventCase(10301, 103);
    room.addCase(evt);

    game.items.clear();
    const coinsBefore = game.getResCount(TOWER_COIN_ITEM_ID);
    const failRsp = evt.interact(
      create(StarTowerInteractReqSchema, { Id: evt.id, SelectReq: { Index: 0 } }),
      create(StarTowerInteractRespSchema, { Id: evt.id })
    );
    expect(failRsp.SelectResp?.Resp?.OptionsResult).toBe(false);
    expect(game.getResCount(TOWER_COIN_ITEM_ID)).toBe(coinsBefore);

    game.items.set(90011, 5);
    const okRsp = evt.interact(
      create(StarTowerInteractReqSchema, { Id: evt.id, SelectReq: { Index: 0 } }),
      create(StarTowerInteractRespSchema, { Id: evt.id })
    );
    expect(okRsp.SelectResp?.Resp?.OptionsResult).toBe(true);
    expect(game.items.get(90011)).toBe(0);
    expect(game.getResCount(TOWER_COIN_ITEM_ID)).toBe(coinsBefore + 150);
  });

  test('option 10302 grants 30 coins directly', async () => {
    const game = await startTowerRun();
    const evt = makeNpcEventCase(10302, 103);
    game.room.addCase(evt);

    const coinsBefore = game.getResCount(TOWER_COIN_ITEM_ID);
    const rsp = evt.interact(
      create(StarTowerInteractReqSchema, { Id: evt.id, SelectReq: { Index: 0 } }),
      create(StarTowerInteractRespSchema, { Id: evt.id })
    );
    expect(rsp.SelectResp?.Resp?.OptionsResult).toBe(true);
    expect(game.getResCount(TOWER_COIN_ITEM_ID)).toBe(coinsBefore + 30);
  });

  test('option 10401 spends 10 sub notes for a rare potential selector', async () => {
    const game = await startTowerRun();
    const evt = makeNpcEventCase(10401, 104);
    game.room.addCase(evt);

    game.items.clear();
    game.items.set(90011, 9);
    const failRsp = evt.interact(
      create(StarTowerInteractReqSchema, { Id: evt.id, SelectReq: { Index: 0 } }),
      create(StarTowerInteractRespSchema, { Id: evt.id })
    );
    expect(failRsp.SelectResp?.Resp?.OptionsResult).toBe(false);
    expect(failRsp.Cases.length).toBe(0);

    game.items.set(90011, 6);
    game.items.set(90012, 4);
    const okRsp = evt.interact(
      create(StarTowerInteractReqSchema, { Id: evt.id, SelectReq: { Index: 0 } }),
      create(StarTowerInteractRespSchema, { Id: evt.id })
    );
    expect(okRsp.SelectResp?.Resp?.OptionsResult).toBe(true);
    expect(game.items.get(90011) + game.items.get(90012)).toBe(0);
    expect(okRsp.Cases.length).toBe(1);
  });

  test('star_tower_build_generator_req enforces main 8 / support 7 / core 2 potential caps', async () => {
    const client = await PacketTestHarness.createClient();
    const player = client.player;
    const gd = client.runtime.gameData;
    const chars = [...player.characters.getCharacterCollection()].slice(0, 3).map((c) => c.charId);
    const discs = [...player.characters.getDiscCollection()].slice(0, 3).map((d) => d.discId);
    player.inventory.addItem(TOWER_EXPRESS_PASS_ID, 20);

    const normalPots = (cid: number) =>
      [...gd.potentialDataTable].filter((p) => p.CharId === cid && !p.isSpecial());
    const corePots = (cid: number) =>
      [...gd.potentialDataTable].filter((p) => p.CharId === cid && p.isSpecial());

    const mainNorm = normalPots(chars[0]!);
    const mainCore = corePots(chars[0]!);
    const sup1Norm = normalPots(chars[1]!);
    const sup1Core = corePots(chars[1]!);
    const sup2Norm = normalPots(chars[2]!);
    const sup2Core = corePots(chars[2]!);

    expect(mainNorm.length).toBeGreaterThanOrEqual(9);
    expect(sup1Norm.length).toBeGreaterThanOrEqual(8);
    expect(mainCore.length).toBeGreaterThanOrEqual(3);

    const sendGen = (mainIds: number[], sup1Ids: number[], sup2Ids: number[]) =>
      client.send(NetMsgId.star_tower_build_generator_req, StarTowerBuildGeneratorReqSchema, {
        Name: 'CapTest',
        DiscIds: discs,
        CharPotentials: [
          create(StarTowerBookCharPotentialSchema, {
            CharId: chars[0]!,
            Potentials: mainIds.map((id) => create(StarTowerBookPotentialSchema, { Id: id, Level: 1 })),
          }),
          create(StarTowerBookCharPotentialSchema, {
            CharId: chars[1]!,
            Potentials: sup1Ids.map((id) => create(StarTowerBookPotentialSchema, { Id: id, Level: 1 })),
          }),
          create(StarTowerBookCharPotentialSchema, {
            CharId: chars[2]!,
            Potentials: sup2Ids.map((id) => create(StarTowerBookPotentialSchema, { Id: id, Level: 1 })),
          }),
        ],
      });

    // Main normal > 8 fails
    expect(
      (
        await sendGen(
          mainNorm.slice(0, 9).map((p) => p.Id),
          [],
          []
        )
      ).msgId
    ).toBe(NetMsgId.star_tower_build_generator_failed_ack);

    // Support normal > 7 fails
    expect(
      (
        await sendGen(
          [],
          sup1Norm.slice(0, 8).map((p) => p.Id),
          []
        )
      ).msgId
    ).toBe(NetMsgId.star_tower_build_generator_failed_ack);

    // Core > 2 fails
    expect(
      (
        await sendGen(
          mainCore.slice(0, 3).map((p) => p.Id),
          [],
          []
        )
      ).msgId
    ).toBe(NetMsgId.star_tower_build_generator_failed_ack);

    // Exact caps succeed (main 8 normal + 2 core, support 7 normal + 2 core)
    expect(
      (
        await sendGen(
          [...mainNorm.slice(0, 8), ...mainCore.slice(0, 2)].map((p) => p.Id),
          [...sup1Norm.slice(0, 7), ...sup1Core.slice(0, 2)].map((p) => p.Id),
          [...sup2Norm.slice(0, 7), ...sup2Core.slice(0, 2)].map((p) => p.Id)
        )
      ).msgId
    ).toBe(NetMsgId.star_tower_build_generator_succeed_ack);
  });
});
