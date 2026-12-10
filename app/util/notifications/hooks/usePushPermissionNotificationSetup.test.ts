import Engine from '../../../core/Engine';
import { act, waitFor } from '@testing-library/react-native';
import { renderHookWithProvider } from '../../test/renderWithProvider';

import {
  assertIsFeatureEnabled,
  enableNotifications,
  getNotificationSetupBlocker,
  hasNotificationPreferences,
  setMarketingNotificationPreferencesEnabled,
} from '../../../actions/notification/helpers';
import { updateNotificationSubscriptionExpiration } from '../constants/notification-storage-keys';
import {
  requestOnboardingPushPermission,
  requestPushPermissions,
} from '../services/NotificationService';
import Logger from '../../Logger';
import { usePushPermissionNotificationSetup } from './usePushPermissionNotificationSetup';

jest.mock('../../../core/Engine', () => ({
  context: {
    AnalyticsController: { state: { optedInToMarketing: false } },
    KeyringController: { state: { isUnlocked: true } },
    AuthenticationController: {
      state: { isSignedIn: true },
      performSignIn: jest.fn().mockResolvedValue(undefined),
    },
    NotificationServicesController: {
      state: { isUpdatingMetamaskNotifications: false },
    },
  },
}));

jest.mock('../../../actions/notification/helpers', () => ({
  assertIsFeatureEnabled: jest.fn(),
  enableNotifications: jest.fn(),
  getNotificationSetupBlocker: jest.fn(),
  hasNotificationPreferences: jest.fn(),
  setMarketingNotificationPreferencesEnabled: jest.fn(),
}));

jest.mock('../constants/notification-storage-keys', () => ({
  updateNotificationSubscriptionExpiration: jest.fn(),
}));

jest.mock('../services/NotificationService', () => ({
  requestOnboardingPushPermission: jest.fn(),
  requestPushPermissions: jest.fn(),
}));

jest.mock('../../Logger', () => ({
  error: jest.fn(),
}));

