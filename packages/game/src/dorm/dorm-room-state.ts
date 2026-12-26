import { create } from '@bufbuild/protobuf';
import type { GameDoc } from '@nebula/model';
import { DormRoomInfoSchema, type DormRoomInfo } from '@nebula/proto/gen/PublicDorm_pb';
import { DormFurniture } from './dorm-furniture';
import { DormRole } from './dorm-role';
import { docArray, num } from '../doc';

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
    const room = new DormRoomState(num(doc.dormRoomId));
    room.discId = num(doc.discId);
    room.roomName = typeof doc.roomName === 'string' ? doc.roomName : '';
    room.roomScene = num(doc.roomScene);
    room.restNameTime = num(doc.restNameTime);
    room.furnitureList = docArray(doc.furnitureList).map((f) => DormFurniture.fromDocument(f));
    room.roleList = docArray(doc.roleList).map((r) => DormRole.fromDocument(r));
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
