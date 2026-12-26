import { create } from '@bufbuild/protobuf';
import { QuestCondition, type GameData, type GameDoc, type NpcAffinityGroupDef } from '@nebula/model';
import { NPCAffinitySchema, type NPCAffinity } from '@nebula/proto/gen/Public_pb';

export interface StarTowerNpcHost {
  readonly gameData: GameData;
  trigger(condition: number, progress: number, param1: number, param2?: number): void;
  saveNpc(npc: StarTowerNpcData): void;
}

/** Ported from emu.nebula.game.tower.StarTowerNpcData. */
export class StarTowerNpcData {
  id: number;
  level = 0;
  affinity = 0;
  plotIds = new Set<number>();

  constructor(
    private readonly host: StarTowerNpcHost,
    id: number,
    skipSave = false
  ) {
    this.id = id;
    if (!skipSave) this.save();
  }

  static fromDocument(host: StarTowerNpcHost, doc: GameDoc): StarTowerNpcData {
    const id = typeof doc.id === 'number' ? doc.id : 0;
    const npc = new StarTowerNpcData(host, id, true);
    npc.level = typeof doc.level === 'number' ? doc.level : 0;
    npc.affinity = typeof doc.affinity === 'number' ? doc.affinity : 0;
    if (Array.isArray(doc.plotIds)) {
      for (const v of doc.plotIds) if (typeof v === 'number') npc.plotIds.add(v);
    }
    npc.refreshLevel();
    return npc;
  }

  private getAffinityGroupData(level: number): NpcAffinityGroupDef | undefined {
    const data = this.host.gameData.starTowerNpcDataTable.get(this.id);
    if (!data) return undefined;
    return this.host.gameData.npcAffinityGroupDataTable.get(data.AffinityGroupId * 100 + level);
  }

  private calculateLevel(): number {
    let level = this.level;
    let nextLevel = this.getAffinityGroupData(level + 1);
    while (nextLevel && nextLevel.AffinityValue > 0 && this.affinity >= nextLevel.AffinityValue) {
      level++;
      nextLevel = this.getAffinityGroupData(level + 1);
    }
    return level;
  }

  refreshLevel(): boolean {
    const next = this.calculateLevel();
    if (this.level === next) return false;
    this.level = next;
    return true;
  }

  getMaxAffinity(): number {
    let maxAffinity = 0;
    let level = 0;
    let data = this.getAffinityGroupData(level);
    while (data) {
      maxAffinity = Math.max(maxAffinity, data.AffinityValue);
      level++;
      data = this.getAffinityGroupData(level);
    }
    return maxAffinity;
  }

  addAffinity(amount: number): number {
    if (amount <= 0) return 0;
    const oldAffinity = this.affinity;
    const oldLevel = this.level;

    let newAffinity = this.affinity + amount;
    const maxAffinity = this.getMaxAffinity();
    if (maxAffinity > 0) newAffinity = Math.min(newAffinity, maxAffinity);

    this.affinity = newAffinity;
    this.refreshLevel();

    const change = this.affinity - oldAffinity;
    if (change > 0 || this.level !== oldLevel) {
      this.save();
    }
    if (this.level > oldLevel) {
      this.host.trigger(QuestCondition.NpcAffinityWithSpecificLevel, this.level - oldLevel, this.id, 0);
    }
    return change;
  }

  hasPlot(plotId: number): boolean {
    return this.plotIds.has(plotId);
  }

  addPlot(plotId: number): boolean {
    if (this.plotIds.has(plotId)) return false;
    this.plotIds.add(plotId);
    this.save();
    return true;
  }

  toProto(): NPCAffinity {
    return create(NPCAffinitySchema, {
      NPCId: this.id,
      Affinity: this.affinity,
      PlotIds: [...this.plotIds],
    });
  }

  toDocument(): GameDoc {
    return {
      id: this.id,
      level: this.level,
      affinity: this.affinity,
      plotIds: [...this.plotIds],
    };
  }

  save(): void {
    this.host.saveNpc(this);
  }
}
