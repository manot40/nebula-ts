import { create } from '@bufbuild/protobuf';
import type { GameData, GameDoc, InfinityTowerLevelDef } from '@nebula/model';
import type { PlayerInfo } from '@nebula/proto/gen/PlayerData_pb';
import {
  CharGemInstanceSchema,
  DailyInstanceSchema,
  RegionBossLevelSchema,
  SkillInstanceSchema,
  VampireSurvivorLevelSchema,
  VampireSurvivorRecordInfoSchema,
  WeekBossLevelSchema,
} from '@nebula/proto/gen/Public_pb';
import { Bitset, IntMap } from '@nebula/shared';
import { TutorialLevelLog } from '../tutorial/tutorial-level-log';
import { VampireSurvivorLog } from '../vampire/vampire-survivor-log';
import { docEntries, isDoc, mapToDoc, num, numArray, toBitset, toIntMap, toIntSet } from '../doc';

export interface PlayerProgressHost {
  readonly uid: number;
  readonly gameData: GameData;
  readonly unlockInstances: boolean;
  queueWrite(fn: () => Promise<void>): void;
  replaceOne(collection: string, id: number, doc: GameDoc): Promise<void>;
  updateFields(collection: string, id: number, fields: GameDoc): Promise<void>;
  addToSet(collection: string, id: number, field: string, value: unknown): Promise<void>;
  hasGrowthNode?(nodeId: number): boolean;
}

/** Ported from emu.nebula.game.player.PlayerProgress. */
export class PlayerProgress {
  readonly uid: number;

  starTowerLog = new Set<number>();
  starTowerGrowth: number[] = [0, 0, 0];
  towerTickets = 0;

  dailyInstanceLog = new IntMap();
  regionBossLog = new IntMap();
  skillInstanceLog = new IntMap();
  charGemLog = new IntMap();
  weekBossLog = new IntMap();

  infinityTowerLog = new IntMap();
  vampireTalents = new Bitset();
  vampireLog = new Map<number, VampireSurvivorLog>();

  fateCards = new Set<number>();
  claimedFateCardQuests = new Set<number>();
  redeemedCodes = new Set<string>();

  tutorialLog = new Map<number, TutorialLevelLog>();

  // Preserved verbatim for Tier 3 round-trip compatibility
  private extraFields: GameDoc = {};

  getExtraField(key: string): unknown {
    return this.extraFields[key];
  }

  setExtraField(key: string, value: unknown): void {
    this.extraFields[key] = value;
  }

  getTowerNpcLevel(npcId: number): number | undefined {
    const npcs = this.extraFields.towerNpcs;
    const entry = isDoc(npcs) ? npcs[String(npcId)] : undefined;
    return isDoc(entry) && typeof entry.level === 'number' ? entry.level : undefined;
  }

  constructor(private readonly host: PlayerProgressHost) {
    this.uid = host.uid;
  }

