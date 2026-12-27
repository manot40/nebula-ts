import { describe, expect, test } from 'bun:test';
import { NetMsgId } from '@nebula/proto';
import { DictRewardReqSchema } from '@nebula/proto/gen/DictionaryRewardReceive_pb';
import { PlayerCharsShowReqSchema } from '@nebula/proto/gen/PlayerCharsShow_pb';
import { PlayerFormationReqSchema } from '@nebula/proto/gen/PlayerFormation_pb';
import { PlayerHonorEditReqSchema } from '@nebula/proto/gen/PlayerHonorEdit_pb';
import { PlayerTitleEditReqSchema } from '@nebula/proto/gen/PlayerTitleEdit_pb';
import { ChangeInfoSchema, NewbieInfoSchema } from '@nebula/proto/gen/Public_pb';
import { INTRO_GUIDE_ID } from '@nebula/shared';
import type { Player } from '@nebula/game';
import { PacketTestHarness } from './harness';

function assertAllGuideGroupsCompleted(
  player: Player,
  gd: { guideGroupDataTable: Iterable<{ Id: number }> }
) {
  const byGroup = new Map<number, number>();
  for (const entry of player.toProto().Acc?.Newbies ?? []) {
    byGroup.set(entry.GroupId, entry.StepId);
  }
  expect(byGroup.get(INTRO_GUIDE_ID)).toBe(-1);
  for (const guide of gd.guideGroupDataTable) {
    expect(byGroup.get(guide.Id)).toBe(-1);
  }
}

describe('PlayerLearnTest, WorldClassAdvanceTest & DictionaryRewardTest (Tier 1)', () => {
  test('playerLearn_persistsNewbieInfoAcrossRelog', async () => {
    const rt = await PacketTestHarness.createRuntime();
    const client = await PacketTestHarness.createClient(rt);
    const prevSkipIntro = rt.config.serverOptions.skipIntro;
    try {
      rt.config.serverOptions.skipIntro = false;
      await rt.gameStore.updateFields('players', client.player.uid, {
        newbieInfo: { [String(INTRO_GUIDE_ID)]: -1 },
      });
      await client.relog();

      const learnResp = await client.send(NetMsgId.player_learn_req, NewbieInfoSchema, {
        GroupId: 101,
        StepId: 5,
      });
      expect(learnResp.msgId).toBe(NetMsgId.player_learn_succeed_ack);

      const player = await client.relog();
      const newbies = player.toProto().Acc?.Newbies ?? [];
      expect(newbies.some((e) => e.GroupId === 101 && e.StepId === 5)).toBe(true);
      expect(newbies.some((e) => e.GroupId !== 101 && e.GroupId !== INTRO_GUIDE_ID && e.StepId === -1)).toBe(
        false
      );
    } finally {
      rt.config.serverOptions.skipIntro = prevSkipIntro;
    }
  });

  test('establishedAccounts_seedAllGuideGroupsOnLoad', async () => {
    const rt = await PacketTestHarness.createRuntime();
    const legacyClient = await PacketTestHarness.createClient(rt);
    const migratedClient = await PacketTestHarness.createClient(rt);
    const prevSkipIntro = rt.config.serverOptions.skipIntro;
    try {
      rt.config.serverOptions.skipIntro = false;
      await rt.gameStore.unsetField('players', legacyClient.player.uid, 'newbieInfo');
      assertAllGuideGroupsCompleted(await legacyClient.relog(), rt.gameData);

      migratedClient.player.setLevel(5);
      await migratedClient.player.afterResponse();
      await rt.gameStore.updateFields('players', migratedClient.player.uid, { newbieInfo: { '2': 3 } });
      assertAllGuideGroupsCompleted(await migratedClient.relog(), rt.gameData);
    } finally {
      rt.config.serverOptions.skipIntro = prevSkipIntro;
    }
  });

  test('skipIntroEnabled_completesAllGuideGroups', async () => {
    const client = await PacketTestHarness.createClient();
    assertAllGuideGroupsCompleted(client.player, client.runtime.gameData);
    assertAllGuideGroupsCompleted(await client.relog(), client.runtime.gameData);
  });

  test('worldClassAdvance_rejectsWhenNoNextStage', async () => {
    const client = await PacketTestHarness.createClient();
    const resp = await client.sendEmpty(NetMsgId.player_world_class_advance_req);
    expect(resp.msgId).toBe(NetMsgId.player_world_class_advance_failed_ack);
  });

  test('claimDictionaryReward_singleBatchDuplicateAndRelog', async () => {
    const client = await PacketTestHarness.createClient();
    let player = client.player;
    const gd = client.runtime.gameData;

    const tab = [...gd.dictionaryTabDataTable.values()].find((t) => t.entries.length >= 2)!;
    const first = tab.entries[0]!;
    const dustBefore = player.inventory.getResourceCount(first.ItemId);

    const singleResp = await client.send(NetMsgId.dictionary_reward_receive_req, DictRewardReqSchema, {
      TabId: tab.Id,
      Index: first.Index,
    });
    expect(singleResp.msgId).toBe(NetMsgId.dictionary_reward_receive_succeed_ack);
    singleResp.parse(ChangeInfoSchema);
    expect(player.inventory.getResourceCount(first.ItemId)).toBe(dustBefore + first.Qty);

    const dupResp = await client.send(NetMsgId.dictionary_reward_receive_req, DictRewardReqSchema, {
      TabId: tab.Id,
      Index: first.Index,
    });
    expect(dupResp.msgId).toBe(NetMsgId.dictionary_reward_receive_failed_ack);

    const expectedRest = tab.entries
      .filter((e) => e.Id !== first.Id && e.ItemId === first.ItemId)
      .reduce((acc, e) => acc + e.Qty, 0);
    const batchResp = await client.send(NetMsgId.dictionary_reward_receive_req, DictRewardReqSchema, {
      TabId: tab.Id,
      Index: 0,
    });
    expect(batchResp.msgId).toBe(NetMsgId.dictionary_reward_receive_succeed_ack);
    batchResp.parse(ChangeInfoSchema);
    expect(player.inventory.getResourceCount(first.ItemId)).toBe(dustBefore + first.Qty + expectedRest);

    expect(
      (
        await client.send(NetMsgId.dictionary_reward_receive_req, DictRewardReqSchema, {
          TabId: tab.Id,
          Index: 0,
        })
      ).msgId
    ).toBe(NetMsgId.dictionary_reward_receive_failed_ack);

    player = await client.relog();
    const tabProto = player.toProto().Dictionaries.find((t) => t.TabId === tab.Id)!;
    expect(tabProto.Entries.length).toBeGreaterThanOrEqual(2);
    for (const e of tabProto.Entries) expect(e.Status).toBe(2);
  });
});

