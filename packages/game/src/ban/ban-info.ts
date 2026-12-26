import { create } from '@bufbuild/protobuf';
import { ErrorSchema, type Error as ErrorProto } from '@nebula/proto/gen/Public_pb';
import { PlayerErrorCode } from '@nebula/shared';
import type { GameDoc } from '@nebula/model';

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatUtcTimestamp(timestampMs: number): string {
  const d = new Date(timestampMs);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`;
}

/** Ported from emu.nebula.game.ban.BanInfo. */
export class BanInfo {
  readonly id: string;
  readonly playerUid: number;
  readonly startTime: number;
  readonly endTime: number;
  readonly reason: string | null;
  readonly bannedBy: string;
  readonly ipAddress: string | null;

  constructor(
    playerUid: number,
    endTime: number,
    reason: string | null,
    bannedBy: string,
    ipAddress: string | null,
    id?: string,
    startTime: number = Date.now()
  ) {
    this.playerUid = playerUid;
    this.startTime = startTime;
    this.endTime = endTime;
    this.reason = reason;
    this.bannedBy = bannedBy;
    this.ipAddress = ipAddress;
    this.id =
      id ??
      (ipAddress !== null && ipAddress.length > 0 && playerUid === 0
        ? `ip_${ipAddress}`
        : `player_${playerUid}`);
  }

  isExpired(nowMs: number = Date.now()): boolean {
    return this.endTime !== 0 && this.endTime < nowMs;
  }

  getExpirationDateString(): string {
    if (this.endTime === 0) {
      return 'Never';
    }
    return formatUtcTimestamp(this.endTime);
  }

  toDocument(): GameDoc {
    const doc: GameDoc = {
      _id: this.id,
      playerUid: this.playerUid,
      startTime: this.startTime,
      endTime: this.endTime,
      bannedBy: this.bannedBy,
    };
    if (this.reason !== null) {
      doc.reason = this.reason;
    }
    if (this.ipAddress !== null) {
      doc.ipAddress = this.ipAddress;
    }
    return doc;
  }

  static fromDocument(doc: GameDoc): BanInfo {
    return new BanInfo(
      typeof doc.playerUid === 'number' ? doc.playerUid : 0,
      typeof doc.endTime === 'number' ? doc.endTime : 0,
      typeof doc.reason === 'string' ? doc.reason : null,
      typeof doc.bannedBy === 'string' ? doc.bannedBy : '',
      typeof doc.ipAddress === 'string' ? doc.ipAddress : null,
      typeof doc._id === 'string' ? doc._id : undefined,
      typeof doc.startTime === 'number' ? doc.startTime : 0
    );
  }

  toProto(): ErrorProto {
    const suffix = this.reason !== null ? `\n (${this.reason})` : `\n${this.id}`;
    return create(ErrorSchema, {
      Code: PlayerErrorCode.ErrBan,
      Arguments: [`${this.getExpirationDateString()}\n${suffix}`],
    });
  }
}
