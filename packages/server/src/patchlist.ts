import { create, toBinary } from '@bufbuild/protobuf';
import { z } from 'zod/v4';
import { ClientDiffSchema, FileDiffSchema } from '@nebula/proto/gen/Pb_pb';
import type { Logger } from '@nebula/shared';

export const PatchListFileSchema = z.object({
  name: z.string(),
  hash: z.string(),
  version: z.coerce.number().int(),
  additionalPath: z.string(),
});

export const PatchListSchema = z.object({
  version: z.coerce.number().int(),
  files: z.array(PatchListFileSchema),
});

export type PatchListFile = z.infer<typeof PatchListFileSchema>;
export type PatchList = z.infer<typeof PatchListSchema>;

export interface PatchListService {
  readonly dataVersion: number;
  readonly clientDiff: Uint8Array;
  reload(): Promise<void>;
}

export function patchListToProto(patchlist: PatchList): ReturnType<typeof create<typeof ClientDiffSchema>> {
  const version = BigInt(patchlist.version);
  return create(ClientDiffSchema, {
    diff: patchlist.files.map((file) =>
      create(FileDiffSchema, {
        fileName: file.name,
        hash: file.hash,
        version,
        additionalPath: file.additionalPath,
      })
    ),
  });
}

export function encodePatchListDiff(patchlist: PatchList): Uint8Array {
  return toBinary(ClientDiffSchema, patchListToProto(patchlist));
}

export class PatchListManager implements PatchListService {
  private patchlist: PatchList | null = null;
  private cachedDiff: Uint8Array = new Uint8Array(0);

  constructor(
    private readonly patchListPath: string,
    private readonly fallbackDataVersion: number,
    private readonly log?: Logger
  ) {}

  get dataVersion(): number {
    return this.patchlist?.version ?? this.fallbackDataVersion;
  }

  get clientDiff(): Uint8Array {
    return this.cachedDiff;
  }

  async reload(): Promise<void> {
    this.patchlist = null;
    this.cachedDiff = new Uint8Array(0);

    try {
      const file = Bun.file(this.patchListPath);
      if (await file.exists()) {
        const raw: unknown = await file.json();
        const parsed = PatchListSchema.parse(raw);
        this.cachedDiff = encodePatchListDiff(parsed);
        this.patchlist = parsed;
      }
    } catch {
      this.patchlist = null;
      this.cachedDiff = new Uint8Array(0);
    }

    if (this.patchlist) {
      this.log?.info(`Loaded patchlist (Data version: ${this.patchlist.version})`);
    }
  }
}
