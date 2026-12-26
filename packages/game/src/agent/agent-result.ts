import { ItemParamMap } from '@nebula/shared';
import type { Agent } from './agent';

/** Ported from emu.nebula.game.agent.AgentResult. */
export class AgentResult {
  rewards: ItemParamMap | null = null;
  bonus: ItemParamMap | null = null;

  constructor(readonly agent: Agent) {}

  getRewards(): ItemParamMap {
    return this.rewards ?? new ItemParamMap();
  }

  getBonus(): ItemParamMap {
    return this.bonus ?? new ItemParamMap();
  }
}
