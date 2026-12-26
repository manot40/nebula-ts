import type { GameDoc } from '@nebula/model';
import {
  VITA_ENERGY_ITEM_ID,
  VITA_ENERGY_MAX,
  VITA_ENERGY_PURCHASE_CURRENCY_ID,
  VITA_ENERGY_PURCHASE_PRICE,
  VITA_ENERGY_PURCHASE_VALUE,
} from '@nebula/shared';
import type { PlayerChangeInfo } from '../player/player-change-info';
import { StarTowerVitaProject } from './star-tower-vita-project';

export interface StarTowerVitaHost {
  readonly uid: number;
  getResourceCount(itemId: number): number;
  hasItem(itemId: number, count: number): boolean;
  addItem(itemId: number, count: number, change?: PlayerChangeInfo): PlayerChangeInfo;
  removeItem(itemId: number, count: number, change?: PlayerChangeInfo): PlayerChangeInfo;
  saveProgressField(path: string, value: unknown): void;
}

/** Ported from emu.nebula.game.tower.StarTowerVitaData. */
export class StarTowerVitaData {
  selectedProjectId = 1;
  projects = new Map<number, StarTowerVitaProject>();

  constructor(private readonly host: StarTowerVitaHost) {}

  getProject(id: number): StarTowerVitaProject | undefined {
    return this.projects.get(id);
  }

  putProject(project: StarTowerVitaProject): void {
    this.projects.set(project.id, project);
    this.host.saveProgressField(`towerVitaData.projects.${project.id}`, project.toDocument());
  }

  getSelectedProjectId(): number {
    return this.selectedProjectId > 0 ? this.selectedProjectId : 1;
  }

  setSelectedProjectId(id: number): void {
    this.selectedProjectId = id;
    this.host.saveProgressField('towerVitaData.selectedProjectId', id);
  }

  getEnergy(): number {
    return this.host.getResourceCount(VITA_ENERGY_ITEM_ID);
  }

  addEnergy(amount: number, change?: PlayerChangeInfo): number {
    if (amount <= 0) return 0;
    const gain = Math.min(amount, VITA_ENERGY_MAX - this.getEnergy());
    if (gain <= 0) return 0;
    this.host.addItem(VITA_ENERGY_ITEM_ID, gain, change);
    return gain;
  }

  buyEnergy(count: number): PlayerChangeInfo | null {
    if (count <= 0) return null;
    const cost = VITA_ENERGY_PURCHASE_PRICE * count;
    if (!this.host.hasItem(VITA_ENERGY_PURCHASE_CURRENCY_ID, cost)) return null;
    if (this.getEnergy() >= VITA_ENERGY_MAX) return null;

    const change = this.host.removeItem(VITA_ENERGY_PURCHASE_CURRENCY_ID, cost);
    this.host.addItem(VITA_ENERGY_ITEM_ID, VITA_ENERGY_PURCHASE_VALUE * count, change);
    change.success = true;
    return change;
  }

  loadFromDocument(raw: unknown): void {
    this.selectedProjectId = 1;
    this.projects.clear();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
    const doc = raw as GameDoc;
    if (typeof doc.selectedProjectId === 'number' && doc.selectedProjectId > 0) {
      this.selectedProjectId = doc.selectedProjectId;
    }
    if (doc.projects && typeof doc.projects === 'object' && !Array.isArray(doc.projects)) {
      for (const [k, v] of Object.entries(doc.projects as GameDoc)) {
        if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
        const proj = StarTowerVitaProject.fromDocument(v as GameDoc);
        this.projects.set(Number(k), proj);
      }
    }
  }

  toDocument(): GameDoc {
    const projects: GameDoc = {};
    for (const [k, v] of this.projects.entries()) {
      projects[String(k)] = v.toDocument();
    }
    return {
      selectedProjectId: this.selectedProjectId,
      projects,
    };
  }
}
