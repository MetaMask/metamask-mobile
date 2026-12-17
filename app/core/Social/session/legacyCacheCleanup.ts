import { SOCIAL_LEADERBOARD_SNAPSHOT_PREFIX } from '#app/constants/storage';

async function removeControllerCache(): Promise<void> {
  const { ControllerStorage } = await import('#app/store/persistConfig');
  await ControllerStorage.removeItem('persist:SocialController');
}

async function removeLeaderboardSnapshots(): Promise<void> {
  const { default: storage } = await import('#app/store/storage-wrapper');
  const keys = await storage.getAllKeys();
  await Promise.allSettled(
    keys
      .filter((key) => key.startsWith(SOCIAL_LEADERBOARD_SNAPSHOT_PREFIX))
      .map(async (key) => storage.removeItem(key)),
  );
}

/**
 * Delete by key without parsing even malformed snapshots. Retry each startup:
 * a rollback can recreate either cache without changing the migration version.
 */
export async function cleanupLegacySocialCaches(): Promise<void> {
  await Promise.allSettled([
    removeControllerCache(),
    removeLeaderboardSnapshots(),
  ]);
}
