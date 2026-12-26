import { describe, expect, test } from 'bun:test';
import { create } from '@bufbuild/protobuf';
import { NetMsgId } from '@nebula/proto';
import { ActivityArchiveStoryApplyReqSchema } from '@nebula/proto/gen/ActivityArchiveStoryApply_pb';
import { ActivityArchiveStoryChapterPassReqSchema } from '@nebula/proto/gen/ActivityArchiveStoryChapterPass_pb';
import { ActivityArchiveStorySettleReqSchema } from '@nebula/proto/gen/ActivityArchiveStorySettle_pb';
import { ActivityHistoryStoryApplyReqSchema } from '@nebula/proto/gen/ActivityHistoryStoryApply_pb';
import { ActivityHistoryStorySettleReqSchema } from '@nebula/proto/gen/ActivityHistoryStorySettle_pb';
import { ActivityStoryApplyReqSchema } from '@nebula/proto/gen/ActivityStoryApply_pb';
import { ActivityStorySettleReqSchema } from '@nebula/proto/gen/ActivityStorySettleOuterClass_pb';
import {
  ActivityStoryOptionsSchema,
  ActivityStorySettleSchema,
} from '@nebula/proto/gen/ActivityStorySettleOuterClass_pb';
import { StoryActivity } from '@nebula/game';
import {
  ActivityStoryChapterSchema,
  LastReadSchema,
  UI32Schema,
  UseBuildSchema,
} from '@nebula/proto/gen/Public_pb';
import { StorySetInfoRespSchema } from '@nebula/proto/gen/StorySetInfo_pb';
import { StorySetRewardReceiveReqSchema } from '@nebula/proto/gen/StorySetRewardReceive_pb';
import { StoryOptionsSchema, StorySettleReqSchema, StorySettleSchema } from '@nebula/proto/gen/StorySett_pb';
import { PacketTestHarness } from './harness';

interface InventoryView {
  getResourceCount(id: number): number;
  getItemCount(id: number): number;
}

function countOf(inv: InventoryView, id: number): number {
  return inv.getResourceCount(id) + inv.getItemCount(id);
}

function firstReward(def: { rewards: Iterable<[number, number]> }): [number, number] {
  const entry = [...def.rewards][0];
  if (!entry) throw new Error('definition has no rewards');
  return entry;
}