  loadFromDocument(doc: GameDoc | null): void {
    if (!doc) {
      this.save();
      return;
    }

    // Fields added after launch: rewrite documents that predate them.
    let shouldSave =
      !Array.isArray(doc.starTowerGrowth) ||
      doc.infinityTowerLog === undefined ||
      doc.claimedFateCardQuests === undefined;
    this.starTowerLog = toIntSet(doc.starTowerLog);
    this.starTowerGrowth = numArray(doc.starTowerGrowth, [0]);
    this.towerTickets = num(doc.towerTickets);

    this.dailyInstanceLog = toIntMap(doc.dailyInstanceLog);
    this.regionBossLog = toIntMap(doc.regionBossLog);
    this.skillInstanceLog = toIntMap(doc.skillInstanceLog);
    this.charGemLog = toIntMap(doc.charGemLog);
    this.weekBossLog = toIntMap(doc.weekBossLog);

    this.infinityTowerLog = toIntMap(doc.infinityTowerLog);
    this.vampireTalents = toBitset(doc.vampireTalents);
    this.vampireLog = new Map(
      docEntries(doc.vampireLog).map(([id, value]) => [id, VampireSurvivorLog.fromDocument(value)])
    );
    this.fateCards = toIntSet(doc.fateCards);
    this.claimedFateCardQuests = toIntSet(doc.claimedFateCardQuests);
    this.redeemedCodes = new Set(
      Array.isArray(doc.redeemedCodes)
        ? doc.redeemedCodes.filter((c): c is string => typeof c === 'string')
        : []
    );

    this.tutorialLog.clear();
    for (const [key, value] of docEntries(doc.tutorialLog)) {
      const log = TutorialLevelLog.fromDocument(value);
      log.id ||= key;
      this.tutorialLog.set(log.id, log);
    }

    // Preserve Tier 3 fields so loading/saving in Tier 1 never wipes them.
    const preserved = ['infinityTowerSeasonLog', 'towerVitaData', 'towerNpcs'] as const;
    for (const key of preserved) {
      if (doc[key] !== undefined) {
        this.extraFields[key] = structuredClone(doc[key]);
      }
    }

    // Legacy infinityArenaLog migration
    if (isDoc(doc.infinityArenaLog)) {
      for (const val of Object.values(doc.infinityArenaLog)) {
        if (typeof val !== 'number') continue;
        const data = this.host.gameData.infinityTowerLevelDataTable.get(val);
        const towerId = data?.getTowerId(this.host.gameData) ?? 0;
        if (towerId > 0) {
          this.infinityTowerLog.set(towerId, val);
        }
      }
      shouldSave = true;
    }

    if (shouldSave) {
      this.save();
    }
  }

  addStarTowerLog(id: number): void {
    if (this.starTowerLog.has(id)) return;
    this.starTowerLog.add(id);
    this.host.queueWrite(() => this.host.addToSet('progress', this.uid, 'starTowerLog', id));
  }

  setStarTowerGrowthNode(group: number, nodeId: number): boolean {
    const index = group - 1;
    if (index < 0) return false;
    while (index >= this.starTowerGrowth.length) {
      this.starTowerGrowth.push(0);
    }
    this.starTowerGrowth[index] = (this.starTowerGrowth[index] ?? 0) | (1 << (nodeId - 1));
    return true;
  }

  getWeeklyTowerTicketLimit(): number {
    let limit = 2000;
    if (this.host.hasGrowthNode?.(10502)) limit += 1000;
    else if (this.host.hasGrowthNode?.(10201)) limit += 500;
    return limit;
  }

  getMaxEarnableWeeklyTowerTickets(): number {
    return Math.max(this.getWeeklyTowerTicketLimit() - this.towerTickets, 0);
  }

  addWeeklyTowerTicketLog(count: number): void {
    this.towerTickets += count;
    this.host.queueWrite(() =>
      this.host.updateFields('progress', this.uid, { towerTickets: this.towerTickets })
    );
  }

  clearWeeklyTowerTicketLog(): void {
    if (this.towerTickets === 0) return;
    this.towerTickets = 0;
    this.host.queueWrite(() => this.host.updateFields('progress', this.uid, { towerTickets: 0 }));
  }

  addInfinityTowerLog(level: InfinityTowerLevelDef): void {
    const towerId = level.getTowerId(this.host.gameData);
    if (towerId <= 0) return;
    const highest = this.infinityTowerLog.get(towerId);
    if (level.Id > highest) {
      this.infinityTowerLog.set(towerId, level.Id);
      this.host.queueWrite(() =>
        this.host.updateFields('progress', this.uid, {
          [`infinityTowerLog.${towerId}`]: level.Id,
        })
      );
    }
  }

  saveInstanceLog(log: IntMap, logName: string, id: number, newStar: number): void {
    const cur = log.get(id);
    if (newStar <= cur || newStar > 7) return;
    log.set(id, newStar);
    this.host.queueWrite(() =>
      this.host.updateFields('progress', this.uid, { [`${logName}.${id}`]: newStar })
    );
  }

  addClaimedFateCardQuests(ids: readonly number[]): void {
    if (ids.length === 0) return;
    for (const id of ids) this.claimedFateCardQuests.add(id);
    this.host.queueWrite(() => this.host.addToSet('progress', this.uid, 'claimedFateCardQuests', [...ids]));
  }

