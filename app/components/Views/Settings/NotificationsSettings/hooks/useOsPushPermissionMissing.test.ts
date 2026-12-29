import { act, renderHook } from '@testing-library/react-native';
import { AppState, Platform } from 'react-native';
import { useSelector } from 'react-redux';
import NotificationService, {
  canOsPromptForPushPermission,
  getPushPermissionStatus,
  isPushPermissionPromptable,
  requestPushPermissions,
} from '../../../../../util/notifications/services/NotificationService';
import { syncPushNotificationOsPermission } from '../../../../../util/notifications/utils/push-notification-os-permission-sync';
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
  () => ({
    syncPushNotificationOsPermission: jest.fn(),
  }),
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
});
