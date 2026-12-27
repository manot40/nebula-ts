import {
  ItemSubType,
  QuestCondition,
  type GameData,
  type GameDoc,
  type GameStore,
  type StarTowerGrowthNodeDef,
} from '@nebula/model';
import type { Events, ItemTpls, TowerVitaProject } from '@nebula/proto/gen/Public_pb';
import type { StarTowerBookCharPotential } from '@nebula/proto/gen/PublicStarTower_pb';
import type { StarTowerApplyReq } from '@nebula/proto/gen/StarTowerApply_pb';
import type { StarTowerBuildGeneratorReq } from '@nebula/proto/gen/StarTowerBuildGenerator_pb';
import {
  BUILD_MODIFIER_MIN_SCORE,
  BUILD_NOTE_MODIFIER_ITEM_ID,
  BUILD_NOTE_MODIFIER_ITEM_QTY,
  BUILD_NOTE_MODIFIER_POINT_MAX,
  BUILD_POTENTIAL_MODIFIER_ITEM_ID,
  BUILD_POTENTIAL_MODIFIER_ITEM_QTY,
  BUILD_POTENTIAL_MODIFIER_POINT_MAX,
  DISC_SUB_NOTE_SKILL_MAX_LEVEL,
  ItemParamMap,
  MAX_BUILDS,
  MAX_PRESETS,
  MAX_VITA_PROJECTS,
  TOWER_EXPRESS_PASS_ID,
} from '@nebula/shared';
import type { GameCharacter } from '../character/game-character';
import type { GameDisc } from '../character/game-disc';
import type { Formation } from '../formation/formation';
import { PlayerChangeInfo } from '../player/player-change-info';
import { AchievementCondition } from '../achievement/achievement-condition';
import type { PlayerProgress } from '../player/player-progress';
import { StarTowerBuild } from './star-tower-build';
import { StarTowerGame } from './star-tower-game';
import { StarTowerNpcData } from './star-tower-npc-data';
import { StarTowerPotentialPreset } from './star-tower-potential-preset';
import { StarTowerVitaData } from './star-tower-vita-data';
import { StarTowerVitaOption } from './star-tower-vita-option';
import { StarTowerVitaProject } from './star-tower-vita-project';
import { isDoc, mapToDoc } from '../doc';

export interface StarTowerHost {
  readonly uid: number;
  readonly gameData: GameData;
  readonly gameStore: GameStore;
  readonly progress: PlayerProgress;
  readonly unlockInstances: boolean;
  queueWrite(fn: () => Promise<void>): void;
  hasItem(itemId: number, count: number): boolean;
  getResourceCount(itemId: number): number;
  addItem(itemId: number, count: number, change?: PlayerChangeInfo): PlayerChangeInfo;
  removeItem(itemId: number, count: number, change?: PlayerChangeInfo): PlayerChangeInfo;
  getCharacterById(charId: number): GameCharacter | undefined;
  getCharacterCollection(): Iterable<GameCharacter>;
  getCharacterFromPotential(potentialId: number): GameCharacter | undefined;
  getDiscById(discId: number): GameDisc | undefined;
  getFormationById(id: number): Formation | undefined;
  trigger(condition: number, progress: number, param1: number, param2: number): void;
  triggerQuestOnly(condition: number, progress: number, param1: number, param2: number): void;
  triggerAchievement(condition: number, progress: number, param1: number, param2: number): void;
  triggerAchievementOne(id: number, progress: number, param1: number, param2: number): void;
  handleClientEvents(events: Events): void;
  addWeeklyTowerTicketLog(tickets: number): void;
}

/** Ported from emu.nebula.game.tower.StarTowerManager. */
export class StarTowerManager {
  readonly playerUid: number;
  game: StarTowerGame | null = null;
  lastBuild: StarTowerBuild | null = null;

  private buildsMap: Map<bigint, StarTowerBuild> | null = null;
  private presetsMap: Map<bigint, StarTowerPotentialPreset> | null = null;
  readonly towerNpcs = new Map<number, StarTowerNpcData>();
  readonly vitaData: StarTowerVitaData;

  constructor(public readonly host: StarTowerHost) {
    this.playerUid = host.uid;
    this.vitaData = new StarTowerVitaData({
      uid: host.uid,
      getResourceCount: (id) => host.getResourceCount(id),
      hasItem: (id, count) => host.hasItem(id, count),
      addItem: (id, count, change) => host.addItem(id, count, change),
      removeItem: (id, count, change) => host.removeItem(id, count, change),
      saveProgressField: (path, value) => {
        host.progress.setExtraField('towerVitaData', this.vitaData.toDocument());
        host.queueWrite(() => host.gameStore.updateFields('progress', host.uid, { [path]: value }));
      },
    });
  }