  hasRedeemedCode(code: string): boolean {
    return this.redeemedCodes.has(code);
  }

  markCodeRedeemed(code: string): void {
    if (this.redeemedCodes.has(code)) return;
    this.redeemedCodes.add(code);
    this.host.queueWrite(() => this.host.addToSet('progress', this.uid, 'redeemedCodes', code));
  }

  saveTutorialLog(log: TutorialLevelLog): void {
    this.host.queueWrite(() =>
      this.host.updateFields('progress', this.uid, {
        [`tutorialLog.${log.id}`]: log.toDocument(),
      })
    );
  }

  encodePlayerInfo(proto: PlayerInfo): void {
    const unlockAll = this.host.unlockInstances;

    if (unlockAll) {
      for (const tower of this.host.gameData.starTowerDataTable) {
        proto.RglPassedIds.push(tower.Id);
      }
    } else {
      for (const towerId of this.starTowerLog) {
        proto.RglPassedIds.push(towerId);
      }
    }

    const minStars = unlockAll ? 1 : 0;

    for (const d of this.host.gameData.dailyInstanceDataTable) {
      proto.DailyInstances.push(
        create(DailyInstanceSchema, {
          Id: d.Id,
          Star: Math.max(this.dailyInstanceLog.get(d.Id), minStars),
        })
      );
    }

    for (const d of this.host.gameData.regionBossLevelDataTable) {
      proto.RegionBossLevels.push(
        create(RegionBossLevelSchema, {
          Id: d.Id,
          Star: Math.max(this.regionBossLog.get(d.Id), minStars),
        })
      );
    }

    for (const d of this.host.gameData.skillInstanceDataTable) {
      proto.SkillInstances.push(
        create(SkillInstanceSchema, {
          Id: d.Id,
          Star: Math.max(this.skillInstanceLog.get(d.Id), minStars),
        })
      );
    }

    for (const d of this.host.gameData.charGemInstanceDataTable) {
      proto.CharGemInstances.push(
        create(CharGemInstanceSchema, {
          Id: d.Id,
          Star: Math.max(this.charGemLog.get(d.Id), minStars),
        })
      );
    }

    for (const d of this.host.gameData.weekBossLevelDataTable) {
      proto.WeekBossLevels.push(
        create(WeekBossLevelSchema, {
          Id: d.Id,
          First: this.weekBossLog.get(d.Id) === 1,
        })
      );
    }

    const vsProto = create(VampireSurvivorRecordInfoSchema, { Season: {} });
    if (unlockAll) {
      for (const vs of this.host.gameData.vampireSurvivorDataTable) {
        vsProto.Records.push(
          this.vampireLog.get(vs.Id)?.toProto() ??
            create(VampireSurvivorLevelSchema, { Id: vs.Id, Score: 0, Passed: true })
        );
      }
    } else {
      for (const log of this.vampireLog.values()) vsProto.Records.push(log.toProto());
    }
    proto.VampireSurvivorRecord = vsProto;

    for (const tutorial of this.tutorialLog.values()) {
      proto.TutorialLevels.push(tutorial.toProto());
    }
  }

  toDocument(): GameDoc {
    return {
      ...this.extraFields,
      _id: this.uid,
      starTowerLog: this.starTowerLog,
      starTowerGrowth: [...this.starTowerGrowth],
      towerTickets: this.towerTickets,
      dailyInstanceLog: this.dailyInstanceLog,
      regionBossLog: this.regionBossLog,
      skillInstanceLog: this.skillInstanceLog,
      charGemLog: this.charGemLog,
      weekBossLog: this.weekBossLog,
      infinityTowerLog: this.infinityTowerLog,
      vampireTalents: this.vampireTalents,
      vampireLog: mapToDoc(this.vampireLog, (v) => v.toDocument()),
      fateCards: this.fateCards,
      claimedFateCardQuests: this.claimedFateCardQuests,
      redeemedCodes: [...this.redeemedCodes],
      tutorialLog: mapToDoc(this.tutorialLog, (v) => v.toDocument()),
    };
  }

  save(): void {
    this.host.queueWrite(() => this.host.replaceOne('progress', this.uid, this.toDocument()));
  }
}
