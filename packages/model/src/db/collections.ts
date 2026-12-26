import { Int32, type Db } from 'mongodb';

export const ACCOUNT_COLLECTIONS = {
  accounts: 'accounts',
  counters: 'counters',
} as const;

export type PlayerCollectionCleanup = 'uid' | 'playerUid' | 'friendship';

export interface PlayerCollectionSpec {
  readonly name: string;
  readonly cleanup: PlayerCollectionCleanup;
}

/**
 * Every per-player MongoDB collection. `PlayerModule.deletePlayer(uid)` walks
 * this list so newly added PlayerManagers are automatically cascade-deleted.
 */
export const PLAYER_COLLECTIONS: readonly PlayerCollectionSpec[] = [
  { name: 'players', cleanup: 'uid' },
  { name: 'inventory', cleanup: 'uid' },
  { name: 'formations', cleanup: 'uid' },
  { name: 'mailbox', cleanup: 'uid' },
  { name: 'progress', cleanup: 'uid' },
  { name: 'gacha', cleanup: 'uid' },
  { name: 'story', cleanup: 'uid' },
  { name: 'quests', cleanup: 'uid' },
  { name: 'agents', cleanup: 'uid' },
  { name: 'trace_hunts', cleanup: 'uid' },
  { name: 'achievements', cleanup: 'uid' },
  { name: 'activity', cleanup: 'uid' },
  { name: 'dorm', cleanup: 'uid' },
  { name: 'soldier', cleanup: 'uid' },
  { name: 'battlepass', cleanup: 'uid' },
  { name: 'joint_drill_rank', cleanup: 'uid' },
  { name: 'score_boss_rank', cleanup: 'uid' },
  { name: 'characters', cleanup: 'playerUid' },
  { name: 'discs', cleanup: 'playerUid' },
  { name: 'items', cleanup: 'playerUid' },
  { name: 'resources', cleanup: 'playerUid' },
  { name: 'builds', cleanup: 'playerUid' },
  { name: 'presets', cleanup: 'playerUid' },
  { name: 'gacha_history', cleanup: 'playerUid' },
  { name: 'friendships', cleanup: 'friendship' },
];

export const PLAYER_COLLECTION_NAMES: readonly string[] = PLAYER_COLLECTIONS.map((spec) => spec.name);

export async function deletePlayerCollections(gameDb: Db, uid: number): Promise<void> {
  const uidValue = new Int32(uid);
  await Promise.all(
    PLAYER_COLLECTIONS.map((spec) => {
      const collection = gameDb.collection(spec.name);
      switch (spec.cleanup) {
        case 'uid':
          return collection.deleteOne({ _id: uidValue });
        case 'playerUid':
          return collection.deleteMany({ playerUid: uidValue });
        case 'friendship':
          return collection.deleteMany({
            $or: [{ playerUid: uidValue }, { friendUid: uidValue }],
          });
      }
    })
  );
}