  getVitaData(): StarTowerVitaData {
    return this.vitaData;
  }

  private getNpcHost() {
    return {
      gameData: this.host.gameData,
      trigger: (cond: number, prog: number, p1: number, p2 = 0) => this.host.trigger(cond, prog, p1, p2),
      saveNpc: (npc: StarTowerNpcData) => {
        const npcsDoc = this.towerNpcsToDocument();
        this.host.progress.setExtraField('towerNpcs', npcsDoc);
        this.host.queueWrite(() =>
          this.host.gameStore.updateFields('progress', this.playerUid, {
            [`towerNpcs.${npc.id}`]: npc.toDocument(),
          })
        );
      },
    };
  }

  private towerNpcsToDocument(): GameDoc {
    const out = mapToDoc(this.towerNpcs, (v) => v.toDocument());
    return out;
  }

  loadProgressExtras(): void {
    this.towerNpcs.clear();
    const rawNpcs = this.host.progress.getExtraField('towerNpcs');
    if (isDoc(rawNpcs)) {
      const npcHost = this.getNpcHost();
      for (const [k, v] of Object.entries(rawNpcs)) {
        if (!isDoc(v)) continue;
        const npc = StarTowerNpcData.fromDocument(npcHost, { ...v, id: Number(k) });
        this.towerNpcs.set(npc.id, npc);
      }
    }
    this.vitaData.loadFromDocument(this.host.progress.getExtraField('towerVitaData'));
  }

  getOrCreateNpc(npcId: number): StarTowerNpcData {
    let npc = this.towerNpcs.get(npcId);
    if (!npc) {
      npc = new StarTowerNpcData(this.getNpcHost(), npcId);
      this.towerNpcs.set(npcId, npc);
    }
    return npc;
  }

  getNpcAffinities(): StarTowerNpcData[] {
    return [...this.towerNpcs.values()];
  }

  receiveNpcAffinityPlotReward(plotId: number): PlayerChangeInfo | null {
    const plot = this.host.gameData.npcAffinityPlotDataTable.get(plotId);
    if (!plot) return null;
    const npc = this.getOrCreateNpc(plot.NPCId);
    if (npc.level < plot.AffinityLevel || npc.hasPlot(plotId)) return null;
    if (!this.host.gameData.itemDataTable.get(plot.ItemId)) return null;

    const change = this.host.addItem(plot.ItemId, plot.ItemQty);
    npc.addPlot(plotId);
    return change;
  }

  isNewPotential(potentialId: number): boolean {
    const ch = this.host.getCharacterFromPotential(potentialId);
    if (!ch) return true;
    return ch.getSeenPotentialLevel(potentialId) === 0;
  }

  // Growth nodes
  hasGrowthNode(idOrDef: number | StarTowerGrowthNodeDef): boolean {
    const data =
      typeof idOrDef === 'number' ? this.host.gameData.starTowerGrowthNodeDataTable.get(idOrDef) : idOrDef;
    if (!data) return false;
    const growth = this.host.progress.starTowerGrowth;
    const idx = data.Group - 1;
    if (idx < 0 || idx >= growth.length) return false;
    return ((growth[idx] ?? 0) & (1 << (data.NodeId - 1))) !== 0;
  }

  unlockGrowthNode(id: number): PlayerChangeInfo | null {
    const data = this.host.gameData.starTowerGrowthNodeDataTable.get(id);
    if (!data || this.hasGrowthNode(data)) return null;
    if (!this.host.hasItem(data.ItemId1, data.ItemQty1)) return null;

    this.host.progress.setStarTowerGrowthNode(data.Group, data.NodeId);
    const snapshot = [...this.host.progress.starTowerGrowth];
    this.host.queueWrite(() =>
      this.host.gameStore.updateFields('progress', this.playerUid, { starTowerGrowth: snapshot })
    );

    this.host.trigger(QuestCondition.TowerGrowthSpecificNote, 1, data.Id, 0);
    this.host.trigger(QuestCondition.TowerGrowthWithSpecificNote, 1, data.Id, 0);
    return this.host.removeItem(data.ItemId1, data.ItemQty1);
  }

