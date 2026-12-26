import { create } from '@bufbuild/protobuf';
import { QuestCondition } from '@nebula/model';
import {
  InteractStrengthenMachineRespSchema,
  StrengthenMachineCaseDataSchema,
  type StarTowerRoomCase,
} from '@nebula/proto/gen/PublicStarTower_pb';
import type {
  StarTowerInteractReq,
  StarTowerInteractResp,
} from '@nebula/proto/gen/StarTowerInteract_pb';
import { TOWER_COIN_ITEM_ID } from '@nebula/shared';
import { CaseType } from './case-type';
import { StarTowerBaseCase } from './star-tower-base-case';

/** Ported from emu.nebula.game.tower.cases.StarTowerStrengthenMachineCase. */
export class StarTowerStrengthenMachineCase extends StarTowerBaseCase {
  free = false;
  discount = 0;
  times = 0;

  override removeAfterInteract(): boolean {
    return false;
  }

  override onRegister(): void {
    this.free = this.modifiers.freeStrengthen;
    this.discount = this.modifiers.strengthenDiscount;
  }

  getPrice(): number {
    if (this.free) return 0;
    return Math.max(120 + this.times * 60 - this.discount, 0);
  }

  increasePrice(): void {
    if (this.free) {
      this.free = false;
      this.modifiers.freeStrengthen = false;
    } else {
      this.times++;
    }
  }

  override getType(): CaseType {
    return CaseType.StrengthenMachine;
  }

  override interact(_req: StarTowerInteractReq, rsp: StarTowerInteractResp): StarTowerInteractResp {
    const coin = this.game.getResCount(TOWER_COIN_ITEM_ID);
    const price = this.getPrice();
    const towerCase = coin >= price ? this.game.createStrengthenSelector() : null;

    if (towerCase) {
      this.room.addCase(towerCase, rsp.Cases);
      const change = this.game.addItem(TOWER_COIN_ITEM_ID, -price);
      rsp.Change = change.toProto();
      this.increasePrice();
      this.game.manager.host.trigger(
        QuestCondition.TowerSpecificDifficultyStrengthenMachineTotal,
        1,
        0,
        0
      );
    }

    rsp.StrengthenMachineResp = create(InteractStrengthenMachineRespSchema, {
      BuySucceed: towerCase !== null,
    });
    return rsp;
  }

  override encodeProto(proto: StarTowerRoomCase): void {
    proto.StrengthenMachineCase = create(StrengthenMachineCaseDataSchema, {
      FirstFree: this.free,
      Discount: this.discount,
      Times: this.times,
    });
  }
}
