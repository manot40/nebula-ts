import { create } from '@bufbuild/protobuf';
import { ChangeInfoSchema, type ChangeInfo } from '@nebula/proto/gen/Public_pb';

function isChangeEmpty(change: ChangeInfo | null | undefined): boolean {
  if (!change) return true;
  return change.Props.length === 0 && change.NextPackage.length === 0;
}

function cloneChange(change: ChangeInfo | null | undefined): ChangeInfo {
  if (!change || isChangeEmpty(change)) {
    return create(ChangeInfoSchema, {});
  }
  return create(ChangeInfoSchema, {
    Props: change.Props.map((p) => ({ ...p })),
    NextPackage: new Uint8Array(change.NextPackage),
  });
}

/** Ported from emu.nebula.game.mall.MallOrderCollectResult. */
export class MallOrderCollectResult {
  readonly stateChange: ChangeInfo;
  readonly displayChange: ChangeInfo;

  private constructor(
    stateChange: ChangeInfo | null | undefined,
    displayChange: ChangeInfo | null | undefined
  ) {
    this.stateChange = cloneChange(stateChange);
    this.displayChange = cloneChange(displayChange);
  }

  static empty(): MallOrderCollectResult {
    return new MallOrderCollectResult(null, null);
  }

  static of(change: ChangeInfo | null | undefined): MallOrderCollectResult {
    return new MallOrderCollectResult(change, change);
  }

  static split(
    stateChange: ChangeInfo | null | undefined,
    displayChange: ChangeInfo | null | undefined
  ): MallOrderCollectResult {
    return new MallOrderCollectResult(stateChange, displayChange);
  }

  hasStateChange(): boolean {
    return !isChangeEmpty(this.stateChange);
  }

  hasDisplayChange(): boolean {
    return !isChangeEmpty(this.displayChange);
  }
}
