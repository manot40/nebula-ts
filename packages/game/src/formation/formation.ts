import { create } from '@bufbuild/protobuf';
import { FormationInfoSchema, type FormationInfo } from '@nebula/proto/gen/Public_pb';
import type { GameDoc } from '@nebula/model';

/** Ported from emu.nebula.game.formation.Formation. */
export class Formation {
  num: number;
  charIds: number[];
  discIds: number[];
  presetId: bigint;

  constructor(num: number, charIds?: number[], discIds?: number[], presetId: bigint = 0n) {
    this.num = num;
    this.charIds = charIds ? [...charIds] : [0, 0, 0];
    this.discIds = discIds ? [...discIds] : [0, 0, 0, 0, 0, 0];
    this.presetId = presetId;
  }

  static fromProto(info: FormationInfo, validPresetId: bigint = 0n): Formation {
    return new Formation(info.Number, info.CharIds, info.DiscIds, validPresetId);
  }

  getCharIdAt(index: number): number {
    if (index < 0 || index >= this.charIds.length) {
      return -1;
    }
    return this.charIds[index] ?? 0;
  }

  getDiscIdAt(index: number): number {
    if (index < 0 || index >= this.discIds.length) {
      return -1;
    }
    return this.discIds[index] ?? 0;
  }

  getCharCount(): number {
    return this.charIds.filter((id) => id > 0).length;
  }

  getDiscCount(): number {
    return this.discIds.filter((id) => id > 0).length;
  }

  toDocument(): GameDoc {
    return {
      num: this.num,
      charIds: [...this.charIds],
      discIds: [...this.discIds],
      presetId: this.presetId,
    };
  }

  static fromDocument(doc: GameDoc): Formation {
    const charIds = Array.isArray(doc.charIds)
      ? doc.charIds.filter((v): v is number => typeof v === 'number')
      : [0, 0, 0];
    const discIds = Array.isArray(doc.discIds)
      ? doc.discIds.filter((v): v is number => typeof v === 'number')
      : [0, 0, 0, 0, 0, 0];
    const presetRaw = doc.presetId;
    const presetId =
      typeof presetRaw === 'bigint' ? presetRaw : typeof presetRaw === 'number' ? BigInt(presetRaw) : 0n;
    return new Formation(typeof doc.num === 'number' ? doc.num : 0, charIds, discIds, presetId);
  }

  toProto(): FormationInfo {
    return create(FormationInfoSchema, {
      Number: this.num,
      CharIds: [...this.charIds],
      DiscIds: [...this.discIds],
      PreselectionId: this.presetId,
    });
  }
}
