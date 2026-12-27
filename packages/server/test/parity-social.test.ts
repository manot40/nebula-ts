import { describe, expect, test } from 'bun:test';
import { create } from '@bufbuild/protobuf';
import { NetMsgId } from '@nebula/proto';
import { FriendNameSearchReqSchema, FriendNameSearchRespSchema } from '@nebula/proto/gen/FriendNameSearch_pb';
import { MallActivityListSchema } from '@nebula/proto/gen/MallActivityListOuterClass_pb';
import { MallCustomPackageListSchema } from '@nebula/proto/gen/MallCustomPackageListOuterClass_pb';
import { OrderInfoSchema } from '@nebula/proto/gen/MallGemOrder_pb';
import { PlayerInfoSchema } from '@nebula/proto/gen/PlayerData_pb';
import { PlayerSurveyReqSchema } from '@nebula/proto/gen/PlayerSurvey_pb';
import {
  ErrorSchema,
  LastReadSchema,
  LastReadStorySetSchema,
  StringSchema,
} from '@nebula/proto/gen/Public_pb';
import { RedeemCodeRespSchema } from '@nebula/proto/gen/RedeemCode_pb';
import { GOLD_ITEM_ID, PlayerErrorCode, getCurrentServerTime } from '@nebula/shared';
import { PacketTestHarness } from './harness';

const MALL_ACTIVITY_PRODUCT = 'pack.18_qd';
const MALL_ACTIVITY_ID = 302001;

