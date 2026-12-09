import { renderHook, act } from '@testing-library/react-hooks';
import { waitFor } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { toast } from '@metamask/design-system-react-native';
import { useRewardsNotificationsNudge } from './useRewardsNotificationsNudge';
import { selectIsMetamaskNotificationsEnabled } from '../../../../selectors/notifications';
import { isNotificationsFeatureEnabled } from '../../../../util/notifications/constants';
import { useEnableNotifications } from '../../../../util/notifications/hooks/useNotifications';

const mockShowToast = jest.fn();
const mockEnableNotifications = jest.fn();
const mockEnableNotificationsNudge = jest.fn(
  (linkButtonOptions: { label: string; onPress: () => Promise<void> }) => ({
    variant: 'Plain',
    hasNoTimeout: true,
    linkButtonOptions,
  }),
);
const mockLoadingToast = jest.fn((title: string, subtitle?: string) => ({
  variant: 'loading',
  title,
  subtitle,
}));
const mockErrorToast = jest.fn((title: string) => ({
  variant: 'error',
  title,
}));
jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('./useRewardsToast', () => ({
  __esModule: true,
  default: jest.fn(() => ({
    showToast: mockShowToast,
    RewardsToastOptions: {
      enableNotificationsNudge: mockEnableNotificationsNudge,
      loading: mockLoadingToast,
      error: mockErrorToast,
    },
  })),
}));

jest.mock('../../../../util/notifications/hooks/useNotifications', () => ({
  useEnableNotifications: jest.fn(() => ({
    enableNotifications: mockEnableNotifications,
  })),
}));

jest.mock('../../../../util/notifications/constants', () => ({
  isNotificationsFeatureEnabled: jest.fn(() => true),
}));

jest.mock('../../../../../locales/i18n', () => ({
  strings: (key: string) => {
    const translations: Record<string, string> = {
      'rewards.notifications_nudge.turn_on_button': 'Turn on',
      'rewards.notifications_nudge.loading': 'Enabling notifications...',
      'rewards.notifications_nudge.loading_description':
        'This may take a moment.',
      'rewards.notifications_nudge.enable_error':
        'Failed to enable notifications',
    };
    return translations[key] || key;
  },
}));

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  return {
    ...actual,
    toast: Object.assign(jest.fn(), { dismiss: jest.fn() }),
  };
});

const mockUseSelector = useSelector as jest.MockedFunction<typeof useSelector>;

function mockSelectors({
  notificationsEnabled,
}: {
  notificationsEnabled: boolean;
}) {
  mockUseSelector.mockImplementation((selector) => {
    if (selector === selectIsMetamaskNotificationsEnabled) {
      return notificationsEnabled;
    }
    return undefined;
  });
}

function renderNudgeHook(options?: {
  enabled?: boolean;
  onNotificationsEnabled?: () => void;
}) {
  return renderHook(() => useRewardsNotificationsNudge(options));
}

