import type { GameDoc } from '@nebula/model';
import type { FormationInfo } from '@nebula/proto/gen/Public_pb';
import { MAX_FORMATIONS } from '@nebula/shared';
import { Formation } from './formation';
import { docEntries, mapToDoc } from '../doc';

export interface FormationHost {
  readonly uid: number;
  queueWrite(fn: () => Promise<void>): void;
  updateFields(collection: string, id: number, fields: GameDoc): Promise<void>;
  replaceOne(collection: string, id: number, doc: GameDoc): Promise<void>;
  hasCharacter?(charId: number): boolean;
  hasDisc?(discId: number): boolean;
  getValidPresetId?(preselectionId: bigint, charIds: readonly number[]): bigint;
}

/** Ported from emu.nebula.game.formation.FormationManager. */
export class FormationManager {
  readonly uid: number;
  readonly formations = new Map<number, Formation>();

  constructor(private readonly host: FormationHost) {
    this.uid = host.uid;
  }

  loadFromDocument(doc: GameDoc | null): void {
    if (!doc) {
      this.save();
      return;
    }
    for (const [id, value] of docEntries(doc.formations)) {
      const f = Formation.fromDocument(value);
      if (f.num === 0) f.num = id;
      this.formations.set(id, f);
    }
  }

  getFormationById(num: number): Formation | undefined {
    return this.formations.get(num);
  }

  updateFormation(info: FormationInfo): boolean {
    if (info.Number < 1 || info.Number > MAX_FORMATIONS) {
      return false;
    }
    if (info.CharIds.length < 1 || info.CharIds.length > 3) {
      return false;
    }
    if (info.DiscIds.length < 3 || info.DiscIds.length > 6) {
      return false;
    }

    const seenChars = new Set<number>();
    for (const charId of info.CharIds) {
      if (charId === 0) continue;
      if (seenChars.has(charId)) return false;
      if (this.host.hasCharacter && !this.host.hasCharacter(charId)) return false;
      seenChars.add(charId);
    }

    const seenDiscs = new Set<number>();
    for (const discId of info.DiscIds) {
      if (discId === 0) continue;
      if (seenDiscs.has(discId)) return false;
      if (this.host.hasDisc && !this.host.hasDisc(discId)) return false;
      seenDiscs.add(discId);
    }

    const presetId = this.host.getValidPresetId?.(info.PreselectionId, info.CharIds) ?? 0n;
    const formation = Formation.fromProto(info, presetId);
    this.formations.set(formation.num, formation);

    this.host.queueWrite(() =>
      this.host.updateFields('formations', this.uid, {
        [`formations.${formation.num}`]: formation.toDocument(),
      })
    );
    return true;
  }

  toDocument(): GameDoc {
    return {
      _id: this.uid,
      formations: mapToDoc(this.formations, (v) => v.toDocument()),
    };
  }

  save(): void {
    this.host.queueWrite(() => this.host.replaceOne('formations', this.uid, this.toDocument()));
  }
}
