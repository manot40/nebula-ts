import { describe, expect, test } from 'bun:test';
import { create } from '@bufbuild/protobuf';
import { FormationInfoSchema } from '@nebula/proto/gen/Public_pb';
import { PlayerErrorCode } from '@nebula/shared';
import { DatingLandmarkDef, GameData, TutorialLevelDef, type GameDoc } from '@nebula/model';
import {
  BanInfo,
  BanModule,
  DatingManager,
  FormationManager,
  TutorialLevelLog,
  TutorialModule,
} from '../src/index';
import { InMemoryGameStore } from '../../model/test/support';

describe('BanInfo and BanModule', () => {
  test('formats permanent and timed bans matching Java BanInfo.toProto()', async () => {
    const perm = new BanInfo(101, 0, 'cheating', 'gm', null);
    expect(perm.id).toBe('player_101');
    expect(perm.isExpired()).toBe(false);
    expect(perm.getExpirationDateString()).toBe('Never');
    const proto = perm.toProto();
    expect(proto.Code).toBe(PlayerErrorCode.ErrBan);
    expect(proto.Arguments[0]).toBe('Never\n\n (cheating)');

    const ipBan = new BanInfo(0, Date.UTC(2030, 0, 2, 3, 4, 5), null, 'gm', '1.2.3.4');
    expect(ipBan.id).toBe('ip_1.2.3.4');
    expect(ipBan.getExpirationDateString()).toBe('2030-01-02 03:04:05');
    expect(ipBan.toProto().Arguments[0]).toBe('2030-01-02 03:04:05\n\nip_1.2.3.4');
  });

  test('bans, persists, kicks, and auto-unbans expired player and IP bans', async () => {
    const store = new InMemoryGameStore();
    let kicked = 0;
    const fakePlayer = {
      uid: 42,
      loaded: true,
      session: { ipAddress: '10.0.0.9' },
      setSession() {
        kicked++;
      },
    };
    const module = new BanModule({
      gameStore: store,
      getPlayer: (uid) => (uid === 42 ? fakePlayer : null),
      getOnlinePlayers: () => [fakePlayer],
    });

    await module.banPlayer(42, Date.now() + 60_000, 'abuse', true, 'admin');
    expect(await module.isPlayerBanned(42)).toBe(true);
    expect(await module.isIpBanned('10.0.0.9')).toBe(true);
    expect(kicked).toBeGreaterThanOrEqual(1);

    // Expired ban auto-unbans
    await module.banPlayer(99, Date.now() - 1_000, 'old', false, 'admin');
    expect(await module.isPlayerBanned(99)).toBe(false);
    expect(await store.findOne('bans', { playerUid: 99 })).toBeNull();
  });
});

describe('FormationManager', () => {
  test('validates bounds and persists formations', async () => {
    const updates: GameDoc[] = [];
    const manager = new FormationManager({
      uid: 10001,
      queueWrite(fn) {
        void fn();
      },
      updateFields(_col, _id, fields) {
        updates.push(fields);
        return Promise.resolve();
      },
      replaceOne: () => Promise.resolve(),
    });

    const badNum = create(FormationInfoSchema, { Number: 7, CharIds: [103], DiscIds: [1, 2, 3] });
    expect(manager.updateFormation(badNum)).toBe(false);

    const badChars = create(FormationInfoSchema, { Number: 1, CharIds: [], DiscIds: [1, 2, 3] });
    expect(manager.updateFormation(badChars)).toBe(false);

    const badDiscs = create(FormationInfoSchema, { Number: 1, CharIds: [103], DiscIds: [1, 2] });
    expect(manager.updateFormation(badDiscs)).toBe(false);

    const ok = create(FormationInfoSchema, {
      Number: 1,
      CharIds: [103, 112, 113],
      DiscIds: [211001, 211005, 211007],
      PreselectionId: 0n,
    });
    expect(manager.updateFormation(ok)).toBe(true);
    expect(manager.getFormationById(1)?.toProto().CharIds).toEqual([103, 112, 113]);
    expect(updates.length).toBe(1);
    expect('formations.1' in updates[0]!).toBe(true);
  });
});

describe('TutorialModule', () => {
  test('settles valid tutorial idempotently and grants reward once', () => {
    const gameData = new GameData();
    const def = new TutorialLevelDef();
    def.Id = 1;
    def.Item1 = 2;
    def.Qty1 = 50;
    gameData.tutorialLevelDataTable.add(def);

    const tutorialLog = new Map<number, TutorialLevelLog>();
    const granted: Array<{ id: number; qty: number }> = [];
    const fakePlayer = {
      uid: 10001,
      progress: { tutorialLog },
      saveTutorialLog() {},
      addItem(id: number, qty: number) {
        granted.push({ id, qty });
        return { isEmpty: () => false };
      },
    };

    const mod = new TutorialModule({ gameData });
    expect(mod.settle(fakePlayer, 999)).toBe(false);
    expect(mod.settle(fakePlayer, 1)).toBe(true);
    expect(mod.settle(fakePlayer, 1)).toBe(true);
    expect(tutorialLog.get(1)?.toProto().Passed).toBe(true);
    expect(tutorialLog.get(1)?.toProto().RewardReceived).toBe(false);

    expect(mod.recvReward(fakePlayer, 1)).not.toBeNull();
    expect(granted).toEqual([{ id: 2, qty: 50 }]);
    expect(tutorialLog.get(1)?.claimed).toBe(true);
    expect(mod.recvReward(fakePlayer, 1)).toBeNull();
  });
});

describe('DatingManager', () => {
  test('selects landmark, tracks count, and clears session', () => {
    const gameData = new GameData();
    const def = new DatingLandmarkDef();
    def.Id = 8;
    gameData.datingLandmarkDataTable.add(def);

    let datingCount = 0;
    let triggered = 0;
    const manager = new DatingManager(gameData, () => {
      triggered++;
    });

    const char = {
      charId: 103,
      incrementDatingCount() {
        datingCount++;
      },
    };

    expect(manager.selectLandmark(char, 999)).toBeNull();
    const game = manager.selectLandmark(char, 8);
    expect(game).not.toBeNull();
    expect(datingCount).toBe(1);
    expect(triggered).toBe(1);
    expect(game!.selectDatingBranchA(1)).toBe(true);
    expect(game!.selectDatingBranchB(1)).toBe(true);
    manager.endDatingGame();
    expect(manager.game).toBeNull();
  });
});