describe('useRewardsNotificationsNudge', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockEnableNotifications.mockResolvedValue(true);
    mockSelectors({ notificationsEnabled: true });
    (isNotificationsFeatureEnabled as jest.Mock).mockReturnValue(true);
  });

  it('configures useEnableNotifications with dialog-or-settings and throwOnError', () => {
    renderNudgeHook();

    expect(useEnableNotifications).toHaveBeenCalledWith({
      pushPromptMode: 'dialog-or-settings',
      throwOnError: true,
    });
  });

  it('returns enabled state when notifications and push are enabled', () => {
    const { result } = renderNudgeHook();

    expect(result.current.areNotificationsEnabled).toBe(true);
    expect(result.current.canPromptToEnableNotifications).toBe(true);
    expect(result.current.shouldPromptToEnableNotifications).toBe(false);
  });

  it('returns prompt state when notifications are disabled and feature flag is on', () => {
    mockSelectors({ notificationsEnabled: false });

    const { result } = renderNudgeHook();

    expect(result.current.areNotificationsEnabled).toBe(false);
    expect(result.current.canPromptToEnableNotifications).toBe(true);
    expect(result.current.shouldPromptToEnableNotifications).toBe(true);
  });

  it('shows the notifications nudge and enables notifications from its CTA', async () => {
    mockSelectors({ notificationsEnabled: false });
    const { result } = renderNudgeHook();

    let didShow = false;
    act(() => {
      didShow = result.current.showEnableNotificationsNudge();
    });

    expect(didShow).toBe(true);
    expect(mockEnableNotificationsNudge).toHaveBeenCalledWith({
      label: 'Turn on',
      onPress: expect.any(Function),
    });
    expect(mockShowToast).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'Plain',
        onClose: expect.any(Function),
      }),
    );

    const linkButtonOptions = mockEnableNotificationsNudge.mock.calls[0][0] as {
      onPress: () => Promise<void>;
    };
    await act(async () => {
      await linkButtonOptions.onPress();
    });

    expect(mockEnableNotifications).toHaveBeenCalledTimes(1);
    expect(toast.dismiss).toHaveBeenCalledTimes(1);
    expect(mockShowToast).toHaveBeenCalledTimes(2);
    expect(mockShowToast).toHaveBeenLastCalledWith(
      expect.objectContaining({ variant: 'loading' }),
    );
  });

  it('shows error toast if enableNotifications fails', async () => {
    mockSelectors({ notificationsEnabled: false });
    mockEnableNotifications.mockRejectedValue(new Error('failed'));
    const { result } = renderNudgeHook();

    act(() => {
      result.current.showEnableNotificationsNudge();
    });

    const linkButtonOptions = mockEnableNotificationsNudge.mock.calls[0][0] as {
      onPress: () => Promise<void>;
    };
    await act(async () => {
      await linkButtonOptions.onPress();
    });

    expect(toast.dismiss).toHaveBeenCalledTimes(1);
    expect(mockShowToast).toHaveBeenLastCalledWith(
      expect.objectContaining({ variant: 'error' }),
    );
  });

  it('calls onNotificationsEnabled callback after successful non-blocking enable', async () => {
    mockSelectors({ notificationsEnabled: false });
    const onNotificationsEnabled = jest.fn();
    const { result } = renderNudgeHook({ onNotificationsEnabled });

    act(() => {
      result.current.showEnableNotificationsNudge();
    });

    const linkButtonOptions = mockEnableNotificationsNudge.mock.calls[0][0] as {
      onPress: () => Promise<void>;
    };
    await act(async () => {
      await linkButtonOptions.onPress();
    });

    expect(mockEnableNotifications).toHaveBeenCalledTimes(1);
    expect(onNotificationsEnabled).toHaveBeenCalledTimes(1);
  });

  it('does not call onNotificationsEnabled callback when enableNotifications fails', async () => {
    mockSelectors({ notificationsEnabled: false });
    mockEnableNotifications.mockRejectedValue(new Error('failed'));
    const onNotificationsEnabled = jest.fn();
    const { result } = renderNudgeHook({ onNotificationsEnabled });

    act(() => {
      result.current.showEnableNotificationsNudge();
    });

    const linkButtonOptions = mockEnableNotificationsNudge.mock.calls[0][0] as {
      onPress: () => Promise<void>;
    };
    await act(async () => {
      await linkButtonOptions.onPress();
    });

    expect(onNotificationsEnabled).not.toHaveBeenCalled();
  });

  it('runs deferred action immediately when notifications are already enabled', async () => {
    const action = jest.fn();
    const { result } = renderNudgeHook();

    let didRun = false;
    await act(async () => {
      didRun = await result.current.runAfterNotificationsEnabled(action);
    });

    expect(didRun).toBe(true);
    expect(action).toHaveBeenCalledTimes(1);
    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('runs pending action immediately after Turn On resolves even when device push remains unregistered', async () => {
    mockSelectors({ notificationsEnabled: false });
    const action = jest.fn();
    const { result } = renderNudgeHook();

    await act(async () => {
      await result.current.runAfterNotificationsEnabled(action);
    });

    expect(action).not.toHaveBeenCalled();

    const linkButtonOptions = mockEnableNotificationsNudge.mock.calls[0][0] as {
      onPress: () => Promise<void>;
    };
    await act(async () => {
      await linkButtonOptions.onPress();
    });

    expect(action).toHaveBeenCalledTimes(1);
    expect(toast.dismiss).toHaveBeenCalledTimes(1);
  });

  it('defers action until notifications become enabled externally', async () => {
    let notificationsEnabled = false;
    mockSelectors({ notificationsEnabled });
    const action = jest.fn();
    const { result, rerender } = renderNudgeHook();

    let didRun = true;
    await act(async () => {
      didRun = await result.current.runAfterNotificationsEnabled(action);
    });

    expect(didRun).toBe(false);
    expect(action).not.toHaveBeenCalled();
    expect(mockShowToast).toHaveBeenCalledTimes(1);

    notificationsEnabled = true;
    mockSelectors({ notificationsEnabled });
    rerender();

    await waitFor(() => {
      expect(action).toHaveBeenCalledTimes(1);
    });
    expect(toast.dismiss).toHaveBeenCalledTimes(1);
  });

  it('shows loading toast before deferred action runs via effect', async () => {
    let notificationsEnabled = false;
    mockSelectors({ notificationsEnabled });
    const action = jest.fn();
    const { result, rerender } = renderNudgeHook();

    await act(async () => {
      await result.current.runAfterNotificationsEnabled(action);
    });

    notificationsEnabled = true;
    mockSelectors({ notificationsEnabled });
    rerender();

    await waitFor(() => {
      expect(action).toHaveBeenCalledTimes(1);
    });

    expect(mockShowToast).toHaveBeenCalledTimes(2);
    expect(mockShowToast).toHaveBeenLastCalledWith(
      expect.objectContaining({ variant: 'loading' }),
    );
  });

  it('does not run or prompt when notifications are disabled and feature flag is off', async () => {
    mockSelectors({ notificationsEnabled: false });
    (isNotificationsFeatureEnabled as jest.Mock).mockReturnValue(false);
    const action = jest.fn();
    const { result } = renderNudgeHook();

    let didRun = true;
    await act(async () => {
      didRun = await result.current.runAfterNotificationsEnabled(action);
    });

    expect(didRun).toBe(false);
    expect(action).not.toHaveBeenCalled();
    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('returns false from showEnableNotificationsNudge when the nudge is unavailable', () => {
    mockSelectors({ notificationsEnabled: false });
    (isNotificationsFeatureEnabled as jest.Mock).mockReturnValue(false);
    const { result } = renderNudgeHook();

    let didShow = true;
    act(() => {
      didShow = result.current.showEnableNotificationsNudge();
    });

    expect(didShow).toBe(false);
    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('clears pending deferred action when the nudge is dismissed', async () => {
    let notificationsEnabled = false;
    mockSelectors({ notificationsEnabled });
    const action = jest.fn();
    const { result, rerender } = renderNudgeHook();

    await act(async () => {
      await result.current.runAfterNotificationsEnabled(action);
    });

    const toastConfig = mockShowToast.mock.calls[0][0] as {
      onClose: () => void;
    };
    act(() => {
      toastConfig.onClose();
    });

    notificationsEnabled = true;
    mockSelectors({ notificationsEnabled });
    rerender();

    expect(action).not.toHaveBeenCalled();
  });

  it('closeEnableNotificationsNudge clears pending action and closes the toast', async () => {
    let notificationsEnabled = false;
    mockSelectors({ notificationsEnabled });
    const action = jest.fn();
    const { result, rerender } = renderNudgeHook();

    await act(async () => {
      await result.current.runAfterNotificationsEnabled(action);
    });

    act(() => {
      result.current.closeEnableNotificationsNudge();
    });

    notificationsEnabled = true;
    mockSelectors({ notificationsEnabled });
    rerender();

    expect(toast.dismiss).toHaveBeenCalledTimes(1);
    expect(action).not.toHaveBeenCalled();
  });
});
