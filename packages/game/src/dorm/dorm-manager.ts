import { create, type DescMessage, type MessageShape } from '@bufbuild/protobuf';
import {
  DropPkgDef,
  QuestCondition,
  QuestType,
  type DormQuestDef,
  type DormRoomDef,
  type GameData,
  type GameDoc,
} from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import { DormInfoListRespSchema, type DormInfoListResp } from '@nebula/proto/gen/DormInfo_pb';
import {
  AchievementCompleteSchema,
  AchievementInfoSchema,
  DormAffinityGiftInfoSchema,
  DormHotSchema,
  DormInfoDataSchema,
  DormRoleSkinSchema,
  DormRoomUnlockSchema,
  type AchievementComplete,
  type DormFurnitureBuildDecInfo,
  type DormHot,
  type RoleInteraction,
} from '@nebula/proto/gen/PublicDorm_pb';
import { DormItemSchema, NewbieInfoSchema, UI32VSchema } from '@nebula/proto/gen/Public_pb';
import {
  DORM_BLOCKS_CONVERT_PROP,
  DORM_DEFAULT_PRESET_NUM,
  DORM_FURNITURE_COIN_ID,
  DORM_MAX_NAME_LENGTH,
  DORM_NAME_RESET_TIME_LIMIT,
  DORM_ROLE_AFFINITY_GIFT_MAX_NUM,
  DORM_ROLE_FAVORABILITY,
  DORM_ROLE_INTERACTION_DROP_ID,
  DORM_ROLE_INTERACTION_MAX_NUM,
  ItemParamMap,
  STELLANITE_DUST_ITEM_ID,
  UNLIMITED_STOCK,
  getCurrentServerTime,
  getResetEpochDay,
} from '@nebula/shared';

const INT32_MAX = UNLIMITED_STOCK;
import type { GameCharacter } from '../character/game-character';
import { PlayerChangeInfo } from '../player/player-change-info';
import { GameQuest } from '../quest/game-quest';
import { DormFurniture } from './dorm-furniture';
import { DormPreset } from './dorm-preset';
import { DormRole } from './dorm-role';
import { DormRoleInteractionResult, type DormRoleInteraction } from './dorm-role-interaction-result';
import { DormRoomState } from './dorm-room-state';

export interface DormHost {
  readonly uid: number;
  readonly gameData: GameData;
  readonly dailyResetHour: number;
  hasSession(): boolean;
  queueWrite(fn: () => Promise<void>): void;
  replaceOne(collection: string, id: number, doc: GameDoc): Promise<void>;
  addNextPackage<Desc extends DescMessage>(msgId: number, schema: Desc, message: MessageShape<Desc>): void;
  trigger(cond: number, progress: number, param1?: number, param2?: number): void;
  hasItem(id: number, count: number): boolean;
  getItemCount(id: number): number;
  addItem(id: number, count: number, change?: PlayerChangeInfo): PlayerChangeInfo;
  addItems(items: ItemParamMap, change?: PlayerChangeInfo): PlayerChangeInfo;
  removeItem(id: number, count: number, change?: PlayerChangeInfo): PlayerChangeInfo;
  getCharacterById(charId: number): GameCharacter | undefined;
  getQuest(type: number, id: number): GameQuest | undefined;
  addQuest(quest: GameQuest): GameQuest;
  saveQuest(quest: GameQuest): void;
  saveQuests(): void;
  syncQuest(quest: GameQuest): void;
  getFriendDorm(uid: number): Promise<DormManager | null>;
}

function readIntMap(raw: unknown): Map<number, number> {
  const map = new Map<number, number>();
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as GameDoc)) {
      const id = Number(k);
      if (Number.isInteger(id) && typeof v === 'number') map.set(id, v);
    }
  }
  return map;
}

function readIntSet(raw: unknown): Set<number> {
  const out = new Set<number>();
  if (Array.isArray(raw)) {
    for (const v of raw) if (typeof v === 'number') out.add(v);
  }
  return out;
}

function intMapToDoc(map: ReadonlyMap<number, number>): GameDoc {
  const out: GameDoc = {};
  for (const [k, v] of map.entries()) out[String(k)] = v;
  return out;
}

/** Ported from emu.nebula.game.dorm.DormManager. */
export class DormManager {
  readonly uid: number;

  dormName = '';
  dormNameRestTime = 0;
  defaultRoomId = 0;
  roleSkins = new Map<number, number>();
  newbieInfo = new Map<number, number>();

  furnitureCollection = new Map<number, number>();
  rooms = new Map<number, DormRoomState>();
  presets = new Map<number, DormPreset>();

  receivedLayoutRewardIds = new Set<number>();
  receivedRewardIds = new Set<number>();
  completedAchievements = new Map<number, number>();

  likeNum = 0;
  dayVisitNum = 0;
  visitTotalNum = 0;

  lastResetDay = 0;
  likedFriendUids = new Set<number>();
  dailyVisitorUids = new Set<number>();
  dailyInteractionRoleIds = new Set<number>();
  dailyAffinityGiftCounts = new Map<number, number>();
  dailyAffinityGiftTotal = 0;

  questGroup = 0;
  questGroupState = 0;
  interactionTotal = 0;
  rewardClaimTotal = 0;

  queueSave = false;

