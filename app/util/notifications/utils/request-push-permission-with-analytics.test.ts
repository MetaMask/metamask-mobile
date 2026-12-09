import NotificationService, {
  isPushPermissionGranted,
} from '../services/NotificationService';
import {
  canShowOsPushPermissionDialog,
  waitForReturnFromSystemSettings,
} from './promptOsPushPermission';
import { notifyOsPushPermissionChanged } from './push-notification-os-permission-sync';
import {
  promptOnboardingOsPushPermission,
  requestPushPermissionWithAnalytics,
} from './request-push-permission-with-analytics';

jest.mock('../services/NotificationService', () => ({
  __esModule: true,
  default: {
    requestPushNotificationsPermission: jest.fn(),
  },
  isPushPermissionGranted: jest.fn(),
}));

jest.mock('./promptOsPushPermission', () => ({
  canShowOsPushPermissionDialog: jest.fn(),
  waitForReturnFromSystemSettings: jest.fn(),
}));

jest.mock('./push-notification-os-permission-sync', () => ({
  notifyOsPushPermissionChanged: jest.fn(),
}));

describe('requestPushPermissionWithAnalytics', () => {
  const setup = (requestResult: boolean | Error) => {
    const calls: string[] = [];
    const trackOsPromptShown = jest.fn(() => {
      calls.push('shown');
    });
    const trackOsPromptResponse = jest.fn(() => {
      calls.push('response');
    });
    const requestPushPermission = jest.fn(async () => {
      calls.push('request');
      if (requestResult instanceof Error) {
        throw requestResult;
      }
      return requestResult;
    });
    return {
      calls,
      trackOsPromptShown,
      trackOsPromptResponse,
      requestPushPermission,
    };
  };

  it.each([
    { granted: true, response: 'allowed' },
    { granted: false, response: 'denied' },
  ])(
    'tracks the prompt around the request and returns $granted',
    async ({ granted, response }) => {
      const deps = setup(granted);

      const result = await requestPushPermissionWithAnalytics(deps);

      expect(result).toBe(granted);
      expect(deps.calls).toEqual(['shown', 'request', 'response']);
      expect(deps.trackOsPromptShown).toHaveBeenCalledWith('push_permission');
      expect(deps.trackOsPromptResponse).toHaveBeenCalledWith(
        'push_permission',
        response,
      );
    },
  );

  it('does not track a response when the request throws', async () => {
    const deps = setup(new Error('boom'));

    await expect(requestPushPermissionWithAnalytics(deps)).rejects.toThrow(
      'boom',
    );

    expect(deps.trackOsPromptShown).toHaveBeenCalledTimes(1);
    expect(deps.trackOsPromptResponse).not.toHaveBeenCalled();
  });
});

describe('promptOnboardingOsPushPermission', () => {
  const trackOsPromptShown = jest.fn();
  const trackOsPromptResponse = jest.fn();
  const requestPushPermission = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(canShowOsPushPermissionDialog).mockResolvedValue(true);
    jest.mocked(waitForReturnFromSystemSettings).mockResolvedValue(undefined);
    jest
      .mocked(NotificationService.requestPushNotificationsPermission)
      .mockResolvedValue(false);
    jest.mocked(isPushPermissionGranted).mockResolvedValue(false);
    requestPushPermission.mockResolvedValue(false);
  });

  it('returns granted without prompting when already granted', async () => {
    const result = await promptOnboardingOsPushPermission({
      nativeOsPermissionEnabled: true,
      hasRequestedOsPrompt: false,
      requestPushPermission,
      trackOsPromptShown,
      trackOsPromptResponse,
    });

    expect(result).toEqual({
      permissionEnabled: true,
      didRouteToSystemSettings: false,
    });
    expect(canShowOsPushPermissionDialog).not.toHaveBeenCalled();
    expect(requestPushPermission).not.toHaveBeenCalled();
  });

  it('shows the native dialog with analytics when dialog can be shown', async () => {
    requestPushPermission.mockResolvedValue(true);

    const result = await promptOnboardingOsPushPermission({
      nativeOsPermissionEnabled: false,
      hasRequestedOsPrompt: false,
      requestPushPermission,
      trackOsPromptShown,
      trackOsPromptResponse,
    });

    expect(result).toEqual({
      permissionEnabled: true,
      didRouteToSystemSettings: false,
    });
    expect(canShowOsPushPermissionDialog).toHaveBeenCalledWith(false);
    expect(trackOsPromptShown).toHaveBeenCalledWith('push_permission');
    expect(trackOsPromptResponse).toHaveBeenCalledWith(
      'push_permission',
      'allowed',
    );
  });

  it('redirects to system settings when dialog cannot be shown and detects grant on return', async () => {
    jest.mocked(canShowOsPushPermissionDialog).mockResolvedValue(false);
    jest
      .mocked(NotificationService.requestPushNotificationsPermission)
      .mockResolvedValue(true);
    jest.mocked(isPushPermissionGranted).mockResolvedValue(true);

    const result = await promptOnboardingOsPushPermission({
      nativeOsPermissionEnabled: false,
      hasRequestedOsPrompt: true,
      requestPushPermission,
      trackOsPromptShown,
      trackOsPromptResponse,
    });

    expect(result).toEqual({
      permissionEnabled: true,
      didRouteToSystemSettings: true,
    });
    expect(canShowOsPushPermissionDialog).toHaveBeenCalledWith(true);
    expect(requestPushPermission).not.toHaveBeenCalled();
    expect(trackOsPromptShown).not.toHaveBeenCalled();
    expect(waitForReturnFromSystemSettings).toHaveBeenCalledTimes(1);
    expect(notifyOsPushPermissionChanged).toHaveBeenCalledTimes(1);
  });

  it('returns ungranted when user cancels the settings alert', async () => {
    jest.mocked(canShowOsPushPermissionDialog).mockResolvedValue(false);
    jest
      .mocked(NotificationService.requestPushNotificationsPermission)
      .mockResolvedValue(false);

    const result = await promptOnboardingOsPushPermission({
      nativeOsPermissionEnabled: false,
      hasRequestedOsPrompt: false,
      requestPushPermission,
      trackOsPromptShown,
      trackOsPromptResponse,
    });

    expect(result).toEqual({
      permissionEnabled: false,
      didRouteToSystemSettings: true,
    });
    expect(waitForReturnFromSystemSettings).not.toHaveBeenCalled();
    expect(notifyOsPushPermissionChanged).not.toHaveBeenCalled();
  });
});
