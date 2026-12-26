import { create } from '@bufbuild/protobuf';
import {
  NpcRecoveryHPCaseDataSchema,
  type StarTowerRoomCase,
} from '@nebula/proto/gen/PublicStarTower_pb';
import type {
  StarTowerInteractReq,
  StarTowerInteractResp,
} from '@nebula/proto/gen/StarTowerInteract_pb';
import { CaseType } from './case-type';
import { StarTowerBaseCase } from './star-tower-base-case';

/** Ported from emu.nebula.game.tower.cases.StarTowerNpcRecoveryHPCase. */
export class StarTowerNpcRecoveryHPCase extends StarTowerBaseCase {
  constructor(public readonly effectId = 989970) {
    super();
  }

  override getType(): CaseType {
    return CaseType.NpcRecoveryHP;
  }

  override interact(req: StarTowerInteractReq, rsp: StarTowerInteractResp): StarTowerInteractResp {
    if (req.RecoveryHPReq) {
      this.game.setHp(req.RecoveryHPReq.Hp);
    }
    return rsp;
  }

  override encodeProto(proto: StarTowerRoomCase): void {
    proto.NpcRecoveryHPCase = create(NpcRecoveryHPCaseDataSchema, { EffectId: this.effectId });
  }
}