describe('story gameplay internals', () => {
  test('story settle pays once, keeps replay options, validates evidences, set rewards, and last read', async () => {
    const client = await PacketTestHarness.createClient();
    const { gameData } = client.runtime;
    const storyA = [...gameData.storyDataTable][0]!;
    const evidence = [...gameData.storyEvidenceDataTable][0]!;
    const [rewardTid, rewardQty] = firstReward(storyA);
    const inv = client.player.inventory;
    const before = countOf(inv, rewardTid);

    const first = await client.send(NetMsgId.story_settle_req, StorySettleReqSchema, {
      List: [
        create(StorySettleSchema, {
          Idx: storyA.Id,
          Major: [create(StoryOptionsSchema, { Group: 1, Choice: 1 })],
          Personality: [create(StoryOptionsSchema, { Group: 1, Choice: 2 })],
        }),
      ],
      Evidences: [evidence.Id, 999999],
    });
    expect(first.msgId).toBe(NetMsgId.story_settle_succeed_ack);
    expect(client.player.storyManager.completedStories.has(storyA.Id)).toBe(true);
    expect(client.player.storyManager.evidences.has(evidence.Id)).toBe(true);
    expect(client.player.storyManager.evidences.has(999999)).toBe(false);
    expect(countOf(inv, rewardTid)).toBe(before + rewardQty);

    // Replay: no second reward, but major options accumulate and personality replaces.
    const replay = await client.send(NetMsgId.story_settle_req, StorySettleReqSchema, {
      List: [
        create(StorySettleSchema, {
          Idx: storyA.Id,
          Major: [create(StoryOptionsSchema, { Group: 1, Choice: 2 })],
          Personality: [create(StoryOptionsSchema, { Group: 1, Choice: 3 })],
        }),
      ],
    });
    expect(replay.msgId).toBe(NetMsgId.story_settle_succeed_ack);
    expect(countOf(inv, rewardTid)).toBe(before + rewardQty);
    const log = client.player.storyManager.options.get(storyA.Id)!;
    expect(log.hasMajorOption(1, 1)).toBe(true);
    expect(log.hasMajorOption(1, 2)).toBe(true);
    expect(log.toPersonalityProtos()[0]?.Value === (3 << 4) + (5 << 8)).toBe(true);

    // Unknown story ids are skipped without failing the request.
    expect(
      (
        await client.send(NetMsgId.story_settle_req, StorySettleReqSchema, {
          List: [create(StorySettleSchema, { Idx: 999999 })],
        })
      ).msgId
    ).toBe(NetMsgId.story_settle_succeed_ack);

    // Story set section pays once and reports progress.
    const section = [...gameData.storySetSectionDataTable][0]!;
    const [setTid, setQty] = firstReward(section);
    const beforeSet = countOf(inv, setTid);
    const set1 = await client.send(NetMsgId.story_set_reward_receive_req, StorySetRewardReceiveReqSchema, {
      ChapterId: section.ChapterId,
      SectionId: section.Id,
    });
    expect(set1.msgId).toBe(NetMsgId.story_set_reward_receive_succeed_ack);
    expect(countOf(inv, setTid)).toBe(beforeSet + setQty);
    const set2 = await client.send(NetMsgId.story_set_reward_receive_req, StorySetRewardReceiveReqSchema, {
      ChapterId: section.ChapterId,
      SectionId: section.Id,
    });
    expect(set2.msgId).toBe(NetMsgId.story_set_reward_receive_succeed_ack);
    expect(countOf(inv, setTid)).toBe(beforeSet + setQty);

    const setInfo = (await client.sendEmpty(NetMsgId.story_set_info_req)).parse(StorySetInfoRespSchema);
    const chapter = setInfo.Chapters.find((c) => c.ChapterId === section.ChapterId)!;
    expect(chapter.SectionIndex).toBe(section.Id % 10);
    expect(chapter.RewardedIds).toContain(section.Id);

    // Last read type 2 persists across relog.
    const lastRead = await client.send(NetMsgId.player_last_read_update_req, LastReadSchema, {
      Type: 2,
      Story: { Idx: storyA.Id },
      ActivityStory: { ChapterId: 20101, StoryId: 201010201 },
    });
    expect(lastRead.msgId).toBe(NetMsgId.player_last_read_update_succeed_ack);

    const relogged = await client.relog();
    expect(relogged.storyManager.completedStories.has(storyA.Id)).toBe(true);
    expect(relogged.storyManager.evidences.has(evidence.Id)).toBe(true);
    expect(relogged.storyManager.options.get(storyA.Id)?.hasMajorOption(1, 2)).toBe(true);
    expect(relogged.storyManager.completedSets.get(section.ChapterId)).toBe(section.Id % 10);
    const p = relogged.toProto();
    expect(p.LastRead?.Type).toBe(2);
    expect(p.LastRead?.ActivityStory?.ChapterId).toBe(20101);
    expect(p.LastRead?.ActivityStory?.StoryId).toBe(201010201);
    expect(p.Story?.Stories.some((s) => s.Idx === storyA.Id)).toBe(true);
  });
});

