import React from 'react';
import { act, renderHook } from '@testing-library/react-native';
import { NavigationContext } from '@react-navigation/native';
import { AppState, Platform } from 'react-native';
import { useSelector } from 'react-redux';
import NotificationService, {
  canOsPromptForPushPermission,
  getPushPermissionStatus,
  isPushPermissionPromptable,
  requestPushPermissions,
} from '../../../../../util/notifications/services/NotificationService';
import {
  notifyOsPushPermissionChanged,
  syncPushNotificationOsPermission,
} from '../../../../../util/notifications/utils/push-notification-os-permission-sync';
import { useOsPushPermissionMissing } from './useOsPushPermissionMissing';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock(
  '../../../../../util/notifications/services/NotificationService',
  () => ({
    __esModule: true,
    default: { openSystemSettings: jest.fn() },
    canOsPromptForPushPermission: jest.fn(),
    getPushPermissionStatus: jest.fn(),
    isPushPermissionPromptable: jest.fn(),
    requestPushPermissions: jest.fn(),
  }),
);

jest.mock(
  '../../../../../util/notifications/utils/push-notification-os-permission-sync',
  () => {
    const listeners = new Set<() => void>();
    return {
      syncPushNotificationOsPermission: jest.fn(),
      subscribeOsPushPermissionChanged: (listener: () => void) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      notifyOsPushPermissionChanged: () => {
        listeners.forEach((listener) => listener());
      },
    };
  },
);

const originalPlatform = Platform.OS;

const renderPermissionHook = async () => {
  const rendered = renderHook(() => useOsPushPermissionMissing());
  await act(async () => {
    await Promise.resolve();
  });
  return rendered;
};

