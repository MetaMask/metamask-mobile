import { act } from '@testing-library/react-hooks';
import { renderHookWithProvider } from '../../../test/renderWithProvider';
// eslint-disable-next-line import-x/no-namespace
import * as actions from '../../../../actions/identity';
import { useBackupAndSync } from './useBackupAndSync';
import { BACKUPANDSYNC_FEATURES } from '@metamask/profile-sync-controller/user-storage';
import { resetBackupAndSyncWriteQueueForTests } from './backupAndSyncWriteQueue';

describe('useBackupAndSync()', () => {
  beforeEach(() => {
    resetBackupAndSyncWriteQueueForTests();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('enables backup and sync', async () => {
    const mockSetIsBackupAndSyncFeatureEnabledAction = jest.spyOn(
      actions,
      'setIsBackupAndSyncFeatureEnabled',
    );

    const { result } = renderHookWithProvider(() => useBackupAndSync(), {});
    await act(async () => {
      await result.current.setIsBackupAndSyncFeatureEnabled(
        BACKUPANDSYNC_FEATURES.main,
        true,
      );
    });

    expect(mockSetIsBackupAndSyncFeatureEnabledAction).toHaveBeenCalledWith(
      BACKUPANDSYNC_FEATURES.main,
      true,
    );
  });

  it('disables backup and sync', async () => {
    const mockSetIsBackupAndSyncFeatureEnabledAction = jest.spyOn(
      actions,
      'setIsBackupAndSyncFeatureEnabled',
    );

    const { result } = renderHookWithProvider(() => useBackupAndSync(), {});
    await act(async () => {
      await result.current.setIsBackupAndSyncFeatureEnabled(
        BACKUPANDSYNC_FEATURES.main,
        false,
      );
    });

    expect(mockSetIsBackupAndSyncFeatureEnabledAction).toHaveBeenCalledWith(
      BACKUPANDSYNC_FEATURES.main,
      false,
    );
  });

  it('surfaces a storage error returned by the action', async () => {
    jest
      .spyOn(actions, 'setIsBackupAndSyncFeatureEnabled')
      .mockResolvedValue('storage failed');

    const { result } = renderHookWithProvider(() => useBackupAndSync(), {});
    await act(async () => {
      await result.current.setIsBackupAndSyncFeatureEnabled(
        BACKUPANDSYNC_FEATURES.main,
        true,
      );
    });

    expect(result.current.error).toBe('storage failed');
  });

  it('shows an account or contact write failure to the settings subscriber', async () => {
    jest
      .spyOn(actions, 'setIsBackupAndSyncFeatureEnabled')
      .mockResolvedValueOnce('account failed')
      .mockResolvedValueOnce('contact failed');

    const featureToggle = renderHookWithProvider(() => useBackupAndSync(), {});
    const settingsToggle = renderHookWithProvider(() => useBackupAndSync(), {});

    await act(async () => {
      await featureToggle.result.current.setIsBackupAndSyncFeatureEnabled(
        BACKUPANDSYNC_FEATURES.accountSyncing,
        false,
      );
    });

    expect(settingsToggle.result.current.error).toBe('account failed');

    await act(async () => {
      await featureToggle.result.current.setIsBackupAndSyncFeatureEnabled(
        BACKUPANDSYNC_FEATURES.contactSyncing,
        false,
      );
    });

    expect(settingsToggle.result.current.error).toBe('contact failed');
  });

  it('persists only the latest value when toggles overlap', async () => {
    const setFeature = jest
      .spyOn(actions, 'setIsBackupAndSyncFeatureEnabled')
      .mockResolvedValue(undefined);

    const { result } = renderHookWithProvider(() => useBackupAndSync(), {});
    const first = result.current.setIsBackupAndSyncFeatureEnabled(
      BACKUPANDSYNC_FEATURES.main,
      false,
    );
    const second = result.current.setIsBackupAndSyncFeatureEnabled(
      BACKUPANDSYNC_FEATURES.main,
      true,
    );
    await act(async () => {
      await first;
      await second;
    });

    expect(setFeature).toHaveBeenCalledTimes(1);
    expect(setFeature).toHaveBeenCalledWith(BACKUPANDSYNC_FEATURES.main, true);
  });
});
