import { describe, expect, test } from 'bun:test';
import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import { NetMsgId, decodeMsg } from '@nebula/proto';
import { CharUpgradeReqSchema, CharUpgradeRespSchema } from '@nebula/proto/gen/CharUpgrade_pb';
import { IKEReqSchema, IKERespSchema } from '@nebula/proto/gen/Ike_pb';
import { PlayerInfoSchema } from '@nebula/proto/gen/PlayerData_pb';
import { LoginReqSchema, LoginRespSchema } from '@nebula/proto/gen/PlayerLogin_pb';
import { PlayerRegSchema } from '@nebula/proto/gen/PlayerRegOuterClass_pb';
import { ItemTplSchema } from '@nebula/proto/gen/Public_pb';
import { GOLD_ITEM_ID, generateEcdhKeyPair } from '@nebula/shared';
import type { Player } from '@nebula/game';
import { PacketTestHarness, resolveResourceDir } from './harness';

const describeIfData = resolveResourceDir() ? describe : describe.skip;

describeIfData('End-to-end Login → Lobby → Character Upgrade → Relog', () => {
  test('full onboarding flow and ban rejection', async () => {
    const rt = await PacketTestHarness.createRuntime({ NEBULA_SKIP_INTRO: 'false' });
    const account = (await rt.accountStore.create('lobby@nebula.test'))!;
    const loginToken = await rt.accountStore.generateLoginToken(account);

    // 1. IKE handshake
    const clientKeys = generateEcdhKeyPair();
    const ikeRaw = await rt.handlers
      .get(NetMsgId.ike_req)!
      .handle(
        null,
        toBinary(IKEReqSchema, create(IKEReqSchema, { ProtoVersion: 1, PubKey: clientKeys.publicKey }))
      );
    const ikeResp = fromBinary(IKERespSchema, decodeMsg(ikeRaw!).payload);
    const session = rt.gameContext.getSessionByToken(ikeResp.Token)!;
    expect(session).toBeDefined();

    // 2. Login
    const loginReq = create(LoginReqSchema, {
      OfficialOverseas: { Token: loginToken },
      Platform: 1,
    });
    const loginRaw = await rt.handlers
      .get(NetMsgId.player_login_req)!
      .handle(session, toBinary(LoginReqSchema, loginReq));
    const loginDecoded = decodeMsg(loginRaw!);
    expect(loginDecoded.msgId).toBe(NetMsgId.player_login_succeed_ack);
    const loginAck = fromBinary(LoginRespSchema, loginDecoded.payload);
    expect(loginAck.Token).toBe(session.token!);

    // 3. First player_data_req before registration -> player_new_notify
    const preDataRaw = await rt.handlers.get(NetMsgId.player_data_req)!.handle(session, new Uint8Array(0));
    expect(decodeMsg(preDataRaw!).msgId).toBe(NetMsgId.player_new_notify);

    // 4. Register new player
    const regRaw = await rt.handlers
      .get(NetMsgId.player_reg_req)!
      .handle(
        session,
        toBinary(PlayerRegSchema, create(PlayerRegSchema, { Nickname: 'Captain', Gender: true }))
      );
    const regDecoded = decodeMsg(regRaw!);
    expect(regDecoded.msgId).toBe(NetMsgId.player_data_succeed_ack);
    const playerInfo = fromBinary(PlayerInfoSchema, regDecoded.payload);
    expect(playerInfo.Acc?.NickName).toBe('Captain');
    await session.afterResponse();

    // 5. Lobby player_data_req
    const dataRaw = await rt.handlers.get(NetMsgId.player_data_req)!.handle(session, new Uint8Array(0));
    expect(decodeMsg(dataRaw!).msgId).toBe(NetMsgId.player_data_succeed_ack);

    // 6. Upgrade starter character 103
    const player = session.player as Player;
    const expItem = [...rt.gameData.charItemExpDataTable][0]!;
    player.inventory.addItem(expItem.ItemId, 2);
    player.inventory.addItem(GOLD_ITEM_ID, 10000);

    const upRaw = await rt.handlers.get(NetMsgId.char_upgrade_req)!.handle(
      session,
      toBinary(
        CharUpgradeReqSchema,
        create(CharUpgradeReqSchema, {
          CharId: 103,
          Items: [create(ItemTplSchema, { Tid: expItem.ItemId, Qty: 2 })],
        })
      )
    );
    const upDecoded = decodeMsg(upRaw!);
    expect(upDecoded.msgId).toBe(NetMsgId.char_upgrade_succeed_ack);
    const upAck = fromBinary(CharUpgradeRespSchema, upDecoded.payload);
    expect(upAck.Level).toBeGreaterThan(1);
    await session.afterResponse();

    // 7. Relog verifies persisted level
    rt.playerModule.removeFromCache(player);
    const reloaded = await rt.playerModule.loadPlayer(account);
    expect(reloaded?.characters.getCharacterById(103)?.level).toBe(upAck.Level);

    // 8. Ban rejection on login
    await rt.banModule.banPlayer(player.uid, 0, 'test ban', false, 'gm');
    const session2 = rt.gameContext.getSessionByToken(
      decodeMsg(
        (await rt.handlers
          .get(NetMsgId.ike_req)!
          .handle(
            null,
            toBinary(IKEReqSchema, create(IKEReqSchema, { ProtoVersion: 1, PubKey: clientKeys.publicKey }))
          ))!
      )
        ? (() => {
            const r = rt.gameContext.getSessions();
            return [...r.keys()].at(-1)!;
          })()
        : ''
    )!;
    const bannedRaw = await rt.handlers
      .get(NetMsgId.player_login_req)!
      .handle(session2, toBinary(LoginReqSchema, loginReq));
    expect(decodeMsg(bannedRaw!).msgId).toBe(NetMsgId.player_login_failed_ack);
    expect(session2.player).toBeNull();
    expect(session2.account).toBeNull();
  });
});
