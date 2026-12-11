import { BACKUPANDSYNC_FEATURES } from '@metamask/profile-sync-controller/user-storage';

export type BackupAndSyncFeature = keyof typeof BACKUPANDSYNC_FEATURES;

type BackupAndSyncWrite = (
  feature: BackupAndSyncFeature,
  enabled: boolean,
) => Promise<void>;

/**
 * Latest value requested for each feature, including a write that has already
 * started. Rapid toggles read this so they flip the in-flight intent rather
 * than a rendered value that has not caught up.
 */
const latestIntent = new Map<BackupAndSyncFeature, boolean>();

interface PendingBackupAndSyncWrite {
  enabled: boolean;
  write: BackupAndSyncWrite;
}

/** Values waiting to be persisted. A newer value replaces an older one. */
const pendingWrites = new Map<
  BackupAndSyncFeature,
  PendingBackupAndSyncWrite
>();

let writeChain: Promise<void> = Promise.resolve();

/** Active queue epoch. A test reset advances it and the previous drain stops. */
let queueGeneration = 0;

/**
 * Latest storage error from a finished write. Every hook subscriber reads
 * this, so the settings error modal shows account and contact failures too.
 */
let storageError: string | null = null;
const storageErrorListeners = new Set<() => void>();

/**
 * Subscribes to the shared backup-and-sync storage error.
 *
 * @param listener - Called after the error changes.
 * @returns Removes the listener.
 */
export function subscribeBackupAndSyncStorageError(
  listener: () => void,
): () => void {
  storageErrorListeners.add(listener);
  return () => {
    storageErrorListeners.delete(listener);
  };
}

/**
 * @returns The latest storage error, or null when the last write succeeded.
 */
export function getBackupAndSyncStorageError(): string | null {
  return storageError;
}

/**
 * Publishes a storage error to every backup-and-sync subscriber.
 *
 * @param next - Error text to show, or null after a write starts.
 */
export function setBackupAndSyncStorageError(next: string | null): void {
  if (storageError === next) {
    return;
  }
  storageError = next;
  storageErrorListeners.forEach((listener) => {
    listener();
  });
}

/**
 * Clears queued backup-and-sync intents. Test suites call this so one case
 * does not inherit another's in-flight feature value.
 */
export function resetBackupAndSyncWriteQueueForTests(): void {
  queueGeneration += 1;
  latestIntent.clear();
  pendingWrites.clear();
  writeChain = Promise.resolve();
  setBackupAndSyncStorageError(null);
}

/**
 * Next toggle value for a feature.
 * Uses the newest requested value while a write is still catching up to it.
 *
 * @param feature - Backup-and-sync feature being toggled.
 * @param renderedEnabled - Value currently shown by the switch.
 * @returns The value the next write should persist.
 */
export function peekNextBackupAndSyncValue(
  feature: BackupAndSyncFeature,
  renderedEnabled: boolean,
): boolean {
  const remembered = latestIntent.get(feature);
  const base = remembered ?? renderedEnabled;
  return !base;
}

async function drainBackupAndSyncWrites(
  generation = queueGeneration,
): Promise<void> {
  // A test reset gives the next queue its own generation.
  if (generation !== queueGeneration) {
    return;
  }

  const next = pendingWrites.entries().next().value;
  if (!next) {
    latestIntent.clear();
    return;
  }

  const [feature, pending] = next;
  pendingWrites.delete(feature);
  try {
    await pending.write(feature, pending.enabled);
  } catch {
    // Each write reports its storage error so later intents can still persist.
  }

  // Read the next intent after this write settles to preserve ordering and
  // coalesce requests that arrived during the write.
  return drainBackupAndSyncWrites(generation);
}

/**
 * Persists backup-and-sync feature values one at a time.
 * A newer request for the same feature replaces one that has not started,
 * and a write that is already running is followed by that newer value.
 *
 * @param feature - Feature to persist.
 * @param enabled - Value to persist.
 * @param write - Storage write for one feature value.
 * @returns Resolves when this request and any newer values queued behind it
 * have been handed to `write`.
 */
export async function enqueueBackupAndSyncWrite(
  feature: BackupAndSyncFeature,
  enabled: boolean,
  write: BackupAndSyncWrite,
): Promise<void> {
  latestIntent.set(feature, enabled);
  pendingWrites.set(feature, { enabled, write });

  const run = writeChain.then(async () => {
    await drainBackupAndSyncWrites();
  });
  writeChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}
