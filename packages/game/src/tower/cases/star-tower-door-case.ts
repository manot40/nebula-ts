import { create } from '@bufbuild/protobuf';
import type { StarTowerStageDef } from '@nebula/model';
import {
  DoorCaseDataSchema,
  InteractEnterRespSchema,
  type StarTowerRoomCase,
} from '@nebula/proto/gen/PublicStarTower_pb';
import type {
  StarTowerInteractReq,
  StarTowerInteractResp,
} from '@nebula/proto/gen/StarTowerInteract_pb';
import { CaseType } from './case-type';
import { StarTowerBaseCase } from './star-tower-base-case';

/** Ported from emu.nebula.game.tower.cases.StarTowerDoorCase. */
export class StarTowerDoorCase extends StarTowerBaseCase {
  readonly floorNum: number;
  readonly roomType: number;

  constructor(floor: number, data: StarTowerStageDef | undefined) {
    super();
    this.floorNum = floor;
    this.roomType = data?.roomType ?? 0;
  }

  override getType(): CaseType {
    return CaseType.OpenDoor;
  }

  override interact(req: StarTowerInteractReq, rsp: StarTowerInteractResp): StarTowerInteractResp {
    if (this.game.isOnFinalFloor()) {
      return this.game.settle(rsp, true);
    }
    this.game.enterNextRoom();
    if (req.EnterReq) {
      this.game.room.setMapInfo(req.EnterReq);
    }
    rsp.EnterResp = create(InteractEnterRespSchema, { Room: this.room.toProto() });
    return rsp;
  }

  override encodeProto(proto: StarTowerRoomCase): void {
    proto.DoorCase = create(DoorCaseDataSchema, {
      Floor: this.floorNum,
      Type: this.roomType,
    });
  }
}