  unlockGrowthNodeGroup(group: number): PlayerChangeInfo {
    const change = new PlayerChangeInfo();
    const unlocked: number[] = [];

    for (const data of this.host.gameData.starTowerGrowthNodeDataTable) {
      if (data.Group !== group || this.hasGrowthNode(data)) continue;
      if (!this.host.hasItem(data.ItemId1, data.ItemQty1)) continue;

      this.host.progress.setStarTowerGrowthNode(data.Group, data.NodeId);
      this.host.removeItem(data.ItemId1, data.ItemQty1, change);
      unlocked.push(data.Id);
    }

    if (unlocked.length > 0) {
      const snapshot = [...this.host.progress.starTowerGrowth];
      this.host.queueWrite(() =>
        this.host.gameStore.updateFields('progress', this.playerUid, { starTowerGrowth: snapshot })
      );
      for (const nodeId of unlocked) {
        this.host.trigger(QuestCondition.TowerGrowthSpecificNote, 1, nodeId, 0);
        this.host.trigger(QuestCondition.TowerGrowthWithSpecificNote, 1, nodeId, 0);
      }
    }

    change.extraData = unlocked;
    return change;
  }

  // Builds
  getBuilds(): Map<bigint, StarTowerBuild> {
    if (!this.buildsMap) this.buildsMap = new Map();
    return this.buildsMap;
  }

  getBuildById(id: bigint): StarTowerBuild | undefined {
    return this.getBuilds().get(id);
  }

  hasBuild(id: bigint): boolean {
    return this.getBuilds().has(id);
  }

  addBuild(build: StarTowerBuild): void {
    this.getBuilds().set(build.uid, build);
    build.save();

    const rank = build.getRank();
    if (rank) {
      this.host.triggerAchievement(AchievementCondition.TowerBuildSpecificScoreWithTotal, 1, rank.Rarity, 0);
      this.host.triggerQuestOnly(QuestCondition.TowerBuildSpecificScoreWithTotal, 1, rank.Level, 0);
    }
  }

  saveBuild(shouldDelete: boolean, _name: string, _lock: boolean): PlayerChangeInfo | null {
    if (!this.lastBuild) return null;
    const change = new PlayerChangeInfo();
    const build = this.lastBuild;
    this.lastBuild = null;

    if (shouldDelete) {
      return this.dismantleBuild(build, change);
    }
    if (this.getBuilds().size >= MAX_BUILDS) return null;

    this.updateSeenPotentials(build);
    this.addBuild(build);
    return change;
  }

  private dismantleBuild(build: StarTowerBuild, change: PlayerChangeInfo): PlayerChangeInfo {
    let count = Math.floor(build.score / 100);
    const maxAmount = this.host.progress.getMaxEarnableWeeklyTowerTickets();
    count = Math.min(maxAmount, count);
    this.host.addItem(12, count, change);
    this.host.addWeeklyTowerTicketLog(count);
    return change;
  }

  deleteBuild(buildId: bigint, change = new PlayerChangeInfo()): PlayerChangeInfo {
    const build = this.getBuilds().get(buildId);
    if (!build) return change;
    this.getBuilds().delete(buildId);
    build.delete();
    return this.dismantleBuild(build, change);
  }

  modifyBuildNotes(buildId: bigint, noteChange: ItemTpls | undefined): PlayerChangeInfo | null {
    return this.modifyBuild(
      buildId,
      noteChange,
      StarTowerBuild.MODIFIER_NOTE,
      BUILD_NOTE_MODIFIER_POINT_MAX,
      BUILD_NOTE_MODIFIER_ITEM_ID,
      BUILD_NOTE_MODIFIER_ITEM_QTY,
      (b) => b.subNoteSkills,
      (_b, id, current, delta) => {
        const itemData = this.host.gameData.itemDataTable.get(id);
        if (!itemData || itemData.Stype !== ItemSubType.SubNoteSkill) return false;
        const next = current + delta;
        return next >= 0 && next <= DISC_SUB_NOTE_SKILL_MAX_LEVEL;
      },
      true
    );
  }

  modifyBuildPotentials(buildId: bigint, potentialChange: ItemTpls | undefined): PlayerChangeInfo | null {
    return this.modifyBuild(
      buildId,
      potentialChange,
      StarTowerBuild.MODIFIER_POTENTIAL,
      BUILD_POTENTIAL_MODIFIER_POINT_MAX,
      BUILD_POTENTIAL_MODIFIER_ITEM_ID,
      BUILD_POTENTIAL_MODIFIER_ITEM_QTY,
      (b) => b.potentials,
      (b, id, current, delta) => {
        const pot = this.host.gameData.potentialDataTable.get(id);
        if (!pot || pot.isSpecial() || !b.hasChar(pot.CharId)) return false;
        const next = current + delta;
        const maxLevel = Math.max(pot.getMaxLevel(), current);
        return next >= 0 && next <= maxLevel;
      },
      false
    );
  }

