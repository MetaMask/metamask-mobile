import {
  resolveOsPushPermissionAction,
  runOsPushPermissionAction,
} from './promptOsPushPermission';
import {
  promptOnboardingOsPushPermission,
  requestPushPermissionWithAnalytics,
} from './request-push-permission-with-analytics';

jest.mock('./promptOsPushPermission', () => ({
  resolveOsPushPermissionAction: jest.fn(),
  runOsPushPermissionAction: jest.fn(),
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
    jest.mocked(resolveOsPushPermissionAction).mockResolvedValue('dialog');
    jest
      .mocked(runOsPushPermissionAction)
      .mockImplementation(async (action, request) =>
        action === 'dialog' ? request() : action === 'granted',
      );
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
    expect(resolveOsPushPermissionAction).not.toHaveBeenCalled();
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
    expect(resolveOsPushPermissionAction).toHaveBeenCalledWith(false);
    expect(trackOsPromptShown).toHaveBeenCalledWith('push_permission');
    expect(trackOsPromptResponse).toHaveBeenCalledWith(
      'push_permission',
      'allowed',
    );
  });

  it.each([true, false])(
    'reports the Settings result %s without recording native-dialog analytics',
    async (granted) => {
      jest.mocked(resolveOsPushPermissionAction).mockResolvedValue('settings');
      jest.mocked(runOsPushPermissionAction).mockResolvedValue(granted);

      const result = await promptOnboardingOsPushPermission({
        nativeOsPermissionEnabled: false,
        hasRequestedOsPrompt: true,
        requestPushPermission,
        trackOsPromptShown,
        trackOsPromptResponse,
      });

      expect(result).toEqual({
        permissionEnabled: granted,
        didRouteToSystemSettings: true,
      });
      expect(resolveOsPushPermissionAction).toHaveBeenCalledWith(true);
      expect(runOsPushPermissionAction).toHaveBeenCalledWith(
        'settings',
        expect.any(Function),
      );
      expect(requestPushPermission).not.toHaveBeenCalled();
      expect(trackOsPromptShown).not.toHaveBeenCalled();
    },
  );
});
