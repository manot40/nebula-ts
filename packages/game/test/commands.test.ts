import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'bun:test';
import { NetMsgId } from '@nebula/proto';
import { createLogger } from '@nebula/shared';
import {
  ActivityModule,
  BanModule,
  COMMAND_REGISTRY,
  CommandArgs,
  CommandManager,
  JointDrillModule,
  PlayerModule,
  generateHandbook,
  type CommandContext,
  type Player,
  type PlayerSessionLike,
} from '../src/index';
import {
  InMemoryAccountStore,
  InMemoryGameStore,
  resolveResourceDir,
  testConfig,
  testGameData,
} from '../../model/test/support';

async function createEnv(defaultPermissions: string[] = ['*'], remoteEnabled = false) {
  const gameData = await testGameData();
  const gameStore = new InMemoryGameStore();
  const accountStore = new InMemoryAccountStore();
  const config = testConfig(
    {
      NEBULA_LOG_COMMANDS: 'false',
      NEBULA_REMOTE_ENABLED: remoteEnabled ? 'true' : 'false',
      NEBULA_REMOTE_ADMIN_KEY: 'secret-admin',
    },
    { game: { defaultPermissions, skipIntro: true } }
  );
  const log = createLogger('CmdTest', { sinks: [], level: 'error' });
  const jointDrillModule = new JointDrillModule({ gameData, gameStore, config, log });
  const activityModule = new ActivityModule({ jointDrillModule, log });
  const playerModule = new PlayerModule({
    gameStore,
    gameData,
    config,
    getAccountByUid: (uid) => Promise.resolve(accountStore.accounts.get(uid) ?? null),
    getJointDrillModule: () => jointDrillModule,
    getActivityModule: () => activityModule,
  });
  const banModule = new BanModule({
    gameStore,
    getPlayer: (uid) => playerModule.getPlayer(uid),
    getOnlinePlayers: () => playerModule.getCachedPlayers().values(),
    log,
  });

  let reloadedConfig = 0;
  let reloadedPatchList = 0;
  const ctx: CommandContext = {
    config,
    gameData,
    gameStore,
    accountStore,
    playerModule,
    banModule,
    reloadConfig: () => {
      reloadedConfig++;
    },
    reloadPatchList: () => {
      reloadedPatchList++;
    },
    getHttpInfo: () => ({ scheme: 'http', address: '127.0.0.1', port: 8080 }),
    log,
  };
  const manager = new CommandManager(ctx);

  const createOnlinePlayer = async (email: string, permissions: string[] = []): Promise<Player> => {
    const acc = await accountStore.create(email);
    if (!acc) throw new Error(`account create failed for ${email}`);
    acc.permissions = permissions;
    const player = await playerModule.createPlayer(acc, email.split('@')[0]!, true);
    if (!player) throw new Error(`player create failed for ${email}`);
    const session: PlayerSessionLike = {
      ipAddress: '10.0.0.5',
      clearPlayer() {
        player.setSession(null);
      },
    };
    player.setSession(session);
    return player;
  };

  return {
    gameData,
    gameStore,
    accountStore,
    config,
    playerModule,
    banModule,
    manager,
    createOnlinePlayer,
    getReloadCounts: () => ({ reloadedConfig, reloadedPatchList }),
  };
}

