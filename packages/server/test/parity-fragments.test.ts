import { describe, expect, test } from 'bun:test';
import { NetMsgId } from '@nebula/proto';
import { ChangeInfoSchema } from '@nebula/proto/gen/Public_pb';
import type { CharacterDef } from '@nebula/model';
import { PacketTestHarness, resolveResourceDir } from './harness';

const describeIfData = resolveResourceDir() ? describe : describe.skip;

describeIfData('FragmentsConvertTest (Tier 1)', () => {
  test('convertOverFragments_ownedUnownedNoOverflowAndRelog', async () => {
    const client = await PacketTestHarness.createClient();
    let player = client.player;
    const inv = player.inventory;
    const gd = client.runtime.gameData;

    expect((await client.sendEmpty(NetMsgId.fragments_convert_req)).msgId).toBe(
      NetMsgId.fragments_convert_failed_ack
    );

    const owned = gd.characterDataTable.get(103)!;
    let unowned: CharacterDef | undefined;
    for (const c of gd.characterDataTable) {
      if (
        !player.characters.hasCharacter(c.Id) &&
        c.RecruitmentQty > 0 &&
        gd.charGradeDataTable.get(c.Grade)
      ) {
        unowned = c;
        break;
      }
    }
    expect(unowned).toBeDefined();

    const ownedGrade = gd.charGradeDataTable.get(owned.Grade)!;
    const unownedGrade = gd.charGradeDataTable.get(unowned!.Grade)!;

    let ownedMaxNodes = 0;
    let unownedMaxNodes = 0;
    for (const g of gd.talentGroupDataTable) {
      if (g.CharId === owned.Id) ownedMaxNodes += g.NodeLimit;
      if (g.CharId === unowned!.Id) unownedMaxNodes += g.NodeLimit;
    }

    const ownedNeeded = ownedMaxNodes * ownedGrade.FragmentsQty;
    const unownedNeeded = unownedMaxNodes * unownedGrade.FragmentsQty + unowned!.RecruitmentQty;

    inv.addItem(owned.FragmentsId, ownedNeeded);
    expect((await client.sendEmpty(NetMsgId.fragments_convert_req)).msgId).toBe(
      NetMsgId.fragments_convert_failed_ack
    );

    const ownedOverflow = 3;
    const unownedOverflow = 2;
    inv.addItem(owned.FragmentsId, ownedOverflow);
    inv.addItem(unowned!.FragmentsId, unownedNeeded + unownedOverflow);

    const subOwnedBefore = inv.getResourceCount(ownedGrade.SubstituteItemId);
    const subUnownedBefore = inv.getResourceCount(unownedGrade.SubstituteItemId);

    const resp = await client.sendEmpty(NetMsgId.fragments_convert_req);
    expect(resp.msgId).toBe(NetMsgId.fragments_convert_succeed_ack);
    resp.parse(ChangeInfoSchema);

    expect(inv.getItemCount(owned.FragmentsId)).toBe(ownedNeeded);
    expect(inv.getItemCount(unowned!.FragmentsId)).toBe(unownedNeeded);

    const expectedOwnedGrant = ownedOverflow * ownedGrade.SubstituteItemQty;
    const expectedUnownedGrant = unownedOverflow * unownedGrade.SubstituteItemQty;
    if (ownedGrade.SubstituteItemId === unownedGrade.SubstituteItemId) {
      expect(inv.getResourceCount(ownedGrade.SubstituteItemId)).toBe(
        subOwnedBefore + expectedOwnedGrant + expectedUnownedGrant
      );
    } else {
      expect(inv.getResourceCount(ownedGrade.SubstituteItemId)).toBe(subOwnedBefore + expectedOwnedGrant);
      expect(inv.getResourceCount(unownedGrade.SubstituteItemId)).toBe(
        subUnownedBefore + expectedUnownedGrant
      );
    }

    expect((await client.sendEmpty(NetMsgId.fragments_convert_req)).msgId).toBe(
      NetMsgId.fragments_convert_failed_ack
    );

    player = await client.relog();
    expect(player.inventory.getItemCount(owned.FragmentsId)).toBe(ownedNeeded);
    expect(player.inventory.getItemCount(unowned!.FragmentsId)).toBe(unownedNeeded);
    expect(player.inventory.getResourceCount(ownedGrade.SubstituteItemId)).toBeGreaterThan(subOwnedBefore);
  });
});