describe('ShopAccountSocialParityTest', () => {
  test('mallActivityOrder activates MallLoginActivity on collect', async () => {
    const rt = await PacketTestHarness.createRuntime();
    const activities = rt.activityModule.activities;
    const added = !activities.includes(MALL_ACTIVITY_ID);
    if (added) activities.push(MALL_ACTIVITY_ID);

    try {
      const client = await PacketTestHarness.createClient(rt);
      client.player.activityManager.init();

      const orderResp = await client.send(NetMsgId.mall_activity_order_req, StringSchema, {
        Value: MALL_ACTIVITY_PRODUCT,
      });
      expect(orderResp.msgId).toBe(NetMsgId.mall_activity_order_succeed_ack);
      const order = orderResp.parse(OrderInfoSchema);
      expect(order.Id.length).toBeGreaterThan(0);

      const collectResp = await client.send(NetMsgId.mall_order_collect_req, StringSchema, {
        Value: order.Id,
      });
      expect(collectResp.msgId).toBe(NetMsgId.mall_order_collect_succeed_ack);

      await client.relog();

      const listResp = await client.sendEmpty(NetMsgId.mall_activity_list_req);
      expect(listResp.msgId).toBe(NetMsgId.mall_activity_list_succeed_ack);
      const list = listResp.parse(MallActivityListSchema);
      const entry = list.List.find((item) => item.Id === MALL_ACTIVITY_PRODUCT);
      expect(entry?.Purchased).toBe(true);
    } finally {
      if (added) {
        const idx = activities.indexOf(MALL_ACTIVITY_ID);
        if (idx >= 0) activities.splice(idx, 1);
      }
    }
  });
  test('mallCustomPackageList returns empty list', async () => {
    const client = await PacketTestHarness.createClient();
    const resp = await client.sendEmpty(NetMsgId.mall_custom_package_list_req);
    expect(resp.msgId).toBe(NetMsgId.mall_custom_package_list_succeed_ack);
    expect(resp.parse(MallCustomPackageListSchema).List.length).toBe(0);
  });

  test('friendNameSearch matches substring case-insensitive and excludes self', async () => {
    const runtime = await PacketTestHarness.createRuntime();
    const alice = await PacketTestHarness.createClient(runtime);
    const bob = await PacketTestHarness.createClient(runtime);

    alice.player.editName('AliceAlpha');
    bob.player.editName('BobBeta');
    alice.player.save();
    bob.player.save();
    await alice.player.afterResponse();
    await bob.player.afterResponse();

    const bobSearch = await alice.send(NetMsgId.friend_name_search_req, FriendNameSearchReqSchema, {
      Name: 'bob',
    });
    expect(bobSearch.msgId).toBe(NetMsgId.friend_name_search_succeed_ack);
    const bobResults = bobSearch.parse(FriendNameSearchRespSchema);
    expect(bobResults.Friends.some((f) => Number(f.Id) === bob.player.uid)).toBe(true);
    expect(bobResults.Friends.some((f) => Number(f.Id) === alice.player.uid)).toBe(false);

    const selfSearch = await alice.send(NetMsgId.friend_name_search_req, FriendNameSearchReqSchema, {
      Name: 'alice',
    });
    expect(selfSearch.msgId).toBe(NetMsgId.friend_name_search_succeed_ack);
    expect(selfSearch.parse(FriendNameSearchRespSchema).Friends.length).toBe(0);
  });

  test('playerLastReadUpdate persists in PlayerInfo across relog', async () => {
    const client = await PacketTestHarness.createClient();
    const req = create(LastReadSchema, {
      Type: 1,
      StorySet: create(LastReadStorySetSchema, { ChapterId: 101, SectionId: 10101 }),
    });
    expect((await client.send(NetMsgId.player_last_read_update_req, LastReadSchema, req)).msgId).toBe(
      NetMsgId.player_last_read_update_succeed_ack
    );

    await client.relog();
    const dataResp = await client.sendEmpty(NetMsgId.player_data_req);
    expect(dataResp.msgId).toBe(NetMsgId.player_data_succeed_ack);
    const playerInfo = dataResp.parse(PlayerInfoSchema);
    expect(playerInfo.LastRead?.Type).toBe(1);
    expect(playerInfo.LastRead?.StorySet?.ChapterId).toBe(101);
    expect(playerInfo.LastRead?.StorySet?.SectionId).toBe(10101);
  });

  test('playerSurvey and redeemCode return expected error codes', async () => {
    const client = await PacketTestHarness.createClient();

    const surveyResp = await client.send(NetMsgId.player_survey_req, PlayerSurveyReqSchema, { SurveyId: 1n });
    expect(surveyResp.msgId).toBe(NetMsgId.player_survey_failed_ack);
    expect(surveyResp.parse(ErrorSchema).Code).toBe(PlayerErrorCode.ErrSurveyNotFound);

    const redeemResp = await client.send(NetMsgId.redeem_code_req, StringSchema, { Value: 'INVALID' });
    expect(redeemResp.msgId).toBe(NetMsgId.redeem_code_failed_ack);
    expect(redeemResp.parse(ErrorSchema).Code).toBe(PlayerErrorCode.ErrRedeemCodeInvalid);
  });

  test('redeem_code_req validates catalog, expiry, grants items, and persists usage across relog', async () => {
    const redeemCodes = new Map([
      ['WELCOME100', { code: 'WELCOME100', items: { [GOLD_ITEM_ID]: 100 } }],
      [
        'EXPIRED1',
        { code: 'EXPIRED1', items: { [GOLD_ITEM_ID]: 50 }, expireAt: getCurrentServerTime() - 60 },
      ],
    ]);
    const rt = await PacketTestHarness.createRuntime();
    rt.redeemCodes.clear();
    for (const [k, v] of redeemCodes) rt.redeemCodes.set(k, v);
    const client = await PacketTestHarness.createClient(rt);

    const unknown = await client.send(NetMsgId.redeem_code_req, StringSchema, { Value: 'NOPE' });
    expect(unknown.msgId).toBe(NetMsgId.redeem_code_failed_ack);
    expect(unknown.parse(ErrorSchema).Code).toBe(PlayerErrorCode.ErrRedeemCodeInvalid);

    const expired = await client.send(NetMsgId.redeem_code_req, StringSchema, { Value: 'expired1' });
    expect(expired.msgId).toBe(NetMsgId.redeem_code_failed_ack);
    expect(expired.parse(ErrorSchema).Code).toBe(PlayerErrorCode.ErrRedeemCodeInvalid);

    const goldBefore = client.player.inventory.getResourceCount(GOLD_ITEM_ID);
    const ok = await client.send(NetMsgId.redeem_code_req, StringSchema, { Value: ' welcome100 ' });
    expect(ok.msgId).toBe(NetMsgId.redeem_code_succeed_ack);
    const ack = ok.parse(RedeemCodeRespSchema);
    expect(ack.Items.length).toBe(1);
    expect(ack.Items[0]?.Tid).toBe(GOLD_ITEM_ID);
    expect(ack.Items[0]?.Qty).toBe(100);
    expect(ack.Change).toBeDefined();
    expect(client.player.inventory.getResourceCount(GOLD_ITEM_ID)).toBe(goldBefore + 100);

    const relogged = await client.relog();
    expect(relogged.inventory.getResourceCount(GOLD_ITEM_ID)).toBe(goldBefore + 100);

    const dup = await client.send(NetMsgId.redeem_code_req, StringSchema, { Value: 'WELCOME100' });
    expect(dup.msgId).toBe(NetMsgId.redeem_code_failed_ack);
    expect(dup.parse(ErrorSchema).Code).toBe(PlayerErrorCode.ErrRedeemCodeAlreadyUsed);
  });
});
