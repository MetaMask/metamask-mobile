import { act, renderHook, waitFor } from '@testing-library/react-native';

// eslint-disable-next-line import-x/no-namespace
import * as Actions from '../../../actions/notification/helpers';
import {
  createMockNotificationEthReceived,
  createMockNotificationEthSent,
} from '../../../components/UI/Notification/__mocks__/mock_notifications';
// eslint-disable-next-line import-x/no-namespace
import * as Selectors from '../../../selectors/notifications';
import { renderHookWithProvider } from '../../test/renderWithProvider';
// eslint-disable-next-line import-x/no-namespace
import * as NotificationStorageKeys from '../constants/notification-storage-keys';
import { isPushPermissionGranted } from '../services/NotificationService';
import { promptOsPushPermissionIfNeeded } from '../utils/promptOsPushPermission';
import {
  useContiguousLoading,
  useDisableNotifications,
  useEnableNotifications,
  useListNotifications,
  useMarkNotificationAsRead,
} from './useNotifications';

jest.mock('../constants', () => ({
  isNotificationsFeatureEnabled: () => true,
}));

jest.mock('../services/NotificationService', () => ({
  isPushPermissionGranted: jest.fn(),
}));

jest.mock('../utils/promptOsPushPermission', () => ({
  promptOsPushPermissionIfNeeded: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  jest.resetAllMocks();
});

describe('useNotifications - useListNotifications()', () => {
  const arrangeMocks = () => {
    const mockFetchNotifications = jest.spyOn(Actions, 'fetchNotifications');
    const mockSelectLoading = jest.spyOn(
      Selectors,
      'selectIsFetchingMetamaskNotifications',
    );
    const mockSelectData = jest.spyOn(Selectors, 'getNotificationsList');

    return {
      mockFetchNotifications,
      mockSelectLoading,
      mockSelectData,
    };
  };

  type Mocks = ReturnType<typeof arrangeMocks>;
  const arrangeAct = async (mutateMocks?: (mocks: Mocks) => void) => {
    // Arrange
    const mocks = arrangeMocks();
    mutateMocks?.(mocks);

    // Act
    const hook = renderHookWithProvider(() => useListNotifications());
    await act(() => hook.result.current.listNotifications());
    await waitFor(() =>
      expect(mocks.mockFetchNotifications).toHaveBeenCalled(),
    );

    return { mocks, hook };
  };

  it('successfully invokes action', async () => {
    const { mocks } = await arrangeAct();
    expect(mocks.mockSelectLoading).toHaveBeenCalled();
    expect(mocks.mockSelectData).toHaveBeenCalled();
  });

  it('creates an error when fails', async () => {
    const { hook } = await arrangeAct((m) => {
      m.mockFetchNotifications.mockRejectedValue(new Error('Test Error'));
    });

    expect(hook.result.current.error).toBeDefined();
  });
});

describe('useNotifications - useEnableNotifications()', () => {
  const arrangeMocks = () => {
    const mockPromptOsPushPermission = jest
      .mocked(promptOsPushPermissionIfNeeded)
      .mockResolvedValue(true);
    const mockIsPushPermissionGranted = jest
      .mocked(isPushPermissionGranted)
      .mockResolvedValue(true);
    const mockEnableNotifications = jest
      .spyOn(Actions, 'enableNotifications')
      .mockResolvedValue(undefined);
    const mockSelectLoading = jest.spyOn(
      Selectors,
      'selectIsUpdatingMetamaskNotifications',
    );
    const mockSelectData = jest.spyOn(
      Selectors,
      'selectIsMetamaskNotificationsEnabled',
    );

    return {
      mockPromptOsPushPermission,
      mockIsPushPermissionGranted,
      mockEnableNotifications,
      mockSelectLoading,
      mockSelectData,
    };
  };

  type Mocks = ReturnType<typeof arrangeMocks>;
  const arrangeAct = async (mutateMocks?: (mocks: Mocks) => void) => {
    // Arrange
    const mocks = arrangeMocks();
    mutateMocks?.(mocks);

    // Act
    const hook = renderHookWithProvider(() => useEnableNotifications(), {
      state: { onboarding: { pushNotificationOsPromptRequested: false } },
    });
    let result: boolean | undefined;
    await act(async () => {
      result = await hook.result.current.enableNotifications();
    });
    await waitFor(() =>
      expect(mocks.mockEnableNotifications).toHaveBeenCalled(),
    );

    return { mocks, hook, result };
  };

  it('prompts OS push permission first and passes result into a single enableNotifications call', async () => {
    const { mocks, result } = await arrangeAct();
    expect(result).toBe(true);
    expect(mocks.mockPromptOsPushPermission).toHaveBeenCalledWith({
      hasRequestedOsPrompt: false,
      promptMode: 'dialog-or-settings',
    });
    expect(mocks.mockSelectLoading).toHaveBeenCalled();
    expect(mocks.mockSelectData).toHaveBeenCalled();
    expect(mocks.mockEnableNotifications).toHaveBeenCalledWith({
      hasMarketingConsent: false,
      productAnnouncementEnabled: false,
      registerPushNotifications: true,
    });
    expect(
      mocks.mockPromptOsPushPermission.mock.invocationCallOrder[0],
    ).toBeLessThan(mocks.mockEnableNotifications.mock.invocationCallOrder[0]);
  });

  it('passes the current marketing consent and pushNotificationOsPromptRequested state', async () => {
    const mocks = arrangeMocks();

    const hook = renderHookWithProvider(() => useEnableNotifications(), {
      state: {
        security: { dataCollectionForMarketing: true },
        onboarding: { pushNotificationOsPromptRequested: true },
      },
    });
    await act(() => hook.result.current.enableNotifications());
    await waitFor(() =>
      expect(mocks.mockEnableNotifications).toHaveBeenCalled(),
    );

    expect(mocks.mockPromptOsPushPermission).toHaveBeenCalledWith({
      hasRequestedOsPrompt: true,
      promptMode: 'dialog-or-settings',
    });
    expect(mocks.mockEnableNotifications).toHaveBeenCalledWith({
      hasMarketingConsent: true,
      productAnnouncementEnabled: true,
      registerPushNotifications: true,
    });
  });

  it('passes dialog-only promptMode when configured', async () => {
    const mocks = arrangeMocks();

    const hook = renderHookWithProvider(
      () => useEnableNotifications({ pushPromptMode: 'dialog-only' }),
      { state: { onboarding: { pushNotificationOsPromptRequested: false } } },
    );
    await act(async () => {
      await hook.result.current.enableNotifications();
    });

    expect(mocks.mockPromptOsPushPermission).toHaveBeenCalledWith({
      hasRequestedOsPrompt: false,
      promptMode: 'dialog-only',
    });
  });

  it('checks OS permission silently without prompting when pushPromptMode is none', async () => {
    const mocks = arrangeMocks();
    mocks.mockIsPushPermissionGranted.mockResolvedValue(false);

    const hook = renderHookWithProvider(() =>
      useEnableNotifications({ pushPromptMode: 'none' }),
    );
    await act(async () => {
      await hook.result.current.enableNotifications();
    });

    expect(mocks.mockPromptOsPushPermission).not.toHaveBeenCalled();
    expect(mocks.mockIsPushPermissionGranted).toHaveBeenCalledTimes(1);
    expect(mocks.mockEnableNotifications).toHaveBeenCalledWith({
      hasMarketingConsent: false,
      productAnnouncementEnabled: false,
      registerPushNotifications: false,
    });
  });

  it('enables in-app notifications non-blockingly when OS push permission is denied', async () => {
    const { mocks, result } = await arrangeAct((m) => {
      m.mockPromptOsPushPermission.mockResolvedValue(false);
    });

    expect(result).toBe(true);
    expect(mocks.mockEnableNotifications).toHaveBeenCalledWith({
      hasMarketingConsent: false,
      productAnnouncementEnabled: false,
      registerPushNotifications: false,
    });
  });

  it('keeps activation successful when storing the refresh timestamp fails', async () => {
    const expiration = jest
      .spyOn(
        NotificationStorageKeys,
        'updateNotificationSubscriptionExpiration',
      )
      .mockRejectedValueOnce(new Error('Storage unavailable'));

    const { result } = await arrangeAct();

    expect(expiration).toHaveBeenCalledTimes(1);
    expect(result).toBe(true);
    expiration.mockRestore();
  });

  it('sets error and returns false when backend enable fails', async () => {
    const { hook, result } = await arrangeAct((m) => {
      m.mockEnableNotifications.mockRejectedValue(new Error('Test Error'));
    });

    expect(result).toBe(false);
    expect(hook.result.current.error).toBeDefined();
  });

  it('throws helper failures when requested by the caller', async () => {
    const mocks = arrangeMocks();
    mocks.mockEnableNotifications.mockRejectedValue(new Error('Test Error'));
    const hook = renderHookWithProvider(() =>
      useEnableNotifications({
        pushPromptMode: 'dialog-or-settings',
        throwOnError: true,
      }),
    );

    await expect(
      act(async () => {
        await hook.result.current.enableNotifications();
      }),
    ).rejects.toThrow('Test Error');

    expect(hook.result.current.error).toBeDefined();
  });
});

describe('useNotifications - useDisableNotifications()', () => {
  const arrangeMocks = () => {
    const mockDisableNotifications = jest
      .spyOn(Actions, 'disableNotifications')
      .mockResolvedValue(undefined);
    const mockSelectLoading = jest.spyOn(
      Selectors,
      'selectIsUpdatingMetamaskNotifications',
    );
    const mockSelectData = jest.spyOn(
      Selectors,
      'selectIsMetamaskNotificationsEnabled',
    );

    return {
      mockDisableNotifications,
      mockSelectLoading,
      mockSelectData,
    };
  };

  type Mocks = ReturnType<typeof arrangeMocks>;
  const arrangeAct = async (mutateMocks?: (mocks: Mocks) => void) => {
    // Arrange
    const mocks = arrangeMocks();
    mutateMocks?.(mocks);

    // Act
    const hook = renderHookWithProvider(() => useDisableNotifications());
    let result: boolean | undefined;
    await act(async () => {
      result = await hook.result.current.disableNotifications();
    });
    await waitFor(() =>
      expect(mocks.mockDisableNotifications).toHaveBeenCalled(),
    );

    return { mocks, hook, result };
  };

  it('returns true after disabling push and global notifications', async () => {
    const { mocks, result } = await arrangeAct();

    expect(result).toBe(true);
    expect(mocks.mockSelectLoading).toHaveBeenCalled();
    expect(mocks.mockSelectData).toHaveBeenCalled();
  });

  it('returns false when global notification disable fails', async () => {
    const { hook, result } = await arrangeAct((m) => {
      m.mockDisableNotifications.mockRejectedValue(new Error('Test Error'));
    });

    expect(result).toBe(false);
    expect(hook.result.current.error).toBeDefined();
  });

  it('delegates push and global disablement to one helper call', async () => {
    const { mocks } = await arrangeAct();

    expect(mocks.mockDisableNotifications).toHaveBeenCalledTimes(1);
  });
});

describe('useNotifications - useMarkNotificationAsRead()', () => {
  const arrangeMocks = () => {
    const mockMarkNotificationsAsRead = jest
      .spyOn(Actions, 'markNotificationsAsRead')
      .mockImplementation(jest.fn());
    const mockData = [
      createMockNotificationEthSent(),
      createMockNotificationEthReceived(),
    ];
    return {
      mockMarkNotificationsAsRead,
      mockData,
    };
  };

  it('successfully invokes action', async () => {
    // Arrange
    const mocks = arrangeMocks();

    // Act
    const hook = renderHookWithProvider(() => useMarkNotificationAsRead());
    await act(() => hook.result.current.markNotificationAsRead(mocks.mockData));

    // Assert
    await waitFor(() =>
      expect(mocks.mockMarkNotificationsAsRead).toHaveBeenCalled(),
    );
  });
});

describe('useNotifications - useContiguousLoading()', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const arrangeHook = (loading1: boolean, loading2: boolean) =>
    renderHook(
      ({ loadingParam1, loadingParam2 }) =>
        useContiguousLoading(loadingParam1, loadingParam2),
      {
        initialProps: { loadingParam1: loading1, loadingParam2: loading2 },
      },
    );

  const assertResultAfterMs = (
    ms: number,
    result: ReturnType<typeof arrangeHook>['result'],
    expectedValue: boolean,
  ) => {
    act(() => {
      jest.advanceTimersByTime(ms);
    });
    expect(result.current).toBe(expectedValue);
  };

  it('returns true when either loadingParam1 or loadingParam2 is true', () => {
    const { result, rerender } = arrangeHook(true, false);
    expect(result.current).toBe(true);

    rerender({ loadingParam1: false, loadingParam2: true });
    expect(result.current).toBe(true);
  });

  it('returns false after both loadingParam1 and loadingParam2 are false and delay has passed', () => {
    const { result, rerender } = arrangeHook(true, false);
    expect(result.current).toBe(true);

    // Toggle both loading states off
    rerender({ loadingParam1: false, loadingParam2: false });
    expect(result.current).toBe(true);

    // Wait for contiguous loading to expire
    assertResultAfterMs(100, result, false);
  });

  it('remains true if loadingParam1 or loadingParam2 becomes true again before delay expires', () => {
    const { result, rerender } = arrangeHook(true, false);
    expect(result.current).toBe(true);

    // Toggle both loading states off
    rerender({ loadingParam1: false, loadingParam2: false });
    expect(result.current).toBe(true);

    // Wait a little, but not long enough to contiguous loading to expire
    assertResultAfterMs(50, result, true);

    // Rerender with loading set to true
    rerender({ loadingParam1: false, loadingParam2: true });
    expect(result.current).toBe(true);

    // Now if we we wait, it should still remain true since loading params are enabled
    assertResultAfterMs(200, result, true);
  });
});