  constructor(private readonly host: DormHost) {
    this.uid = host.uid;
    this.lastResetDay = getResetEpochDay(getCurrentServerTime(), host.dailyResetHour);
  }

  getState(): number {
    return this.receivedRewardIds.size === 0 ? 1 : 0;
  }

  initNew(): void {
    this.initQuests();
    this.save();
  }

  loadFromDocument(doc: GameDoc | null): void {
    if (!doc) {
      this.initNew();
      return;
    }

    this.dormName = typeof doc.dormName === 'string' ? doc.dormName : '';
    this.dormNameRestTime = typeof doc.dormNameRestTime === 'number' ? doc.dormNameRestTime : 0;
    this.defaultRoomId = typeof doc.defaultRoomId === 'number' ? doc.defaultRoomId : 0;
    this.roleSkins = readIntMap(doc.roleSkins);
    this.newbieInfo = readIntMap(doc.newbieInfo);
    this.furnitureCollection = readIntMap(doc.furnitureCollection);

    this.rooms = new Map();
    if (doc.rooms && typeof doc.rooms === 'object' && !Array.isArray(doc.rooms)) {
      for (const [k, v] of Object.entries(doc.rooms as GameDoc)) {
        const id = Number(k);
        if (Number.isInteger(id) && typeof v === 'object' && v !== null && !Array.isArray(v)) {
          this.rooms.set(id, DormRoomState.fromDocument(v as GameDoc));
        }
      }
    }

    this.presets = new Map();
    if (doc.presets && typeof doc.presets === 'object' && !Array.isArray(doc.presets)) {
      for (const [k, v] of Object.entries(doc.presets as GameDoc)) {
        const id = Number(k);
        if (Number.isInteger(id) && typeof v === 'object' && v !== null && !Array.isArray(v)) {
          this.presets.set(id, DormPreset.fromDocument(v as GameDoc));
        }
      }
    }

    this.receivedLayoutRewardIds = readIntSet(doc.receivedLayoutRewardIds);
    this.receivedRewardIds = readIntSet(doc.receivedRewardIds);
    this.completedAchievements = readIntMap(doc.completedAchievements);

    this.likeNum = typeof doc.likeNum === 'number' ? doc.likeNum : 0;
    this.dayVisitNum = typeof doc.dayVisitNum === 'number' ? doc.dayVisitNum : 0;
    this.visitTotalNum = typeof doc.visitTotalNum === 'number' ? doc.visitTotalNum : 0;

    this.lastResetDay =
      typeof doc.lastResetDay === 'number'
        ? doc.lastResetDay
        : getResetEpochDay(getCurrentServerTime(), this.host.dailyResetHour);
    this.likedFriendUids = readIntSet(doc.likedFriendUids);
    this.dailyVisitorUids = readIntSet(doc.dailyVisitorUids);
    this.dailyInteractionRoleIds = readIntSet(doc.dailyInteractionRoleIds);
    this.dailyAffinityGiftCounts = readIntMap(doc.dailyAffinityGiftCounts);
    this.dailyAffinityGiftTotal =
      typeof doc.dailyAffinityGiftTotal === 'number' ? doc.dailyAffinityGiftTotal : 0;

    this.questGroup = typeof doc.questGroup === 'number' ? doc.questGroup : 0;
    this.questGroupState = typeof doc.questGroupState === 'number' ? doc.questGroupState : 0;
    this.interactionTotal = typeof doc.interactionTotal === 'number' ? doc.interactionTotal : 0;
    this.rewardClaimTotal = typeof doc.rewardClaimTotal === 'number' ? doc.rewardClaimTotal : 0;

    if (this.initQuests()) {
      this.save();
    }
  }

  toDocument(): GameDoc {
    const roomsDoc: GameDoc = {};
    for (const [k, v] of this.rooms.entries()) roomsDoc[String(k)] = v.toDocument();
    const presetsDoc: GameDoc = {};
    for (const [k, v] of this.presets.entries()) presetsDoc[String(k)] = v.toDocument();
    return {
      _id: this.uid,
      dormName: this.dormName,
      dormNameRestTime: this.dormNameRestTime,
      defaultRoomId: this.defaultRoomId,
      roleSkins: intMapToDoc(this.roleSkins),
      newbieInfo: intMapToDoc(this.newbieInfo),
      furnitureCollection: intMapToDoc(this.furnitureCollection),
      rooms: roomsDoc,
      presets: presetsDoc,
      receivedLayoutRewardIds: [...this.receivedLayoutRewardIds],
      receivedRewardIds: [...this.receivedRewardIds],
      completedAchievements: intMapToDoc(this.completedAchievements),
      likeNum: this.likeNum,
      dayVisitNum: this.dayVisitNum,
      visitTotalNum: this.visitTotalNum,
      lastResetDay: this.lastResetDay,
      likedFriendUids: [...this.likedFriendUids],
      dailyVisitorUids: [...this.dailyVisitorUids],
      dailyInteractionRoleIds: [...this.dailyInteractionRoleIds],
      dailyAffinityGiftCounts: intMapToDoc(this.dailyAffinityGiftCounts),
      dailyAffinityGiftTotal: this.dailyAffinityGiftTotal,
      questGroup: this.questGroup,
      questGroupState: this.questGroupState,
      interactionTotal: this.interactionTotal,
      rewardClaimTotal: this.rewardClaimTotal,
    };
  }

