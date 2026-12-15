import '../../../../../tests/component-view/mocks';
import { fireEvent, waitFor } from '@testing-library/react-native';
import { strings } from '../../../../../locales/i18n';
import Engine from '../../../../core/Engine';
import { describeForPlatforms } from '../../../../../tests/component-view/platform';
import { renderBackupAndSyncSettings } from '../../../../../tests/component-view/renderers/identity';
import { BACKUPANDSYNC_FEATURES } from '@metamask/profile-sync-controller/user-storage';
import { BACKUP_AND_SYNC_FEATURES_TOGGLES_TEST_IDS } from '../../../UI/Identity/BackupAndSyncFeaturesToggles/BackupAndSyncFeaturesToggles.testIds';
import { BACKUP_AND_SYNC_TOGGLE_TEST_IDS } from '../../../UI/Identity/BackupAndSyncToggle/BackupAndSyncToggle.testIds';
import { resetBackupAndSyncWriteQueueForTests } from '../../../../util/identity/hooks/useBackupAndSync/backupAndSyncWriteQueue';

describeForPlatforms('BackupAndSyncSettings identity sync toggles', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetBackupAndSyncWriteQueueForTests();
  });

  it('keeps backup and sync off when the switch requests off twice during a write', async () => {
    let finishWrite: () => void = () => undefined;
    const setFeatureSpy = jest
      .spyOn(
        Engine.context.UserStorageController,
        'setIsBackupAndSyncFeatureEnabled',
      )
      .mockImplementationOnce(
        async () =>
          new Promise<void>((resolve) => {
            finishWrite = resolve;
          }),
      );
    const { getByTestId } = renderBackupAndSyncSettings();
    const requestOff = () =>
      fireEvent(
        getByTestId(BACKUP_AND_SYNC_TOGGLE_TEST_IDS.TOGGLE),
        'onValueChange',
        false,
      );

    requestOff();
    await waitFor(() => expect(setFeatureSpy).toHaveBeenCalledTimes(1));
    requestOff();
    finishWrite();

    await waitFor(() => {
      expect(setFeatureSpy.mock.calls).toEqual([
        [BACKUPANDSYNC_FEATURES.main, false],
        [BACKUPANDSYNC_FEATURES.main, false],
      ]);
    });
    setFeatureSpy.mockRestore();
  });

  it('disables account sync through user storage', async () => {
    const setFeatureSpy = jest.spyOn(
      Engine.context.UserStorageController,
      'setIsBackupAndSyncFeatureEnabled',
    );
    const { getByTestId } = renderBackupAndSyncSettings({
      stateOptions: {
        isAccountSyncingEnabled: true,
      },
    });

    fireEvent(
      getByTestId(
        BACKUP_AND_SYNC_FEATURES_TOGGLES_TEST_IDS.TOGGLE_ACCOUNT_SYNCING,
      ),
      'onValueChange',
      false,
    );

    await waitFor(() => {
      expect(setFeatureSpy).toHaveBeenCalledWith(
        BACKUPANDSYNC_FEATURES.accountSyncing,
        false,
      );
    });

    setFeatureSpy.mockRestore();
  });

  it('disables contact sync through user storage', async () => {
    const setFeatureSpy = jest.spyOn(
      Engine.context.UserStorageController,
      'setIsBackupAndSyncFeatureEnabled',
    );
    const { getByTestId } = renderBackupAndSyncSettings({
      stateOptions: {
        isContactSyncingEnabled: true,
      },
    });

    fireEvent(
      getByTestId(
        BACKUP_AND_SYNC_FEATURES_TOGGLES_TEST_IDS.TOGGLE_CONTACT_SYNCING,
      ),
      'onValueChange',
      false,
    );

    await waitFor(() => {
      expect(setFeatureSpy).toHaveBeenCalledWith(
        BACKUPANDSYNC_FEATURES.contactSyncing,
        false,
      );
    });

    setFeatureSpy.mockRestore();
  });

  it('shows an account sync write failure in the settings error modal', async () => {
    jest
      .spyOn(
        Engine.context.UserStorageController,
        'setIsBackupAndSyncFeatureEnabled',
      )
      .mockRejectedValueOnce(new Error('storage failed'));

    const { getByTestId, getByText } = renderBackupAndSyncSettings({
      stateOptions: {
        isAccountSyncingEnabled: true,
      },
    });

    fireEvent(
      getByTestId(
        BACKUP_AND_SYNC_FEATURES_TOGGLES_TEST_IDS.TOGGLE_ACCOUNT_SYNCING,
      ),
      'onValueChange',
      false,
    );

    await waitFor(() => {
      expect(getByText('storage failed')).toBeOnTheScreen();
    });
  });

  it('shows a contact sync write failure in the settings error modal', async () => {
    jest
      .spyOn(
        Engine.context.UserStorageController,
        'setIsBackupAndSyncFeatureEnabled',
      )
      .mockRejectedValueOnce(new Error('storage failed'));

    const { getByTestId, getByText } = renderBackupAndSyncSettings({
      stateOptions: {
        isContactSyncingEnabled: true,
      },
    });

    fireEvent(
      getByTestId(
        BACKUP_AND_SYNC_FEATURES_TOGGLES_TEST_IDS.TOGGLE_CONTACT_SYNCING,
      ),
      'onValueChange',
      false,
    );

    await waitFor(() => {
      expect(getByText('storage failed')).toBeOnTheScreen();
    });
  });

  it('keeps a dismissed storage error hidden when settings reopen', async () => {
    jest
      .spyOn(
        Engine.context.UserStorageController,
        'setIsBackupAndSyncFeatureEnabled',
      )
      .mockRejectedValueOnce(new Error('storage failed'));
    const { getByTestId, findByRole, unmount } = renderBackupAndSyncSettings({
      stateOptions: { isAccountSyncingEnabled: true },
    });
    fireEvent(
      getByTestId(
        BACKUP_AND_SYNC_FEATURES_TOGGLES_TEST_IDS.TOGGLE_ACCOUNT_SYNCING,
      ),
      'onValueChange',
      false,
    );
    const dismiss = await findByRole('button', {
      name: strings('app_settings.notifications_dismiss_modal'),
    });

    fireEvent.press(dismiss);
    unmount();
    const reopened = renderBackupAndSyncSettings();

    expect(reopened.queryByText('storage failed')).toBeNull();
  });
});
