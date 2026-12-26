import { create } from '@bufbuild/protobuf';
import type { GameDoc } from '@nebula/model';
import { TraceHuntLogEntrySchema, type TraceHuntLogEntry } from '@nebula/proto/gen/Public_pb';

/** Ported from emu.nebula.game.tracehunt.TraceHuntLog. */
export class TraceHuntLog {
  id: number;
  args: string[];

  constructor(id: number, ...args: string[]) {
    this.id = id;
    this.args = args;
  }

  static fromDocument(doc: GameDoc): TraceHuntLog {
    const id = typeof doc.id === 'number' ? doc.id : 0;
    const args = Array.isArray(doc.args) ? doc.args.filter((a): a is string => typeof a === 'string') : [];
    return new TraceHuntLog(id, ...args);
  }

  toDocument(): GameDoc {
    return {
      id: this.id,
      args: [...this.args],
    };
  }

  toProto(): TraceHuntLogEntry {
    return create(TraceHuntLogEntrySchema, {
      Tid: this.id,
      args: [...this.args],
    });
  }
}
