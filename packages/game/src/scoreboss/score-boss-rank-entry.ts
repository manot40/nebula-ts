import { create } from '@bufbuild/protobuf';
import type { GameData, GameDoc } from '@nebula/model';
import { BuildPotentialSchema } from '@nebula/proto/gen/PublicStarTower_pb';
import { HonorInfoSchema, ItemTplSchema } from '@nebula/proto/gen/Public_pb';
import {
  ScoreBossRankCharSchema,
  ScoreBossRankDataSchema,
  ScoreBossRankTeamSchema,
  type ScoreBossRankChar,
  type ScoreBossRankData,
  type ScoreBossRankTeam,
} from '@nebula/proto/gen/ScoreBossRank_pb';
import { ItemParamMap } from '@nebula/shared';
import type { StarTowerBuildSnapshot } from '../jointdrill/joint-drill-build';
import { secondaryToArray, type RankPlayerView } from '../jointdrill/joint-drill-rank-entry';
import { docArray, docEntries, mapToDoc, num, numArray, toItemParamMap } from '../doc';

export class ScoreBossCharEntry {
  id: number;
  level: number;

  constructor(id: number, level: number) {
    this.id = id;
    this.level = level;
  }

  static fromDocument(doc: GameDoc): ScoreBossCharEntry {
    return new ScoreBossCharEntry(num(doc.id), num(doc.level));
  }

  toDocument(): GameDoc {
    return { id: this.id, level: this.level };
  }

  toProto(): ScoreBossRankChar {
    return create(ScoreBossRankCharSchema, { Id: this.id, Level: this.level });
  }
}

export class ScoreBossTeamEntry {
  buildId = 0;
  buildScore = 0;
  stars = 0;
  levelScore = 0;
  skillScore = 0;
  characters: ScoreBossCharEntry[] = [];
  discs: number[] | null = null;
  potentials = new ItemParamMap();
  notes = new ItemParamMap();
  secondaryIds: number[] = [];

  static fromBuild(
    player: RankPlayerView,
    build: StarTowerBuildSnapshot,
    stars: number,
    score: number,
    skillScore: number
  ): ScoreBossTeamEntry {
    const entry = new ScoreBossTeamEntry();
    entry.buildId = Number(build.uid);
    entry.buildScore = build.score;
    entry.stars = stars;
    entry.levelScore = score;
    entry.skillScore = skillScore;
    entry.discs = [...build.discIds];
    for (const [k, v] of build.potentials.entries()) entry.potentials.set(k, v);
    for (const [k, v] of build.subNoteSkills.entries()) entry.notes.set(k, v);
    entry.secondaryIds = secondaryToArray(build.secondarySkills);
    for (const charId of build.charIds) {
      const level = player.getCharacterLevel(charId);
      if (level !== undefined) entry.characters.push(new ScoreBossCharEntry(charId, level));
    }
    return entry;
  }

  static fromDocument(doc: GameDoc): ScoreBossTeamEntry {
    const entry = new ScoreBossTeamEntry();
    if (typeof doc.buildId === 'number') entry.buildId = doc.buildId;
    if (typeof doc.buildScore === 'number') entry.buildScore = doc.buildScore;
    if (typeof doc.stars === 'number') entry.stars = doc.stars;
    if (typeof doc.levelScore === 'number') entry.levelScore = doc.levelScore;
    if (typeof doc.skillScore === 'number') entry.skillScore = doc.skillScore;
    entry.characters = docArray(doc.characters).map((c) => ScoreBossCharEntry.fromDocument(c));
    if (Array.isArray(doc.discs)) {
      entry.discs = numArray(doc.discs);
      entry.potentials = toItemParamMap(doc.potentials);
      entry.notes = toItemParamMap(doc.notes);
      entry.secondaryIds = numArray(doc.secondaryIds);
    }
    return entry;
  }

  toDocument(): GameDoc {
    return {
      buildId: this.buildId,
      buildScore: this.buildScore,
      stars: this.stars,
      levelScore: this.levelScore,
      skillScore: this.skillScore,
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

  toProto(): ScoreBossRankTeam {
    return create(ScoreBossRankTeamSchema, {
      BuildScore: this.buildScore,
      LevelScore: this.levelScore,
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

/** Ported from emu.nebula.game.scoreboss.ScoreBossRankEntry. */
export class ScoreBossRankEntry {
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
  stars = 0;
  claimedRewards = new Set<number>();
  controlId: number;
  teams = new Map<number, ScoreBossTeamEntry>();
  rank = 999;

  constructor(playerUid: number, controlId: number) {
    this.playerUid = playerUid;
    this.controlId = controlId;
  }

  getStars(): number {
    let total = 0;
    for (const team of this.teams.values()) total += team.stars;
    return total;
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
    build: StarTowerBuildSnapshot,
    controlId: number,
    level: number,
    stars: number,
    score: number,
    skillScore: number
  ): void {
    this.update(player, gameData);
    if (this.controlId !== controlId) {
      this.controlId = controlId;
      this.score = 0;
      this.stars = 0;
      this.claimedRewards.clear();
      this.teams.clear();
    }
    this.teams.set(level, ScoreBossTeamEntry.fromBuild(player, build, stars, score, skillScore));
    this.score = 0;
    this.stars = 0;
    for (const t of this.teams.values()) {
      this.score += t.levelScore;
      this.stars += t.stars;
    }
  }

  static fromDocument(doc: GameDoc): ScoreBossRankEntry {
    const uid = num(doc._id);
    const controlId = num(doc.controlId);
    const entry = new ScoreBossRankEntry(uid, controlId);
    if (typeof doc.name === 'string') entry.name = doc.name;
    if (typeof doc.level === 'number') entry.level = doc.level;
    if (typeof doc.headIcon === 'number') entry.headIcon = doc.headIcon;
    if (typeof doc.avatarFrame === 'number') entry.avatarFrame = doc.avatarFrame;
    if (typeof doc.titlePrefix === 'number') entry.titlePrefix = doc.titlePrefix;
    if (typeof doc.titleSuffix === 'number') entry.titleSuffix = doc.titleSuffix;
    entry.honor = numArray(doc.honor);
    entry.honorAff = numArray(doc.honorAff);
    if (typeof doc.score === 'number') entry.score = doc.score;
    if (typeof doc.stars === 'number') entry.stars = doc.stars;
    entry.claimedRewards = new Set(numArray(doc.claimedRewards));
    for (const [id, v] of docEntries(doc.teams)) entry.teams.set(id, ScoreBossTeamEntry.fromDocument(v));
    return entry;
  }

  toDocument(): GameDoc {
    const teams = mapToDoc(this.teams, (v) => v.toDocument());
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
      stars: this.stars,
      claimedRewards: [...this.claimedRewards],
      controlId: this.controlId,
      teams,
    };
  }

  toProto(): ScoreBossRankData {
    return create(ScoreBossRankDataSchema, {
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
      Teams: [...this.teams.entries()].map(([levelId, team]) => {
        const proto = team.toProto();
        proto.LevelId = levelId;
        return proto;
      }),
    });
  }
}
