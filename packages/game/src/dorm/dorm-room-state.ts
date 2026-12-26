import { create } from '@bufbuild/protobuf';
import type { GameDoc } from '@nebula/model';
import { DormRoomInfoSchema, type DormRoomInfo } from '@nebula/proto/gen/PublicDorm_pb';
import { DormFurniture } from './dorm-furniture';
import { DormRole } from './dorm-role';

/** Ported from emu.nebula.game.dorm.DormRoomState. */
export class DormRoomState {
  dormRoomId: number;
  furnitureList: DormFurniture[] = [];
  roleList: DormRole[] = [];
  discId = 0;
  roomName = '';
  roomScene = 0;
  restNameTime = 0;

  constructor(dormRoomId: number) {
    this.dormRoomId = dormRoomId;
  }

  static fromDocument(doc: GameDoc): DormRoomState {
    const room = new DormRoomState(typeof doc.dormRoomId === 'number' ? doc.dormRoomId : 0);
    room.discId = typeof doc.discId === 'number' ? doc.discId : 0;
    room.roomName = typeof doc.roomName === 'string' ? doc.roomName : '';
    room.roomScene = typeof doc.roomScene === 'number' ? doc.roomScene : 0;
    room.restNameTime = typeof doc.restNameTime === 'number' ? doc.restNameTime : 0;
    if (Array.isArray(doc.furnitureList)) {
      room.furnitureList = doc.furnitureList
        .filter((f): f is GameDoc => typeof f === 'object' && f !== null && !Array.isArray(f))
        .map((f) => DormFurniture.fromDocument(f));
    }
    if (Array.isArray(doc.roleList)) {
      room.roleList = doc.roleList
        .filter((r): r is GameDoc => typeof r === 'object' && r !== null && !Array.isArray(r))
        .map((r) => DormRole.fromDocument(r));
    }
    return room;
  }

  toDocument(): GameDoc {
    return {
      dormRoomId: this.dormRoomId,
      furnitureList: this.furnitureList.map((f) => f.toDocument()),
      roleList: this.roleList.map((r) => r.toDocument()),
      discId: this.discId,
      roomName: this.roomName,
      roomScene: this.roomScene,
      restNameTime: this.restNameTime,
    };
  }

  toProto(): DormRoomInfo {
    return create(DormRoomInfoSchema, {
      DormRoomId: this.dormRoomId,
      DiscId: this.discId,
      RoomName: this.roomName,
      RoomScene: this.roomScene,
      RestNameTime: BigInt(this.restNameTime),
      FurnitureList: this.furnitureList.map((f) => f.toProto()),
      RoleList: this.roleList.map((r) => r.toProto()),
    });
  }
}
