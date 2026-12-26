import { create } from '@bufbuild/protobuf';
import {
  StarTowerRoomCaseSchema,
  type StarTowerRoomCase,
} from '@nebula/proto/gen/PublicStarTower_pb';
import type {
  StarTowerInteractReq,
  StarTowerInteractResp,
} from '@nebula/proto/gen/StarTowerInteract_pb';
import type { StarTowerGame } from '../star-tower-game';
import type { StarTowerModifiers } from '../star-tower-modifiers';
import type { StarTowerBaseRoom } from '../room/star-tower-base-room';
import type { CaseType } from './case-type';

/** Ported from emu.nebula.game.tower.cases.StarTowerBaseCase. */
export abstract class StarTowerBaseCase {
  game!: StarTowerGame;
  id = 0;

  get room(): StarTowerBaseRoom {
    return this.game.room;
  }

  get modifiers(): StarTowerModifiers {
    return this.game.modifiers;
  }

  abstract getType(): CaseType;

  removeAfterInteract(): boolean {
    return true;
  }

  register(room: StarTowerBaseRoom): void {
    this.game = room.game;
    this.id = room.getNextCaseId();
    this.onRegister();
  }

  onRegister(): void {}

  abstract interact(req: StarTowerInteractReq, rsp: StarTowerInteractResp): StarTowerInteractResp;

  toProto(): StarTowerRoomCase {
    const proto = create(StarTowerRoomCaseSchema, { Id: this.id });
    this.encodeProto(proto);
    return proto;
  }

  abstract encodeProto(proto: StarTowerRoomCase): void;
}
