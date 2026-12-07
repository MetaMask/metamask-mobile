import { act } from '@testing-library/react-native';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import { syncPushNotificationOsPermission } from '../../../../../util/notifications/utils/push-notification-os-permission-sync';
import { promptOsPushPermissionIfNeeded } from '../promptOsPushPermission';
import { usePromptOsPushPermission } from './usePromptOsPushPermission';

jest.mock('../promptOsPushPermission', () => ({
  promptOsPushPermissionIfNeeded: jest.fn(),
}));

jest.mock(
  '../../../../../util/notifications/utils/push-notification-os-permission-sync',
  () => ({
    syncPushNotificationOsPermission: jest.fn(),
  }),
);

describe('usePromptOsPushPermission', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(promptOsPushPermissionIfNeeded).mockResolvedValue(true);
    jest.mocked(syncPushNotificationOsPermission).mockResolvedValue(undefined);
  });

  it('passes hasRequestedOsPrompt from Redux and syncs push registration on grant', async () => {
    const { result } = renderHookWithProvider(
      () => usePromptOsPushPermission(),
      {
        state: { onboarding: { pushNotificationOsPromptRequested: true } },
      },
    );

    let granted = false;
    await act(async () => {
      granted = await result.current();
    });

    expect(granted).toBe(true);
    expect(promptOsPushPermissionIfNeeded).toHaveBeenCalledWith({
      hasRequestedOsPrompt: true,
    });
    expect(syncPushNotificationOsPermission).toHaveBeenCalledTimes(1);
  });

  it('skips push sync when OS permission remains ungranted', async () => {
    jest.mocked(promptOsPushPermissionIfNeeded).mockResolvedValue(false);

    const { result } = renderHookWithProvider(
      () => usePromptOsPushPermission(),
      {
        state: { onboarding: { pushNotificationOsPromptRequested: false } },
      },
    );

    let granted = true;
    await act(async () => {
      granted = await result.current({ promptMode: 'dialog-only' });
    });

    expect(granted).toBe(false);
    expect(promptOsPushPermissionIfNeeded).toHaveBeenCalledWith({
      hasRequestedOsPrompt: false,
      promptMode: 'dialog-only',
    });
    expect(syncPushNotificationOsPermission).not.toHaveBeenCalled();
  });
});
