import { create } from '@bufbuild/protobuf';
import type { GameData, GameDoc } from '@nebula/model';
import {
  PotentialPreselectionSchema,
  StarTowerBookCharPotentialSchema,
  StarTowerBookPotentialSchema,
  type PotentialPreselection,
  type StarTowerBookCharPotential,
} from '@nebula/proto/gen/PublicStarTower_pb';
import { getCurrentServerTime, newUid } from '@nebula/shared';
import type { StarTowerManager } from './star-tower-manager';

/** Ported from emu.nebula.game.tower.StarTowerPotentialPreset. */
export class StarTowerPotentialPreset {
  uid: bigint;
  playerUid: number;
  name = '';
  preference = false;
  timestamp = 0;
  charPotentials = new Map<number, Map<number, number>>();

  private readonly gameData: GameData;

  constructor(
    private readonly manager: StarTowerManager,
    name: string,
    preference: boolean,
    potentials: Iterable<StarTowerBookCharPotential>,
    existingUid?: bigint
  ) {
    this.gameData = manager.host.gameData;
    this.uid = existingUid ?? newUid();
    this.playerUid = manager.playerUid;
    this.name = name;
    this.preference = preference;
    this.timestamp = getCurrentServerTime();
    this.updatePotentials(potentials);
  }

  static fromDocument(manager: StarTowerManager, doc: GameDoc): StarTowerPotentialPreset {
    const rawId = doc._id;
    const uid =
      typeof rawId === 'bigint' ? rawId : typeof rawId === 'number' ? BigInt(rawId) : newUid();
    const name = typeof doc.name === 'string' ? doc.name : '';
    const preference = Boolean(doc.preference);
    const preset = new StarTowerPotentialPreset(manager, name, preference, [], uid);
    preset.playerUid = typeof doc.playerUid === 'number' ? doc.playerUid : manager.playerUid;
    preset.timestamp = typeof doc.timestamp === 'number' ? doc.timestamp : getCurrentServerTime();
    if (doc.charPotentials && typeof doc.charPotentials === 'object' && !Array.isArray(doc.charPotentials)) {
      for (const [charKey, inner] of Object.entries(doc.charPotentials as GameDoc)) {
        const charId = Number(charKey);
        if (!Number.isInteger(charId) || !inner || typeof inner !== 'object' || Array.isArray(inner)) {
          continue;
        }
        const map = new Map<number, number>();
        for (const [potKey, lv] of Object.entries(inner as GameDoc)) {
          const potId = Number(potKey);
          if (Number.isInteger(potId) && typeof lv === 'number') map.set(potId, lv);
        }
        preset.charPotentials.set(charId, map);
      }
    }
    return preset;
  }

  setName(newName: string): void {
    const clamped = newName.length > 32 ? newName.slice(0, 31) : newName;
    this.name = clamped;
    this.manager.updatePresetFields(this.uid, { name: this.name });
  }

  setPreference(state: boolean): void {
    if (this.preference === state) return;
    this.preference = state;
    this.manager.updatePresetFields(this.uid, { preference: this.preference });
  }

  updatePotentials(charPotentials: Iterable<StarTowerBookCharPotential>): void {
    this.charPotentials.clear();
    for (const cp of charPotentials) {
      const map = new Map<number, number>();
      for (const p of cp.Potentials) {
        const data = this.gameData.potentialDataTable.get(p.Id);
        if (!data) continue;
        const clamped = Math.min(Math.max(p.Level, 0), data.MaxLevel);
        map.set(p.Id, clamped);
      }
      this.charPotentials.set(cp.CharId, map);
    }
  }

  toProto(): PotentialPreselection {
    const list: StarTowerBookCharPotential[] = [];
    for (const [charId, pots] of this.charPotentials.entries()) {
      list.push(
        create(StarTowerBookCharPotentialSchema, {
          CharId: charId,
          Potentials: [...pots.entries()].map(([Id, Level]) =>
            create(StarTowerBookPotentialSchema, { Id, Level })
          ),
        })
      );
    }
    return create(PotentialPreselectionSchema, {
      Id: this.uid,
      Name: this.name,
      Preference: this.preference,
      CharPotentials: list,
    });
  }

  toDocument(): GameDoc {
    const charPotentials: GameDoc = {};
    for (const [charId, pots] of this.charPotentials.entries()) {
      const inner: GameDoc = {};
      for (const [potId, lv] of pots.entries()) inner[String(potId)] = lv;
      charPotentials[String(charId)] = inner;
    }
    return {
      _id: this.uid,
      playerUid: this.playerUid,
      name: this.name,
      preference: this.preference,
      timestamp: this.timestamp,
      charPotentials,
    };
  }

  save(): void {
    this.manager.savePresetDoc(this);
  }

  delete(): void {
    this.manager.deletePresetDoc(this.uid);
  }
}