  save(): void {
    const doc = this.toDocument();
    this.queueSave = false;
    this.host.queueWrite(() => this.host.replaceOne('dorm', this.uid, doc));
  }

  async saveNow(): Promise<void> {
    const doc = this.toDocument();
    this.queueSave = false;
    await this.host.replaceOne('dorm', this.uid, doc);
  }

  flushIfQueued(): void {
    if (this.queueSave) {
      this.save();
    }
  }

  // Daily reset

  resetDailies(): void {
    const currentDay = getResetEpochDay(getCurrentServerTime(), this.host.dailyResetHour);
    if (currentDay <= this.lastResetDay) return;

    this.likedFriendUids.clear();
    this.dailyVisitorUids.clear();
    this.dailyInteractionRoleIds.clear();
    this.dailyAffinityGiftCounts.clear();
    this.dailyAffinityGiftTotal = 0;
    this.dayVisitNum = 0;
    this.receivedRewardIds.clear();
    this.lastResetDay = currentDay;
    this.queueSave = true;
  }

  // Rooms

  getUnlockedRoomIds(): Set<number> {
    const result = new Set<number>();
    for (const room of this.host.gameData.dormRoomDataTable) {
      if (room.DefaultCanUse) {
        result.add(room.Id);
      }
    }
    for (const id of this.rooms.keys()) {
      result.add(id);
    }
    return result;
  }

  isRoomUnlocked(roomId: number): boolean {
    return this.getUnlockedRoomIds().has(roomId);
  }

  getOrCreateRoom(roomId: number): DormRoomState | null {
    const existing = this.rooms.get(roomId);
    if (existing) return existing;

    const data = this.host.gameData.dormRoomDataTable.get(roomId);
    if (!data) return null;

    const room = new DormRoomState(roomId);
    room.furnitureList = DormManager.createDefaultFurniture(data, this.host.gameData);
    this.rooms.set(roomId, room);
    this.queueSave = true;
    return room;
  }

  /** Read-only snapshot of a room for friend visits (never mutates `this.rooms`). */
  getRoomSnapshot(roomId: number): DormRoomState | null {
    const existing = this.rooms.get(roomId);
    if (existing) return existing;
    const data = this.host.gameData.dormRoomDataTable.get(roomId);
    if (!data) return null;
    const room = new DormRoomState(roomId);
    room.furnitureList = DormManager.createDefaultFurniture(data, this.host.gameData);
    return room;
  }

  unlockRoom(roomId: number, change?: PlayerChangeInfo): boolean {
    if (!this.host.gameData.dormRoomDataTable.get(roomId)) return false;
    if (this.rooms.has(roomId)) return false;

    this.getOrCreateRoom(roomId);

    if (change) {
      this.host.trigger(QuestCondition.DormUnlockRoom, 1, roomId);
      if (this.host.hasSession()) {
        this.host.addNextPackage(
          NetMsgId.dorm_room_unlock_notify,
          DormRoomUnlockSchema,
          create(DormRoomUnlockSchema, {
            DormRoomId: roomId,
            ChangeInfo: change.toProto(),
          })
        );
      }
    }
    return true;
  }

  // Furniture

  addFurniture(id: number, amount: number): void {
    const oldCount = this.furnitureCollection.get(id) ?? 0;
    this.furnitureCollection.set(id, oldCount + amount);
    this.queueSave = true;
    if (oldCount <= 0 && amount > 0) {
      this.host.trigger(QuestCondition.DormFurnitureCollect, 1);
    }
  }

  getFurnitureCount(id: number): number {
    return this.furnitureCollection.get(id) ?? 0;
  }

  hasFurniture(id: number): boolean {
    return this.getFurnitureCount(id) > 0;
  }

  removeFurniture(id: number, amount: number): boolean {
    if (amount <= 0) return false;
    const oldCount = this.furnitureCollection.get(id) ?? 0;
    if (oldCount < amount) return false;

    const remaining = oldCount - amount;
    if (remaining > 0) {
      this.furnitureCollection.set(id, remaining);
    } else {
      this.furnitureCollection.delete(id);
    }
    this.queueSave = true;
    return true;
  }

