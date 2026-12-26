import { create } from '@bufbuild/protobuf';
import type { GameDoc } from '@nebula/model';
import { AgentInfoSchema, type AgentInfo } from '@nebula/proto/gen/Public_pb';
import { getCurrentServerTime } from '@nebula/shared';

/** Ported from emu.nebula.game.agent.Agent. */
export class Agent {
  id: number;
  duration: number;
  start: number;
  charIds: number[];
  end: number;

  constructor(id = 0, duration = 0, charIds: readonly number[] = []) {
    this.id = id;
    this.duration = duration;
    this.start = getCurrentServerTime();
    this.charIds = [...charIds];
    this.end = (this.start + duration * 60) * 1000;
  }

  isCompleted(nowMs: number = Date.now()): boolean {
    return nowMs >= this.end;
  }

  toDocument(): GameDoc {
    return {
      id: this.id,
      duration: this.duration,
      start: this.start,
      charIds: [...this.charIds],
      end: this.end,
    };
  }

  static fromDocument(doc: GameDoc): Agent {
    const id = typeof doc.id === 'number' ? doc.id : 0;
    const duration = typeof doc.duration === 'number' ? doc.duration : 0;
    const charIds = Array.isArray(doc.charIds)
      ? doc.charIds.filter((v): v is number => typeof v === 'number')
      : [];
    const agent = new Agent(id, duration, charIds);
    if (typeof doc.start === 'number') agent.start = doc.start;
    else if (typeof doc.start === 'bigint') agent.start = Number(doc.start);
    if (typeof doc.end === 'number') agent.end = doc.end;
    else if (typeof doc.end === 'bigint') agent.end = Number(doc.end);
    return agent;
  }

  toProto(): AgentInfo {
    return create(AgentInfoSchema, {
      Id: this.id,
      ProcessTime: this.duration,
      StartTime: BigInt(this.start),
      CharIds: [...this.charIds],
    });
  }
}
