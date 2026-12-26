import { create } from '@bufbuild/protobuf';
import type { ActivityDef, GameDoc, GingerbreadControlDef } from '@nebula/model';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import {
  ActivityGingerBreadInfoRespSchema,
  type ActivityGingerBreadInfoResp,
} from '@nebula/proto/gen/ActivityGingerbreadInfo_pb';
import {
  ActivityGingerBreadMakeRespSchema,
  type ActivityGingerBreadMakeResp,
} from '@nebula/proto/gen/ActivityGingerbreadMake_pb';
import {
  ActivityGingerBreadQuestRewardReceiveRespSchema,
  type ActivityGingerBreadQuestRewardReceiveResp,
} from '@nebula/proto/gen/ActivityGingerbreadQuestRewardReceive_pb';
import {
  ActivityGingerBreadTakeRespSchema,
  type ActivityGingerBreadTakeResp,
} from '@nebula/proto/gen/ActivityGingerbreadTake_pb';
import {
  GingerBreadBookSchema,
  GingerBreadItemSchema,
  GingerBreadPlateSchema,
  type GingerBreadPlate,
} from '@nebula/proto/gen/Public_pb';
import type { ActivityManager } from '../activity-manager';
import { GameActivity } from '../game-activity';
import { PlayerChangeInfo } from '../../player/player-change-info';

const MULTIPLIERS = ['1', '1.2', '1.5', '2', '2.5', '3', '3.5', '4', '5'] as const;
const BASE_SCORE_PER_COOKIE = 10;
const SLOTS_PER_PLATE = 9;