  buildOrDecomposeFurniture(req: DormFurnitureBuildDecInfo): PlayerChangeInfo | null {
    if (req.ItemInfo.length === 0) return null;
    const opType = req.OperationType;
    if (opType !== 0 && opType !== 1) return null;

    const totals = new Map<number, number>();
    let totalQty = 0;

    for (const item of req.ItemInfo) {
      const tid = item.Tid;
      const qty = item.Qty;
      if (tid <= 0 || qty <= 0) return null;
      const merged = (totals.get(tid) ?? 0) + qty;
      if (merged > INT32_MAX) return null;
      totals.set(tid, merged);
      totalQty += qty;
    }

    const change = new PlayerChangeInfo();

    if (opType === 0) {
      let totalCost = 0;
      for (const [tid, qty] of totals.entries()) {
        const def = this.host.gameData.dormFurnitureDataTable.get(tid);
        if (!def || def.BuildPrice <= 0) return null;
        if (this.getFurnitureCount(tid) + qty > 99) return null;
        totalCost += def.BuildPrice * qty;
      }

      if (totalCost <= 0 || totalCost > INT32_MAX || !this.host.hasItem(DORM_FURNITURE_COIN_ID, totalCost)) {
        return null;
      }

      this.host.removeItem(DORM_FURNITURE_COIN_ID, totalCost, change);
      for (const [tid, qty] of totals.entries()) {
        this.host.addItem(tid, qty, change);
      }

      this.host.trigger(QuestCondition.DormFurnitureCraft, Math.min(totalQty, INT32_MAX));
      return change;
    }

    let totalRefund = 0;
    for (const [tid, qty] of totals.entries()) {
      const def = this.host.gameData.dormFurnitureDataTable.get(tid);
      if (!def || def.DisPrice <= 0 || this.getFurnitureCount(tid) < qty) return null;
      totalRefund += def.DisPrice * qty;
    }

    if (totalRefund > INT32_MAX) return null;

    for (const [tid, qty] of totals.entries()) {
      this.removeFurniture(tid, qty);
      change.add(DormItemSchema, create(DormItemSchema, { Tid: tid, Qty: -qty }));
    }

    if (totalRefund > 0) {
      this.host.addItem(DORM_FURNITURE_COIN_ID, totalRefund, change);
    }

    this.host.trigger(QuestCondition.DormFurnitureDecompose, Math.min(totalQty, INT32_MAX));
    return change;
  }

  setRoleSkin(roleId: number, skinId: number): boolean {
    const def = this.host.gameData.dormRoleSkinDataTable.get(skinId);
    if (!def || def.UnlockChar !== roleId) return false;

    // shortcut: validates DormRoleSkin def and UnlockChar match without enforcing separate skin ownership; tighten if boss/char skin unlock validation is needed
    this.roleSkins.set(roleId, skinId);

    if (def.GroupId > 0) {
      if (roleId === 9100) {
        this.roleSkins.set(9101, 9101 * 100 + def.GroupId);
      } else if (roleId === 9101) {
        this.roleSkins.set(9100, 9100 * 100 + def.GroupId);
      }
    }

    this.queueSave = true;
    return true;
  }

  setDefaultRoomId(roomId: number): boolean {
    if (!this.isRoomUnlocked(roomId)) return false;
    this.defaultRoomId = roomId;
    this.queueSave = true;
    return true;
  }

  setNewbieInfo(groupId: number, stepId: number): void {
    this.newbieInfo.set(groupId, stepId);
    this.queueSave = true;
  }

  static createDefaultFurniture(room: DormRoomDef, gameData: GameData): DormFurniture[] {
    const result: DormFurniture[] = [];
    if (room.DefaultLayoutId <= 0) return result;

    const layoutReward = gameData.dormLayoutRewardDataTable.get(room.DefaultLayoutId);
    if (!layoutReward) return result;

    const baseId = room.DefaultLayoutId * 100;
    for (let i = 1; i <= layoutReward.FurnitureCount; i++) {
      const layout = gameData.dormRoomLayoutDataTable.get(baseId + i);
      if (!layout || layout.Pos.length < 3) continue;
      result.push(
        new DormFurniture(layout.FurnitureId, layout.Pos[0]!, layout.Pos[1]!, layout.Pos[2]!, layout.Rot)
      );
    }
    return result;
  }

  static isValidFurnitureList(furnitureList: readonly DormFurniture[], gameData: GameData): boolean {
    if (furnitureList.length > 1000) return false;
    for (const furniture of furnitureList) {
      if (furniture.furnitureId <= 0) return false;
      if (!gameData.dormFurnitureDataTable.get(furniture.furnitureId)) return false;
    }
    return true;
  }

  saveFurnitureLayout(roomId: number, furnitureList: DormFurniture[], buildId: number): number | null {
    if (!this.isRoomUnlocked(roomId)) return null;

    const roomData = this.host.gameData.dormRoomDataTable.get(roomId);
    if (!roomData || !DormManager.isValidFurnitureList(furnitureList, this.host.gameData)) {
      return null;
    }

    const now = getCurrentServerTime();

    if (buildId === 0) {
      const room = this.getOrCreateRoom(roomId);
      if (!room) return null;

      room.furnitureList = [...furnitureList];
      this.queueSave = true;

      const placedFurniture = new Set<number>();
      for (const furniture of furnitureList) {
        if (!placedFurniture.has(furniture.furnitureId)) {
          placedFurniture.add(furniture.furnitureId);
          this.host.trigger(QuestCondition.DormPlaceFurniture, 1, furniture.furnitureId);
        }
      }
      this.host.trigger(QuestCondition.DormSaveRoom, 1, roomId);
      return 0;
    }

    if (buildId < 1 || buildId > DORM_DEFAULT_PRESET_NUM) return null;

    let preset = this.presets.get(buildId);
    if (!preset) {
      if (this.presets.size >= DORM_DEFAULT_PRESET_NUM) return null;
      preset = new DormPreset(buildId, roomData.RoomType, now);
      this.presets.set(buildId, preset);
    } else {
      preset.createTime = now;
      preset.dormType = roomData.RoomType;
    }

    preset.furnitureList = [...furnitureList];
    this.queueSave = true;
    return now;
  }

  deletePreset(buildId: number): boolean {
    if (!this.presets.delete(buildId)) return false;
    this.queueSave = true;
    return true;
  }

