import { create } from '@bufbuild/protobuf';
import type { GameDoc } from '@nebula/model';
import {
  TraceHuntBossCollectionSchema,
  type TraceHuntBossCollection,
} from '@nebula/proto/gen/Public_pb';

/** Ported from emu.nebula.game.tracehunt.TraceHuntBoss. */
export class TraceHuntBoss {
  id: number;
  hunts = 0;
  assists = 0;

  constructor(id: number) {
    this.id = id;
  }

  incrementHuntCount(): void {
    this.hunts++;
  }

  incrementAssistCount(): void {
    this.assists++;
  }

  static fromDocument(doc: GameDoc): TraceHuntBoss {
    const boss = new TraceHuntBoss(typeof doc.id === 'number' ? doc.id : 0);
    if (typeof doc.hunts === 'number') boss.hunts = doc.hunts;
    if (typeof doc.assists === 'number') boss.assists = doc.assists;
    return boss;
  }

  toDocument(): GameDoc {
    return {
      id: this.id,
      hunts: this.hunts,
      assists: this.assists,
    };
  }

  toProto(): TraceHuntBossCollection {
    return create(TraceHuntBossCollectionSchema, {
      Id: this.id,
      HuntCount: this.hunts,
      AssistHuntCount: this.assists,
    });
  }
}
