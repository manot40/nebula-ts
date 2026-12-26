import { create } from '@bufbuild/protobuf';
import { QuestCondition } from '@nebula/model';
import {
  SelectPotentialCaseDataSchema,
  type StarTowerRoomCase,
} from '@nebula/proto/gen/PublicStarTower_pb';
import type {
  StarTowerInteractReq,
  StarTowerInteractResp,
} from '@nebula/proto/gen/StarTowerInteract_pb';
import { TOWER_COIN_ITEM_ID, VITA_ENERGY_COST, VITA_ENERGY_ITEM_ID } from '@nebula/shared';
import type { StarTowerGame } from '../star-tower-game';
import type { StarTowerPotentialInfo } from '../star-tower-potential-info';
import { CaseType } from './case-type';
import { StarTowerBaseCase } from './star-tower-base-case';

/** Ported from emu.nebula.game.tower.cases.StarTowerPotentialCase. */
export class StarTowerPotentialCase extends StarTowerBaseCase {
  teamLevel: number;
  charId: number;
  reroll: number;
  rerollPrice: number;
  strengthen = false;
  potentials: StarTowerPotentialInfo[];

  constructor(
    game: StarTowerGame,
    charIdOrStrengthen: number | boolean,
    potentials: StarTowerPotentialInfo[]
  ) {
    super();
    this.teamLevel = game.teamLevel;
    if (typeof charIdOrStrengthen === 'boolean') {
      this.charId = 0;
      this.strengthen = charIdOrStrengthen;
    } else {
      this.charId = charIdOrStrengthen;
    }
    this.reroll = game.modifiers.potentialRerollCount;
    this.rerollPrice = 100 - game.modifiers.potentialRerollDiscount;
    this.potentials = potentials;
  }

  override getType(): CaseType {
    return CaseType.PotentialSelect;
  }

  isRare(): boolean {
    return false;
  }

  canReroll(): boolean {
    return this.reroll > 0;
  }

  selectId(index: number): StarTowerPotentialInfo | undefined {
    if (index < 0 || index >= this.potentials.length) return undefined;
    return this.potentials[index];
  }

  override interact(req: StarTowerInteractReq, rsp: StarTowerInteractResp): StarTowerInteractResp {
    const select = req.SelectReq;
    if (!select) return rsp;
    if (select.ReRoll) {
      this.handleReroll(select.Auto, rsp);
    } else {
      this.handleSelect(select.Index, select.Auto, rsp);
    }
    return rsp;
  }

  private handleReroll(auto: boolean, rsp: StarTowerInteractResp): void {
    if (!this.canReroll()) return;
    const coin = this.game.getResCount(TOWER_COIN_ITEM_ID);
    if (coin < this.rerollPrice) return;

    const newReroll = this.reroll - 1;
    const rerollCase = this.strengthen
      ? this.game.createStrengthenSelector()
      : this.game.createPotentialSelector(this.charId, this.isRare());
    if (!rerollCase) return;

    rerollCase.reroll = newReroll;
    this.room.addCase(rerollCase, rsp.Cases);
    this.reroll = newReroll;

    const change = this.game.addItem(TOWER_COIN_ITEM_ID, -this.rerollPrice);
    if (auto) {
      this.game.manager.host.removeItem(VITA_ENERGY_ITEM_ID, VITA_ENERGY_COST, change);
    }
    rsp.Change = change.toProto();
    this.game.manager.host.trigger(QuestCondition.TowerSpecificPotentialReRollTotal, 1, 0, 0);
  }

  private handleSelect(index: number, auto: boolean, rsp: StarTowerInteractResp): void {
    const potential = this.selectId(index);
    if (!potential) return;

    if (potential.level > 1) {
      if (this.game.potentials.has(potential.id)) {
        this.game.manager.host.trigger(QuestCondition.TowerSpecificPotentialLuckyTotal, 1, 0, 0);
      } else {
        this.game.manager.host.trigger(QuestCondition.TowerSpecificPotentialBonusTotal, 1, 0, 0);
      }
    }

    const change = this.game.addItem(potential.id, potential.level);
    if (auto) {
      this.game.manager.host.removeItem(VITA_ENERGY_ITEM_ID, VITA_ENERGY_COST, change);
    }
    rsp.Change = change.toProto();

    for (const nextCase of this.game.handlePendingPotentialSelectors()) {
      this.room.addCase(nextCase, rsp.Cases);
    }
  }

  override encodeProto(proto: StarTowerRoomCase): void {
    const luckyIds: number[] = [];
    const newIds: number[] = [];
    for (const p of this.potentials) {
      if (p.level > 1) luckyIds.push(p.id);
      if (this.game.isNewPotential(p.id)) newIds.push(p.id);
    }
    proto.SelectPotentialCase = create(SelectPotentialCaseDataSchema, {
      TeamLevel: this.teamLevel,
      Infos: this.potentials.map((p) => p.toProto()),
      LuckyIds: luckyIds,
      NewIds: newIds,
      ...(this.canReroll() ? { CanReRoll: true, ReRollPrice: this.rerollPrice } : {}),
    });
  }
}
