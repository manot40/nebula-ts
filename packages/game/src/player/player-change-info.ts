import { create, toBinary, type DescMessage, type MessageShape } from '@bufbuild/protobuf';
import { AnySchema, type Any } from '@nebula/proto/gen/AnyOuterClass_pb';
import { ChangeInfoSchema, type ChangeInfo } from '@nebula/proto/gen/Public_pb';
import { PROTO_BASE_TYPE_URL } from '@nebula/shared';

/** Ported from emu.nebula.game.player.PlayerChangeInfo. */
export class PlayerChangeInfo {
  success = false;
  readonly list: Any[] = [];
  extraData: unknown = null;

  setSuccess(success: boolean): this {
    this.success = success;
    return this;
  }

  isEmpty(): boolean {
    return this.list.length === 0;
  }

  setExtraData(extraData: unknown): this {
    this.extraData = extraData;
    return this;
  }

  add<Desc extends DescMessage>(schema: Desc, message: MessageShape<Desc>): void {
    this.list.push(
      create(AnySchema, {
        typeUrl: PROTO_BASE_TYPE_URL + schema.name,
        value: toBinary(schema, message),
      })
    );
  }

  addChange(other: PlayerChangeInfo): void {
    for (const entry of other.list) {
      this.list.push(entry);
    }
  }

  toProto(): ChangeInfo {
    return create(ChangeInfoSchema, { Props: [...this.list] });
  }
}
