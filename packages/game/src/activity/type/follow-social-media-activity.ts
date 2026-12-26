import { create } from '@bufbuild/protobuf';
import type { ActivityDef, GameDoc } from '@nebula/model';
import type { ActivityMsg } from '@nebula/proto/gen/ActivityDetail_pb';
import { ActivityShareSchema } from '@nebula/proto/gen/Public_pb';
import type { ActivityManager } from '../activity-manager';
import { GameActivity } from '../game-activity';
import type { PlayerChangeInfo } from '../../player/player-change-info';
import { toIntSet } from '../../doc';

export class FollowSocialMediaActivity extends GameActivity {
  readonly activityKind = 'FollowSocialMediaActivity';
  claimedChannels = new Set<number>();

  constructor(manager: ActivityManager, data: ActivityDef) {
    super(manager, data);
  }

  // shortcut: external social media link click/follow cannot be verified server-side.
  claimChannel(channelId: number): PlayerChangeInfo | null {
    const ctrl = this.manager.host.gameData.followSocialMediaControlDataTable.get(this.id);
    if (!ctrl?.linkSet.has(channelId) || this.claimedChannels.has(channelId)) return null;
    const link = this.manager.host.gameData.followSocialMediaLinkConfigDataTable.get(channelId);
    if (!link) return null;

    this.claimedChannels.add(channelId);
    const change = this.manager.host.addItems(link.rewards);
    this.save();
    return change;
  }

  loadFromDocument(doc: GameDoc): void {
    this.claimedChannels = toIntSet(doc.claimedChannels);
  }

  toDocument(): GameDoc {
    return {
      _t: this.activityKind,
      id: this.id,
      claimedChannels: [...this.claimedChannels],
    };
  }

  encodeActivityMsg(msg: ActivityMsg): void {
    const ctrl = this.manager.host.gameData.followSocialMediaControlDataTable.get(this.id);
    let maxChannel = 1;
    for (const id of ctrl?.linkSet ?? []) if (id > maxChannel) maxChannel = id;
    for (const id of this.claimedChannels) if (id > maxChannel) maxChannel = id;

    // Exact inverse of FollowSocialMediaData:GetBitsAsBooleanArray (bytes read right-to-left, LSB first).
    const bytes = new Uint8Array(Math.max(1, Math.ceil(maxChannel / 8)));
    for (const id of this.claimedChannels) {
      if (id < 1) continue;
      const zeroIdx = id - 1;
      const byteIdx = bytes.length - 1 - Math.floor(zeroIdx / 8);
      if (byteIdx >= 0) bytes[byteIdx]! |= 1 << (zeroIdx % 8);
    }
    msg.Share = create(ActivityShareSchema, { State: bytes });
  }
}
