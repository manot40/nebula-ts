import { create } from '@bufbuild/protobuf';
import type { StarTowerEventDef, StarTowerStageDef } from '@nebula/model';
import {
  StarTowerRoomDataSchema,
  StarTowerRoomSchema,
  type InteractEnterReq,
  type StarTowerRoom,
  type StarTowerRoomCase,
} from '@nebula/proto/gen/PublicStarTower_pb';
import type { StarTowerApplyReq } from '@nebula/proto/gen/StarTowerApply_pb';
import { TOWER_EVENTS_IDS, randomElement } from '@nebula/shared';
import type { StarTowerGame } from '../star-tower-game';
import type { StarTowerModifiers } from '../star-tower-modifiers';
import { CaseType } from '../cases/case-type';
import type { StarTowerBaseCase } from '../cases/star-tower-base-case';
import { StarTowerNpcEventCase } from '../cases/star-tower-npc-event-case';
import { StarTowerSyncHPCase } from '../cases/star-tower-sync-hp-case';
import type { RoomType } from './room-type';

/** Ported from emu.nebula.game.tower.room.StarTowerBaseRoom. */
export class StarTowerBaseRoom {
  mapId = 0;
  mapTableId = 0;
  mapParam = '';
  paramId = 0;

  lastCaseId = 0;
  readonly cases = new Map<number, StarTowerBaseCase>();
  hasDoor = false;

  constructor(
    public readonly game: StarTowerGame,
    public readonly stage: StarTowerStageDef
  ) {}

  getType(): RoomType {
    return this.stage.roomType ?? (0 as RoomType);
  }

  getModifiers(): StarTowerModifiers {
    return this.game.modifiers;
  }

  createExit(): StarTowerBaseCase | null {
    return this.game.createExit();
  }

  setMapInfo(req: StarTowerApplyReq | InteractEnterReq): void {
    this.mapId = req.MapId;
    this.mapTableId = req.MapTableId;
    this.mapParam = req.MapParam;
    this.paramId = req.ParamId;
  }

  private getRandomEvent(): StarTowerEventDef | undefined {
    const list: StarTowerEventDef[] = [];
    for (const id of TOWER_EVENTS_IDS) {
      const def = this.game.manager.host.gameData.starTowerEventDataTable.get(id);
      if (def) list.push(def);
    }
    if (list.length === 0) return undefined;
    return randomElement(list);
  }

  createNpcEvent(): StarTowerBaseCase | null {
    const event = this.getRandomEvent();
    if (!event) return null;
    const npcId = randomElement(event.RelatedNPCs);
    if (npcId === undefined) return null;
    return new StarTowerNpcEventCase(npcId, event);
  }

  getNextCaseId(): number {
    return ++this.lastCaseId;
  }

  getCase(id: number): StarTowerBaseCase | undefined {
    return this.cases.get(id);
  }

  addCase(towerCase: StarTowerBaseCase | null, outCases?: StarTowerRoomCase[]): StarTowerBaseCase | null {
    if (!towerCase) return null;
    towerCase.register(this);
    this.cases.set(towerCase.id, towerCase);
    if (outCases) outCases.push(towerCase.toProto());
    if (towerCase.getType() === CaseType.OpenDoor) {
      this.hasDoor = true;
    }
    return towerCase;
  }

  onEnter(): void {
    this.addCase(new StarTowerSyncHPCase());
    this.createExit();
  }

  toProto(): StarTowerRoom {
    return create(StarTowerRoomSchema, {
      Data: create(StarTowerRoomDataSchema, {
        Floor: this.game.floorCount,
        MapId: this.mapId,
        RoomType: this.getType(),
        MapTableId: this.mapTableId,
        ...(this.mapParam.length > 0 ? { MapParam: this.mapParam } : {}),
        ...(this.paramId !== 0 ? { ParamId: this.paramId } : {}),
      }),
      Cases: [...this.cases.values()].map((c) => c.toProto()),
    });
  }
}
