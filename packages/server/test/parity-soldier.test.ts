import { describe, expect, test } from 'bun:test';
import { create } from '@bufbuild/protobuf';
import { SoldierGame } from '@nebula/game';
import { NetMsgId } from '@nebula/proto';
import {
  InstallEquipActionSchema,
  ForgeEquipActionSchema,
  InteractDeploySyncReqSchema,
  InteractEquipSyncReqSchema,
  InteractSelectBossAbilityReqSchema,
  InteractShopReqSchema,
  InteractSoldierBattleReqSchema,
  InteractSoldierBattleReq_VictoryDataSchema,
  MoveEquipActionSchema,
  SelectItemActionSchema,
  SoldierChessSchema,
  SoldierInfoSchema,
  SoldierSeasonInfoSchema,
  SoldierSettleDataRespSchema,
  UninstallEquipActionSchema,
  UseItemActionSchema,
  type SoldierCase,
  type SoldierSeasonInfo,
} from '@nebula/proto/gen/PublicSoldier_pb';
import { UI32Schema } from '@nebula/proto/gen/Public_pb';
import { SoldierApplyReqSchema, SoldierApplyRespSchema } from '@nebula/proto/gen/SoldierApply_pb';
import { SoldierInteractReqSchema, SoldierInteractRespSchema } from '@nebula/proto/gen/SoldierInteract_pb';
import { Bitset } from '@nebula/shared';
import { PacketTestHarness, type PacketTestClient } from './harness';

const SEASON_ID = 1;
const CHALLENGE_ID = 10101;

function unlockTechNode(client: PacketTestClient, nodeTableId: number): void {
  const def = client.player.deps.gameData.soldierTechNodeDataTable.get(nodeTableId)!;
  const manager = client.player.soldierManager;
  const state = manager.getOrCreateSeason(SEASON_ID);
  if (!state.unlockedTechNodes) state.unlockedTechNodes = new Bitset();
  state.unlockedTechNodes.setBit(def.NodeId);
  state.curGradeChallengeId = CHALLENGE_ID;
  manager.save();
}

async function applyRun(client: PacketTestClient) {
  const resp = await client.send(NetMsgId.soldier_apply_req, SoldierApplyReqSchema, {
    SeasonId: SEASON_ID,
    GradeChallengeId: CHALLENGE_ID,
  });
  expect(resp.msgId).toBe(NetMsgId.soldier_apply_succeed_ack);
  return resp.parse(SoldierApplyRespSchema);
}

async function interact(
  client: PacketTestClient,
  req: ReturnType<typeof create<typeof SoldierInteractReqSchema>>
) {
  const resp = await client.send(NetMsgId.soldier_interact_req, SoldierInteractReqSchema, req);
  expect(resp.msgId).toBe(NetMsgId.soldier_interact_succeed_ack);
  return resp.parse(SoldierInteractRespSchema);
}

function findCaseId(cases: readonly SoldierCase[], match: (c: SoldierCase) => boolean): number {
  const found = cases.find(match);
  if (!found) throw new Error('Expected SoldierCase not found');
  return found.Id;
}

async function getSeasonInfo(client: PacketTestClient): Promise<SoldierSeasonInfo> {
  const resp = await client.send(NetMsgId.soldier_season_info_req, UI32Schema, { Value: SEASON_ID });
  expect(resp.msgId).toBe(NetMsgId.soldier_season_info_succeed_ack);
  return resp.parse(SoldierSeasonInfoSchema);
}

