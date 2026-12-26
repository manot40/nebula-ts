import { create } from '@bufbuild/protobuf';
import type { GameDoc } from '@nebula/model';
import { FurniturePresetInfoSchema, type FurniturePresetInfo } from '@nebula/proto/gen/PublicDorm_pb';
import { DormFurniture } from './dorm-furniture';
import { docArray, num } from '../doc';

/** Ported from emu.nebula.game.dorm.DormPreset. */
export class DormPreset {
  buildId: number;
  dormType: number;
  buildName = '';
  createTime: number;
  furnitureList: DormFurniture[] = [];

  constructor(buildId: number, dormType: number, createTime: number) {
    this.buildId = buildId;
    this.dormType = dormType;
    this.createTime = createTime;
  }

  static fromDocument(doc: GameDoc): DormPreset {
    const preset = new DormPreset(num(doc.buildId), num(doc.dormType), num(doc.createTime));
    preset.buildName = typeof doc.buildName === 'string' ? doc.buildName : '';
    preset.furnitureList = docArray(doc.furnitureList).map((f) => DormFurniture.fromDocument(f));
    return preset;
  }

  toDocument(): GameDoc {
    return {
      buildId: this.buildId,
      dormType: this.dormType,
      buildName: this.buildName,
      createTime: this.createTime,
      furnitureList: this.furnitureList.map((f) => f.toDocument()),
    };
  }

  toProto(): FurniturePresetInfo {
    return create(FurniturePresetInfoSchema, {
      BuildId: this.buildId,
      DormType: this.dormType,
      BuildName: this.buildName,
      CreateTime: BigInt(this.createTime),
      FurnitureList: this.furnitureList.map((f) => f.toProto()),
    });
  }
}
