import { create } from '@bufbuild/protobuf';
import { SecondarySkillDef, type GameData, type GameDoc, type StarTowerBuildRankDef } from '@nebula/model';
import {
  BuildPotentialSchema,
  StarTowerBuildBriefSchema,
  StarTowerBuildDetailSchema,
  StarTowerBuildInfoSchema,
  TowerBuildCharSchema,
  type StarTowerBuildBrief,
  type StarTowerBuildDetail,
  type StarTowerBuildInfo,
} from '@nebula/proto/gen/PublicStarTower_pb';
import { ItemTplSchema } from '@nebula/proto/gen/Public_pb';
import { ItemParamMap, newUid } from '@nebula/shared';
import type { StarTowerBuildSnapshot } from '../jointdrill/joint-drill-build';
import type { StarTowerGame } from './star-tower-game';
import type { StarTowerManager } from './star-tower-manager';

export const BUILD_MODIFIER_POTENTIAL = 1 << 0;
export const BUILD_MODIFIER_NOTE = 1 << 1;

function toIntArray(raw: unknown, fallback: number[]): number[] {
  if (!Array.isArray(raw)) return fallback;
  return raw.filter((v): v is number => typeof v === 'number');
}

function toItemParamMap(raw: unknown): ItemParamMap {
  const map = new ItemParamMap();
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as GameDoc)) {
      const id = Number(k);
      if (Number.isInteger(id) && typeof v === 'number') map.set(id, v);
    }
  }
  return map;
}

function toNumberSet(raw: unknown): Set<number> {
  const out = new Set<number>();
  if (Array.isArray(raw)) {
    for (const v of raw) if (typeof v === 'number') out.add(v);
  }
  return out;
}

function mapToDoc(map: ItemParamMap): GameDoc {
  const doc: GameDoc = {};
  for (const [k, v] of map.entries()) doc[String(k)] = v;
  return doc;
}

/** Ported from emu.nebula.game.tower.StarTowerBuild. */
export class StarTowerBuild implements StarTowerBuildSnapshot {
  static readonly MODIFIER_POTENTIAL = BUILD_MODIFIER_POTENTIAL;
  static readonly MODIFIER_NOTE = BUILD_MODIFIER_NOTE;

  uid: bigint;
  playerUid: number;
  name = '';
  lock = false;
  preference = false;
  discard = false;
  score = 0;
  modifierState = 0;

  charIds: number[] = [0, 0, 0];
  discIds: number[] = [0, 0, 0, 0, 0, 0];
  charPots = new ItemParamMap();
  potentials = new ItemParamMap();
  subNoteSkills = new ItemParamMap();
  secondarySkillsSet = new Set<number>();

  private readonly gameData: GameData;
  private readonly manager: StarTowerManager;

  constructor(manager: StarTowerManager, existingUid?: bigint) {
    this.manager = manager;
    this.gameData = manager.host.gameData;
    this.uid = existingUid ?? newUid();
    this.playerUid = manager.playerUid;
  }

  /** StarTowerBuildSnapshot expects readonly number[] for secondarySkills. */
  get secondarySkills(): readonly number[] {
    return [...this.secondarySkillsSet];
  }

  /** Convenience numeric alias matching StarTowerBuildSnapshot.uid. */
  get numericUid(): number {
    return Number(this.uid);
  }

  static fromGame(game: StarTowerGame): StarTowerBuild {
    const build = new StarTowerBuild(game.manager);
    build.charIds = [...game.charIds];
    build.discIds = [...game.discIds];
    for (const [id, level] of game.potentials.entries()) {
      build.potentials.set(id, level);
    }
    for (const [id, qty] of game.items.entries()) {
      build.subNoteSkills.add(id, qty);
    }
    build.secondarySkillsSet = new Set(game.secondarySkills);
    build.calculateScore();
    return build;
  }

  static fromDocument(manager: StarTowerManager, doc: GameDoc): StarTowerBuild {
    const rawId = doc._id;
    const uid = typeof rawId === 'bigint' ? rawId : typeof rawId === 'number' ? BigInt(rawId) : newUid();
    const build = new StarTowerBuild(manager, uid);
    build.playerUid = typeof doc.playerUid === 'number' ? doc.playerUid : manager.playerUid;
    build.name = typeof doc.name === 'string' ? doc.name : '';
    build.lock = Boolean(doc.lock);
    build.preference = Boolean(doc.preference);
    build.discard = Boolean(doc.discard);
    build.score = typeof doc.score === 'number' ? doc.score : 0;
    build.modifierState = typeof doc.modifierState === 'number' ? doc.modifierState : 0;
    build.charIds = toIntArray(doc.charIds, [0, 0, 0]);
    build.discIds = toIntArray(doc.discIds, [0, 0, 0, 0, 0, 0]);
    build.charPots = toItemParamMap(doc.charPots);
    build.potentials = toItemParamMap(doc.potentials);
    build.subNoteSkills = toItemParamMap(doc.subNoteSkills);
    const hasSecondary = Array.isArray(doc.secondarySkills);
    build.secondarySkillsSet = toNumberSet(doc.secondarySkills);
    if (!hasSecondary) {
      build.refreshSecondarySkills();
      build.calculateScore();
      build.save();
    }
    return build;
  }