  renamePreset(buildId: number, name: string): boolean {
    if (name.length > DORM_MAX_NAME_LENGTH) return false;
    const preset = this.presets.get(buildId);
    if (!preset) return false;
    preset.buildName = name;
    this.queueSave = true;
    return true;
  }

  renameRoom(roomId: number, name: string): boolean {
    if (name.length > DORM_MAX_NAME_LENGTH) return false;
    const now = getCurrentServerTime();

    if (roomId === 0) {
      if (now < this.dormNameRestTime + DORM_NAME_RESET_TIME_LIMIT) return false;
      this.dormName = name;
      this.dormNameRestTime = now;
      this.queueSave = true;
      return true;
    }

    if (!this.isRoomUnlocked(roomId)) return false;
    const room = this.getOrCreateRoom(roomId);
    if (!room || now < room.restNameTime + DORM_NAME_RESET_TIME_LIMIT) return false;

    room.roomName = name;
    room.restNameTime = now;
    this.queueSave = true;
    return true;
  }

  setRoomBgm(roomId: number, discId: number): boolean {
    if (discId < 0 || !this.isRoomUnlocked(roomId)) return false;
    const room = this.getOrCreateRoom(roomId);
    if (!room) return false;
    room.discId = discId;
    this.queueSave = true;
    return true;
  }

  setRoomScene(roomId: number, sceneId: number): boolean {
    if (sceneId < 0 || !this.isRoomUnlocked(roomId)) return false;
    const roomData = this.host.gameData.dormRoomDataTable.get(roomId);

    if (sceneId !== 0) {
      if (!this.host.gameData.dormRoomSceneDataTable.get(sceneId)) return false;
      if (!roomData || roomData.SceneRes !== sceneId) {
        if (this.host.getItemCount(sceneId) <= 0) return false;
      }
    }

    const room = this.getOrCreateRoom(roomId);
    if (!room) return false;
    room.roomScene = sceneId;
    this.queueSave = true;
    return true;
  }

  updateInvitationRoles(roomId: number, roleIds: readonly number[]): boolean {
    if (!this.isRoomUnlocked(roomId)) return false;

    const roomData = this.host.gameData.dormRoomDataTable.get(roomId);
    const room = this.getOrCreateRoom(roomId);
    if (!roomData || !room) return false;

    const requested = new Set<number>();
    for (const roleId of roleIds) {
      const roleData = this.host.gameData.dormRoleDataTable.get(roleId);
      if (!roleData) return false;
      if (roleData.RoleType === 1 && !this.host.getCharacterById(roleId)) return false;
      requested.add(roleId);
    }

    const newRoles: DormRole[] = [];
    for (const role of room.roleList) {
      const roleData = this.host.gameData.dormRoleDataTable.get(role.roleId);
      if (role.isInvitationRole && roleData && roleData.RoleType === 2) {
        newRoles.push(role);
      }
    }

    const existing = new Set(newRoles.map((r) => r.roleId));
    for (const roleId of requested) {
      if (existing.has(roleId)) continue;
      const role = new DormRole(roleId);
      role.isVisit = true;
      role.isInvitationRole = false;
      newRoles.push(role);
    }

    if (newRoles.length > roomData.RoleNum) return false;

    room.roleList = newRoles;

    for (const other of this.rooms.values()) {
      if (other.dormRoomId === roomId) continue;
      other.roleList = other.roleList.filter((role) => !requested.has(role.roleId));
    }

    this.queueSave = true;
    return true;
  }

  // Interactions

  hasInteracted(roleId: number): boolean {
    this.resetDailies();
    return this.dailyInteractionRoleIds.has(roleId);
  }

  getDailyInteractionCount(): number {
    this.resetDailies();
    return this.dailyInteractionRoleIds.size;
  }

  addInteractionRole(roleId: number): void {
    if (!this.dailyInteractionRoleIds.has(roleId)) {
      this.dailyInteractionRoleIds.add(roleId);
      this.queueSave = true;
    }
  }

  isParticipatingInRoom(roomId: number, roleId: number): boolean {
    const room = this.rooms.get(roomId);
    if (!room) return false;
    return room.roleList.some((r) => r.roleId === roleId);
  }

  interactRole(character: GameCharacter, roleId: number, change: PlayerChangeInfo): number {
    character.addAffinityExp(DORM_ROLE_FAVORABILITY, change);
    const dropItemId = DropPkgDef.getRandomDrop(DORM_ROLE_INTERACTION_DROP_ID, this.host.gameData);
    if (dropItemId > 0) {
      this.host.addItem(dropItemId, 1, change);
    }
    this.addInteractionRole(roleId);
    this.interactionTotal++;
    this.queueSave = true;
    this.host.trigger(QuestCondition.DormRoleInteractionReward, 1);
    return dropItemId;
  }

  interactRoles(interactions: readonly RoleInteraction[]): DormRoleInteractionResult | null {
    const change = new PlayerChangeInfo();
    const results: DormRoleInteraction[] = [];
    const processed = new Set<number>();

    for (const interaction of interactions) {
      const roomId = interaction.DormRoomId;
      const roleId = interaction.RoleId;

      if (roleId <= 0 || processed.has(roleId)) continue;
      processed.add(roleId);
      if (!this.isRoomUnlocked(roomId) || !this.isParticipatingInRoom(roomId, roleId)) continue;
      if (this.getDailyInteractionCount() >= DORM_ROLE_INTERACTION_MAX_NUM) break;
      if (this.hasInteracted(roleId)) continue;

      const character = this.host.getCharacterById(roleId);
      if (!character) continue;

      const dropItemId = this.interactRole(character, roleId, change);
      if (dropItemId < 0) continue;

      results.push({ character, itemId: dropItemId });
    }

    if (results.length === 0) return null;
    return new DormRoleInteractionResult(change, results);
  }

