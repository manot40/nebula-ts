import { create } from '@bufbuild/protobuf';
import type { GameData, GameDoc } from '@nebula/model';
import {
  JointDrillRankCharSchema,
  JointDrillRankDataSchema,
  JointDrillRankTeamSchema,
  type JointDrillRankChar,
  type JointDrillRankData,
  type JointDrillRankTeam,
} from '@nebula/proto/gen/JointDrillRank_pb';
import { BuildPotentialSchema } from '@nebula/proto/gen/PublicStarTower_pb';
import { HonorInfoSchema, ItemTplSchema } from '@nebula/proto/gen/Public_pb';
import { Bitset, ItemParamMap } from '@nebula/shared';
import type { JointDrillBuild, StarTowerBuildSnapshot } from './joint-drill-build';

export interface RankPlayerView {
  readonly uid: number;
  readonly name: string;
  readonly level: number;
  readonly headIcon: number;
  readonly avatarFrame: number;
  readonly titlePrefix: number;
  readonly titleSuffix: number;
  readonly honor: readonly number[];
  getCharacterLevel(charId: number): number | undefined;
  getCharacterAffinityLevel(charId: number): number | undefined;
}

function readIntParamMap(raw: unknown): ItemParamMap {
  const map = new ItemParamMap();
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as GameDoc)) {
      const id = Number(k);
      if (Number.isInteger(id) && typeof v === 'number') map.set(id, v);
    }
  }
  return map;
}

function readIntArray(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((v): v is number => typeof v === 'number');
}

function readIntSet(raw: unknown): Set<number> {
  return new Set(readIntArray(raw));
}

function secondaryToArray(raw: Bitset | readonly number[]): number[] {
  if (Array.isArray(raw)) return [...raw];
  const out: number[] = [];
  const data = (raw as Bitset).getData();
  for (let i = 0; i < data.length; i++) {
    const word = data[i]!;
    for (let bit = 0; bit < 64; bit++) {
      if ((word & (1n << BigInt(bit))) !== 0n) out.push(i * 64 + bit);
    }
  }
  return out;
}

export class JointDrillCharEntry {
  id: number;
  level: number;

  constructor(id: number, level: number) {
    this.id = id;
    this.level = level;
  }

  static fromDocument(doc: GameDoc): JointDrillCharEntry {
    return new JointDrillCharEntry(
      typeof doc.id === 'number' ? doc.id : 0,
      typeof doc.level === 'number' ? doc.level : 0
    );
  }

  toDocument(): GameDoc {
    return { id: this.id, level: this.level };
  }

  toProto(): JointDrillRankChar {
    return create(JointDrillRankCharSchema, { Id: this.id, Level: this.level });
  }
}

export class JointDrillTeamEntry {
  buildId = 0;
  buildScore = 0;
  damage = 0;
  time = 0;
  characters: JointDrillCharEntry[] = [];
  discs: number[] | null = null;
  potentials: ItemParamMap = new ItemParamMap();
  notes: ItemParamMap = new ItemParamMap();
  secondaryIds: number[] = [];

  static fromBuild(
    player: RankPlayerView,
    build: StarTowerBuildSnapshot,
    time: number,
    damage: number
  ): JointDrillTeamEntry {
    const entry = new JointDrillTeamEntry();
    entry.buildId = Number(build.uid);
    entry.buildScore = build.score;
    entry.time = time;
    entry.damage = damage;
    entry.discs = [...build.discIds];
    entry.potentials = new ItemParamMap();
    for (const [k, v] of build.potentials.entries()) entry.potentials.set(k, v);
    entry.notes = new ItemParamMap();
    for (const [k, v] of build.subNoteSkills.entries()) entry.notes.set(k, v);
    entry.secondaryIds = secondaryToArray(build.secondarySkills);
    entry.characters = [];
    for (const charId of build.charIds) {
      const level = player.getCharacterLevel(charId);
      if (level !== undefined) entry.characters.push(new JointDrillCharEntry(charId, level));
    }
    return entry;
  }

  static fromDocument(doc: GameDoc): JointDrillTeamEntry {
    const entry = new JointDrillTeamEntry();
    if (typeof doc.buildId === 'number') entry.buildId = doc.buildId;
    if (typeof doc.buildScore === 'number') entry.buildScore = doc.buildScore;
    if (typeof doc.damage === 'number') entry.damage = doc.damage;
    if (typeof doc.time === 'number') entry.time = doc.time;
    if (Array.isArray(doc.characters)) {
      entry.characters = doc.characters
        .filter((c): c is GameDoc => typeof c === 'object' && c !== null && !Array.isArray(c))
        .map((c) => JointDrillCharEntry.fromDocument(c));
    }
    if (Array.isArray(doc.discs)) {
      entry.discs = readIntArray(doc.discs);
      entry.potentials = readIntParamMap(doc.potentials);
      entry.notes = readIntParamMap(doc.notes);
      entry.secondaryIds = readIntArray(doc.secondaryIds);
    }
    return entry;
  }

  toDocument(): GameDoc {
    return {
      buildId: this.buildId,
      buildScore: this.buildScore,
      damage: this.damage,
      time: this.time,
      characters: this.characters.map((c) => c.toDocument()),
      ...(this.discs !== null
        ? {
            discs: [...this.discs],
            potentials: this.potentials,
            notes: this.notes,
            secondaryIds: [...this.secondaryIds],
          }
        : {}),
    };
  }