describe('useOsPushPermissionMissing', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Platform.OS = 'ios';
    jest.mocked(useSelector).mockReturnValue(true);
    jest.mocked(canOsPromptForPushPermission).mockReturnValue(true);
    jest.mocked(getPushPermissionStatus).mockResolvedValue('granted');
    jest.mocked(isPushPermissionPromptable).mockResolvedValue(false);
    jest.mocked(requestPushPermissions).mockResolvedValue(true);
    jest.mocked(syncPushNotificationOsPermission).mockResolvedValue(undefined);
    jest.spyOn(AppState, 'addEventListener').mockReturnValue({
      remove: jest.fn(),
    });
  });

  afterEach(() => {
    Platform.OS = originalPlatform;
    jest.restoreAllMocks();
  });

  it('reports missing permission when iOS is promptable', async () => {
    jest.mocked(getPushPermissionStatus).mockResolvedValue('promptable');

    const { result } = await renderPermissionHook();

    expect(result.current.isMissing).toBe(true);
  });

  it('reports missing permission when iOS is denied', async () => {
    jest.mocked(getPushPermissionStatus).mockResolvedValue('denied');

    const { result } = await renderPermissionHook();

    expect(result.current.isMissing).toBe(true);
  });

  it('reports no missing permission when iOS is granted', async () => {
    jest.mocked(getPushPermissionStatus).mockResolvedValue('granted');

    const { result } = await renderPermissionHook();

    expect(result.current.isMissing).toBe(false);
  });

  it('requests permission from the Android 13+ CTA before the OS prompt is requested', async () => {
    Platform.OS = 'android';
    jest.mocked(useSelector).mockReturnValue(false);
    jest
      .mocked(getPushPermissionStatus)
      .mockResolvedValueOnce('denied')
      .mockResolvedValue('granted');

    const { result } = await renderPermissionHook();

    expect(result.current.isMissing).toBe(true);

    await act(async () => {
      await result.current.openPushPermissionSettings();
    });

    expect(requestPushPermissions).toHaveBeenCalledTimes(1);
    expect(syncPushNotificationOsPermission).toHaveBeenCalledTimes(1);
    expect(NotificationService.openSystemSettings).not.toHaveBeenCalled();
    expect(result.current.isMissing).toBe(false);
  });

  it('opens system settings from the Android 13+ CTA after the OS prompt is requested', async () => {
    Platform.OS = 'android';
    jest.mocked(useSelector).mockReturnValue(true);
    jest.mocked(getPushPermissionStatus).mockResolvedValue('denied');

    const { result } = await renderPermissionHook();

    expect(result.current.isMissing).toBe(true);

    await act(async () => {
      await result.current.openPushPermissionSettings();
    });

    expect(NotificationService.openSystemSettings).toHaveBeenCalledTimes(1);
    expect(requestPushPermissions).not.toHaveBeenCalled();
    expect(syncPushNotificationOsPermission).not.toHaveBeenCalled();
  });

  it('requests permission and re-registers push from the iOS promptable CTA', async () => {
    jest
      .mocked(getPushPermissionStatus)
      .mockResolvedValueOnce('promptable')
      .mockResolvedValue('granted');
    jest.mocked(isPushPermissionPromptable).mockResolvedValue(true);
    const { result } = await renderPermissionHook();

    await act(async () => {
      await result.current.openPushPermissionSettings();
    });

    expect(requestPushPermissions).toHaveBeenCalledTimes(1);
    expect(syncPushNotificationOsPermission).toHaveBeenCalledTimes(1);
    expect(NotificationService.openSystemSettings).not.toHaveBeenCalled();
    expect(result.current.isMissing).toBe(false);
  });

  it('keeps permission missing when the iOS prompt is declined', async () => {
    jest
      .mocked(getPushPermissionStatus)
      .mockResolvedValueOnce('promptable')
      .mockResolvedValue('denied');
    jest.mocked(isPushPermissionPromptable).mockResolvedValue(true);
    jest.mocked(requestPushPermissions).mockResolvedValue(false);
    const { result } = await renderPermissionHook();

    await act(async () => {
      await result.current.openPushPermissionSettings();
    });

    expect(requestPushPermissions).toHaveBeenCalledTimes(1);
    expect(syncPushNotificationOsPermission).not.toHaveBeenCalled();
    expect(NotificationService.openSystemSettings).not.toHaveBeenCalled();
    expect(result.current.isMissing).toBe(true);
  });

  it('opens system settings from the iOS denied CTA', async () => {
    jest.mocked(getPushPermissionStatus).mockResolvedValue('denied');
    jest.mocked(isPushPermissionPromptable).mockResolvedValue(false);
    const { result } = await renderPermissionHook();

    await act(async () => {
      await result.current.openPushPermissionSettings();
    });

    expect(NotificationService.openSystemSettings).toHaveBeenCalledTimes(1);
    expect(requestPushPermissions).not.toHaveBeenCalled();
    expect(syncPushNotificationOsPermission).not.toHaveBeenCalled();
    expect(result.current.isMissing).toBe(true);
  });

  it('opens system settings from the Android <13 CTA', async () => {
    Platform.OS = 'android';
    jest.mocked(canOsPromptForPushPermission).mockReturnValue(false);
    jest.mocked(getPushPermissionStatus).mockResolvedValue('denied');
    const { result } = await renderPermissionHook();

    expect(result.current.isMissing).toBe(true);

    await act(async () => {
      await result.current.openPushPermissionSettings();
    });

    expect(NotificationService.openSystemSettings).toHaveBeenCalledTimes(1);
    expect(isPushPermissionPromptable).not.toHaveBeenCalled();
    expect(requestPushPermissions).not.toHaveBeenCalled();
  });

  it('ignores stale permission checks when a newer check resolves first', async () => {
    let resolveMountCheck!: (status: 'denied' | 'granted') => void;
    let resolveEventCheck!: (status: 'denied' | 'granted') => void;
    jest
      .mocked(getPushPermissionStatus)
      .mockImplementationOnce(
        async () =>
          new Promise((resolve) => {
            resolveMountCheck = resolve;
          }),
      )
      .mockImplementationOnce(
        async () =>
          new Promise((resolve) => {
            resolveEventCheck = resolve;
          }),
      );

    const { result } = renderHook(() => useOsPushPermissionMissing());

    await act(async () => {
      notifyOsPushPermissionChanged();
      await Promise.resolve();
    });

    await act(async () => {
      resolveEventCheck('granted');
      await Promise.resolve();
    });
    expect(result.current.isMissing).toBe(false);

    await act(async () => {
      resolveMountCheck('denied');
      await Promise.resolve();
    });
    expect(result.current.isMissing).toBe(false);
  });

  it('refreshes permission state when the hosting screen regains focus', async () => {
    let focusHandler: (() => void) | undefined;
    const mockNavigation = {
      addListener: jest.fn((event: string, cb: () => void) => {
        if (event === 'focus') {
          focusHandler = cb;
        }
        return jest.fn();
      }),
    };
    jest
      .mocked(getPushPermissionStatus)
      .mockResolvedValueOnce('denied')
      .mockResolvedValueOnce('granted');

    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(
        NavigationContext.Provider,
        { value: mockNavigation as never },
        children,
      );

    const { result } = renderHook(() => useOsPushPermissionMissing(), {
      wrapper,
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.isMissing).toBe(true);

    await act(async () => {
      focusHandler?.();
      await Promise.resolve();
    });
    expect(result.current.isMissing).toBe(false);
  });
});