  // Affinity gifts

  getDailyGiftTotal(): number {
    return this.dailyAffinityGiftTotal;
  }

  getDailyGiftCount(roleId: number): number {
    return this.dailyAffinityGiftCounts.get(roleId) ?? 0;
  }

  addGift(roleId: number, count: number): void {
    this.dailyAffinityGiftCounts.set(roleId, this.getDailyGiftCount(roleId) + count);
    this.dailyAffinityGiftTotal += count;
    this.queueSave = true;
  }

  sendAffinityGift(character: GameCharacter, roomId: number, items: ItemParamMap): PlayerChangeInfo | null {
    if (!this.isRoomUnlocked(roomId) || items.size === 0) return null;

    const charId = character.charId;
    let giftCount = 0;
    for (const [, qty] of items.entries()) {
      if (qty <= 0) return null;
      giftCount += qty;
      if (giftCount > DORM_ROLE_AFFINITY_GIFT_MAX_NUM) return null;
    }

    if (this.getDailyGiftCount(charId) > 0) return null;
    if (this.getDailyGiftTotal() + giftCount > DORM_ROLE_AFFINITY_GIFT_MAX_NUM) return null;

    const change = character.sendGift(items);
    if (!change) return null;

    this.addGift(charId, giftCount);
    this.host.trigger(QuestCondition.DormSendGift, giftCount);
    return change;
  }

  // Blocks

  convertBlocks(count: number): PlayerChangeInfo | null {
    if (count <= 0 || count > Math.trunc(INT32_MAX / DORM_BLOCKS_CONVERT_PROP)) return null;
    if (!this.host.hasItem(STELLANITE_DUST_ITEM_ID, count)) return null;

    const change = new PlayerChangeInfo();
    this.host.removeItem(STELLANITE_DUST_ITEM_ID, count, change);
    this.host.addItem(DORM_FURNITURE_COIN_ID, count * DORM_BLOCKS_CONVERT_PROP, change);
    return change;
  }

  // Rewards

  getClaimableRewardIds(): Set<number> {
    const result = new Set<number>();
    const unlocked = this.getUnlockedRoomIds();
    for (const reward of this.host.gameData.dormRewardDataTable) {
      if (this.receivedRewardIds.has(reward.Id)) continue;
      if (reward.isUnlocked(unlocked)) {
        result.add(reward.Id);
      }
    }
    return result;
  }

  isLayoutRewardClaimable(totalFurniture: ItemParamMap, layoutId: number): boolean {
    const data = this.host.gameData.dormLayoutRewardDataTable.get(layoutId);
    if (!data || data.RewardId1 <= 0 || data.Qty1 <= 0) return false;

    for (let i = 1; i <= data.FurnitureCount; i++) {
      const layout = this.host.gameData.dormRoomLayoutDataTable.get(layoutId * 100 + i);
      if (!layout) continue;

      let required = 0;
      for (let j = 1; j <= data.FurnitureCount; j++) {
        const other = this.host.gameData.dormRoomLayoutDataTable.get(layoutId * 100 + j);
        if (other && other.FurnitureId === layout.FurnitureId) required++;
      }

      if (totalFurniture.get(layout.FurnitureId) < required) return false;
    }
    return true;
  }

  receiveLayoutRewards(layoutIds: readonly number[]): PlayerChangeInfo | null {
    const rewards = new ItemParamMap();
    let received = false;

    const totalFurniture = new ItemParamMap();
    for (const [id, count] of this.furnitureCollection.entries()) {
      totalFurniture.set(id, count);
    }
    for (const room of this.rooms.values()) {
      for (const furniture of room.furnitureList) {
        totalFurniture.add(furniture.furnitureId, 1);
      }
    }

    for (const layoutId of layoutIds) {
      if (this.receivedLayoutRewardIds.has(layoutId)) continue;
      if (!this.isLayoutRewardClaimable(totalFurniture, layoutId)) continue;

      const data = this.host.gameData.dormLayoutRewardDataTable.get(layoutId);
      if (!data) continue;

      rewards.add(data.RewardId1, data.Qty1);
      this.receivedLayoutRewardIds.add(layoutId);
      received = true;
    }

    if (!received) return null;
    this.queueSave = true;
    return this.host.addItems(rewards);
  }

  receiveRewards(rewardIds: readonly number[]): PlayerChangeInfo | null {
    const unlocked = this.getUnlockedRoomIds();
    const rewards = new ItemParamMap();
    let received = false;

    for (const rewardId of rewardIds) {
      if (this.receivedRewardIds.has(rewardId)) continue;
      const data = this.host.gameData.dormRewardDataTable.get(rewardId);
      if (!data || !data.isUnlocked(unlocked)) continue;

      const itemId = DropPkgDef.getRandomDrop(data.DropId, this.host.gameData);
      if (itemId <= 0) continue;

      rewards.add(itemId, 1);
      this.receivedRewardIds.add(rewardId);
      received = true;
    }

    if (!received) return null;

    // Energy soda
    rewards.add(81002, 1);
    this.queueSave = true;
    this.rewardClaimTotal++;
    this.host.trigger(QuestCondition.DormDailyReceiveReward, 1);
    return this.host.addItems(rewards);
  }

