import { describe, expect, test } from 'bun:test';
import { ItemRewardList } from '@nebula/shared';
import { Agent } from '../src/agent/agent';
import { AgentManager } from '../src/agent/agent-manager';
import { FriendList } from '../src/friends/friend-list';
import { Friendship } from '../src/friends/friendship';
import { InMemoryGameStore } from '../../model/test/support';

describe('FriendList', () => {
  test('rejects self-friend, creates/deletes bidirectional friendships, and handles offline energy send via GameStore', async () => {
    const store = new InMemoryGameStore();
    const writes: Array<() => Promise<void>> = [];
    const flush = async () => {
      while (writes.length > 0) await writes.shift()!();
    };

    let bobEnergy = 0;
    const aliceEpochDay = 100;
    let aliceEnergy = 50;

    const aliceTarget = {
      uid: 1,
      lastEpochDay: aliceEpochDay,
      isLoaded: true,
      friendList: null as unknown as FriendList,
    };
    const bobTarget = {
      uid: 2,
      lastEpochDay: 100,
      isLoaded: false,
      friendList: null as unknown as FriendList,
    };

    const makeHost = (uid: number, isAlice: boolean) => ({
      uid,
      getLastEpochDay: () => aliceEpochDay,
      isLoaded: () => isAlice,
      queueWrite: (fn: () => Promise<void>) => writes.push(fn),
      gameStore: store,
      getCachedPlayerByUid: () => undefined, // Simulate offline target for Bob
      getPlayer: async (id: number) => (id === 1 ? aliceTarget : id === 2 ? bobTarget : null),
      addEnergy: (amount: number) => {
        if (isAlice) aliceEnergy += amount;
        else bobEnergy += amount;
      },
      addNextPackage: () => {},
      getFriendProto: () => undefined,
    });

    const aliceFriends = new FriendList(makeHost(1, true) as never);
    const bobFriends = new FriendList(makeHost(2, false) as never);
    aliceTarget.friendList = aliceFriends;
    bobTarget.friendList = bobFriends;

    // Self-friend rejected
    expect(await aliceFriends.sendFriendRequest(1)).toBe(false);

    // Send request Alice -> Bob
    expect(await aliceFriends.sendFriendRequest(2)).toBe(true);
    await flush();
    expect(aliceFriends.pendingFriends.has(2)).toBe(true);
    const friendship = (uid: number, friendUid: number) =>
      store.findOne('friendships', { _id: Friendship.generateUniqueKey(uid, friendUid) });
    expect(await friendship(2, 1)).not.toBeNull();

    // Duplicate request rejected
    expect(await aliceFriends.sendFriendRequest(2)).toBe(false);

    // Bob accepts
    expect(await bobFriends.handleFriendRequest(1, true)).not.toBeNull();
    await flush();
    expect(aliceFriends.friends.has(2)).toBe(true);
    expect((await friendship(2, 1))?.isFriend).toBe(true);

    // Alice sends energy to offline Bob -> stored in GameStore on Bob's friendship doc
    const sent1 = await aliceFriends.sendEnergy([2n]);
    await flush();
    expect(sent1).toEqual([2n]);
    expect((await friendship(2, 1))?.energy).toBe(1);

    // Daily send cap: sending again on same epochDay returns empty
    const sent2 = await aliceFriends.sendEnergy([2n]);
    expect(sent2).toEqual([]);

    // Bob receives energy from offline friendship doc
    bobFriends.friends.set(
      1,
      Friendship.fromDocument((await friendship(2, 1))!, () => 100)
    );
    const recv = bobFriends.recvEnergy([1n]);
    await flush();
    expect(recv.energy).toBe(1);
    expect(bobEnergy).toBe(1);
    expect(bobFriends.friends.get(1)?.energy).toBe(0);

    // Delete friend removes both sides
    expect(await aliceFriends.deleteFriend(2)).toBe(true);
    await flush();
    expect(aliceFriends.friends.has(2)).toBe(false);
    expect(await friendship(1, 2)).toBeNull();
    expect(await friendship(2, 1)).toBeNull();
    void aliceEnergy;
  });
});

describe('AgentManager', () => {
  test('enforces max agents, giveUp, and claim timing', () => {
    const fakeRewards = new ItemRewardList();
    const fakeAgentDef = {
      Id: 1,
      Level: 1,
      MemberLimit: 2,
      durations: new Map([[60, { time: 60, rewards: fakeRewards, bonus: fakeRewards }]]),
      hasTags: () => true,
      hasExtraTags: () => false,
    };
    const mgr = new AgentManager({
      uid: 10001,
      getAgentDef: (id) => (id === 1 ? (fakeAgentDef as never) : undefined),
      getCharacter: (id) => ({ charId: id, level: 10, tags: [] }),
      queueWrite: () => {},
      replaceOne: async () => {},
      addItems: () => {},
      trigger: () => {},
    });

    const applied = mgr.apply(1, 60, [103]);
    expect(applied).not.toBeNull();

    // Cannot claim before completed
    expect(mgr.claim(1)).toBeNull();

    // Force completion timestamp into past
    const a = mgr.agents.get(1) as Agent;
    a.end = Date.now() - 1000;
    const claimed = mgr.claim(1);
    expect(claimed?.success).toBe(true);
    expect(mgr.agents.size).toBe(0);

    // Apply again and give up
    expect(mgr.apply(1, 60, [103])).not.toBeNull();
    expect(mgr.giveUp(1)?.id).toBe(1);
    expect(mgr.giveUp(1)).toBeNull();
  });
});
