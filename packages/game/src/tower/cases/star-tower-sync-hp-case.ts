import { create } from '@bufbuild/protobuf';
import { SyncHPCaseDataSchema, type StarTowerRoomCase } from '@nebula/proto/gen/PublicStarTower_pb';
import type {
  StarTowerInteractReq,
  StarTowerInteractResp,
} from '@nebula/proto/gen/StarTowerInteract_pb';
import { CaseType } from './case-type';
import { StarTowerBaseCase } from './star-tower-base-case';

/** Ported from emu.nebula.game.tower.cases.StarTowerSyncHPCase. */
export class StarTowerSyncHPCase extends StarTowerBaseCase {
  override getType(): CaseType {
    return CaseType.SyncHP;
  }

  override interact(req: StarTowerInteractReq, rsp: StarTowerInteractResp): StarTowerInteractResp {
    if (req.RecoveryHPReq) {
      this.game.setHp(req.RecoveryHPReq.Hp);
    }
    return rsp;
  }

  override encodeProto(proto: StarTowerRoomCase): void {
    proto.SyncHPCase = create(SyncHPCaseDataSchema);
  }
}
