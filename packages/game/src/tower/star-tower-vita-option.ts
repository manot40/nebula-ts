import { create, isFieldSet } from '@bufbuild/protobuf';
import type { GameData, GameDoc } from '@nebula/model';
import { TowerVitaOptionSchema, UI32SSchema, type TowerVitaOption } from '@nebula/proto/gen/Public_pb';
import { num, numArray } from '../doc';

/** Ported from emu.nebula.game.tower.StarTowerVitaOption. */
export class StarTowerVitaOption {
  booleanValue: boolean | undefined;
  integerValue: number | undefined;
  listValues: number[] | undefined;

  private constructor(
    public readonly id: number,
    public readonly type: number
  ) {}

  static fromProto(proto: TowerVitaOption, gameData: GameData): StarTowerVitaOption | null {
    const data = gameData.towerVitaOptionDataTable.get(proto.Id);
    if (!data) return null;

    const option = new StarTowerVitaOption(proto.Id, data.OptionType);
    if (data.isSwitch()) {
      if (!isFieldSet(proto, TowerVitaOptionSchema.field.Boolean)) return null;
      option.booleanValue = proto.Boolean;
    } else if (data.isInteger()) {
      if (!isFieldSet(proto, TowerVitaOptionSchema.field.Integer)) return null;
      option.integerValue = proto.Integer;
    } else if (data.isList()) {
      if (!proto.List) return null;
      option.listValues = [...proto.List.Values];
    } else {
      return null;
    }
    return option;
  }

  static fromDocument(doc: GameDoc): StarTowerVitaOption | null {
    const id = num(doc.id);
    const type = num(doc.type);
    if (id <= 0 || type <= 0) return null;
    const opt = new StarTowerVitaOption(id, type);
    if (typeof doc.booleanValue === 'boolean') opt.booleanValue = doc.booleanValue;
    if (typeof doc.integerValue === 'number') opt.integerValue = doc.integerValue;
    if (Array.isArray(doc.listValues)) opt.listValues = numArray(doc.listValues);
    return opt;
  }

  toDocument(): GameDoc {
    const doc: GameDoc = { id: this.id, type: this.type };
    if (this.booleanValue !== undefined) doc.booleanValue = this.booleanValue;
    if (this.integerValue !== undefined) doc.integerValue = this.integerValue;
    if (this.listValues !== undefined) doc.listValues = [...this.listValues];
    return doc;
  }

  toProto(): TowerVitaOption | null {
    if (this.type === 1) {
      if (this.booleanValue === undefined) return null;
      return create(TowerVitaOptionSchema, {
        Id: this.id,
        Boolean: this.booleanValue,
      });
    }
    if (this.type >= 2 && this.type <= 4) {
      if (this.integerValue === undefined) return null;
      return create(TowerVitaOptionSchema, {
        Id: this.id,
        Integer: this.integerValue,
      });
    }
    if (this.type === 5) {
      if (this.listValues === undefined) return null;
      return create(TowerVitaOptionSchema, {
        Id: this.id,
        List: create(UI32SSchema, { Values: [...this.listValues] }),
      });
    }
    return null;
  }
}