  getCollectionValue(): number {
    let total = 0;
    for (const [id, qty] of this.furnitureCollection.entries()) {
      if (qty <= 0) continue;
      const furniture = this.host.gameData.dormFurnitureDataTable.get(id);
      if (furniture) total += furniture.CollectionValue;
    }
    return total;
  }

  receiveAchievements(achievementIds: readonly number[]): AchievementComplete | null {
    const collectionValue = this.getCollectionValue();
    const change = new PlayerChangeInfo();
    const rewards = new ItemParamMap();
    const list = [];
    let completed = false;

    for (const achievementId of achievementIds) {
      if (this.completedAchievements.has(achievementId)) continue;
      const data = this.host.gameData.dormAchievementDataTable.get(achievementId);
      if (!data || data.CompleteCond !== 1) continue;

      const required = data.CompleteParams[0] ?? 0;
      if (collectionValue < required) continue;

      const completeTime = getCurrentServerTime();
      this.completedAchievements.set(achievementId, completeTime);

      if (data.Tid1 > 0 && data.Qty1 > 0) rewards.add(data.Tid1, data.Qty1);
      if (data.Tid2 > 0 && data.Qty2 > 0) rewards.add(data.Tid2, data.Qty2);
      if (data.Tid3 > 0 && data.Qty3 > 0) rewards.add(data.Tid3, data.Qty3);

      list.push(
        create(AchievementInfoSchema, {
          AchievementId: achievementId,
          CompleteTime: BigInt(completeTime),
        })
      );
      completed = true;
    }

    if (!completed) return null;

    this.host.addItems(rewards, change);
    this.queueSave = true;
    return create(AchievementCompleteSchema, {
      AchievementList: list,
      ChangeInfo: change.toProto(),
    });
  }

  // Quests

  initQuests(): boolean {
    let changed = false;
    if (this.questGroup <= 0 && this.questGroupState === 0) {
      const firstGroupId = this.getFirstQuestGroupId();
      if (firstGroupId <= 0) return false;
      this.questGroup = firstGroupId;
      this.questGroupState = 0;
      changed = true;
    }
    if (this.questGroup > 0 && this.addQuestGroup(this.questGroup)) {
      changed = true;
    }
    return changed;
  }

  private addQuestGroup(groupId: number): boolean {
    let changed = false;
    for (const data of this.host.gameData.dormQuestDataTable) {
      if (data.DormQuestGroup !== groupId) continue;
      if (this.host.getQuest(QuestType.Dorm, data.Id)) continue;

      const quest = this.host.addQuest(new GameQuest(data));
      const progress = this.getQuestProgress(data);
      if (progress > 0) {
        quest.setProgress(progress);
      }
      this.host.syncQuest(quest);
      changed = true;
    }

    if (changed) {
      this.host.saveQuests();
      this.queueSave = true;
    }
    return changed;
  }

  private getQuestProgress(data: DormQuestDef): number {
    const params = data.getCompleteCondParams();
    const goal = Math.max(params[0] ?? 0, 0);
    const param = params[1] ?? 0;
    const cond = data.getCompleteCond();

    if (cond === QuestCondition.DormUnlockRoom) {
      return this.isRoomUnlocked(param) ? goal : 0;
    }
    if (cond === QuestCondition.DormPlaceFurniture) {
      return this.isFurniturePlaced(param) ? goal : 0;
    }
    if (cond === QuestCondition.DormFurnitureCollect) {
      return Math.min(this.getDistinctFurnitureCount(), goal);
    }
    if (cond === QuestCondition.DormRoleInteractionReward) {
      return Math.min(this.interactionTotal, goal);
    }
    if (cond === QuestCondition.DormDailyReceiveReward) {
      return Math.min(this.rewardClaimTotal, goal);
    }
    return 0;
  }

  getDistinctFurnitureCount(): number {
    let count = 0;
    for (const qty of this.furnitureCollection.values()) {
      if (qty > 0) count++;
    }
    return count;
  }

  isFurniturePlaced(furnitureId: number): boolean {
    if (furnitureId <= 0) return false;
    for (const room of this.rooms.values()) {
      if (room.furnitureList.some((f) => f.furnitureId === furnitureId)) return true;
    }
    return false;
  }

  private getFirstQuestGroupId(): number {
    let firstId = 0;
    for (const group of this.host.gameData.dormQuestGroupDataTable) {
      if (group.PreGroup !== 0) continue;
      if (firstId === 0 || group.Id < firstId) firstId = group.Id;
    }
    return firstId;
  }

  private getNextQuestGroupId(groupId: number): number {
    let nextId = 0;
    for (const group of this.host.gameData.dormQuestGroupDataTable) {
      if (group.PreGroup !== groupId) continue;
      if (nextId === 0 || group.Id < nextId) nextId = group.Id;
    }
    return nextId;
  }

