import { create } from '@bufbuild/protobuf';
import { QuestCondition, type ActivityDef, type GameDoc, type MiningQuestDef } from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import {
  ActivityMiningApplyRespSchema,
  type ActivityMiningApplyResp,
} from '@nebula/proto/gen/ActivityMiningApply_pb';
import {
  ActivityMiningDigRespSchema,
  type ActivityMiningDigResp,
} from '@nebula/proto/gen/ActivityMiningDig_pb';
import {
  ActivityMiningMoveToNextLayerRespSchema,
  type ActivityMiningMoveToNextLayerResp,
} from '@nebula/proto/gen/ActivityMiningMoveToNextLayer_pb';
import { ActivityMiningEnterLayerNotifySchema } from '@nebula/proto/gen/Notify_pb';
import {
  MiningChangeInfoSchema,
  MiningGridSchema,
  MiningGridType,
  MiningLayerSchema,
  MiningMapSchema,
  MiningProcessSchema,
  MiningTreasureSchema,
} from '@nebula/proto/gen/PublicMining_pb';
import { ActivityMiningSchema, ActivityQuestSchema, QuestProgressSchema } from '@nebula/proto/gen/Public_pb';
import type { ActivityManager } from '../activity-manager';
import { GameActivity } from '../game-activity';
import { PlayerChangeInfo } from '../../player/player-change-info';
import { num, toIntSet } from '../../doc';

interface MiningGridState {
  id: number;
  posIndex: number;
  gridType: number;
  marked: boolean;
}

interface MiningTreasureState {
  id: number;
  posIndex: number[];
  received: boolean;
}

const GRID_COUNT = 21;

