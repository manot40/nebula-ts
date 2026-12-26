import { create } from '@bufbuild/protobuf';
import { QuestCondition, RoomType } from '@nebula/model';
import {
  BattleCaseDataSchema,
  InteractBattleEndRespSchema,
  InteractBattleEndResp_VictoryDataSchema,
  type StarTowerRoomCase,
} from '@nebula/proto/gen/PublicStarTower_pb';
import type {
  StarTowerInteractReq,
  StarTowerInteractResp,
} from '@nebula/proto/gen/StarTowerInteract_pb';
import { ItemParamMap, TOWER_COIN_ITEM_ID, randomChance } from '@nebula/shared';
import { PlayerChangeInfo } from '../../player/player-change-info';
import { CaseType } from './case-type';
import { StarTowerBaseCase } from './star-tower-base-case';

/** Ported from emu.nebula.game.tower.cases.StarTowerBattleCase. */
export class StarTowerBattleCase extends StarTowerBaseCase {
  subNoteDrops = 0;
  expReward = 0;

  override getType(): CaseType {
    return CaseType.Battle;
  }

  getRoomType(): RoomType {
    return this.room.getType();
  }

  override onRegister(): void {
    const stage = this.room.stage.Stage;
    const table = this.game.manager.host.gameData.starTowerFloorExpDataTable;
    let floorExpData = undefined;
    let fallback = undefined;
    for (const f of table) {
      if (f.StarTowerId === this.game.id) {
        if (!fallback) fallback = f;
        if (f.Stage === stage) {
          floorExpData = f;
          break;
        }
      }
    }
    const exp = floorExpData ?? fallback;
    if (!exp) {
      throw new Error(`No StarTowerFloorExpDef for tower ${this.game.id} stage ${stage}`);
    }

    switch (this.room.getType()) {
      case RoomType.BattleRoom: {
        const chance = this.modifiers.battleSubNoteDropChance + 0.4;
        this.subNoteDrops = randomChance(chance) ? 1 : 0;
        this.expReward = exp.NormalExp;
        break;
      }
      case RoomType.EliteBattleRoom:
        this.subNoteDrops = 1;
        this.expReward = exp.EliteExp;
        break;
      case RoomType.BossRoom:
        this.subNoteDrops = 2;
        this.expReward = exp.BossExp;
        break;
      case RoomType.FinalBossRoom:
        this.subNoteDrops = 2;
        this.expReward = exp.FinalBossExp;
        break;
      default:
        break;
    }
  }

  override interact(req: StarTowerInteractReq, rsp: StarTowerInteractResp): StarTowerInteractResp {
    const proto = req.BattleEndReq;
    const change = new PlayerChangeInfo();

    if (proto?.Victory) {
      this.game.addExp(this.expReward);
      let picks = this.game.levelUp();

      const remainingRare = this.game.getRemainingRarePotentialCount();
      let rareDrops = 0;
      if (remainingRare > 0) {
        const remainingBattlesAfterThis = this.game.getRemainingBattleRoomCount();
        if (this.getRoomType() === RoomType.FinalBossRoom || remainingBattlesAfterThis === 0) {
          rareDrops = remainingRare;
        } else if (picks > 0) {
          if (this.game.floorCount === 1 || this.getRoomType() === RoomType.BossRoom) {
            rareDrops = 1;
          } else {
            const baseChance = this.getRoomType() === RoomType.EliteBattleRoom ? 0.5 : 0.25;
            const pacedChance = remainingRare / (remainingBattlesAfterThis + 1);
            if (randomChance(Math.max(baseChance, pacedChance))) rareDrops = 1;
          }
          if (remainingRare - rareDrops > remainingBattlesAfterThis) {
            rareDrops = Math.min(picks, remainingRare - remainingBattlesAfterThis);
          }
        }
        if (rareDrops > 0) {
          this.game.addRarePotentialSelectors(rareDrops);
          picks = Math.max(0, picks - rareDrops);
        }
      }

      this.game.addPotentialSelectors(picks);
      this.game.addBattleTime(proto.Victory.Time);

      rsp.BattleEndResp = create(InteractBattleEndRespSchema, {
        Victory: create(InteractBattleEndResp_VictoryDataSchema, {
          Lv: this.game.teamLevel,
          BattleTime: this.game.battleTime,
        }),
      });

      let coin = this.room.stage.InteriorCurrencyQuantity;
      if (randomChance(this.modifiers.bonusCoinChance)) {
        coin += this.modifiers.bonusCoinCount;
      }
      this.game.addItem(TOWER_COIN_ITEM_ID, coin, change);

      for (const nextCase of this.game.handlePendingPotentialSelectors()) {
        this.game.addCase(nextCase, rsp.Cases);
      }

      this.calculateSubNoteRewards(change);
      if (proto.Victory.Events) {
        this.game.manager.host.handleClientEvents(proto.Victory.Events);
      }
    } else {
      return this.game.settle(rsp, false);
    }

    rsp.Change = change.toProto();
    return rsp;
  }

  private calculateSubNoteRewards(change: PlayerChangeInfo): void {
    const rewards = new ItemParamMap();
    let subNotes = this.subNoteDrops;

    if (
      this.room.getType() === RoomType.BossRoom &&
      this.modifiers.bonusBossSubNotes > 0 &&
      randomChance(0.5)
    ) {
      subNotes += this.modifiers.bonusBossSubNotes;
    }

    if (randomChance(this.modifiers.bonusSubNoteChance)) {
      subNotes += this.modifiers.bonusSubNotes;
      this.game.manager.host.trigger(QuestCondition.TowerSpecificNoteActivateTotal, 1, 0, 0);
    }

    for (let i = 0; i < subNotes; i++) {
      rewards.add(this.game.getRandomSubNoteId(), 3);
    }

    for (const [id, qty] of rewards.entries()) {
      this.game.addItem(id, qty, change);
    }
  }

  override encodeProto(proto: StarTowerRoomCase): void {
    proto.BattleCase = create(BattleCaseDataSchema, {
      SubNoteSkillNum: this.subNoteDrops,
    });
  }
}