  setName(newName: string): void {
    const clamped = newName.length > 32 ? newName.slice(0, 31) : newName;
    this.name = clamped;
    this.manager.updateBuildFields(this.uid, { name: this.name });
  }

  setLock(state: boolean): void {
    if (this.lock === state) return;
    this.lock = state;
    this.manager.updateBuildFields(this.uid, { lock: this.lock });
    if (state && this.discard) this.setDiscard(false);
  }

  setPreference(state: boolean): void {
    if (this.preference === state) return;
    this.preference = state;
    this.manager.updateBuildFields(this.uid, { preference: this.preference });
    if (state && this.discard) this.setDiscard(false);
  }

  setDiscard(state: boolean): void {
    if (this.discard === state) return;
    this.discard = state;
    this.manager.updateBuildFields(this.uid, { discard: this.discard });
  }

  clearDiscard(): void {
    this.discard = false;
  }

  hasModifierState(flag: number): boolean {
    return (this.modifierState & flag) !== 0;
  }

  markModifierUsed(flag: number): void {
    this.modifierState |= flag;
  }

  hasChar(charId: number): boolean {
    return this.charIds.includes(charId);
  }

  refreshSecondarySkills(): void {
    this.secondarySkillsSet = SecondarySkillDef.calculateSecondarySkills(
      this.discIds,
      this.subNoteSkills,
      this.gameData
    );
  }

  calculateScore(): number {
    this.score = 0;
    this.charPots.clear();

    for (const [id, level] of this.potentials.entries()) {
      const data = this.gameData.potentialDataTable.get(id);
      if (!data) continue;
      this.score += data.getBuildScore(level);
      this.charPots.add(data.CharId, level);
    }

    for (const qty of this.subNoteSkills.values()) {
      this.score += qty * 15;
    }

    for (const id of this.secondarySkillsSet) {
      const data = this.gameData.secondarySkillDataTable.get(id);
      if (data) this.score += data.Score;
    }

    return this.score;
  }

  getRank(): StarTowerBuildRankDef | null {
    let rank: StarTowerBuildRankDef | null = null;
    for (const data of this.gameData.starTowerBuildRankDataTable) {
      if (this.score >= data.MinGrade) rank = data;
    }
    return rank;
  }

  toProto(): StarTowerBuildInfo {
    return create(StarTowerBuildInfoSchema, {
      Brief: this.toBriefProto(),
      Detail: this.toDetailProto(),
    });
  }

  toBriefProto(): StarTowerBuildBrief {
    return create(StarTowerBuildBriefSchema, {
      Id: this.uid,
      Name: this.name,
      Lock: this.lock,
      Preference: this.preference,
      Discard: this.discard,
      Score: this.score,
      DiscIds: [...this.discIds],
      Chars: this.charIds.map((charId) =>
        create(TowerBuildCharSchema, {
          CharId: charId,
          PotentialCnt: this.charPots.get(charId),
        })
      ),
    });
  }

  toDetailProto(): StarTowerBuildDetail {
    return create(StarTowerBuildDetailSchema, {
      ModifierState: this.modifierState,
      Potentials: [...this.potentials.entries()].map(([PotentialId, Level]) =>
        create(BuildPotentialSchema, { PotentialId, Level })
      ),
      SubNoteSkills: [...this.subNoteSkills.entries()].map(([Tid, Qty]) =>
        create(ItemTplSchema, { Tid, Qty })
      ),
      ActiveSecondaryIds: [...this.secondarySkillsSet],
    });
  }

  toDocument(): GameDoc {
    return {
      _id: this.uid,
      playerUid: this.playerUid,
      name: this.name,
      lock: this.lock,
      preference: this.preference,
      discard: this.discard,
      score: this.score,
      modifierState: this.modifierState,
      charIds: [...this.charIds],
      discIds: [...this.discIds],
      charPots: mapToDoc(this.charPots),
      potentials: mapToDoc(this.potentials),
      subNoteSkills: mapToDoc(this.subNoteSkills),
      secondarySkills: [...this.secondarySkillsSet],
    };
  }

  save(): void {
    this.manager.saveBuildDoc(this);
  }

  delete(): void {
    this.manager.deleteBuildDoc(this.uid);
  }
}