  private modifyBuild(
    buildId: bigint,
    changeTpls: ItemTpls | undefined,
    modifierFlag: number,
    maxPoints: number,
    costItemId: number,
    costItemQty: number,
    mapGetter: (build: StarTowerBuild) => ItemParamMap,
    validator: (build: StarTowerBuild, id: number, current: number, delta: number) => boolean,
    refreshSecondarySkills: boolean
  ): PlayerChangeInfo | null {
    if (!changeTpls) return null;
    const build = this.getBuildById(buildId);
    if (
      !build ||
      build.lock ||
      build.score < BUILD_MODIFIER_MIN_SCORE ||
      build.hasModifierState(modifierFlag)
    ) {
      return null;
    }

    const deltas = new ItemParamMap();
    for (const tpl of changeTpls.Items) {
      if (tpl.Tid > 0 && tpl.Qty !== 0) deltas.add(tpl.Tid, tpl.Qty);
    }
    if (deltas.size === 0) return null;

    const targetMap = mapGetter(build);
    let positivePoints = 0n;
    let negativePoints = 0n;

    for (const [id, delta] of deltas.entries()) {
      if (delta === 0) continue;
      if (!validator(build, id, targetMap.get(id), delta)) return null;
      if (delta > 0) positivePoints += BigInt(delta);
      else negativePoints += BigInt(-delta);
    }

    if (positivePoints <= 0n || positivePoints !== negativePoints || positivePoints > BigInt(maxPoints)) {
      return null;
    }
    if (!this.host.hasItem(costItemId, costItemQty)) return null;

    const change = this.host.removeItem(costItemId, costItemQty);
    for (const [id, delta] of deltas.entries()) {
      if (delta === 0) continue;
      const next = targetMap.get(id) + delta;
      if (next <= 0) targetMap.delete(id);
      else targetMap.set(id, next);
    }

    build.markModifierUsed(modifierFlag);
    build.clearDiscard();
    if (refreshSecondarySkills) build.refreshSecondarySkills();
    build.calculateScore();
    build.save();
    if (!refreshSecondarySkills) this.updateSeenPotentials(build);

    change.extraData = build;
    return change;
  }

  generateBuild(req: StarTowerBuildGeneratorReq): PlayerChangeInfo | null {
    if (!this.host.hasItem(TOWER_EXPRESS_PASS_ID, 2)) return null;
    if (this.getBuilds().size >= MAX_BUILDS) return null;

    const build = new StarTowerBuild(this);
    const chars: GameCharacter[] = [];
    const discs: GameDisc[] = [];

    for (const cp of req.CharPotentials) {
      const ch = this.host.getCharacterById(cp.CharId);
      if (!ch || chars.includes(ch)) continue;
      const isMain = chars.length === 0;
      chars.push(ch);
      const seenPotIds = new Set<number>();
      let coreCount = 0;
      let normalCount = 0;
      for (const p of cp.Potentials) {
        const data = this.host.gameData.potentialDataTable.get(p.Id);
        if (!data || data.CharId !== cp.CharId) continue;
        const lv = Math.min(p.Level, data.getMaxLevel());
        if (lv <= 0) continue;
        if (!seenPotIds.has(p.Id)) {
          seenPotIds.add(p.Id);
          if (data.isSpecial()) coreCount++;
          else normalCount++;
          if (coreCount > 2 || normalCount > (isMain ? 8 : 7)) return null;
        }
        build.potentials.add(p.Id, lv);
      }
    }
    if (chars.length !== 3) return null;

    for (let i = 0; i < 6 && i < req.DiscIds.length; i++) {
      const discId = req.DiscIds[i]!;
      if (discId === 0) continue;
      const disc = this.host.getDiscById(discId);
      if (!disc || discs.includes(disc)) continue;
      discs.push(disc);
    }
    if (discs.length < 3 || discs.length > 6) return null;

    for (const skill of req.SubNoteSkills) {
      build.subNoteSkills.add(skill.Tid, skill.Qty);
    }
    let skillCount = 0;
    for (const q of build.subNoteSkills.values()) skillCount += q;
    if (skillCount > 100) return null;

    for (let i = 3; i < discs.length; i++) {
      const def = discs[i]!.getSubNoteSkillDef();
      if (def) build.subNoteSkills.add(def.items);
    }

    build.charIds = chars.map((c) => c.charId);
    build.discIds = discs.map((d) => d.discId);
    build.charPots.clear();
    for (const cid of build.charIds) build.charPots.set(cid, 0);

    for (const potId of [...build.potentials.keys()]) {
      const data = this.host.gameData.potentialDataTable.get(potId);
      if (!data || !build.charPots.has(data.CharId)) {
        build.potentials.delete(potId);
        continue;
      }
      build.charPots.add(data.CharId, 1);
    }

    build.refreshSecondarySkills();
    build.calculateScore();
    this.updateSeenPotentials(build);
    if (req.Name) build.setName(req.Name);
    this.addBuild(build);

    const change = this.host.removeItem(TOWER_EXPRESS_PASS_ID, 2);
    change.extraData = build;
    return change;
  }