describe('archived & history story handlers', () => {
  test('archive info/apply/settle/chapter pass validate ids, pay first clear once, and accumulate major bits', async () => {
    const client = await PacketTestHarness.createClient();
    const { gameData } = client.runtime;
    const chapterId = 20101;
    const activityId = 2010102;
    const chapterStories = [...gameData.activityStoryDataTable].filter((s) => s.ChapterId === chapterId);
    const story = chapterStories[0]!;
    const otherStory = [...gameData.activityStoryDataTable].find((s) => s.ChapterId !== chapterId)!;
    const sm = client.player.storyManager;

    expect(
      (
        await client.send(NetMsgId.activity_archive_story_info_req, UI32Schema, {
          Value: 999999,
        })
      ).msgId
    ).toBe(NetMsgId.activity_archive_story_info_failed_ack);
    expect(
      (
        await client.send(
          NetMsgId.activity_archive_story_chapter_pass_req,
          ActivityArchiveStoryChapterPassReqSchema,
          { ChapterId: 999999 }
        )
      ).msgId
    ).toBe(NetMsgId.activity_archive_story_chapter_pass_failed_ack);
    expect(
      (
        await client.send(
          NetMsgId.activity_archive_story_chapter_pass_req,
          ActivityArchiveStoryChapterPassReqSchema,
          { ChapterId: activityId }
        )
      ).msgId
    ).toBe(NetMsgId.activity_archive_story_chapter_pass_succeed_ack);

    const info0 = await client.send(NetMsgId.activity_archive_story_info_req, UI32Schema, {
      Value: chapterId,
    });
    expect(info0.msgId).toBe(NetMsgId.activity_archive_story_info_succeed_ack);
    expect(info0.parse(ActivityStoryChapterSchema).Stories.length).toBe(0);

    expect(
      (
        await client.send(NetMsgId.activity_archive_story_apply_req, ActivityArchiveStoryApplyReqSchema, {
          ActivityId: activityId,
          StoryId: otherStory.Id,
        })
      ).msgId
    ).toBe(NetMsgId.activity_archive_story_apply_failed_ack);

    const apply = await client.send(
      NetMsgId.activity_archive_story_apply_req,
      ActivityArchiveStoryApplyReqSchema,
      {
        ActivityId: activityId,
        StoryId: story.Id,
        Build: create(UseBuildSchema, { BuildId: 123n, Type: 2 }),
      }
    );
    expect(apply.msgId).toBe(NetMsgId.activity_archive_story_apply_succeed_ack);

    const info1 = (
      await client.send(NetMsgId.activity_archive_story_info_req, UI32Schema, {
        Value: activityId,
      })
    ).parse(ActivityStoryChapterSchema);
    expect(info1.Build?.BuildId).toBe(123n);
    expect(info1.Build?.Type).toBe(2);

    expect(
      (
        await client.send(NetMsgId.activity_archive_story_settle_req, ActivityArchiveStorySettleReqSchema, {
          ActivityId: 999999,
          List: [],
        })
      ).msgId
    ).toBe(NetMsgId.activity_archive_story_settle_failed_ack);

    const [rewardTid, rewardQty] = firstReward(story);
    const inv = client.player.inventory;
    const before = countOf(inv, rewardTid);
    const settle1 = await client.send(
      NetMsgId.activity_archive_story_settle_req,
      ActivityArchiveStorySettleReqSchema,
      {
        ActivityId: activityId,
        List: [
          create(ActivityStorySettleSchema, {
            StoryId: story.Id,
            Major: [
              create(ActivityStoryOptionsSchema, { Group: 1, Choice: 1 }),
              create(ActivityStoryOptionsSchema, { Group: 1, Choice: 2 }),
            ],
            Personality: [create(ActivityStoryOptionsSchema, { Group: 2, Choice: 3 })],
          }),
        ],
        Evidences: [101, 102],
      }
    );
    expect(settle1.msgId).toBe(NetMsgId.activity_archive_story_settle_succeed_ack);
    expect(sm.hasArchiveStory(chapterId, story.Id)).toBe(true);
    expect(countOf(inv, rewardTid)).toBe(before + rewardQty);

    const info2 = (
      await client.send(NetMsgId.activity_archive_story_info_req, UI32Schema, {
        Value: chapterId,
      })
    ).parse(ActivityStoryChapterSchema);
    const savedStory = info2.Stories.find((s) => s.Id === story.Id)!;
    expect(savedStory.Major.find((m) => m.Group === 1)?.Value).toBe(1 | 2);
    expect(savedStory.Personality.find((p) => p.Group === 2)?.Value).toBe(3);
    expect(info2.Evidences).toEqual(expect.arrayContaining([101, 102]));

    // Replaying a known story ORs new major bits but pays nothing.
    const settle2 = await client.send(
      NetMsgId.activity_archive_story_settle_req,
      ActivityArchiveStorySettleReqSchema,
      {
        ActivityId: activityId,
        List: [
          create(ActivityStorySettleSchema, {
            StoryId: story.Id,
            Major: [create(ActivityStoryOptionsSchema, { Group: 1, Choice: 4 })],
          }),
        ],
      }
    );
    expect(settle2.msgId).toBe(NetMsgId.activity_archive_story_settle_succeed_ack);
    expect(countOf(inv, rewardTid)).toBe(before + rewardQty);

    const info3 = (
      await client.send(NetMsgId.activity_archive_story_info_req, UI32Schema, {
        Value: chapterId,
      })
    ).parse(ActivityStoryChapterSchema);
    expect(info3.Stories.find((s) => s.Id === story.Id)?.Major.find((m) => m.Group === 1)?.Value).toBe(
      1 | 2 | 4
    );

    const relogged = await client.relog();
    expect(relogged.storyManager.hasArchiveStory(chapterId, story.Id)).toBe(true);
    const infoAfterRelog = (
      await client.send(NetMsgId.activity_archive_story_info_req, UI32Schema, {
        Value: chapterId,
      })
    ).parse(ActivityStoryChapterSchema);
    expect(infoAfterRelog.Stories.some((s) => s.Id === story.Id)).toBe(true);
    expect(infoAfterRelog.Evidences).toEqual(expect.arrayContaining([101, 102]));
    expect(infoAfterRelog.Build?.BuildId).toBe(123n);
  });

  test('history story apply/settle shares archive state and pays first clear', async () => {
    const client = await PacketTestHarness.createClient();
    const { gameData } = client.runtime;
    const chapterId = 11100;
    const activityId = 1110002;
    const story = [...gameData.activityStoryDataTable].find((s) => s.ChapterId === chapterId)!;

    expect(
      (
        await client.send(NetMsgId.activity_history_story_apply_req, ActivityHistoryStoryApplyReqSchema, {
          ActivityId: activityId,
          StoryId: story.Id,
        })
      ).msgId
    ).toBe(NetMsgId.activity_history_story_apply_succeed_ack);

    const [rewardTid, rewardQty] = firstReward(story);
    const inv = client.player.inventory;
    const before = countOf(inv, rewardTid);
    const settle = await client.send(
      NetMsgId.activity_history_story_settle_req,
      ActivityHistoryStorySettleReqSchema,
      {
        ActivityId: activityId,
        List: [create(ActivityStorySettleSchema, { StoryId: story.Id })],
        Evidences: [301],
      }
    );
    expect(settle.msgId).toBe(NetMsgId.activity_history_story_settle_succeed_ack);
    expect(client.player.storyManager.hasArchiveStory(chapterId, story.Id)).toBe(true);
    expect(countOf(inv, rewardTid)).toBe(before + rewardQty);

    const relogged = await client.relog();
    expect(relogged.storyManager.hasArchiveStory(chapterId, story.Id)).toBe(true);
  });
});

