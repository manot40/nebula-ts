import { create } from '@bufbuild/protobuf';
import type { GameDoc } from '@nebula/model';
import { FurnitureInfoSchema, type FurnitureInfo } from '@nebula/proto/gen/PublicDorm_pb';
import { num } from '../doc';

/** Ported from emu.nebula.game.dorm.DormFurniture. */
export class DormFurniture {
  furnitureId: number;
  x: number;
  y: number;
  z: number;
  rotation: number;

  constructor(furnitureId: number, x: number, y: number, z: number, rotation: number) {
    this.furnitureId = furnitureId;
    this.x = x;
    this.y = y;
    this.z = z;
    this.rotation = rotation;
  }

  static fromProto(info: FurnitureInfo): DormFurniture {
    return new DormFurniture(info.FurnitureId, info.X, info.Y, info.Z, info.Rotation);
  }

  static fromDocument(doc: GameDoc): DormFurniture {
    return new DormFurniture(num(doc.furnitureId), num(doc.x), num(doc.y), num(doc.z), num(doc.rotation));
  }

  toDocument(): GameDoc {
    return {
      furnitureId: this.furnitureId,
      x: this.x,
      y: this.y,
      z: this.z,
      rotation: this.rotation,
    };
  }

  toProto(): FurnitureInfo {
    return create(FurnitureInfoSchema, {
      FurnitureId: this.furnitureId,
      X: this.x,
      Y: this.y,
      Z: this.z,
      Rotation: this.rotation,
    });
  }
}