  updateSeenPotentials(build: StarTowerBuild): void {
    const updated = new Set<GameCharacter>();
    for (const [potId, level] of build.potentials.entries()) {
      const ch = this.host.getCharacterFromPotential(potId);
      if (!ch) continue;
      if (ch.setSeenPotential(potId, level)) updated.add(ch);
    }
    for (const ch of updated) ch.save();
  }

  // Presets
  getPresets(): Map<bigint, StarTowerPotentialPreset> {
    if (!this.presetsMap) this.presetsMap = new Map();
    return this.presetsMap;
  }

  getPresetById(id: bigint): StarTowerPotentialPreset | undefined {
    return this.getPresets().get(id);
  }

  importPreset(
    name: string | undefined,
    preference: boolean,
    potentials: Iterable<StarTowerBookCharPotential>
  ): StarTowerPotentialPreset | null {
    if (this.getPresets().size >= MAX_PRESETS) return null;
    const clamped = (name ?? '').length > 32 ? (name ?? '').slice(0, 31) : (name ?? '');
    const preset = new StarTowerPotentialPreset(this, clamped, preference, potentials);
    preset.save();
    this.getPresets().set(preset.uid, preset);
    return preset;
  }

  deletePreset(preset: StarTowerPotentialPreset): boolean {
    if (!this.getPresets().delete(preset.uid)) return false;
    preset.delete();
    return true;
  }

  // Vita projects
  getVitaProjects(): StarTowerVitaProject[] {
    return [...this.vitaData.projects.values()].sort((a, b) => a.id - b.id);
  }

  updateVitaProject(proto: TowerVitaProject | undefined): StarTowerVitaProject | null {
    if (!proto || proto.Id < 1 || proto.Id > MAX_VITA_PROJECTS) return null;
    let project = this.vitaData.getProject(proto.Id);
    if (!project) project = new StarTowerVitaProject(proto.Id);
    if (proto.Name) project.setName(proto.Name);

    project.options.clear();
    for (const optProto of proto.Options) {
      const opt = StarTowerVitaOption.fromProto(optProto, this.host.gameData);
      if (opt) project.putOption(opt);
    }
    this.vitaData.putProject(project);
    return project;
  }

  renameVitaProject(id: number, name: string): StarTowerVitaProject | null {
    if (id < 1 || id > MAX_VITA_PROJECTS) return null;
    let project = this.vitaData.getProject(id);
    if (!project) project = new StarTowerVitaProject(id);
    project.setName(name);
    this.vitaData.putProject(project);
    return project;
  }

  selectVitaProject(id: number): boolean {
    if (id < 1 || id > MAX_VITA_PROJECTS) return false;
    this.vitaData.setSelectedProjectId(id);
    return true;
  }

  // Active game
  apply(req: StarTowerApplyReq): PlayerChangeInfo | null {
    const data = this.host.gameData.starTowerDataTable.get(req.Id);
    if (!data) return null;

    const formation = this.host.getFormationById(req.FormationId);
    if (!formation || formation.getCharCount() !== 3 || formation.getDiscCount() < 3) {
      return null;
    }

    const change = new PlayerChangeInfo();
    let expressItemId = 0;

    if (req.Sweep) {
      if (!this.hasGrowthNode(10301)) return null;
      if (!this.host.unlockInstances && !this.host.progress.starTowerLog.has(data.Id)) return null;
      if (this.host.hasItem(29, 1)) expressItemId = 29;
      else if (this.host.hasItem(TOWER_EXPRESS_PASS_ID, 1)) expressItemId = 30;
      else return null;
    }

    try {
      this.game = new StarTowerGame(this, data, formation, req);
    } catch {
      return null;
    }
    if (expressItemId > 0) this.host.removeItem(expressItemId, 1, change);

    this.host.trigger(QuestCondition.TowerEnterFloor, 1, 0, 0);
    this.host.trigger(QuestCondition.TowerEnterTotal, 1, 0, 0);
    change.extraData = this.game;
    return change;
  }

