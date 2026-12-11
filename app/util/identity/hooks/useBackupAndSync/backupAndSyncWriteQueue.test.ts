import { BACKUPANDSYNC_FEATURES } from '@metamask/profile-sync-controller/user-storage';
import {
  enqueueBackupAndSyncWrite,
  peekNextBackupAndSyncValue,
  resetBackupAndSyncWriteQueueForTests,
  type BackupAndSyncFeature,
} from './backupAndSyncWriteQueue';

const mainFeature = BACKUPANDSYNC_FEATURES.main;
const accountFeature = BACKUPANDSYNC_FEATURES.accountSyncing;

describe('backupAndSyncWriteQueue', () => {
  beforeEach(() => {
    resetBackupAndSyncWriteQueueForTests();
  });

  it('reads the next toggle without storing it', () => {
    expect(peekNextBackupAndSyncValue(mainFeature, false)).toBe(true);
    expect(peekNextBackupAndSyncValue(mainFeature, false)).toBe(true);
  });

  it('persists only the latest value when toggles overlap before the write starts', async () => {
    const write = jest.fn().mockResolvedValue(undefined);

    const first = enqueueBackupAndSyncWrite(mainFeature, false, write);
    const second = enqueueBackupAndSyncWrite(mainFeature, true, write);
    await first;
    await second;

    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(mainFeature, true);
  });

  it('writes a newer value after the in-flight write finishes', async () => {
    let releaseFirst: () => void = () => undefined;
    const write = jest.fn(
      async (_feature: BackupAndSyncFeature, enabled: boolean) => {
        if (enabled) {
          return;
        }
        await new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
      },
    );

    const first = enqueueBackupAndSyncWrite(mainFeature, false, write);
    await Promise.resolve();
    expect(peekNextBackupAndSyncValue(mainFeature, false)).toBe(true);

    const second = enqueueBackupAndSyncWrite(mainFeature, true, write);
    releaseFirst();
    await first;
    await second;

    expect(write).toHaveBeenNthCalledWith(1, mainFeature, false);
    expect(write).toHaveBeenNthCalledWith(2, mainFeature, true);
  });

  it('continues with the next feature after a write throws', async () => {
    const write = jest
      .fn()
      .mockRejectedValueOnce(new Error('storage failed'))
      .mockResolvedValueOnce(undefined);

    const first = enqueueBackupAndSyncWrite(mainFeature, false, write);
    await Promise.resolve();
    const second = enqueueBackupAndSyncWrite(accountFeature, true, write);
    await first;
    await second;

    expect(write).toHaveBeenNthCalledWith(1, mainFeature, false);
    expect(write).toHaveBeenNthCalledWith(2, accountFeature, true);
  });

  it('forgets an intent cleared between tests', () => {
    const hangingWrite = async () => {
      await new Promise<void>(() => undefined);
    };
    void enqueueBackupAndSyncWrite(mainFeature, true, hangingWrite);

    expect(peekNextBackupAndSyncValue(mainFeature, false)).toBe(false);

    resetBackupAndSyncWriteQueueForTests();

    expect(peekNextBackupAndSyncValue(mainFeature, false)).toBe(true);
  });
});
