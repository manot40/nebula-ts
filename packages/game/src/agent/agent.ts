import { create } from '@bufbuild/protobuf';
import type { GameDoc } from '@nebula/model';
import { AgentInfoSchema, type AgentInfo } from '@nebula/proto/gen/Public_pb';
import { getCurrentServerTime } from '@nebula/shared';
import { num, numArray } from '../doc';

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
    const id = num(doc.id);
    const duration = num(doc.duration);
    const charIds = numArray(doc.charIds);
    const agent = new Agent(id, duration, charIds);
    agent.start = num(doc.start, agent.start);
    agent.end = num(doc.end, agent.end);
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
