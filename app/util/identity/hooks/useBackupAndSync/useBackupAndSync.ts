import { useCallback, useSyncExternalStore } from 'react';
import { setIsBackupAndSyncFeatureEnabled as setIsBackupAndSyncFeatureEnabledAction } from '../../../../actions/identity';
import {
  enqueueBackupAndSyncWrite,
  getBackupAndSyncStorageError,
  setBackupAndSyncStorageError,
  subscribeBackupAndSyncStorageError,
  type BackupAndSyncFeature,
} from './backupAndSyncWriteQueue';

/**
 * Custom hook to set the enablement status of a backup and sync feature.
 * Writes are serialized so a newer toggle replaces one that has not started.
 * Storage errors are shared, so the settings error modal shows the latest
 * failure from the main, account, or contact write.
 *
 * @returns The feature setter, the latest storage error, and its dismiss action.
 */
export function useBackupAndSync(): {
  setIsBackupAndSyncFeatureEnabled: (
    feature: BackupAndSyncFeature,
    enabled: boolean,
  ) => Promise<void>;
  error: string | null;
  dismissError: () => void;
} {
  const error = useSyncExternalStore(
    subscribeBackupAndSyncStorageError,
    getBackupAndSyncStorageError,
    getBackupAndSyncStorageError,
  );

  const setIsBackupAndSyncFeatureEnabled = useCallback(
    async (feature: BackupAndSyncFeature, enabled: boolean) => {
      await enqueueBackupAndSyncWrite(
        feature,
        enabled,
        async (queuedFeature, queuedEnabled) => {
          setBackupAndSyncStorageError(null);

          try {
            const outcome = await setIsBackupAndSyncFeatureEnabledAction(
              queuedFeature,
              queuedEnabled,
            );
            if (typeof outcome === 'string' && outcome.length > 0) {
              setBackupAndSyncStorageError(outcome);
            }
          } catch (e: unknown) {
            const errorMessage =
              e instanceof Error ? e.message : JSON.stringify(e ?? '');
            setBackupAndSyncStorageError(errorMessage);
          }
        },
      );
    },
    [],
  );

  const dismissError = useCallback(() => {
    setBackupAndSyncStorageError(null);
  }, []);

  return { setIsBackupAndSyncFeatureEnabled, error, dismissError };
}
