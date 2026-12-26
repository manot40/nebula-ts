import { ItemParamMap, safeJsonDecode } from '@nebula/shared';
import { BaseDef } from './base';
import type { DormQuestParamDef } from './custom';
import { QuestType, computeQuestKey, type QuestData } from './enums';

/** Ported from emu.nebula.data.resources.DormRoomDef. */
export class DormRoomDef extends BaseDef {
  Id = 0;
  RoomType = 0;
  RoomSizeType = 0;
  SceneRes = 0;
  DefaultName = '';
  DefaultLayoutId = 0;
  DefaultCanUse = false;
  RoleNum = 0;
  FloorRatio = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.DormFurnitureDef. */
export class DormFurnitureDef extends BaseDef {
  Id = 0;
  CollectionValue = 0;
  BuildPrice = 0;
  DisPrice = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.DormLayoutRewardDef. */
export class DormLayoutRewardDef extends BaseDef {
  Id = 0;
  RoomType = 0;
  FurnitureCount = 0;
  RewardId1 = 0;
  Qty1 = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.DormRoomLayoutDef. */
export class DormRoomLayoutDef extends BaseDef {
  Id = 0;
  RoomLayoutId = 0;
  FurnitureId = 0;
  Pos: number[] = [];
  Rot = 0;
  ApplyRoomType = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.DormRewardDef. */
export class DormRewardDef extends BaseDef {
  Id = 0;
  DropId = 0;
  Conditions = '';

  parsedConditions: number[][] | null = null;

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.parsedConditions = safeJsonDecode<number[][]>(this.Conditions);
  }

  isUnlocked(unlockedRoomIds: ReadonlySet<number>): boolean {
    if (!Array.isArray(this.parsedConditions)) {
      return false;
    }
    for (const condition of this.parsedConditions) {
      if (!Array.isArray(condition) || condition.length < 2) {
        return false;
      }
      if (condition[0] === 1) {
        if (!unlockedRoomIds.has(condition[1]!)) {
          return false;
        }
      } else {
        return false;
      }
    }
    return true;
  }
}

/** Ported from emu.nebula.data.resources.DormAchievementDef. */
export class DormAchievementDef extends BaseDef {
  Id = 0;
  CompleteCond = 0;
  CompleteParams: number[] = [];
  Tid1 = 0;
  Qty1 = 0;
  Tid2 = 0;
  Qty2 = 0;
  Tid3 = 0;
  Qty3 = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.DormHonorTitleDef. */
export class DormHonorTitleDef extends BaseDef {
  Id = 0;
  NeedExp = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.DormRoleDef. */
export class DormRoleDef extends BaseDef {
  Id = 0;
  RoleType = 0;
  Exclusions: number[] = [];

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.DormRoleSkinDef. */
export class DormRoleSkinDef extends BaseDef {
  Id = 0;
  TrId = 0;
  TrQty = 0;
  UnlockChar = 0;
  GroupId = 0;

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.DormInteractiveDef. */
export class DormInteractiveDef extends BaseDef {
  Id = 0;
  CharId = 0;
  FurniturnId = 0;
  DormInterType = 0;
  AnimationConfig = '';

  override getId(): number {
    return this.Id;
  }
}

/** Ported from emu.nebula.data.resources.DormQuestDef. */
export class DormQuestDef extends BaseDef implements QuestData {
  Id = 0;
  DormQuestGroup = 0;
  Title = '';
  Reward1 = 0;
  RewardQty1 = 0;
  Reward2 = 0;
  RewardQty2 = 0;

  rewards = new ItemParamMap();
  completeCond = 0;
  condParams: number[] = [1];

  override getId(): number {
    return this.Id;
  }

  getQuestKey(): bigint {
    return computeQuestKey(this.getQuestType(), this.Id);
  }

  getQuestType(): number {
    return QuestType.Dorm;
  }

  getCompleteCond(): number {
    return this.completeCond;
  }

  getCompleteCondParams(): readonly number[] {
    return this.condParams;
  }

  setParams(params: DormQuestParamDef): void {
    this.completeCond = params.CompleteCond;
    this.condParams = params.CondParams ?? [1];
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.Reward1 > 0) this.rewards.add(this.Reward1, this.RewardQty1);
    if (this.Reward2 > 0) this.rewards.add(this.Reward2, this.RewardQty2);
  }
}

/** Ported from emu.nebula.data.resources.DormQuestGroupDef. */
export class DormQuestGroupDef extends BaseDef {
  Id = 0;
  PreGroup = 0;
  Title = '';
  Item1 = 0;
  Qty1 = 0;
  Item2 = 0;
  Qty2 = 0;
  Item3 = 0;
  Qty3 = 0;

  rewards = new ItemParamMap();

  override getId(): number {
    return this.Id;
  }

  override onLoad(): void {
    this.rewards = new ItemParamMap();
    if (this.Item1 > 0) this.rewards.add(this.Item1, this.Qty1);
    if (this.Item2 > 0) this.rewards.add(this.Item2, this.Qty2);
    if (this.Item3 > 0) this.rewards.add(this.Item3, this.Qty3);
  }
}

/** Ported from emu.nebula.data.resources.DormRoomSceneDef. */
export class DormRoomSceneDef extends BaseDef {
  Id = 0;

  override getId(): number {
    return this.Id;
  }
}
