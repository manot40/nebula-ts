import { describe, expect, test } from 'bun:test';
import { getCurrentServerTime } from '@nebula/shared';
import { NetMsgId } from '@nebula/proto';
import { GachaHistoriesSchema } from '@nebula/proto/gen/GachaHistoriesOuterClass_pb';
import { GachaInformationRespSchema } from '@nebula/proto/gen/GachaInformation_pb';
import { GachaNewbieInfoRespSchema } from '@nebula/proto/gen/GachaNewbieInfoOuterClass_pb';
import { GachaNewbieObtainReqSchema } from '@nebula/proto/gen/GachaNewbieObtain_pb';
import { GachaNewbieSaveReqSchema } from '@nebula/proto/gen/GachaNewbieSave_pb';
import { GachaNewbieSpinRespSchema } from '@nebula/proto/gen/GachaNewbieSpin_pb';
import { GachaSpinReqSchema, GachaSpinRespSchema } from '@nebula/proto/gen/GachaSpin_pb';
import { UI32Schema } from '@nebula/proto/gen/Public_pb';
import { PacketTestHarness, create } from './harness';

describe('gacha handlers', () => {
  test('gacha info, spin, and history persist across afterResponse and relog', async () => {
    const client = await PacketTestHarness.createClient();
    const { gameData, gameStore } = client.runtime;
    const now = getCurrentServerTime();
    const banner = [...gameData.gachaDataTable].find((b) => b.isActiveAt(now) && b.getStorageData(gameData));
    if (!banner) throw new Error('No active gacha banner in the resource data');

    const storage = banner.getStorageData(gameData)!;
    client.player.inventory.addItem(storage.DefaultId, 100);

    const infoResp = await client.sendEmpty(NetMsgId.gacha_information_req);
    expect(infoResp.msgId).toBe(NetMsgId.gacha_information_succeed_ack);
    const info = infoResp.parse(GachaInformationRespSchema);
    expect(info.Information.some((i) => i.Id === banner.Id)).toBe(true);

    const spinResp = await client.send(
      NetMsgId.gacha_spin_req,
      GachaSpinReqSchema,
      create(GachaSpinReqSchema, { Id: banner.Id, Mode: 1 })
    );
    expect(spinResp.msgId).toBe(NetMsgId.gacha_spin_succeed_ack);
    const spin = spinResp.parse(GachaSpinRespSchema);
    expect(spin.Cards.length).toBe(1);
    expect(spin.TotalTimes).toBe(1);

    const gachaDoc = await gameStore.findOne('gacha', { _id: client.player.uid });
    expect(gachaDoc).not.toBeNull();
    const historyDocs = await gameStore.findMany('gacha_history', { playerUid: client.player.uid });
    expect(historyDocs.length).toBe(1);

    const histResp = await client.send(
      NetMsgId.gacha_histories_req,
      UI32Schema,
      create(UI32Schema, { Value: banner.StorageId })
    );
    expect(histResp.msgId).toBe(NetMsgId.gacha_histories_succeed_ack);
    expect(histResp.parse(GachaHistoriesSchema).List.length).toBe(1);

    const reloaded = await client.relog();
    expect(reloaded.gachaManager.findBannerInfo(banner.Id)?.total).toBe(1);
  });

  test('newbie gacha info, spin, save, obtain, and post-obtain lock', async () => {
    const client = await PacketTestHarness.createClient();
    const newbie = [...client.runtime.gameData.gachaNewbieDataTable][0];
    if (!newbie) throw new Error('No newbie gacha in the resource data');

    const infoResp = await client.sendEmpty(NetMsgId.gacha_newbie_info_req);
    expect(infoResp.msgId).toBe(NetMsgId.gacha_newbie_info_succeed_ack);
    expect(infoResp.parse(GachaNewbieInfoRespSchema).List.length).toBeGreaterThan(0);

    const spinResp = await client.send(
      NetMsgId.gacha_newbie_spin_req,
      GachaSpinReqSchema,
      create(GachaSpinReqSchema, { Id: newbie.Id, Mode: 0 })
    );
    expect(spinResp.msgId).toBe(NetMsgId.gacha_newbie_spin_succeed_ack);
    expect(spinResp.parse(GachaNewbieSpinRespSchema).Cards.length).toBe(10);

    const saveResp = await client.send(
      NetMsgId.gacha_newbie_save_req,
      GachaNewbieSaveReqSchema,
      create(GachaNewbieSaveReqSchema, { Id: newbie.Id })
    );
    expect(saveResp.msgId).toBe(NetMsgId.gacha_newbie_save_succeed_ack);

    const obtainResp = await client.send(
      NetMsgId.gacha_newbie_obtain_req,
      GachaNewbieObtainReqSchema,
      create(GachaNewbieObtainReqSchema, { Id: newbie.Id, Idx: 1 })
    );
    expect(obtainResp.msgId).toBe(NetMsgId.gacha_newbie_obtain_succeed_ack);

    // Post-obtain spin rejected
    const blocked = await client.send(
      NetMsgId.gacha_newbie_spin_req,
      GachaSpinReqSchema,
      create(GachaSpinReqSchema, { Id: newbie.Id, Mode: 0 })
    );
    expect(blocked.msgId).toBe(NetMsgId.gacha_newbie_spin_failed_ack);
  });
});
