import { AppState, Platform, type AppStateStatus } from 'react-native';
import { waitFor } from '@testing-library/react-native';
import NotificationService, {
  canOsPromptForPushPermission,
  isPushPermissionGranted,
  isPushPermissionPromptable,
  requestPushPermissions,
} from '../services/NotificationService';
import { notifyOsPushPermissionChanged } from './push-notification-os-permission-sync';
import Logger from '../../Logger';
import {
  canShowOsPushPermissionDialog,
  LEAVE_FOREGROUND_TIMEOUT_MS,
  promptOsPushPermissionIfNeeded,
} from './promptOsPushPermission';

jest.mock('../../Logger');

jest.mock('./push-notification-os-permission-sync', () => ({
  notifyOsPushPermissionChanged: jest.fn(),
}));

jest.mock('../services/NotificationService', () => ({
  __esModule: true,
  default: { requestPushNotificationsPermission: jest.fn() },
  canOsPromptForPushPermission: jest.fn(),
  isPushPermissionGranted: jest.fn(),
  isPushPermissionPromptable: jest.fn(),
  requestPushPermissions: jest.fn(),
}));

describe('promptOsPushPermissionIfNeeded', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(canOsPromptForPushPermission).mockReturnValue(true);
  });

  it('returns true without prompting when permission is already granted', async () => {
    jest.mocked(isPushPermissionGranted).mockResolvedValue(true);

    await expect(promptOsPushPermissionIfNeeded()).resolves.toBe(true);

    expect(isPushPermissionPromptable).not.toHaveBeenCalled();
    expect(requestPushPermissions).not.toHaveBeenCalled();
    expect(
      NotificationService.requestPushNotificationsPermission,
    ).not.toHaveBeenCalled();
  });

  it('requests OS permission when it is promptable', async () => {
    jest
      .mocked(isPushPermissionGranted)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    jest.mocked(isPushPermissionPromptable).mockResolvedValue(true);
    jest.mocked(requestPushPermissions).mockResolvedValue(true);

    await expect(promptOsPushPermissionIfNeeded()).resolves.toBe(true);

    expect(requestPushPermissions).toHaveBeenCalledTimes(1);
    expect(notifyOsPushPermissionChanged).toHaveBeenCalledTimes(1);
    expect(
      NotificationService.requestPushNotificationsPermission,
    ).not.toHaveBeenCalled();
  });

  it('routes Android 13+ to the Settings alert once the OS prompt was already requested', async () => {
    const originalPlatform = Platform.OS;
    Platform.OS = 'android';
    try {
      jest.mocked(isPushPermissionGranted).mockResolvedValue(false);
      jest
        .mocked(NotificationService.requestPushNotificationsPermission)
        .mockResolvedValue(false);

      await expect(
        promptOsPushPermissionIfNeeded({ hasRequestedOsPrompt: true }),
      ).resolves.toBe(false);

      expect(requestPushPermissions).not.toHaveBeenCalled();
      expect(
        NotificationService.requestPushNotificationsPermission,
      ).toHaveBeenCalledTimes(1);
    } finally {
      Platform.OS = originalPlatform;
    }
  });

  it('skips the Settings alert when promptMode is dialog-only', async () => {
    jest.mocked(isPushPermissionGranted).mockResolvedValue(false);
    jest.mocked(isPushPermissionPromptable).mockResolvedValue(false);

    await expect(
      promptOsPushPermissionIfNeeded({ promptMode: 'dialog-only' }),
    ).resolves.toBe(false);

    expect(requestPushPermissions).not.toHaveBeenCalled();
    expect(
      NotificationService.requestPushNotificationsPermission,
    ).not.toHaveBeenCalled();
  });

  it('uses the preflight dialog and reads the actual OS result after the request', async () => {
    jest.mocked(isPushPermissionGranted).mockResolvedValue(false);
    jest.mocked(requestPushPermissions).mockResolvedValue(true);

    const granted = await promptOsPushPermissionIfNeeded({
      promptMode: 'dialog-only',
      action: 'dialog',
    });

    expect(granted).toBe(false);
    expect(requestPushPermissions).toHaveBeenCalledTimes(1);
    expect(isPushPermissionGranted).toHaveBeenCalledTimes(1);
    expect(isPushPermissionPromptable).not.toHaveBeenCalled();
  });

  describe('when the OS cannot show its permission dialog', () => {
    let appStateListener: (state: AppStateStatus) => void;
    const removeSubscription = jest.fn();

    beforeEach(() => {
      jest.mocked(isPushPermissionPromptable).mockResolvedValue(false);
      Object.defineProperty(AppState, 'currentState', {
        value: 'active',
        configurable: true,
        writable: true,
      });
      jest
        .spyOn(AppState, 'addEventListener')
        .mockImplementation((_type, listener) => {
          appStateListener = listener;
          return { remove: removeSubscription };
        });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('returns false without waiting when the Settings alert is dismissed', async () => {
      jest.mocked(isPushPermissionGranted).mockResolvedValue(false);
      jest
        .mocked(NotificationService.requestPushNotificationsPermission)
        .mockResolvedValue(false);

      await expect(promptOsPushPermissionIfNeeded()).resolves.toBe(false);

      expect(
        NotificationService.requestPushNotificationsPermission,
      ).toHaveBeenCalledTimes(1);
      expect(requestPushPermissions).not.toHaveBeenCalled();
      expect(AppState.addEventListener).not.toHaveBeenCalled();
    });

    it('reads the permission after the user returns from the system Settings', async () => {
      jest
        .mocked(isPushPermissionGranted)
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);
      jest
        .mocked(NotificationService.requestPushNotificationsPermission)
        .mockResolvedValue(true);
      const onSettled = jest.fn();

      const result = promptOsPushPermissionIfNeeded().then((granted) => {
        onSettled();
        return granted;
      });
      await waitFor(() => expect(AppState.addEventListener).toHaveBeenCalled());
      appStateListener('background');
      await Promise.resolve();

      expect(onSettled).not.toHaveBeenCalled();

      appStateListener('active');

      await expect(result).resolves.toBe(true);
      expect(isPushPermissionGranted).toHaveBeenCalledTimes(2);
      expect(removeSubscription).toHaveBeenCalledTimes(1);
      expect(notifyOsPushPermissionChanged).toHaveBeenCalledTimes(1);
    });

    it('stops waiting when the app never leaves the foreground', async () => {
      jest.useFakeTimers();
      jest.mocked(isPushPermissionGranted).mockResolvedValue(false);
      jest
        .mocked(NotificationService.requestPushNotificationsPermission)
        .mockResolvedValue(true);

      const result = promptOsPushPermissionIfNeeded();
      await waitFor(() => expect(AppState.addEventListener).toHaveBeenCalled());
      jest.advanceTimersByTime(LEAVE_FOREGROUND_TIMEOUT_MS);

      await expect(result).resolves.toBe(false);
      expect(removeSubscription).toHaveBeenCalledTimes(1);
    });

    it('routes Android API 32 to the Settings alert instead of the OS request', async () => {
      jest.mocked(canOsPromptForPushPermission).mockReturnValue(false);
      jest.mocked(isPushPermissionPromptable).mockResolvedValue(true);
      jest
        .mocked(isPushPermissionGranted)
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);
      jest
        .mocked(NotificationService.requestPushNotificationsPermission)
        .mockResolvedValue(true);

      const result = promptOsPushPermissionIfNeeded();
      await waitFor(() => expect(AppState.addEventListener).toHaveBeenCalled());
      appStateListener('background');
      appStateListener('active');

      await expect(result).resolves.toBe(true);
      expect(requestPushPermissions).not.toHaveBeenCalled();
      expect(
        NotificationService.requestPushNotificationsPermission,
      ).toHaveBeenCalledTimes(1);
    });
  });

  it('returns the current permission when the request fails', async () => {
    jest.mocked(isPushPermissionGranted).mockResolvedValue(false);
    jest.mocked(isPushPermissionPromptable).mockResolvedValue(true);
    jest.mocked(requestPushPermissions).mockRejectedValue(new Error('Timeout'));

    await expect(promptOsPushPermissionIfNeeded()).resolves.toBe(false);

    expect(Logger.error).toHaveBeenCalledTimes(1);
  });
});