describe('Player formation and profile validation parity', () => {
  const CHAR_ID = 103;

  test('player_formation_req rejects unowned and duplicate chars or discs', async () => {
    const client = await PacketTestHarness.createClient();
    const ownedChars = [...client.player.characters.getCharacterCollection()].map((c) => c.charId);
    const ownedDiscs = [...client.player.characters.getDiscCollection()].map((d) => d.discId);
    const unownedChar = [...client.runtime.gameData.characterDataTable].find(
      (c) => !client.player.characters.hasCharacter(c.Id)
    )!.Id;
    const unownedDisc = [...client.runtime.gameData.discDataTable].find(
      (d) => !client.player.characters.hasDisc(d.Id)
    )!.Id;

    expect(ownedChars.length).toBeGreaterThanOrEqual(3);
    expect(ownedDiscs.length).toBeGreaterThanOrEqual(3);

    const validChars = [ownedChars[0]!, ownedChars[1]!, ownedChars[2]!];
    const validDiscs = [ownedDiscs[0]!, ownedDiscs[1]!, ownedDiscs[2]!];

    const badChar = await client.send(NetMsgId.player_formation_req, PlayerFormationReqSchema, {
      Formation: {
        Number: 1,
        CharIds: [unownedChar, validChars[1]!, validChars[2]!],
        DiscIds: validDiscs,
      },
    });
    expect(badChar.msgId).toBe(NetMsgId.player_formation_failed_ack);

    const dupChar = await client.send(NetMsgId.player_formation_req, PlayerFormationReqSchema, {
      Formation: {
        Number: 1,
        CharIds: [validChars[0]!, validChars[0]!, validChars[1]!],
        DiscIds: validDiscs,
      },
    });
    expect(dupChar.msgId).toBe(NetMsgId.player_formation_failed_ack);

    const badDisc = await client.send(NetMsgId.player_formation_req, PlayerFormationReqSchema, {
      Formation: {
        Number: 1,
        CharIds: validChars,
        DiscIds: [unownedDisc, validDiscs[1]!, validDiscs[2]!],
      },
    });
    expect(badDisc.msgId).toBe(NetMsgId.player_formation_failed_ack);

    const dupDisc = await client.send(NetMsgId.player_formation_req, PlayerFormationReqSchema, {
      Formation: {
        Number: 1,
        CharIds: validChars,
        DiscIds: [validDiscs[0]!, validDiscs[0]!, validDiscs[1]!],
      },
    });
    expect(dupDisc.msgId).toBe(NetMsgId.player_formation_failed_ack);

    const ok = await client.send(NetMsgId.player_formation_req, PlayerFormationReqSchema, {
      Formation: {
        Number: 1,
        CharIds: validChars,
        DiscIds: [...validDiscs, 0, 0, 0],
      },
    });
    expect(ok.msgId).toBe(NetMsgId.player_formation_succeed_ack);
  });

  test('player_chars_show_req rejects duplicates and friend proto shows real level and skin', async () => {
    const client = await PacketTestHarness.createClient();
    const ch = client.player.characters.getCharacterById(CHAR_ID)!;
    ch.level = 35;
    ch.skin = ch.charId * 100 + 2;

    const dup = await client.send(NetMsgId.player_chars_show_req, PlayerCharsShowReqSchema, {
      CharIds: [CHAR_ID, CHAR_ID],
    });
    expect(dup.msgId).toBe(NetMsgId.player_chars_show_failed_ack);

    const ok = await client.send(NetMsgId.player_chars_show_req, PlayerCharsShowReqSchema, {
      CharIds: [CHAR_ID, 0, 0],
    });
    expect(ok.msgId).toBe(NetMsgId.player_chars_show_succeed_ack);

    const friend = client.player.getFriendProto();
    expect(friend.CharShows[0]?.CharId).toBe(CHAR_ID);
    expect(friend.CharShows[0]?.Level).toBe(35);
    expect(friend.CharShows[0]?.Skin).toBe(ch.charId * 100 + 2);
    expect(friend.CharShows[1]?.CharId).toBe(0);
    expect(friend.CharShows[1]?.Level).toBe(0);
    expect(friend.CharShows[1]?.Skin).toBe(0);
  });

  test('player_honor_edit_req rejects duplicate non-zero honors', async () => {
    const client = await PacketTestHarness.createClient();
    const honor = [...client.runtime.gameData.honorDataTable].find((h) => h.valid)!;
    client.player.inventory.addHonor(honor.Id);

    const dup = await client.send(NetMsgId.player_honor_edit_req, PlayerHonorEditReqSchema, {
      List: [honor.Id, honor.Id, 0],
    });
    expect(dup.msgId).toBe(NetMsgId.player_honor_edit_failed_ack);

    const ok = await client.send(NetMsgId.player_honor_edit_req, PlayerHonorEditReqSchema, {
      List: [honor.Id, 0, 0],
    });
    expect(ok.msgId).toBe(NetMsgId.player_honor_edit_succeed_ack);
  });

  test('player_title_edit_req enforces prefix and suffix TitleType', async () => {
    const client = await PacketTestHarness.createClient();
    const prefix = [...client.runtime.gameData.titleDataTable].find((t) => t.TitleType === 1)!;
    const suffix = [...client.runtime.gameData.titleDataTable].find((t) => t.TitleType === 2)!;
    client.player.inventory.addTitle(prefix.Id);
    client.player.inventory.addTitle(suffix.Id);

    const swapped = await client.send(NetMsgId.player_title_edit_req, PlayerTitleEditReqSchema, {
      TitlePrefix: suffix.Id,
      TitleSuffix: prefix.Id,
    });
    expect(swapped.msgId).toBe(NetMsgId.player_title_edit_failed_ack);

    const ok = await client.send(NetMsgId.player_title_edit_req, PlayerTitleEditReqSchema, {
      TitlePrefix: prefix.Id,
      TitleSuffix: suffix.Id,
    });
    expect(ok.msgId).toBe(NetMsgId.player_title_edit_succeed_ack);
  });
});