describe('SoldierGameTest', () => {
  test('seasonInfoIncludesTechTreeAndHandbooksAndPersistsOnRelog', async () => {
    const client = await PacketTestHarness.createClient();
    const player = client.player;
    const techDef = player.deps.gameData.soldierTechNodeDataTable.get(10001)!;
    player.inventory.addItem(techDef.ItemId1, techDef.ItemQty1);

    const unlockResp = await client.send(NetMsgId.soldier_technology_node_unlock_req, UI32Schema, {
      Value: 10001,
    });
    expect(unlockResp.msgId).toBe(NetMsgId.soldier_technology_node_unlock_succeed_ack);

    const info = await getSeasonInfo(client);
    expect(info.TechTree.length).toBeGreaterThan(7);
    expect((info.TechTree[7] ?? 0) & 1).toBe(1);
    expect(info.EndingPlanHandbook).toBeDefined();
    expect(info.EquipmentHandbook).toBeDefined();
    expect(info.SpecialItemHandbook).toBeDefined();

    await client.relog();
    const afterRelog = await getSeasonInfo(client);
    expect((afterRelog.TechTree[7] ?? 0) & 1).toBe(1);
  });

  test('techNode10006HealsOnVictoryAndNonLethalDefeatAndRespectsLastStand', async () => {
    const client = await PacketTestHarness.createClient();
    unlockTechNode(client, 10006);
    unlockTechNode(client, 10023);

    const apply = await applyRun(client);
    const run = client.player.soldierManager.activeRun!;
    const bossCaseId = findCaseId(apply.Info?.Cases ?? [], (c) => c.SelectBossAbilityCase !== undefined);
    await interact(
      client,
      create(SoldierInteractReqSchema, {
        Id: bossCaseId,
        SelectBossAbilityReq: create(InteractSelectBossAbilityReqSchema, { AbilityId: 101 }),
      })
    );

    const node = run.currentNode()!;
    run.phase = SoldierGame.PHASE_BATTLE;
    run.hp = 50;
    const expectedDefeatHp = Math.min(SoldierGame.MAX_HP, Math.max(0, 50 - node.LoseHp) + 2);
    await interact(
      client,
      create(SoldierInteractReqSchema, {
        Id: run.mainCaseId,
        BattleReq: create(InteractSoldierBattleReqSchema, { Defeat: true }),
      })
    );
    expect(run.hp).toBe(expectedDefeatHp);

    run.phase = SoldierGame.PHASE_BATTLE;
    run.hp = 1;
    run.usedLastStand = false;
    await interact(
      client,
      create(SoldierInteractReqSchema, {
        Id: run.mainCaseId,
        BattleReq: create(InteractSoldierBattleReqSchema, { Defeat: true }),
      })
    );
    expect(run.hp).toBe(3);
    expect(run.usedLastStand).toBe(true);

    run.phase = SoldierGame.PHASE_BATTLE;
    run.hp = 50;
    const expectedWinHp = Math.min(SoldierGame.MAX_HP, 50 + node.AddHp + 2);
    await interact(
      client,
      create(SoldierInteractReqSchema, {
        Id: run.mainCaseId,
        BattleReq: create(InteractSoldierBattleReqSchema, {
          Victory: create(InteractSoldierBattleReq_VictoryDataSchema, { Time: 10 }),
        }),
      })
    );
    expect(run.hp).toBe(expectedWinHp);
  });

  test('equipmentLifecycleInstallMoveForgeUninstallAndSellCleanup', async () => {
    const client = await PacketTestHarness.createClient();
    unlockTechNode(client, 10024);

    const apply = await applyRun(client);
    const info = apply.Info!;
    expect((info.Bag?.Deploy?.Equips.length ?? 0) >= 1).toBe(true);
    const unlockEffectFound = info.Effects.some(
      (ef) => ef.UnlockEquipmentSystem?.UnlockEquipmentSystem === true
    );
    expect(unlockEffectFound).toBe(true);

    const run = client.player.soldierManager.activeRun!;
    const startEquip = run.equipList[0]!;
    const chess1 = run.chessList[0]!;
    const chess2 = run.chessList[1]!;

    const installRsp = await interact(
      client,
      create(SoldierInteractReqSchema, {
        Id: run.equipSyncCaseId,
        EquipSyncReq: create(InteractEquipSyncReqSchema, {
          DeployVersion: run.deployVersion,
          EquipInstall: create(InstallEquipActionSchema, {
            EquipUID: startEquip.uid,
            ChessUID: chess1.uid,
            Slot: 1,
          }),
        }),
      })
    );
    expect(installRsp.EquipSyncResp?.Succeed).toBeDefined();
    expect(startEquip.chessUid).toBe(chess1.uid);
    expect(startEquip.slot).toBe(1);

    const moveRsp = await interact(
      client,
      create(SoldierInteractReqSchema, {
        Id: run.equipSyncCaseId,
        EquipSyncReq: create(InteractEquipSyncReqSchema, {
          DeployVersion: run.deployVersion,
          EquipMove: create(MoveEquipActionSchema, {
            EquipUID: startEquip.uid,
            ChessUID: chess2.uid,
            Slot: 2,
          }),
        }),
      })
    );
    expect(moveRsp.EquipSyncResp?.Succeed).toBeDefined();
    expect(startEquip.chessUid).toBe(chess2.uid);
    expect(startEquip.slot).toBe(2);

    let forgedTargetTid = 0;
    for (const e of client.player.deps.gameData.soldierEquipmentDataTable) {
      if (e.BaseEquipId === startEquip.tid) {
        forgedTargetTid = e.Id;
        break;
      }
    }
    expect(forgedTargetTid).toBeGreaterThan(0);

    const forgeRsp = await interact(
      client,
      create(SoldierInteractReqSchema, {
        Id: run.equipSyncCaseId,
        EquipSyncReq: create(InteractEquipSyncReqSchema, {
          DeployVersion: run.deployVersion,
          EquipForge: create(ForgeEquipActionSchema, {
            EquipUID: startEquip.uid,
            TargetTid: forgedTargetTid,
          }),
        }),
      })
    );
    expect(forgeRsp.EquipSyncResp?.Succeed).toBeDefined();
    const forged = run.equipList[0]!;
    expect(forged.tid).toBe(forgedTargetTid);
    expect(forged.chessUid).toBe(chess2.uid);
    expect(forged.slot).toBe(2);

    const uninstallRsp = await interact(
      client,
      create(SoldierInteractReqSchema, {
        Id: run.equipSyncCaseId,
        EquipSyncReq: create(InteractEquipSyncReqSchema, {
          DeployVersion: run.deployVersion,
          EquipUninstall: create(UninstallEquipActionSchema, { EquipUID: forged.uid }),
        }),
      })
    );
    expect(uninstallRsp.EquipSyncResp?.Succeed).toBeDefined();
    expect(forged.chessUid).toBe(0);
    expect(forged.slot).toBe(0);

    await interact(
      client,
      create(SoldierInteractReqSchema, {
        Id: run.equipSyncCaseId,
        EquipSyncReq: create(InteractEquipSyncReqSchema, {
          DeployVersion: run.deployVersion,
          EquipInstall: create(InstallEquipActionSchema, {
            EquipUID: forged.uid,
            ChessUID: chess2.uid,
            Slot: 1,
          }),
        }),
      })
    );
    run.phase = SoldierGame.PHASE_FIGHT;
    if (run.shopCaseId <= 0) run.shopCaseId = 999;
    await interact(
      client,
      create(SoldierInteractReqSchema, {
        Id: run.shopCaseId,
        ShopReq: create(InteractShopReqSchema, {
          Sell: create(SoldierChessSchema, { UID: chess2.uid }),
        }),
      })
    );
    expect(forged.chessUid).toBe(0);
    expect(forged.slot).toBe(0);
  });

  test('specialItemChestUseCachesOptionsAndSelectGrantsEquipment', async () => {
    const client = await PacketTestHarness.createClient();
    unlockTechNode(client, 10024);
    await applyRun(client);

    let run = client.player.soldierManager.activeRun!;
    run.items.set('2606102', 1);
    run.unlockedItemTids.add(2606102);
    client.player.soldierManager.save();

    const use1 = await interact(
      client,
      create(SoldierInteractReqSchema, {
        Id: run.equipSyncCaseId,
        EquipSyncReq: create(InteractEquipSyncReqSchema, {
          DeployVersion: run.deployVersion,
          ItemUse: create(UseItemActionSchema, { Tid: 2606102 }),
        }),
      })
    );
    const opts1 = [...(use1.EquipSyncResp?.ItemSelect?.List ?? [])];
    expect(opts1.length).toBe(4);
    expect(run.getItemCount(2606102)).toBe(1);

    await client.relog();
    const infoResp = await client.send(NetMsgId.soldier_info_req);
    expect(infoResp.msgId).toBe(NetMsgId.soldier_info_succeed_ack);
    const info = infoResp.parse(SoldierInfoSchema);
    const equipCaseId = findCaseId(info.Cases, (c) => c.EquipSyncCase !== undefined);
    const equipCase = info.Cases.find((c) => c.Id === equipCaseId)!;
    expect(equipCase.EquipSyncCase?.ItemSelects.length).toBe(1);

    run = client.player.soldierManager.activeRun!;
    const use2 = await interact(
      client,
      create(SoldierInteractReqSchema, {
        Id: equipCaseId,
        EquipSyncReq: create(InteractEquipSyncReqSchema, {
          DeployVersion: run.deployVersion,
          ItemUse: create(UseItemActionSchema, { Tid: 2606102 }),
        }),
      })
    );
    const opts2 = [...(use2.EquipSyncResp?.ItemSelect?.List ?? [])];
    expect(opts2).toEqual(opts1);

    const chosenTid = opts1[0]!;
    const prevEquipCount = run.equipList.length;
    const selectRsp = await interact(
      client,
      create(SoldierInteractReqSchema, {
        Id: run.equipSyncCaseId,
        EquipSyncReq: create(InteractEquipSyncReqSchema, {
          DeployVersion: run.deployVersion,
          ItemSelect: create(SelectItemActionSchema, { Tid: 2606102, SelectTid: chosenTid }),
        }),
      })
    );
    expect(selectRsp.EquipSyncResp?.Succeed).toBeDefined();
    expect(run.getItemCount(2606102)).toBe(0);
    expect(run.equipList.length).toBe(prevEquipCount + 1);
    expect(run.hasEquipTid(chosenTid)).toBe(true);
    expect(run.itemUseOptions.has('2606102')).toBe(false);
  });

  test('endingResolutionPriorityAndHandbookUnlock', async () => {
    const client = await PacketTestHarness.createClient();
    const manager = client.player.soldierManager;

    await applyRun(client);
    const giveUpResp = await client.send(NetMsgId.soldier_give_up_req);
    expect(giveUpResp.msgId).toBe(NetMsgId.soldier_give_up_succeed_ack);
    const defeatSettle = giveUpResp.parse(SoldierSettleDataRespSchema);
    expect(defeatSettle.EndingId).toBe(10102);
    expect(manager.hasUnlockedEnding(SEASON_ID, 10102)).toBe(true);

    await applyRun(client);
    const winSettle = manager.settleRun(manager.activeRun, true)!;
    expect(winSettle.EndingId).toBe(10101);
    expect(manager.hasUnlockedEnding(SEASON_ID, 10101)).toBe(true);

    await applyRun(client);
    const run = manager.activeRun!;
    run.items.set('2606201', 1);
    run.unlockedItemTids.add(2606201);
    const relicSettle = manager.settleRun(run, true)!;
    expect(relicSettle.EndingId).toBe(10104);
    expect(manager.hasUnlockedEnding(SEASON_ID, 10104)).toBe(true);
    expect(relicSettle.SpecialItemHandbookIds.length).toBe(1);
    expect(relicSettle.SpecialItemHandbookIds[0]).toBe(2606201);
  });

  test('techNode10027GrantsPerNodeTempFreeRefresh', async () => {
    const client = await PacketTestHarness.createClient();
    unlockTechNode(client, 10027);

    await applyRun(client);
    const run = client.player.soldierManager.activeRun!;
    expect(run.tempFreeRefreshes).toBe(1);

    run.phase = SoldierGame.PHASE_FIGHT;
    run.shopCaseId = 998;
    const coinBefore = run.coin;
    const rsp = await interact(
      client,
      create(SoldierInteractReqSchema, {
        Id: run.shopCaseId,
        ShopReq: create(InteractShopReqSchema, { Refresh: true }),
      })
    );
    expect(run.coin).toBe(coinBefore);
    expect(run.tempFreeRefreshes).toBe(0);
    expect(rsp.ShopResp?.ShopData?.TempFree).toBe(0);
    expect(rsp.Id).not.toBe(0);
  });

  test('shopInteractRespectsProto2PresenceForPurchaseAndLock', async () => {
    const client = await PacketTestHarness.createClient();
    await applyRun(client);
    const run = client.player.soldierManager.activeRun!;
    run.phase = SoldierGame.PHASE_FIGHT;
    run.shopCaseId = 997;
    run.shopLocked = true;

    for (const shopReq of [
      create(InteractShopReqSchema, {}),
      create(InteractShopReqSchema, { Purchase: 0 }),
      create(InteractShopReqSchema, { Refresh: false }),
      create(InteractShopReqSchema, { Upgrade: false }),
    ]) {
      const resp = await client.send(
        NetMsgId.soldier_interact_req,
        SoldierInteractReqSchema,
        create(SoldierInteractReqSchema, {
          Id: run.shopCaseId,
          ShopReq: shopReq,
        })
      );
      expect(resp.msgId).toBe(NetMsgId.soldier_interact_failed_ack);
      expect(run.shopLocked).toBe(true);
      expect(run.shopCaseId).toBe(997);
    }

    const unlockResp = await interact(
      client,
      create(SoldierInteractReqSchema, {
        Id: run.shopCaseId,
        ShopReq: create(InteractShopReqSchema, { Lock: false }),
      })
    );
    expect(unlockResp.ShopResp?.Succeed).toBe(false);
    expect(run.shopLocked).toBe(false);
    expect(run.shopCaseId).not.toBe(997);
  });

  test('deployAndEquipSyncRespectProto2PresenceForZeroDeployVersion', async () => {
    const client = await PacketTestHarness.createClient();
    await applyRun(client);
    const run = client.player.soldierManager.activeRun!;
    run.phase = SoldierGame.PHASE_FIGHT;
    run.deployOptCaseId = 996;
    run.deployVersion = 2;

    const deployRsp = await interact(
      client,
      create(SoldierInteractReqSchema, {
        Id: run.deployOptCaseId,
        DeploySyncReq: create(InteractDeploySyncReqSchema, { DeployVersion: 0 }),
      })
    );
    expect(deployRsp.DeploySyncResp?.Deploy).toBeDefined();
    expect(deployRsp.DeploySyncResp?.Succeed).toBeUndefined();

    const equipRsp = await interact(
      client,
      create(SoldierInteractReqSchema, {
        Id: run.equipSyncCaseId,
        EquipSyncReq: create(InteractEquipSyncReqSchema, { DeployVersion: 0 }),
      })
    );
    expect(equipRsp.EquipSyncResp?.Deploy).toBeDefined();
    expect(equipRsp.EquipSyncResp?.Succeed).toBeUndefined();
  });
});
