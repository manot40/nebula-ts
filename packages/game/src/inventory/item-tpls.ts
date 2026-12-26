import { create } from '@bufbuild/protobuf';
import { ItemTplSchema, type ItemTpl } from '@nebula/proto/gen/Public_pb';

export function toItemTpls(items: { entries(): Iterable<[number, number]> } | null | undefined): ItemTpl[] {
  return items ? Array.from(items.entries(), ([Tid, Qty]) => create(ItemTplSchema, { Tid, Qty })) : [];
}
