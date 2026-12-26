import { create } from '@bufbuild/protobuf';
import {
  RecoveryHPCaseDataSchema,
  type StarTowerRoomCase,
} from '@nebula/proto/gen/PublicStarTower_pb';
import { NilSchema } from '@nebula/proto/gen/Public_pb';
import type {
  StarTowerInteractReq,
  StarTowerInteractResp,
} from '@nebula/proto/gen/StarTowerInteract_pb';
import { CaseType } from './case-type';
import { StarTowerBaseCase } from './star-tower-base-case';
import { StarTowerSyncHPCase } from './star-tower-sync-hp-case';

/** Ported from emu.nebula.game.tower.cases.StarTowerRecoveryHPCase. */
export class StarTowerRecoveryHPCase extends StarTowerBaseCase {
  override getType(): CaseType {
    return CaseType.RecoveryHP;
  }

  override interact(_req: StarTowerInteractReq, rsp: StarTowerInteractResp): StarTowerInteractResp {
    rsp.NilResp = create(NilSchema);
    this.game.addCase(new StarTowerSyncHPCase(), rsp.Cases);
    return rsp;
  }

  override encodeProto(proto: StarTowerRoomCase): void {
    proto.RecoveryHPCase = create(RecoveryHPCaseDataSchema);
  }
}