describe('usePushPermissionNotificationSetup', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Engine.context.AnalyticsController.state.optedInToMarketing = false;
    Engine.context.KeyringController.state.isUnlocked = true;
    Engine.context.AuthenticationController.state.isSignedIn = true;
    Engine.context.NotificationServicesController.state.isUpdatingMetamaskNotifications = false;
    jest.mocked(assertIsFeatureEnabled).mockImplementation(() => undefined);
    jest.mocked(getNotificationSetupBlocker).mockReturnValue(undefined);
    jest.mocked(requestOnboardingPushPermission).mockResolvedValue(true);
    jest.mocked(requestPushPermissions).mockResolvedValue(true);
    jest.mocked(enableNotifications).mockResolvedValue(undefined);
    jest.mocked(hasNotificationPreferences).mockResolvedValue(false);
    jest
      .mocked(setMarketingNotificationPreferencesEnabled)
      .mockResolvedValue(undefined);
    jest
      .mocked(updateNotificationSubscriptionExpiration)
      .mockResolvedValue(undefined);
  });

  it('requests native push permission before MetaMask notification setup', async () => {
    const { result } = renderHookWithProvider(() =>
      usePushPermissionNotificationSetup(),
    );

    let nativePermissionEnabled = false;
    await act(async () => {
      nativePermissionEnabled = await result.current.requestPushPermission();
    });

    expect(nativePermissionEnabled).toBe(true);
    expect(requestPushPermissions).toHaveBeenCalledTimes(1);
    expect(hasNotificationPreferences).not.toHaveBeenCalled();
    expect(enableNotifications).not.toHaveBeenCalled();

    act(() => {
      void result.current.enableNotificationsInBackground(
        nativePermissionEnabled,
      );
    });

    await waitFor(() => {
      expect(enableNotifications).toHaveBeenCalledWith({
        registerPushNotifications: true,
      });
    });
    expect(
      jest.mocked(requestPushPermissions).mock.invocationCallOrder[0],
    ).toBeLessThan(
      jest.mocked(hasNotificationPreferences).mock.invocationCallOrder[0],
    );
    expect(
      jest.mocked(hasNotificationPreferences).mock.invocationCallOrder[0],
    ).toBeLessThan(
      jest.mocked(enableNotifications).mock.invocationCallOrder[0],
    );
    expect(updateNotificationSubscriptionExpiration).toHaveBeenCalledTimes(1);
  });

  it('initializes new notification preferences without deprecated marketing options or a marketing update', async () => {
    Engine.context.AnalyticsController.state.optedInToMarketing = true;
    const { result } = renderHookWithProvider(() =>
      usePushPermissionNotificationSetup(),
    );

    act(() => {
      void result.current.enableNotificationsInBackground(true);
    });

    await waitFor(() => {
      expect(updateNotificationSubscriptionExpiration).toHaveBeenCalledTimes(1);
    });
    expect(enableNotifications).toHaveBeenCalledTimes(1);
    expect(jest.mocked(enableNotifications).mock.calls[0][0]).toStrictEqual({
      registerPushNotifications: true,
    });
    expect(setMarketingNotificationPreferencesEnabled).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: 'enables the marketing preferences when consent is on',
      consent: true,
    },
    {
      label: 'leaves the marketing preferences off without consent',
      consent: false,
    },
  ])('with existing preferences, $label', async ({ consent }) => {
    jest.mocked(hasNotificationPreferences).mockResolvedValue(true);
    Engine.context.AnalyticsController.state.optedInToMarketing = consent;
    const { result } = renderHookWithProvider(() =>
      usePushPermissionNotificationSetup(),
    );

    await act(async () => {
      await result.current.enableNotificationsInBackground(true);
    });

    await waitFor(() => {
      expect(enableNotifications).toHaveBeenCalledWith({
        registerPushNotifications: true,
      });
    });
    if (!consent) {
      expect(setMarketingNotificationPreferencesEnabled).not.toHaveBeenCalled();
      return;
    }
    expect(setMarketingNotificationPreferencesEnabled).toHaveBeenCalledWith(
      true,
    );
    expect(
      jest.mocked(enableNotifications).mock.invocationCallOrder[0],
    ).toBeLessThan(
      jest.mocked(setMarketingNotificationPreferencesEnabled).mock
        .invocationCallOrder[0],
    );
  });

  it('reads updated marketing consent at call time when consent starts false and is confirmed before background setup', async () => {
    jest.mocked(hasNotificationPreferences).mockResolvedValue(true);
    Engine.context.AnalyticsController.state.optedInToMarketing = false;
    const { result } = renderHookWithProvider(() =>
      usePushPermissionNotificationSetup(),
    );
    const staleEnableNotificationsInBackground =
      result.current.enableNotificationsInBackground;

    Engine.context.AnalyticsController.state.optedInToMarketing = true;

    await act(async () => {
      await staleEnableNotificationsInBackground(true);
    });

    expect(setMarketingNotificationPreferencesEnabled).toHaveBeenCalledWith(
      true,
    );
  });

  it('enables in-app notifications without push registration when native permission is denied', async () => {
    jest.mocked(requestPushPermissions).mockResolvedValue(false);
    const { result } = renderHookWithProvider(() =>
      usePushPermissionNotificationSetup(),
    );

    let nativePermissionEnabled = true;
    await act(async () => {
      nativePermissionEnabled = await result.current.requestPushPermission();
    });

    expect(nativePermissionEnabled).toBe(false);

    act(() => {
      void result.current.enableNotificationsInBackground(
        nativePermissionEnabled,
      );
    });

    await waitFor(() => {
      expect(enableNotifications).toHaveBeenCalledWith({
        registerPushNotifications: false,
      });
    });
    expect(updateNotificationSubscriptionExpiration).toHaveBeenCalledTimes(1);
  });

  it('treats native permission request errors as denied', async () => {
    jest
      .mocked(requestPushPermissions)
      .mockRejectedValue(new Error('permission failed'));
    const { result } = renderHookWithProvider(() =>
      usePushPermissionNotificationSetup(),
    );

    let nativePermissionEnabled = true;
    await act(async () => {
      nativePermissionEnabled = await result.current.requestPushPermission();
    });

    expect(nativePermissionEnabled).toBe(false);
    expect(Logger.error).toHaveBeenCalled();
  });

  it('treats feature gate assertion errors as denied', async () => {
    jest.mocked(assertIsFeatureEnabled).mockImplementation(() => {
      throw new Error('feature disabled');
    });
    const { result } = renderHookWithProvider(() =>
      usePushPermissionNotificationSetup(),
    );

    let nativePermissionEnabled = true;
    await act(async () => {
      nativePermissionEnabled = await result.current.requestPushPermission();
    });

    expect(nativePermissionEnabled).toBe(false);
    expect(requestPushPermissions).not.toHaveBeenCalled();
    expect(Logger.error).toHaveBeenCalled();
  });

  it('logs background setup failures without throwing', async () => {
    jest
      .mocked(enableNotifications)
      .mockRejectedValue(new Error('setup failed'));
    const { result } = renderHookWithProvider(() =>
      usePushPermissionNotificationSetup(),
    );

    act(() => {
      void result.current.enableNotificationsInBackground(true);
    });

    await waitFor(() => {
      expect(Logger.error).toHaveBeenCalled();
    });
    expect(updateNotificationSubscriptionExpiration).not.toHaveBeenCalled();
  });

  it('returns true and logs when expiration persistence fails after setup succeeds', async () => {
    jest
      .mocked(updateNotificationSubscriptionExpiration)
      .mockRejectedValueOnce(new Error('storage failed'));
    const { result } = renderHookWithProvider(() =>
      usePushPermissionNotificationSetup(),
    );

    let enabled: boolean | undefined;
    await act(async () => {
      enabled = await result.current.enableNotificationsInBackground(true);
    });

    expect(enabled).toBe(true);
    expect(Logger.error).toHaveBeenCalledWith(
      expect.any(Error),
      'Failed to persist notification subscription expiration',
    );
  });

  const onboardingBlockers = {
    locked: 'locked',
    'signed out': 'signed-out',
    updating: 'updating',
  } as const;

  it.each(
    Object.keys(onboardingBlockers) as (keyof typeof onboardingBlockers)[],
  )('does not opt in during onboarding when %s', async (condition) => {
    if (condition === 'signed out') {
      // Sign-in is attempted but does not take effect; the recheck blocks setup.
      Engine.context.AuthenticationController.state.isSignedIn = false;
      jest
        .mocked(getNotificationSetupBlocker)
        .mockImplementation(({ requireSignedIn = false } = {}) =>
          requireSignedIn ? 'signed-out' : undefined,
        );
    } else {
      jest
        .mocked(getNotificationSetupBlocker)
        .mockReturnValue(onboardingBlockers[condition]);
    }
    const { result } = renderHookWithProvider(() =>
      usePushPermissionNotificationSetup({ onboarding: true }),
    );

    let enabled: boolean | undefined;
    await act(async () => {
      enabled = await result.current.enableNotificationsInBackground(true);
    });

    expect(enabled).toBe(false);
    expect(enableNotifications).not.toHaveBeenCalled();
    expect(setMarketingNotificationPreferencesEnabled).not.toHaveBeenCalled();
  });

  it('does not opt in during onboarding when the OS permission is denied', async () => {
    const { result } = renderHookWithProvider(() =>
      usePushPermissionNotificationSetup({ onboarding: true }),
    );

    let enabled: boolean | undefined;
    await act(async () => {
      enabled = await result.current.enableNotificationsInBackground(false);
    });

    expect(enabled).toBe(false);
    expect(getNotificationSetupBlocker).not.toHaveBeenCalled();
    expect(enableNotifications).not.toHaveBeenCalled();
    expect(setMarketingNotificationPreferencesEnabled).not.toHaveBeenCalled();
  });

  it('requests the OS permission through the onboarding path', async () => {
    const { result } = renderHookWithProvider(() =>
      usePushPermissionNotificationSetup({ onboarding: true }),
    );

    let granted: boolean | undefined;
    await act(async () => {
      granted = await result.current.requestPushPermission();
    });

    expect(granted).toBe(true);
    expect(requestOnboardingPushPermission).toHaveBeenCalledTimes(1);
    expect(requestPushPermissions).not.toHaveBeenCalled();
  });

  it('returns the real OS answer on the onboarding path', async () => {
    jest.mocked(requestOnboardingPushPermission).mockResolvedValue(false);
    const { result } = renderHookWithProvider(() =>
      usePushPermissionNotificationSetup({ onboarding: true }),
    );

    let granted: boolean | undefined;
    await act(async () => {
      granted = await result.current.requestPushPermission();
    });

    expect(granted).toBe(false);
  });

  it('completes explicit sign-in before onboarding setup', async () => {
    Engine.context.AuthenticationController.state.isSignedIn = false;
    jest
      .mocked(Engine.context.AuthenticationController.performSignIn)
      .mockImplementationOnce(async () => {
        Engine.context.AuthenticationController.state.isSignedIn = true;
        return ['token'];
      });
    const { result } = renderHookWithProvider(() =>
      usePushPermissionNotificationSetup({ onboarding: true }),
    );

    await act(async () => {
      await result.current.enableNotificationsInBackground(true);
    });

    expect(
      Engine.context.AuthenticationController.performSignIn,
    ).toHaveBeenCalledTimes(1);
    expect(enableNotifications).toHaveBeenCalledWith({
      registerPushNotifications: true,
    });
  });

  it('does not enable when explicit sign-in fails', async () => {
    Engine.context.AuthenticationController.state.isSignedIn = false;
    jest
      .mocked(Engine.context.AuthenticationController.performSignIn)
      .mockRejectedValueOnce(new Error('sign-in failed'));
    const { result } = renderHookWithProvider(() =>
      usePushPermissionNotificationSetup({ onboarding: true }),
    );

    let enabled: boolean | undefined;
    await act(async () => {
      enabled = await result.current.enableNotificationsInBackground(true);
    });

    expect(enabled).toBe(false);
    expect(enableNotifications).not.toHaveBeenCalled();
    expect(Logger.error).toHaveBeenCalled();
  });
});