/** Ported from emu.nebula.game.activity.type.GingerbreadActivity. */
export class GingerbreadActivity extends GameActivity {
  readonly activityKind = 'GingerbreadActivity';
  score = 0;
  energyOverflow = 0;
  plates = new Map<number, Map<number, number>>();
  book = new Map<number, number>();
  rewardReceived = new Set<number>();

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
    const control = this.getControl();
    if (control) {
      for (let i = 1; i <= control.TrayCount; i++) {
        this.plates.set(i, new Map());
      }
    }
  }

  private getControl(): GingerbreadControlDef | undefined {
    return this.manager.host.gameData.gingerbreadControlDataTable.get(this.id);
  }

  onSpendEnergy(amount: number, change: PlayerChangeInfo): void {
    const control = this.getControl();
    if (!control) return;

    this.energyOverflow += amount;
    const dough = Math.trunc(this.energyOverflow / 10);
    this.energyOverflow %= 10;

    if (dough > 0) this.manager.host.addItem(control.ItemId, dough, change);
    this.save();
  }

  buildInfoProto(): ActivityGingerBreadInfoResp {
    return create(ActivityGingerBreadInfoRespSchema, {
      Score: this.score,
      Plate: [...this.plates.keys()].map((plateId) => this.buildPlateProto(plateId)),
      Book: [...this.book.entries()].map(([Id, Count]) => create(GingerBreadBookSchema, { Id, Count })),
      RewardReceived: [...this.rewardReceived],
    });
  }

  private buildPlateProto(plateId: number): GingerBreadPlate {
    const plate = this.plates.get(plateId);
    const items = [];
    for (let idx = 1; idx <= SLOTS_PER_PLATE; idx++) {
      items.push(create(GingerBreadItemSchema, { Idx: idx, State: plate?.get(idx) ?? 0 }));
    }
    return create(GingerBreadPlateSchema, { Id: plateId, BreadItem: items });
  }

  make(plateId: number, idx: number): ActivityGingerBreadMakeResp | null {
    const control = this.getControl();
    const plate = this.plates.get(plateId);
    if (!control || !plate || idx < 1 || idx > SLOTS_PER_PLATE || plate.has(idx)) return null;
    if (!this.manager.host.hasItem(control.ItemId, 1)) return null;

    const change = this.manager.host.removeItem(control.ItemId, 1);
    const cookies = control.CookieList;
    const cookieId = cookies.length > 0 ? cookies[Math.floor(Math.random() * cookies.length)]! : 0;
    plate.set(idx, cookieId);
    this.save();

    return create(ActivityGingerBreadMakeRespSchema, {
      Plate: plateId,
      BreadItem: create(GingerBreadItemSchema, { Idx: idx, State: cookieId }),
      ChangeInfo: change.toProto(),
    });
  }

  take(plateId: number, posIdx: readonly number[]): ActivityGingerBreadTakeResp | null {
    const plate = this.plates.get(plateId);
    if (!plate) return null;

    let eatenCount = 0;
    for (const idx of posIdx) {
      const cookieId = plate.get(idx);
      if (cookieId !== undefined) {
        plate.delete(idx);
        eatenCount++;
        this.book.set(cookieId, (this.book.get(cookieId) ?? 0) + 1);
      }
    }
    if (eatenCount === 0) return null;

    const multStr = MULTIPLIERS[Math.min(eatenCount, MULTIPLIERS.length) - 1] ?? '1';
    const basicScore = eatenCount * BASE_SCORE_PER_COOKIE;
    const totalScore = Math.round(basicScore * Number.parseFloat(multStr));
    this.score += totalScore;
    this.save();

    return create(ActivityGingerBreadTakeRespSchema, {
      BasicScore: basicScore,
      TotalScore: totalScore,
      ComboCount: eatenCount,
      MultNum: multStr,
      Plate: this.buildPlateProto(plateId),
      Book: [...this.book.entries()].map(([Id, Count]) => create(GingerBreadBookSchema, { Id, Count })),
    });
  }

  claimQuestReward(questId: number): ActivityGingerBreadQuestRewardReceiveResp | null {
    const change = new PlayerChangeInfo();
    let claimedAny = false;

    for (const def of this.manager.host.gameData.gingerbreadQuestDataTable) {
      if (def.ActivityId !== this.id) continue;
      if (questId !== 0 && def.Id !== questId) continue;
      if (this.rewardReceived.has(def.Id)) continue;
      if (this.score < def.TargetScore) continue;

      this.manager.host.addItem(def.RewardId, def.RewardQty, change);
      this.rewardReceived.add(def.Id);
      claimedAny = true;
    }

    if (!claimedAny) return null;
    this.save();

    return create(ActivityGingerBreadQuestRewardReceiveRespSchema, {
      ChangeInfo: change.toProto(),
      RewardReceived: [...this.rewardReceived],
    });
  }

  loadFromDocument(doc: GameDoc): void {
    if (typeof doc.score === 'number') this.score = doc.score;
    if (typeof doc.energyOverflow === 'number') this.energyOverflow = doc.energyOverflow;
    if (doc.plates && typeof doc.plates === 'object' && !Array.isArray(doc.plates)) {
      this.plates = new Map();
      for (const [k, v] of Object.entries(doc.plates as GameDoc)) {
        const plateId = Number(k);
        if (!Number.isInteger(plateId) || !v || typeof v !== 'object' || Array.isArray(v)) continue;
        const inner = new Map<number, number>();
        for (const [sk, sv] of Object.entries(v as GameDoc)) {
          const slot = Number(sk);
          if (Number.isInteger(slot) && typeof sv === 'number') inner.set(slot, sv);
        }
        this.plates.set(plateId, inner);
      }
    }
    if (doc.book && typeof doc.book === 'object' && !Array.isArray(doc.book)) {
      this.book = new Map();
      for (const [k, v] of Object.entries(doc.book as GameDoc)) {
        const id = Number(k);
        if (Number.isInteger(id) && typeof v === 'number') this.book.set(id, v);
      }
    }
    if (Array.isArray(doc.rewardReceived)) {
      this.rewardReceived = new Set(doc.rewardReceived.filter((v): v is number => typeof v === 'number'));
    }
  }

  toDocument(): GameDoc {
    const plates: GameDoc = {};
    for (const [pid, inner] of this.plates.entries()) {
      const innerDoc: GameDoc = {};
      for (const [slot, cookie] of inner.entries()) innerDoc[String(slot)] = cookie;
      plates[String(pid)] = innerDoc;
    }
    const book: GameDoc = {};
    for (const [k, v] of this.book.entries()) book[String(k)] = v;
    return {
      _t: this.activityKind,
      id: this.id,
      score: this.score,
      energyOverflow: this.energyOverflow,
      plates,
      book,
      rewardReceived: [...this.rewardReceived],
    };
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    msg.Activity = {
      case: 'GingerBread',
      value: {
        $typeName: 'proto.ActivityGingerBread',
        Score: this.score,
        RewardReceived: [...this.rewardReceived],
      },
    };
  }
}