  settleGame(victory: boolean): StarTowerGame | null {
    const game = this.game;
    if (!game) return null;

    this.game = null;
    this.lastBuild = game.getBuild();

    if (victory) {
      this.host.progress.addStarTowerLog(game.id);
      this.host.triggerQuestOnly(
        QuestCondition.TowerClearSpecificGroupIdAndDifficulty,
        1,
        game.data.GroupId,
        game.getDifficulty()
      );
      for (const charId of game.charIds) {
        this.host.trigger(QuestCondition.CharacterPassedWithSpecificTowerAndCount, 1, charId, 0);
        this.host.getCharacterById(charId)?.incrementTowerCount();
      }

      this.host.triggerAchievement(AchievementCondition.TowerClearTotal, 1, 0, 0);
      this.host.triggerAchievement(
        AchievementCondition.TowerClearSpecificLevelWithDifficultyAndTotal,
        1,
        game.data.Id,
        0
      );
      const elementType = game.getTeamElement();
      if (elementType !== null) {
        this.host.triggerAchievement(
          AchievementCondition.TowerClearSpecificCharacterTypeWithTotal,
          1,
          elementType.value,
          0
        );
      }
      this.updateTowerGroupAchievements(game);
    }

    return game;
  }

  private updateTowerGroupAchievements(game: StarTowerGame): void {
    const log = this.host.progress.starTowerLog;
    if (log.has(401) && log.size >= 2) {
      this.host.triggerAchievementOne(498, 1, 0, 1);
    }
    const diff = game.getDifficulty();
    let totalDiffClears = 0;
    for (let i = 1; i <= 3; i++) {
      if (log.has(i * 100 + 1 + diff)) totalDiffClears++;
    }
    this.host.triggerAchievement(
      AchievementCondition.TowerClearSpecificGroupIdAndDifficulty,
      totalDiffClears,
      diff,
      0
    );
  }

  // Persistence helpers
  saveBuildDoc(build: StarTowerBuild): void {
    const doc = build.toDocument();
    this.host.queueWrite(() => this.host.gameStore.replaceOne('builds', build.uid, doc));
  }

  updateBuildFields(uid: bigint, fields: GameDoc): void {
    this.host.queueWrite(() => this.host.gameStore.updateFields('builds', uid, fields));
  }

  deleteBuildDoc(uid: bigint): void {
    this.host.queueWrite(async () => {
      await this.host.gameStore.deleteOne('builds', uid);
    });
  }

  savePresetDoc(preset: StarTowerPotentialPreset): void {
    this.host.queueWrite(() => this.host.gameStore.replaceOne('presets', preset.uid, preset.toDocument()));
  }

  updatePresetFields(uid: bigint, fields: GameDoc): void {
    this.host.queueWrite(() => this.host.gameStore.updateFields('presets', uid, fields));
  }

  deletePresetDoc(uid: bigint): void {
    this.host.queueWrite(async () => {
      await this.host.gameStore.deleteOne('presets', uid);
    });
  }

  async loadFromDatabase(): Promise<void> {
    this.buildsMap = new Map();
    this.presetsMap = new Map();

    const [buildDocs, presetDocs] = await Promise.all([
      this.host.gameStore.findMany('builds', { playerUid: this.playerUid }),
      this.host.gameStore.findMany('presets', { playerUid: this.playerUid }),
    ]);
    for (const doc of buildDocs) {
      const build = StarTowerBuild.fromDocument(this, doc);
      this.buildsMap.set(build.uid, build);
    }

    for (const doc of presetDocs) {
      const preset = StarTowerPotentialPreset.fromDocument(this, doc);
      this.presetsMap.set(preset.uid, preset);
    }

    const allChars = [...this.host.getCharacterCollection()];
    const needsPotentialMigration =
      this.buildsMap.size > 0 && allChars.every((c) => c.seenPotentials.size === 0);
    if (needsPotentialMigration) {
      for (const build of this.buildsMap.values()) {
        this.updateSeenPotentials(build);
      }
    }
  }
}