  toProto(): JointDrillRankTeam {
    return create(JointDrillRankTeamSchema, {
      BuildScore: this.buildScore,
      Damage: this.damage,
      Time: this.time,
      Chars: this.characters.map((c) => c.toProto()),
      ...(this.discs !== null
        ? {
            Discs: [...this.discs],
            ActiveSecondaryIds: [...this.secondaryIds],
            Potentials: [...this.potentials.entries()].map(([PotentialId, Level]) =>
              create(BuildPotentialSchema, { PotentialId, Level })
            ),
            Notes: [...this.notes.entries()].map(([Tid, Qty]) => create(ItemTplSchema, { Tid, Qty })),
          }
        : {}),
    });
  }
}

/** Ported from emu.nebula.game.jointdrill.JointDrillRankEntry. */
export class JointDrillRankEntry {
  playerUid: number;
  name = '';
  level = 0;
  headIcon = 0;
  avatarFrame = 0;
  titlePrefix = 0;
  titleSuffix = 0;
  honor: number[] = [];
  honorAff: number[] = [];
  score = 0;
  claimedRewards = new Set<number>();
  activityId: number;
  teams: JointDrillTeamEntry[] = [];
  rank = 999;

  constructor(playerUid: number, activityId: number) {
    this.playerUid = playerUid;
    this.activityId = activityId;
  }

  update(player: RankPlayerView, gameData: GameData): void {
    this.name = player.name;
    this.level = player.level;
    this.headIcon = player.headIcon;
    this.avatarFrame = player.avatarFrame;
    this.titlePrefix = player.titlePrefix;
    this.titleSuffix = player.titleSuffix;
    this.honor = [...player.honor];
    this.honorAff = this.honor.map((honorId) => {
      const def = gameData.honorDataTable.get(honorId);
      if (!def || !def.isCharacterHonor()) return 0;
      return player.getCharacterAffinityLevel(def.getCharacterId()) ?? 0;
    });
  }

  settle(
    player: RankPlayerView,
    gameData: GameData,
    builds: readonly JointDrillBuild[],
    activityId: number,
    score: number
  ): void {
    this.update(player, gameData);
    if (this.activityId !== activityId) {
      this.resetForSeason(activityId);
    } else {
      this.teams = [];
    }
    for (const b of builds) {
      this.teams.push(JointDrillTeamEntry.fromBuild(player, b.build, b.time, b.damage));
    }
    this.score = score;
  }

  resetForSeason(activityId: number): void {
    this.activityId = activityId;
    this.score = 0;
    this.claimedRewards.clear();
    this.teams = [];
  }

  static fromDocument(doc: GameDoc): JointDrillRankEntry {
    const uid = typeof doc._id === 'number' ? doc._id : 0;
    const activityId = typeof doc.activityId === 'number' ? doc.activityId : 0;
    const entry = new JointDrillRankEntry(uid, activityId);
    if (typeof doc.name === 'string') entry.name = doc.name;
    if (typeof doc.level === 'number') entry.level = doc.level;
    if (typeof doc.headIcon === 'number') entry.headIcon = doc.headIcon;
    if (typeof doc.avatarFrame === 'number') entry.avatarFrame = doc.avatarFrame;
    if (typeof doc.titlePrefix === 'number') entry.titlePrefix = doc.titlePrefix;
    if (typeof doc.titleSuffix === 'number') entry.titleSuffix = doc.titleSuffix;
    entry.honor = readIntArray(doc.honor);
    entry.honorAff = readIntArray(doc.honorAff);
    if (typeof doc.score === 'number') entry.score = doc.score;
    entry.claimedRewards = readIntSet(doc.claimedRewards);
    if (Array.isArray(doc.teams)) {
      entry.teams = doc.teams
        .filter((t): t is GameDoc => typeof t === 'object' && t !== null && !Array.isArray(t))
        .map((t) => JointDrillTeamEntry.fromDocument(t));
    }
    return entry;
  }

  toDocument(): GameDoc {
    return {
      _id: this.playerUid,
      name: this.name,
      level: this.level,
      headIcon: this.headIcon,
      avatarFrame: this.avatarFrame,
      titlePrefix: this.titlePrefix,
      titleSuffix: this.titleSuffix,
      honor: [...this.honor],
      honorAff: [...this.honorAff],
      score: this.score,
      claimedRewards: [...this.claimedRewards],
      activityId: this.activityId,
      teams: this.teams.map((t) => t.toDocument()),
    };
  }

  toProto(): JointDrillRankData {
    return create(JointDrillRankDataSchema, {
      Id: BigInt(this.playerUid),
      NickName: this.name,
      WorldClass: this.level,
      HeadIcon: this.headIcon,
      AvatarFrame: this.avatarFrame,
      Score: this.score,
      TitlePrefix: this.titlePrefix,
      TitleSuffix: this.titleSuffix,
      Rank: this.rank,
      Honors: this.honor.map((id, i) =>
        create(HonorInfoSchema, { Id: id, AffinityLV: this.honorAff[i] ?? 0 })
      ),
      Teams: this.teams.map((t) => t.toProto()),
    });
  }
}
