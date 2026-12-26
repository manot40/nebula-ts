import { describe, expect, test } from 'bun:test';
import { NetMsgId } from '@nebula/proto';
import { DailyInstanceApplyReqSchema } from '@nebula/proto/gen/DailyInstanceApply_pb';
import {
  DailyInstanceSettleReqSchema,
  DailyInstanceSettleRespSchema,
} from '@nebula/proto/gen/DailyInstanceSettle_pb';
import { LastReadSchema } from '@nebula/proto/gen/Public_pb';
import { StoryApplyReqSchema } from '@nebula/proto/gen/StoryApply_pb';
import { StorySetInfoRespSchema } from '@nebula/proto/gen/StorySetInfo_pb';
import { StorySetRewardReceiveReqSchema } from '@nebula/proto/gen/StorySetRewardReceive_pb';
import { StorySettleReqSchema, StorySettleSchema } from '@nebula/proto/gen/StorySett_pb';
import { PacketTestHarness, create } from './harness';

describe('story & instance handlers', () => {
  test('story apply/settle/set info/set reward/last read round-trip and relog', async () => {
    const client = await PacketTestHarness.createClient();
    const { gameData } = client.runtime;
    const storyDef = [...gameData.storyDataTable][0]!;
    const setSection = [...gameData.storySetSectionDataTable][0]!;

    expect(
      (
        await client.send(
          NetMsgId.story_apply_req,
          StoryApplyReqSchema,
          create(StoryApplyReqSchema, { Idx: storyDef.Id })
        )
      ).msgId
    ).toBe(NetMsgId.story_apply_succeed_ack);

    const settleResp = await client.send(
      NetMsgId.story_settle_req,
      StorySettleReqSchema,
      create(StorySettleReqSchema, {
        List: [create(StorySettleSchema, { Idx: storyDef.Id })],
      })
    );
    expect(settleResp.msgId).toBe(NetMsgId.story_settle_succeed_ack);
    expect(client.player.storyManager.completedStories.has(storyDef.Id)).toBe(true);

    const infoResp = await client.sendEmpty(NetMsgId.story_set_info_req);
    expect(infoResp.msgId).toBe(NetMsgId.story_set_info_succeed_ack);
    expect(infoResp.parse(StorySetInfoRespSchema).Chapters.length).toBeGreaterThan(0);

    const setRewardResp = await client.send(
      NetMsgId.story_set_reward_receive_req,
      StorySetRewardReceiveReqSchema,
      create(StorySetRewardReceiveReqSchema, {
        ChapterId: setSection.ChapterId,
        SectionId: setSection.Id,
      })
    );
    expect(setRewardResp.msgId).toBe(NetMsgId.story_set_reward_receive_succeed_ack);

    const lastReadResp = await client.send(
      NetMsgId.player_last_read_update_req,
      LastReadSchema,
      create(LastReadSchema, {
        Type: 1,
        Story: { Idx: storyDef.Id },
        StorySet: { ChapterId: setSection.ChapterId, SectionId: setSection.Id },
      })
    );
    expect(lastReadResp.msgId).toBe(NetMsgId.player_last_read_update_succeed_ack);

    const reloaded = await client.relog();
    expect(reloaded.storyManager.completedStories.has(storyDef.Id)).toBe(true);
    expect(reloaded.toProto().LastRead?.Type).toBe(1);
    expect(reloaded.toProto().LastRead?.Story?.Idx).toBe(storyDef.Id);
  });

  test('daily instance apply -> settle succeeds once, duplicate settle fails', async () => {
    const client = await PacketTestHarness.createClient();
    const { gameData } = client.runtime;
    const daily = [...gameData.dailyInstanceDataTable][0]!;
    client.player.energy = 1000;

    const applyResp = await client.send(
      NetMsgId.daily_instance_apply_req,
      DailyInstanceApplyReqSchema,
      create(DailyInstanceApplyReqSchema, { Id: daily.Id, RewardType: 1 })
    );
    expect(applyResp.msgId).toBe(NetMsgId.daily_instance_apply_succeed_ack);

    const settleResp = await client.send(
      NetMsgId.daily_instance_settle_req,
      DailyInstanceSettleReqSchema,
      create(DailyInstanceSettleReqSchema, { Star: 7 })
    );
    expect(settleResp.msgId).toBe(NetMsgId.daily_instance_settle_succeed_ack);
    expect(settleResp.parse(DailyInstanceSettleRespSchema).Exp).toBe(daily.getEnergyConsume());

    // Duplicate settle rejected because curInstanceId was cleared
    const dupResp = await client.send(
      NetMsgId.daily_instance_settle_req,
      DailyInstanceSettleReqSchema,
      create(DailyInstanceSettleReqSchema, { Star: 7 })
    );
    expect(dupResp.msgId).toBe(NetMsgId.daily_instance_settle_failed_ack);
  });
});
