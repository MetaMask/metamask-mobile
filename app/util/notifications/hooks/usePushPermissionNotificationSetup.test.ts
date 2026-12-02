import Engine from '../../../core/Engine';
import { act, renderHook, waitFor } from '@testing-library/react-native';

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
    // Tests mutate Engine readiness flags; restore them so a failure or
    // reordering cannot leak state into later cases.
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
    const { result } = renderHook(() => usePushPermissionNotificationSetup());

    let nativePermissionEnabled = false;
    await act(async () => {
      nativePermissionEnabled = await result.current.requestPushPermission();
    });

    expect(nativePermissionEnabled).toBe(true);
    expect(requestPushPermissions).toHaveBeenCalledTimes(1);
    expect(hasNotificationPreferences).not.toHaveBeenCalled();
    expect(enableNotifications).not.toHaveBeenCalled();

    act(() => {
      result.current.enableNotificationsInBackground(nativePermissionEnabled);
    });

    await waitFor(() => {
      expect(enableNotifications).toHaveBeenCalledWith({
        hasMarketingConsent: true,
        productAnnouncementEnabled: true,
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

  it('passes marketing options when initializing notification preferences from the prompt', async () => {
    const { result } = renderHook(() => usePushPermissionNotificationSetup());

    act(() => {
      result.current.enableNotificationsInBackground(true);
    });

    await waitFor(() => {
      expect(enableNotifications).toHaveBeenCalledWith({
        hasMarketingConsent: true,
        productAnnouncementEnabled: true,
        registerPushNotifications: true,
      });
    });
    expect(setMarketingNotificationPreferencesEnabled).not.toHaveBeenCalled();
    expect(updateNotificationSubscriptionExpiration).toHaveBeenCalledTimes(1);
  });

  it('updates existing marketing preferences when enabling notifications from the prompt', async () => {
    jest.mocked(hasNotificationPreferences).mockResolvedValue(true);
    const { result } = renderHook(() => usePushPermissionNotificationSetup());

    act(() => {
      result.current.enableNotificationsInBackground(true);
    });

    await waitFor(() => {
      expect(enableNotifications).toHaveBeenCalledWith({
        registerPushNotifications: true,
      });
    });
    await waitFor(() =>
      expect(setMarketingNotificationPreferencesEnabled).toHaveBeenCalledWith(
        true,
      ),
    );
    expect(updateNotificationSubscriptionExpiration).toHaveBeenCalledTimes(1);
  });

  it('seeds product-only notification preferences when marketing consent is declined', async () => {
    const { result } = renderHook(() => usePushPermissionNotificationSetup());

    await act(async () => {
      await result.current.enableNotificationsInBackground(true, false);
    });

    await waitFor(() => {
      expect(enableNotifications).toHaveBeenCalledWith({
        hasMarketingConsent: false,
        productAnnouncementEnabled: true,
        registerPushNotifications: true,
      });
    });
    expect(setMarketingNotificationPreferencesEnabled).not.toHaveBeenCalled();
  });

  it('leaves existing marketing preferences unchanged when marketing consent is declined', async () => {
    jest.mocked(hasNotificationPreferences).mockResolvedValue(true);
    const { result } = renderHook(() => usePushPermissionNotificationSetup());

    await act(async () => {
      await result.current.enableNotificationsInBackground(true, false);
    });

    await waitFor(() => {
      expect(enableNotifications).toHaveBeenCalledWith({
        registerPushNotifications: true,
      });
    });
    await waitFor(() =>
      expect(updateNotificationSubscriptionExpiration).toHaveBeenCalledTimes(1),
    );
    expect(setMarketingNotificationPreferencesEnabled).not.toHaveBeenCalled();
  });

  it('enables in-app notifications without push registration when native permission is denied', async () => {
    jest.mocked(requestPushPermissions).mockResolvedValue(false);
    const { result } = renderHook(() => usePushPermissionNotificationSetup());

    let nativePermissionEnabled = true;
    await act(async () => {
      nativePermissionEnabled = await result.current.requestPushPermission();
    });

    expect(nativePermissionEnabled).toBe(false);

    act(() => {
      result.current.enableNotificationsInBackground(nativePermissionEnabled);
    });

    await waitFor(() => {
      expect(enableNotifications).toHaveBeenCalledWith({
        hasMarketingConsent: true,
        productAnnouncementEnabled: true,
        registerPushNotifications: false,
      });
    });
    expect(updateNotificationSubscriptionExpiration).toHaveBeenCalledTimes(1);
  });

  it('treats native permission request errors as denied', async () => {
    jest
      .mocked(requestPushPermissions)
      .mockRejectedValue(new Error('permission failed'));
    const { result } = renderHook(() => usePushPermissionNotificationSetup());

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
    const { result } = renderHook(() => usePushPermissionNotificationSetup());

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
    const { result } = renderHook(() => usePushPermissionNotificationSetup());

    act(() => {
      result.current.enableNotificationsInBackground(true);
    });

    await waitFor(() => {
      expect(Logger.error).toHaveBeenCalled();
    });
    expect(updateNotificationSubscriptionExpiration).not.toHaveBeenCalled();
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
    const { result } = renderHook(() =>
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
    const { result } = renderHook(() =>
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
    const { result } = renderHook(() =>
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
    const { result } = renderHook(() =>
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
    const { result } = renderHook(() =>
      usePushPermissionNotificationSetup({ onboarding: true }),
    );

    await act(async () => {
      await result.current.enableNotificationsInBackground(true);
    });

    expect(
      Engine.context.AuthenticationController.performSignIn,
    ).toHaveBeenCalledTimes(1);
    expect(enableNotifications).toHaveBeenCalledWith({
      hasMarketingConsent: true,
      productAnnouncementEnabled: true,
      registerPushNotifications: true,
    });
  });

  it('does not enable when explicit sign-in fails', async () => {
    Engine.context.AuthenticationController.state.isSignedIn = false;
    jest
      .mocked(Engine.context.AuthenticationController.performSignIn)
      .mockRejectedValueOnce(new Error('sign-in failed'));
    const { result } = renderHook(() =>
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