  receiveQuestRewards(type: number, id: number): PlayerChangeInfo | null {
    if (type === 1) {
      return this.receiveQuestGroupReward(id);
    }
    return this.receiveQuestReward(id);
  }

  private receiveQuestReward(questId: number): PlayerChangeInfo | null {
    const claimList: DormQuestDef[] = [];

    if (questId > 0) {
      const data = this.host.gameData.dormQuestDataTable.get(questId);
      if (data && data.DormQuestGroup === this.questGroup) {
        const quest = this.host.getQuest(QuestType.Dorm, questId);
        if (quest?.canClaim()) claimList.push(data);
      }
    } else {
      for (const data of this.host.gameData.dormQuestDataTable) {
        if (data.DormQuestGroup !== this.questGroup) continue;
        const quest = this.host.getQuest(QuestType.Dorm, data.Id);
        if (quest?.canClaim()) claimList.push(data);
      }
    }

    if (claimList.length === 0) return null;

    const rewards = new ItemParamMap();
    for (const data of claimList) {
      const quest = this.host.getQuest(QuestType.Dorm, data.Id);
      if (!quest) continue;
      rewards.add(data.rewards);
      quest.claimed = true;
      this.host.saveQuest(quest);
      this.host.syncQuest(quest);
    }

    return this.host.addItems(rewards);
  }

  private receiveQuestGroupReward(groupId: number): PlayerChangeInfo | null {
    if (groupId <= 0 || groupId !== this.questGroup || this.questGroupState !== 0) return null;
    const groupData = this.host.gameData.dormQuestGroupDataTable.get(groupId);
    if (!groupData) return null;

    for (const data of this.host.gameData.dormQuestDataTable) {
      if (data.DormQuestGroup !== groupId) continue;
      const quest = this.host.getQuest(QuestType.Dorm, data.Id);
      if (!quest || !quest.claimed) return null;
    }

    const nextGroupId = this.getNextQuestGroupId(groupId);
    if (nextGroupId > 0) {
      this.questGroup = nextGroupId;
      this.questGroupState = 0;
      this.addQuestGroup(nextGroupId);
    } else {
      this.questGroup = 0;
      this.questGroupState = 1;
    }

    this.queueSave = true;
    return this.host.addItems(groupData.rewards);
  }

  // Social

  hasLikedFriend(uid: number): boolean {
    return this.likedFriendUids.has(uid);
  }

  addLikedFriend(uid: number): void {
    this.likedFriendUids.add(uid);
    this.queueSave = true;
  }

  addLike(): void {
    this.likeNum++;
    this.queueSave = true;
  }

  recordVisit(visitorUid: number): void {
    if (!this.dailyVisitorUids.has(visitorUid)) {
      this.dailyVisitorUids.add(visitorUid);
      this.visitTotalNum++;
      this.dayVisitNum = this.dailyVisitorUids.size;
      this.queueSave = true;
    }
  }

  getFriendDorm(uid: number): Promise<DormManager | null> {
    return this.host.getFriendDorm(uid);
  }

  // Proto

  toProto(): DormInfoListResp {
    const sortedRooms = [...this.getUnlockedRoomIds()].sort((a, b) => a - b);
    const dormList = [];
    for (const roomId of sortedRooms) {
      const room = this.getOrCreateRoom(roomId);
      if (room) dormList.push(room.toProto());
    }

    const rewardIds = [...this.getClaimableRewardIds()].sort((a, b) => a - b);
    const achievementList = [...this.completedAchievements.entries()].map(([AchievementId, CompleteTime]) =>
      create(AchievementInfoSchema, { AchievementId, CompleteTime: BigInt(CompleteTime) })
    );
    const roleSkinList = [...this.roleSkins.entries()].map(([RoleId, SkinId]) =>
      create(DormRoleSkinSchema, { RoleId, SkinId })
    );

    const dormInfo = create(DormInfoDataSchema, {
      DormName: this.dormName,
      LikeNum: this.likeNum,
      DayVisitNum: this.dayVisitNum,
      VisitTotalNum: this.visitTotalNum,
      RestNameTime: BigInt(this.dormNameRestTime),
      TaskGroup: create(UI32VSchema, { Value: this.questGroupState, Version: this.questGroup }),
      rewardIds: rewardIds,
      AchievementList: achievementList,
      ...(this.defaultRoomId > 0 ? { DefaultRoomId: this.defaultRoomId } : {}),
      RoleSkinList: roleSkinList,
    });

    const affinityGiftRoleInfos = [...this.dailyAffinityGiftCounts.entries()].map(([RoleId, SendGiftCnt]) =>
      create(DormAffinityGiftInfoSchema, { RoleId, SendGiftCnt })
    );

    return create(DormInfoListRespSchema, {
      DormList: dormList,
      DormInfo: dormInfo,
      ReceivedRewardIds: [...this.receivedLayoutRewardIds],
      InteractionRoleIds: [...this.dailyInteractionRoleIds],
      AffinityGiftRoleInfos: affinityGiftRoleInfos,
    });
  }

  getDormHotProto(): DormHot {
    const newbies = [...this.newbieInfo.entries()].map(([GroupId, StepId]) =>
      create(NewbieInfoSchema, { GroupId, StepId })
    );
    return create(DormHotSchema, {
      CollectionValue: this.getCollectionValue(),
      Newbies: newbies,
    });
  }
}
