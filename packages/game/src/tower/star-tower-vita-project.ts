import { create } from '@bufbuild/protobuf';
import type { GameDoc } from '@nebula/model';
import { TowerVitaProjectSchema, type TowerVitaProject } from '@nebula/proto/gen/Public_pb';
import { StarTowerVitaOption } from './star-tower-vita-option';
import { isDoc, mapToDoc, num } from '../doc';

/** Ported from emu.nebula.game.tower.StarTowerVitaProject. */
export class StarTowerVitaProject {
  id: number;
  name: string;
  options = new Map<number, StarTowerVitaOption>();

  constructor(id: number) {
    this.id = id;
    this.name = `Exploration Plan${id}`;
  }

  setName(name: string | null | undefined): void {
    let next = name ?? '';
    if (next.length > 32) {
      next = next.slice(0, 31);
    }
    this.name = next;
  }

  putOption(option: StarTowerVitaOption): void {
    this.options.set(option.id, option);
  }

  static fromDocument(doc: GameDoc): StarTowerVitaProject {
    const id = num(doc.id, 1);
    const project = new StarTowerVitaProject(id);
    if (typeof doc.name === 'string') project.name = doc.name;
    if (isDoc(doc.options)) {
      for (const [k, v] of Object.entries(doc.options)) {
        if (!isDoc(v)) continue;
        const opt = StarTowerVitaOption.fromDocument(v);
        if (opt) project.options.set(Number(k), opt);
      }
    }
    return project;
  }

  toDocument(): GameDoc {
    const options = mapToDoc(this.options, (v) => v.toDocument());
    return {
      id: this.id,
      name: this.name,
      options,
    };
  }

  toProto(): TowerVitaProject {
    const sortedIds = [...this.options.keys()].sort((a, b) => a - b);
    const opts = [];
    for (const id of sortedIds) {
      const proto = this.options.get(id)?.toProto();
      if (proto) opts.push(proto);
    }
    return create(TowerVitaProjectSchema, {
      Id: this.id,
      Name: this.name,
      Options: opts,
    });
  }
}