describe('canShowOsPushPermissionDialog', () => {
  const originalPlatform = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(canOsPromptForPushPermission).mockReturnValue(true);
  });

  afterEach(() => {
    Platform.OS = originalPlatform;
  });

  it('follows the promptable state on iOS', async () => {
    Platform.OS = 'ios';
    jest.mocked(isPushPermissionPromptable).mockResolvedValue(true);

    await expect(canShowOsPushPermissionDialog(true)).resolves.toBe(true);

    jest.mocked(isPushPermissionPromptable).mockResolvedValue(false);

    await expect(canShowOsPushPermissionDialog(false)).resolves.toBe(false);
  });

  it('shows the dialog on Android 13+ only before the OS prompt is requested', async () => {
    Platform.OS = 'android';
    jest.mocked(isPushPermissionPromptable).mockResolvedValue(true);

    await expect(canShowOsPushPermissionDialog(false)).resolves.toBe(true);
    await expect(canShowOsPushPermissionDialog(true)).resolves.toBe(false);
    expect(isPushPermissionPromptable).not.toHaveBeenCalled();
  });

  it('never shows the dialog when the OS cannot prompt', async () => {
    Platform.OS = 'android';
    jest.mocked(canOsPromptForPushPermission).mockReturnValue(false);
    jest.mocked(isPushPermissionPromptable).mockResolvedValue(true);

    await expect(canShowOsPushPermissionDialog(false)).resolves.toBe(false);
    expect(isPushPermissionPromptable).not.toHaveBeenCalled();
  });
});