describe('GM Command System', () => {
  test('registers all 20 commands and resolves labels, aliases, and unknown commands', async () => {
    const env = await createEnv();
    expect(COMMAND_REGISTRY.length).toBe(20);
    expect(env.manager.labels.size).toBe(20);
    expect(env.manager.commands.get('g')?.label).toBe('give');
    expect(env.manager.commands.get('level')?.label).toBe('setlevel');
    expect(env.manager.commands.get('char')?.label).toBe('character');
    expect(env.manager.commands.get('bp')?.label).toBe('battlepass');
    expect(env.manager.commands.get('ab')?.label).toBe('autobuild');

    const bad = await env.manager.invoke(null, '/doesnotexist');
    expect(bad.message).toBe('Invalid Command!');
    expect(bad.command).toBeUndefined();
  });

  test('CommandArgs parses modifiers, flags, maps, target uid, and preset code', async () => {
    const env = await createEnv();
    const player = await env.createOnlinePlayer('args@test.local');
    const args = new CommandArgs(
      null,
      ['101', 'lv50', 'a4', 't3', 's6', 'f5', 'x10', '-nn', '1001:2', '1002,3', `@${player.uid}`],
      env.playerModule
    );
    expect(args.target).toBe(player);
    expect(args.targetUid).toBe(player.uid);
    expect(args.level).toBe(50);
    expect(args.advance).toBe(4);
    expect(args.talent).toBe(3);
    expect(args.skill).toBe(6);
    expect(args.affinity).toBe(5);
    expect(args.amount).toBe(10);
    expect(args.hasFlag('-nn')).toBe(true);
    expect(args.hasFlag('-np')).toBe(false);
    expect(args.map?.get(1001)).toBe(2);
    expect(args.map?.get(1002)).toBe(3);
    expect(args.list).toEqual(['101']);

    const ch = [...env.gameData.characterDataTable.values()].find(
      (c) => c.Available && !player.characters.hasCharacter(c.Id)
    )!;
    const added = player.characters.addCharacter(ch.Id)!;
    expect(args.setCharacterProperties(added, env.gameData)).toBe(true);
    expect(added.level).toBe(50);
    expect(added.advanceLevel).toBe(4);
    expect(added.skills[0]).toBe(6);
    expect(added.affinityLevel).toBe(5);
    expect(added.talents.isSet(1)).toBe(true);
    expect(added.talents.isSet(16)).toBe(true);

    const discDef = [...env.gameData.discDataTable.values()].find(
      (d) => d.Available && !player.characters.hasDisc(d.Id)
    )!;
    const disc = player.characters.addDisc(discDef.Id)!;
    expect(args.setDiscProperties(disc)).toBe(true);
    expect(disc.level).toBe(50);
    expect(disc.phase).toBe(4);
    expect(disc.star).toBe(3);

    expect(args.parsePresetCode('not-a-valid-preset!!!', env.gameData)).toBeNull();
  });

  test('permission checks support wildcards, negation, and target.<perm>', async () => {
    const env = await createEnv([]);
    const p1 = await env.createOnlinePlayer('p1@test.local', ['-player.mail', 'player.*']);
    const p2 = await env.createOnlinePlayer('p2@test.local', []);

    expect(await env.manager.checkPermission(null, 'admin.ban')).toBe(true);
    expect(await env.manager.checkPermission(p1, 'player.level')).toBe(true);
    expect(await env.manager.checkPermission(p1, 'player.mail')).toBe(false);
    expect(await env.manager.checkPermission(p1, 'admin.ban')).toBe(false);

    const deniedSelf = await env.manager.invoke(p1, '/mail "Hi" "Body"');
    expect(deniedSelf.message).toBe('Error - You do not have permission to use this command');

    const deniedOther = await env.manager.invoke(p1, `/level 10 @${p2.uid}`);
    expect(deniedOther.message).toBe(
      'Error - You do not have permission to use this command on another player'
    );

    const allowedSelf = await env.manager.invoke(p1, '/level 10');
    expect(allowedSelf.message).toBe('Level set to 10');
    expect(p1.level).toBe(10);
  });

  test('/give, /level, /char, /mail, /status, /account, /remote, /help, /reload work on online/offline targets', async () => {
    const env = await createEnv(['*'], true);
    const player = await env.createOnlinePlayer('gm@test.local');

    // Offline target check for requireTarget command
    const offline = await env.manager.invoke(null, '/level 10 @99999999');
    expect(offline.message).toBe('Error - Targeted player not found or offline');

    // /give
    const giveRes = await env.manager.invoke(null, `/give 1 x500 @${player.uid}`);
    expect(giveRes.message).toBe('Give command success, check your mail');
    expect(player.mailbox.list.length).toBe(2); // welcome mail + this one

    // /level
    const badLevel = await env.manager.invoke(null, `/level 9999 @${player.uid}`);
    expect(badLevel.message).toBe('The game does not support level 9999');
    const lvlRes = await env.manager.invoke(null, `/setlevel 15 @${player.uid}`);
    expect(lvlRes.message).toBe('Level set to 15');
    expect(player.level).toBe(15);
    expect(player.exp).toBe(0);
    expect(player.nextPackages.some((p) => p.msgId === NetMsgId.world_class_number_notify)).toBe(true);
    // Remote/console GM command must flush target writes immediately without requiring afterResponse()
    const persistedPlayer = await env.gameStore.findOne('players', { _id: player.uid });
    expect(persistedPlayer?.level).toBe(15);

    // /char
    const chDef = [...env.gameData.characterDataTable.values()].find(
      (c) => c.Available && !player.characters.hasCharacter(c.Id)
    )!;
    const ch = player.characters.addCharacter(chDef.Id)!;
    const charRes = await env.manager.invoke(null, `/char ${ch.charId} lv40 a3 s5 t2 f4 @${player.uid}`);
    expect(charRes.message).toBe('Updated 1 character(s)');
    expect(ch.level).toBe(40);
    expect(ch.advanceLevel).toBe(3);
    expect(player.nextPackages.some((p) => p.msgId === NetMsgId.chars_final_notify)).toBe(true);

    // /mail malformed & valid
    const mailBad = await env.manager.invoke(null, `/mail bad @${player.uid}`);
    expect(mailBad.message).toBe('Usage: /mail "subject" "body" [itemId xQty | itemId:qty ...]');
    const mailOk = await env.manager.invoke(null, `/mail "Test Subj" "Hello" 1 x25 2:10 @${player.uid}`);
    expect(mailOk.message).toContain('Mail sent to');

    // /remote
    const remoteRes = await env.manager.invoke(null, `/remote @${player.uid}`);
    expect(remoteRes.message).toMatch(/^Key Generated: [A-Z0-9]{8}$/);
    expect(player.remoteToken).toMatch(/^[A-Z0-9]{8}$/);

    // /status online vs offline
    const statusOk = await env.manager.invoke(null, `/status @${player.uid}`);
    expect(statusOk.message).toContain('Server Status');
    expect(statusOk.message).toContain('Players: 1');
    const statusOffline = await env.manager.invoke(null, '/status @99999999');
    expect(statusOffline.message).toBe('Error - Targeted player not found or offline');

    // /account create, list, delete
    const accCreate = await env.manager.invoke(null, '/account create new@test.local');
    expect(accCreate.message).toBe('Account created');
    const accList = await env.manager.invoke(null, '/account list');
    expect(accList.message).toContain('new@test.local');
    const accDel = await env.manager.invoke(null, '/account delete new@test.local');
    expect(accDel.message).toBe('Account deleted');

    // /help
    const helpRes = await env.manager.invoke(null, '/help');
    expect(helpRes.message).toContain('Displaying list of commands:');
    expect(helpRes.message).toContain('!give');

    // /reload
    const reloadRes = await env.manager.invoke(null, '/reload');
    expect(reloadRes.message).toBe('Reloaded the server config');
    expect(env.getReloadCounts()).toEqual({ reloadedConfig: 1, reloadedPatchList: 1 });
  });

  test('/ban and /unban handle online and offline players plus IP bans', async () => {
    const env = await createEnv();
    const player = await env.createOnlinePlayer('ban@test.local');
    const uid = player.uid;

    // Make player offline
    env.playerModule.removeFromCache(player);
    player.setSession(null);

    const banRes = await env.manager.invoke(null, `/ban uid ${uid}`);
    expect(banRes.message).toContain(`Banned player ${uid}`);
    expect(await env.banModule.isPlayerBanned(uid)).toBe(true);

    const unbanRes = await env.manager.invoke(null, `/unban uid ${uid}`);
    expect(unbanRes.message).toBe(`Unban a player ${uid}`);
    expect(await env.banModule.isPlayerBanned(uid)).toBe(false);

    const pastBan = await env.manager.invoke(null, `/ban uid ${uid} 1000`);
    expect(pastBan.message).toBe('Failed, the end timestamp must be greater than the current time');

    const ipBan = await env.manager.invoke(null, '/ban ip 1.2.3.4');
    expect(ipBan.message).toContain('Banned ip 1.2.3.4');
    expect(await env.banModule.isIpBanned('1.2.3.4')).toBe(true);

    const ipUnban = await env.manager.invoke(null, '/unban ip 1.2.3.4');
    expect(ipUnban.message).toBe('Unban a ip 1.2.3.4');
    expect(await env.banModule.isIpBanned('1.2.3.4')).toBe(false);
  });

  test('generateHandbook writes characters, items, and potentials sections', async () => {
    const gameData = await testGameData();
    const outPath = path.join(tmpdir(), `nebula-handbook-test-${Date.now()}.txt`);
    try {
      await generateHandbook(gameData, resolveResourceDir()!, 'en_US', outPath);
      const text = readFileSync(outPath, 'utf8');
      expect(text).toContain('# Characters');
      expect(text).toContain('# Items');
      expect(text).toContain('# Potentials');
    } finally {
      rmSync(outPath, { force: true });
    }
  });
});