describe('live activity story handlers', () => {
  test('activity story apply/settle rewards, archive gating, archive info merge, and persistence', async () => {
    const rt = await PacketTestHarness.createRuntime();
    rt.activityModule.activities.push(2010102);
    const client = await PacketTestHarness.createClient(rt);
    const { gameData } = rt;
    const chapterId = 20101;
    const activityId = 2010102;
    const chapterStories = [...gameData.activityStoryDataTable].filter((s) => s.ChapterId === chapterId);
    const story1 = chapterStories[0]!;
    const story2 = chapterStories[1]!;
    const activity = client.player.activityManager.getActivity(StoryActivity, activityId);
    expect(activity).not.toBeNull();

    const otherStory = [...gameData.activityStoryDataTable].find((s) => s.ChapterId !== chapterId)!;
    expect(
      (
        await client.send(NetMsgId.activity_story_apply_req, ActivityStoryApplyReqSchema, {
          ActivityId: activityId,
          StoryId: otherStory.Id,
        })
      ).msgId
    ).toBe(NetMsgId.activity_story_apply_failed_ack);

    const apply = await client.send(NetMsgId.activity_story_apply_req, ActivityStoryApplyReqSchema, {
      ActivityId: activityId,
      StoryId: story1.Id,
      Build: create(UseBuildSchema, { BuildId: 777n, Type: 1 }),
    });
    expect(apply.msgId).toBe(NetMsgId.activity_story_apply_succeed_ack);
    expect(activity!.buildId).toBe(777n);

    const [tid1, qty1] = firstReward(story1);
    const inv = client.player.inventory;
    const before1 = countOf(inv, tid1);
    const settle1 = await client.send(NetMsgId.activity_story_settle_req, ActivityStorySettleReqSchema, {
      ActivityId: activityId,
      List: [
        create(ActivityStorySettleSchema, {
          StoryId: story1.Id,
          Major: [create(ActivityStoryOptionsSchema, { Group: 1, Choice: 1 })],
          Personality: [create(ActivityStoryOptionsSchema, { Group: 3, Choice: 5 })],
        }),
      ],
      Evidences: [201],
    });
    expect(settle1.msgId).toBe(NetMsgId.activity_story_settle_succeed_ack);
    expect(activity!.stories.has(story1.Id)).toBe(true);
    expect(activity!.evidences.has(201)).toBe(true);
    expect(countOf(inv, tid1)).toBe(before1 + qty1);

    // Duplicate settle ack still succeeds but pays nothing.
    const dup = await client.send(NetMsgId.activity_story_settle_req, ActivityStorySettleReqSchema, {
      ActivityId: activityId,
      List: [create(ActivityStorySettleSchema, { StoryId: story1.Id })],
    });
    expect(dup.msgId).toBe(NetMsgId.activity_story_settle_succeed_ack);
    expect(countOf(inv, tid1)).toBe(before1 + qty1);

    // Archive info merges live activity progress when no archive chapter exists yet.
    const merged = (
      await client.send(NetMsgId.activity_archive_story_info_req, UI32Schema, {
        Value: chapterId,
      })
    ).parse(ActivityStoryChapterSchema);
    expect(merged.Build?.BuildId).toBe(777n);
    expect(merged.Stories.some((s) => s.Id === story1.Id)).toBe(true);
    expect(merged.Evidences).toContain(201);

    // If the archive already cleared a story, the live activity must not pay again.
    const [tid2, qty2] = firstReward(story2);
    const before2 = countOf(inv, tid2);
    const archiveSettle = await client.send(
      NetMsgId.activity_archive_story_settle_req,
      ActivityArchiveStorySettleReqSchema,
      {
        ActivityId: activityId,
        List: [create(ActivityStorySettleSchema, { StoryId: story2.Id })],
      }
    );
    expect(archiveSettle.msgId).toBe(NetMsgId.activity_archive_story_settle_succeed_ack);
    expect(countOf(inv, tid2)).toBe(before2 + qty2);
    const activitySettle2 = await client.send(
      NetMsgId.activity_story_settle_req,
      ActivityStorySettleReqSchema,
      {
        ActivityId: activityId,
        List: [create(ActivityStorySettleSchema, { StoryId: story2.Id })],
      }
    );
    expect(activitySettle2.msgId).toBe(NetMsgId.activity_story_settle_succeed_ack);
    expect(countOf(inv, tid2)).toBe(before2 + qty2);

    const relogged = await client.relog();
    const reloggedActivity = relogged.activityManager.getActivity(StoryActivity, activityId)!;
    expect(reloggedActivity).not.toBeNull();
    expect(reloggedActivity.stories.has(story1.Id)).toBe(true);
    expect(reloggedActivity.evidences.has(201)).toBe(true);
    expect(relogged.storyManager.hasArchiveStory(chapterId, story2.Id)).toBe(true);
  });
});
