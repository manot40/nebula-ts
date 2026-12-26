import { QuestCondition, type AgentDef, type GameDoc } from '@nebula/model';
import type { ItemParamMap } from '@nebula/shared';
import { AchievementCondition } from '../achievement/achievement-condition';
import { PlayerChangeInfo } from '../player/player-change-info';
import { Agent } from './agent';
import { AgentResult } from './agent-result';

export interface AgentCharacterLike {
  readonly charId: number;
  readonly level: number;
  readonly tags: readonly number[];
}

export interface AgentManagerHost {
  readonly uid: number;
  getAgentDef(id: number): AgentDef | undefined;
  getCharacter(charId: number): AgentCharacterLike | undefined;
  queueWrite(fn: () => Promise<void>): void;
  replaceOne(collection: string, id: number, doc: GameDoc): Promise<void>;
  addItems(items: ItemParamMap, change: PlayerChangeInfo): void;
  trigger(condition: number, progress: number, param1?: number, param2?: number): void;
}

/** Ported from emu.nebula.game.agent.AgentManager. */
export class AgentManager {
  readonly agents = new Map<number, Agent>();

  constructor(private readonly host: AgentManagerHost) {}

  getMax(): number {
    return 4;
  }

  apply(id: number, processTime: number, charIds: readonly number[]): Agent | null {
    if (this.agents.size >= this.getMax()) return null;
    const data = this.host.getAgentDef(id);
    if (!data) return null;
    if (charIds.length === 0 || charIds.length > data.MemberLimit) return null;

    const tagLists: (readonly number[])[] = [];
    for (const charId of charIds) {
      const ch = this.host.getCharacter(charId);
      if (!ch || ch.level < data.Level) return null;
      tagLists.push(ch.tags);
    }
    if (!data.hasTags(tagLists)) return null;

    const agent = new Agent(data.Id, processTime, charIds);
    this.agents.set(agent.id, agent);
    this.host.trigger(QuestCondition.AgentApplyTotal, 1, 0, 0);
    return agent;
  }

  giveUp(id: number): Agent | null {
    const agent = this.agents.get(id);
    if (!agent) return null;
    this.agents.delete(id);
    this.save();
    return agent;
  }

  claim(id: number, nowMs: number = Date.now()): PlayerChangeInfo | null {
    const list: Agent[] = [];
    if (id > 0) {
      const agent = this.agents.get(id);
      if (agent && agent.isCompleted(nowMs)) list.push(agent);
    } else {
      for (const agent of this.agents.values()) {
        if (agent.isCompleted(nowMs)) list.push(agent);
      }
    }
    if (list.length === 0) return null;

    const change = new PlayerChangeInfo();
    const results: AgentResult[] = [];
    for (const agent of list) {
      this.agents.delete(agent.id);
      const result = new AgentResult(agent);
      results.push(result);

      const data = this.host.getAgentDef(agent.id);
      const duration = data?.durations.get(agent.duration);
      if (!data || !duration) continue;

      const tagLists: (readonly number[])[] = [];
      for (const charId of agent.charIds) {
        const ch = this.host.getCharacter(charId);
        if (ch) tagLists.push(ch.tags);
      }

      const rewards = duration.rewards.generate();
      result.rewards = rewards;
      if (rewards.size > 0) this.host.addItems(rewards, change);

      if (data.hasExtraTags(tagLists)) {
        const bonus = duration.bonus.generate();
        result.bonus = bonus;
        if (bonus.size > 0) this.host.addItems(bonus, change);
      }
    }

    change.setExtraData(results);
    this.save();
    this.host.trigger(QuestCondition.AgentFinishTotal, list.length, 0, 0);
    this.host.trigger(AchievementCondition.AgentWithSpecificFinishTotal, list.length, 0, 0);
    return change.setSuccess(true);
  }

  loadFromDocument(doc: GameDoc | null): void {
    this.agents.clear();
    if (!doc) {
      this.save();
      return;
    }
    if (doc.agents && typeof doc.agents === 'object' && !Array.isArray(doc.agents)) {
      for (const value of Object.values(doc.agents as GameDoc)) {
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          const agent = Agent.fromDocument(value as GameDoc);
          this.agents.set(agent.id, agent);
        }
      }
    }
  }

  toDocument(): GameDoc {
    const agentsObj: GameDoc = {};
    for (const [k, a] of this.agents.entries()) agentsObj[String(k)] = a.toDocument();
    return { _id: this.host.uid, agents: agentsObj };
  }

  save(): void {
    this.host.queueWrite(() => this.host.replaceOne('agents', this.host.uid, this.toDocument()));
  }
}
