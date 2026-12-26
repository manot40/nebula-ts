import { describe, expect, test } from 'bun:test';
import { NetMsgId } from '@nebula/proto';
import { FriendNameSearchReqSchema, FriendNameSearchRespSchema } from '@nebula/proto/gen/FriendNameSearch_pb';
import { MallCustomPackageListSchema } from '@nebula/proto/gen/MallCustomPackageListOuterClass_pb';
import { PlayerInfoSchema } from '@nebula/proto/gen/PlayerData_pb';
import { PlayerSurveyReqSchema } from '@nebula/proto/gen/PlayerSurvey_pb';
import {
  ErrorSchema,
  LastReadSchema,
  LastReadStorySetSchema,
  StringSchema,
} from '@nebula/proto/gen/Public_pb';
import { PlayerErrorCode } from '@nebula/shared';
import { PacketTestHarness, create } from './harness';

// Note: mallActivityOrder_activatesMallLoginActivityOnCollect depends on Phase 4B ActivityModule.
describe('ShopAccountSocialParityTest', () => {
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

    const bobSearch = await alice.send(
      NetMsgId.friend_name_search_req,
      FriendNameSearchReqSchema,
      create(FriendNameSearchReqSchema, { Name: 'bob' })
    );
    expect(bobSearch.msgId).toBe(NetMsgId.friend_name_search_succeed_ack);
    const bobResults = bobSearch.parse(FriendNameSearchRespSchema);
    expect(bobResults.Friends.some((f) => Number(f.Id) === bob.player.uid)).toBe(true);
    expect(bobResults.Friends.some((f) => Number(f.Id) === alice.player.uid)).toBe(false);

    const selfSearch = await alice.send(
      NetMsgId.friend_name_search_req,
      FriendNameSearchReqSchema,
      create(FriendNameSearchReqSchema, { Name: 'alice' })
    );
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

    const surveyResp = await client.send(
      NetMsgId.player_survey_req,
      PlayerSurveyReqSchema,
      create(PlayerSurveyReqSchema, { SurveyId: 1n })
    );
    expect(surveyResp.msgId).toBe(NetMsgId.player_survey_failed_ack);
    expect(surveyResp.parse(ErrorSchema).Code).toBe(PlayerErrorCode.ErrSurveyNotFound);

    const redeemResp = await client.send(
      NetMsgId.redeem_code_req,
      StringSchema,
      create(StringSchema, { Value: 'INVALID' })
    );
    expect(redeemResp.msgId).toBe(NetMsgId.redeem_code_failed_ack);
    expect(redeemResp.parse(ErrorSchema).Code).toBe(PlayerErrorCode.ErrRedeemCodeInvalid);
  });
});