export class MiningActivity extends GameActivity {
  readonly activityKind = 'MiningActivity';
  layer = 1;
  score = 0;
  mapId = 0;
  grids: MiningGridState[] = [];
  treasures: MiningTreasureState[] = [];
  claimedStories = new Set<number>();
  claimedQuests = new Set<number>();
  loginDays = 1;
  energyConsumed = 0;

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
  }

  private getMaxLayer(): number {
    const control = this.manager.host.gameData.miningControlDataTable.get(this.id);
    return control && control.ConfigMaxLayer > 0 ? control.ConfigMaxLayer : 20;
  }

  private getActivityQuests(): MiningQuestDef[] {
    const out: MiningQuestDef[] = [];
    for (const q of this.manager.host.gameData.miningQuestDataTable) {
      if (q.ActivityId === this.id) out.push(q);
    }
    return out;
  }

  private getQuestProgress(q: MiningQuestDef): { cur: number; max: number } {
    switch (q.CompleteCond) {
      case QuestCondition.LoginTotal:
        return { cur: this.loginDays, max: q.condParams[0] ?? 1 };
      case QuestCondition.EnergyDeplete:
        return { cur: this.energyConsumed, max: q.condParams[0] ?? 1 };
      case QuestCondition.ActivityScore:
        return { cur: this.score, max: q.condParams[1] ?? q.condParams[0] ?? 1 };
      default:
        return { cur: 0, max: q.condParams[0] ?? 1 };
    }
  }

  private toQuestProto(q: MiningQuestDef) {
    const claimed = this.claimedQuests.has(q.Id);
    const { cur, max } = this.getQuestProgress(q);
    const done = claimed || cur >= max;
    return create(ActivityQuestSchema, {
      ActivityId: this.id,
      Id: q.Id,
      Status: claimed ? 2 : done ? 1 : 0,
      Progress: [
        create(QuestProgressSchema, {
          Cur: claimed ? max : Math.min(cur, max),
          Max: max,
        }),
      ],
    });
  }

  private notifyQuestsByCond(cond: number): void {
    if (!this.manager.host.hasSession()) return;
    for (const q of this.getActivityQuests()) {
      if (q.CompleteCond === cond && !this.claimedQuests.has(q.Id)) {
        this.manager.host.addNextPackage(
          NetMsgId.activity_quest_change_notify,
          ActivityQuestSchema,
          this.toQuestProto(q)
        );
      }
    }
  }

  private ensureLayer(): boolean {
    if (this.grids.length === GRID_COUNT && this.treasures.length > 0) return false;
    this.generateLayer();
    return true;
  }

  // shortcut: uses MiningDemoConfig templates deterministically without MiningSupport skill rolls or server-only layer configs.
  private generateLayer(): void {
    const gd = this.manager.host.gameData;
    const demos = [...gd.miningDemoConfigDataTable].sort((a, b) => a.Id - b.Id);
    const cfg = demos.length > 0 ? demos[(this.layer - 1) % demos.length]! : null;
    this.mapId = cfg?.Id ?? this.layer;

    this.grids = [];
    for (let i = 0; i < GRID_COUNT; i++) {
      this.grids.push({
        id: i + 1,
        posIndex: i,
        gridType: cfg?.GridList[i] ?? MiningGridType.Normal,
        marked: false,
      });
    }

    this.treasures = [];
    if (!cfg) return;

    const actTreasures = [...gd.miningTreasureDataTable]
      .filter((t) => t.ActivityId === this.id)
      .sort((a, b) => a.Id - b.Id);
    if (actTreasures.length === 0) return;

    const indexGroups = [cfg.RewardAIndex, cfg.RewardBIndex, cfg.RewardCIndex];
    const usedTreasureIds = new Set<number>();

    for (let i = 0; i < indexGroups.length; i++) {
      const cells = indexGroups[i]!;
      if (cells.length === 0) continue;
      const desiredType = cfg.RewardList[i] ?? i + 1;
      const byType = actTreasures.filter((t) => t.MiningItemType === desiredType);
      const pool = byType.length > 0 ? byType : actTreasures;

      let chosen = pool[(this.layer - 1 + i) % pool.length]!;
      if (usedTreasureIds.has(chosen.Id)) {
        const alt =
          pool.find((t) => !usedTreasureIds.has(t.Id)) ??
          actTreasures.find((t) => !usedTreasureIds.has(t.Id));
        if (alt) chosen = alt;
      }
      usedTreasureIds.add(chosen.Id);

      this.treasures.push({
        id: chosen.Id,
        posIndex: cells.map((idx) => idx - 1),
        received: false,
      });
    }
  }

  private toGridProto(g: MiningGridState) {
    return create(MiningGridSchema, {
      Id: g.id,
      PosIndex: g.posIndex,
      GridType: g.gridType as MiningGridType,
      Marked: g.marked,
    });
  }

  private toLayerProto() {
    return create(MiningLayerSchema, {
      Layer: this.layer,
      Map: create(MiningMapSchema, {
        Id: this.mapId,
        Grids: this.grids.map((g) => this.toGridProto(g)),
        Treasures: this.treasures.map((t) =>
          create(MiningTreasureSchema, {
            Id: t.id,
            PosIndex: [...t.posIndex],
            Received: t.received,
          })
        ),
      }),
      Supports: [],
    });
  }

  apply(): ActivityMiningApplyResp {
    if (this.ensureLayer()) this.save();
    return create(ActivityMiningApplyRespSchema, {
      Layer: this.toLayerProto(),
    });
  }

  dig(gridId: number): ActivityMiningDigResp | null {
    this.ensureLayer();
    const grid = this.grids.find((g) => g.id === gridId);
    if (!grid || grid.gridType <= MiningGridType.Destroyed) return null;

    const gd = this.manager.host.gameData;
    const control = gd.miningControlDataTable.get(this.id);
    const axeId = control?.DigConsumeItemId ?? 0;
    const change = new PlayerChangeInfo();

    if (axeId > 0) {
      if (!this.manager.host.hasItem(axeId, 1)) return null;
      this.manager.host.removeItem(axeId, 1, change);
    }

    grid.gridType = Math.max(MiningGridType.Destroyed, grid.gridType - 1);

    let scoreDelta = 0;
    const receivedTreasures: number[] = [];
    for (const t of this.treasures) {
      if (t.received) continue;
      const uncovered = t.posIndex.every(
        (pos) => (this.grids[pos]?.gridType ?? 0) === MiningGridType.Destroyed
      );
      if (uncovered) {
        t.received = true;
        receivedTreasures.push(t.id);
        const def = gd.miningTreasureDataTable.get(t.id);
        scoreDelta += def?.Score ?? 0;
      }
    }

    if (scoreDelta > 0) {
      this.score += scoreDelta;
    }

    if (grid.gridType === MiningGridType.Destroyed) {
      this.manager.host.trigger(QuestCondition.ActivityMiningDestroyGrid, 1, this.id, 0);
    }
    if (scoreDelta > 0) {
      this.manager.host.trigger(QuestCondition.ActivityScore, scoreDelta, this.id, 0);
      this.notifyQuestsByCond(QuestCondition.ActivityScore);
    }

    const allReceived = this.treasures.length > 0 && this.treasures.every((t) => t.received);
    if (allReceived && this.layer < this.getMaxLayer()) {
      this.layer += 1;
      this.generateLayer();
      this.manager.host.trigger(QuestCondition.ActivityMiningEnterLayer, 1, this.id, this.layer);
      if (this.manager.host.hasSession()) {
        this.manager.host.addNextPackage(
          NetMsgId.activity_mining_enter_layer_notify,
          ActivityMiningEnterLayerNotifySchema,
          create(ActivityMiningEnterLayerNotifySchema, { Layer: this.toLayerProto() })
        );
      }
    }

    this.save();
    return create(ActivityMiningDigRespSchema, {
      ChangeInfo: change.toProto(),
      MiningChangeInfo: create(MiningChangeInfoSchema, {
        Score: scoreDelta,
        Processes: [
          create(MiningProcessSchema, {
            EffectType: 1,
            EffectedGrids: [this.toGridProto(grid)],
          }),
        ],
        ReceivedTreasures: receivedTreasures,
      }),
    });
  }

  moveToNextLayer(): ActivityMiningMoveToNextLayerResp | null {
    this.ensureLayer();
    if (this.treasures.some((t) => !t.received)) return null;
    if (this.layer >= this.getMaxLayer()) return null;

    this.layer += 1;
    this.generateLayer();
    this.manager.host.trigger(QuestCondition.ActivityMiningEnterLayer, 1, this.id, this.layer);
    this.save();

    return create(ActivityMiningMoveToNextLayerRespSchema, {
      Layer: this.toLayerProto(),
    });
  }

  claimStory(storyId: number): PlayerChangeInfo | null {
    const def = this.manager.host.gameData.miningStoryDataTable.get(storyId);
    if (!def || def.ActivityId !== this.id) return null;
    if (this.claimedStories.has(storyId) || this.layer < def.UnlockLayer) return null;

    const change = new PlayerChangeInfo();
    this.claimedStories.add(storyId);
    if (def.Reward > 0 && def.RewardQty > 0) {
      this.manager.host.addItem(def.Reward, def.RewardQty, change);
    }
    this.save();
    return change;
  }

  claimQuest(questId: number, groupId: number): PlayerChangeInfo | null {
    const toClaim: MiningQuestDef[] = [];
    if (questId > 0) {
      const q = this.manager.host.gameData.miningQuestDataTable.get(questId);
      if (!q || q.ActivityId !== this.id || this.claimedQuests.has(q.Id)) return null;
      const { cur, max } = this.getQuestProgress(q);
      if (cur < max) return null;
      toClaim.push(q);
    } else {
      for (const q of this.getActivityQuests()) {
        if (groupId !== 0 && q.GroupId !== groupId) continue;
        if (this.claimedQuests.has(q.Id)) continue;
        const { cur, max } = this.getQuestProgress(q);
        if (cur >= max) toClaim.push(q);
      }
      if (toClaim.length === 0) return null;
    }

    const change = new PlayerChangeInfo();
    for (const q of toClaim) {
      this.claimedQuests.add(q.Id);
      if (q.RewardId > 0 && q.RewardQty > 0) {
        this.manager.host.addItem(q.RewardId, q.RewardQty, change);
      }
    }
    this.save();
    return change;
  }

  override trigger(condition: number, progress: number, _param1: number, _param2: number): void {
    if (condition !== QuestCondition.EnergyDeplete || progress <= 0) return;
    this.energyConsumed += progress;
    this.notifyQuestsByCond(QuestCondition.EnergyDeplete);
    this.save();
  }

  onDailyReset(): void {
    this.loginDays += 1;
    this.notifyQuestsByCond(QuestCondition.LoginTotal);
    this.save();
  }

  loadFromDocument(doc: GameDoc): void {
    this.layer = Math.max(1, num(doc.layer) || 1);
    this.score = num(doc.score);
    this.mapId = num(doc.mapId);
    this.loginDays = Math.max(1, num(doc.loginDays) || 1);
    this.energyConsumed = num(doc.energyConsumed);
    this.claimedStories = toIntSet(doc.claimedStories);
    this.claimedQuests = toIntSet(doc.claimedQuests);

    this.grids = [];
    if (Array.isArray(doc.grids)) {
      for (const raw of doc.grids) {
        if (raw && typeof raw === 'object') {
          const g = raw as GameDoc;
          this.grids.push({
            id: num(g.id),
            posIndex: num(g.posIndex),
            gridType: num(g.gridType),
            marked: g.marked === true,
          });
        }
      }
    }

    this.treasures = [];
    if (Array.isArray(doc.treasures)) {
      for (const raw of doc.treasures) {
        if (raw && typeof raw === 'object') {
          const t = raw as GameDoc;
          this.treasures.push({
            id: num(t.id),
            posIndex: Array.isArray(t.posIndex) ? t.posIndex.map((x) => num(x)) : [],
            received: t.received === true,
          });
        }
      }
    }
  }

  toDocument(): GameDoc {
    return {
      _t: this.activityKind,
      id: this.id,
      layer: this.layer,
      score: this.score,
      mapId: this.mapId,
      loginDays: this.loginDays,
      energyConsumed: this.energyConsumed,
      claimedStories: [...this.claimedStories],
      claimedQuests: [...this.claimedQuests],
      grids: this.grids.map((g) => ({ ...g })),
      treasures: this.treasures.map((t) => ({ id: t.id, posIndex: [...t.posIndex], received: t.received })),
    };
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    msg.Mining = create(ActivityMiningSchema, {
      ActivityId: this.id,
      Layer: this.layer,
      Score: this.score,
      Quests: this.getActivityQuests().map((q) => this.toQuestProto(q)),
    });
  }
}
