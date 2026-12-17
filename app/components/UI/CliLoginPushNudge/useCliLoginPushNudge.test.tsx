import { Alert } from 'react-native';
import { renderHook, act } from '@testing-library/react-native';
import { useCliLoginPushNudge } from './useCliLoginPushNudge';
import { useEnableFeatureNotifications } from '../../Views/Settings/NotificationsSettings/hooks/useEnableFeatureNotifications';
import {
  emitCliLoginPushNudge,
  __resetCliLoginPushNudgeListenersForTests,
} from '../../../core/AgenticCli/cliLoginPushNudgeSignal';

const mockEnableNotifications = jest.fn();
const mockIsNotificationsFeatureEnabled = jest.fn();

jest.mock('../../../util/notifications/constants', () => ({
  isNotificationsFeatureEnabled: () => mockIsNotificationsFeatureEnabled(),
}));

jest.mock(
  '../../Views/Settings/NotificationsSettings/hooks/useEnableFeatureNotifications',
  () => ({
    useEnableFeatureNotifications: jest.fn(() => ({
      enableFeatureNotifications: mockEnableNotifications,
    })),
  }),
);

jest.mock('../../../core/SDKConnectV2/services/logger', () => ({
  __esModule: true,
  default: { warn: jest.fn() },
}));

describe('useCliLoginPushNudge', () => {
  const renderNudge = () => renderHook(() => useCliLoginPushNudge());

  const emit = () => {
    act(() => {
      emitCliLoginPushNudge();
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    __resetCliLoginPushNudgeListenersForTests();
    mockIsNotificationsFeatureEnabled.mockReturnValue(true);
    mockEnableNotifications.mockResolvedValue(true);
    jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('targets the Agent wallet preference section', () => {
    renderNudge();

    expect(useEnableFeatureNotifications).toHaveBeenCalledWith('agenticCli');
  });

  it('is hidden initially', () => {
    const { result } = renderNudge();

    expect(result.current.isVisible).toBe(false);
  });

  it('becomes visible when the nudge signal is emitted', () => {
    const { result } = renderNudge();

    emit();

    expect(result.current.isVisible).toBe(true);
  });

  it('stays hidden when the notifications feature is disabled', () => {
    mockIsNotificationsFeatureEnabled.mockReturnValue(false);
    const { result } = renderNudge();

    emit();

    expect(result.current.isVisible).toBe(false);
  });

  it('delegates to shared non-blocking notification orchestrator on Yes', async () => {
    const { result } = renderNudge();
    emit();

    await act(async () => {
      await result.current.onYes();
    });

    expect(mockEnableNotifications).toHaveBeenCalledTimes(1);
    expect(result.current.isVisible).toBe(false);
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it('prevents concurrent duplicate enable calls while an activation is in flight', async () => {
    let resolveEnable: (() => void) | undefined;
    mockEnableNotifications.mockImplementationOnce(
      async () =>
        await new Promise<boolean>((resolve) => {
          resolveEnable = () => resolve(true);
        }),
    );

    const { result } = renderNudge();
    emit();

    let firstPromise: Promise<void> | undefined;
    act(() => {
      firstPromise = result.current.onYes();
      emitCliLoginPushNudge();
      void result.current.onYes();
    });

    expect(mockEnableNotifications).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveEnable?.();
      await firstPromise;
    });

    emit();
    await act(async () => {
      await result.current.onYes();
    });
    expect(mockEnableNotifications).toHaveBeenCalledTimes(2);
  });

  it('shows an error alert when enabling notifications fails', async () => {
    mockEnableNotifications.mockRejectedValue(new Error('Network error'));
    const { result } = renderNudge();
    emit();

    await act(async () => {
      await result.current.onYes();
    });

    expect(Alert.alert).toHaveBeenCalledWith(
      'Something went wrong',
      "We couldn't turn on notifications. Try again later.",
    );
    expect(result.current.isVisible).toBe(false);
  });

  it('hides on "Not now" without enabling', () => {
    const { result } = renderNudge();
    emit();

    act(() => {
      result.current.onNotNow();
    });

    expect(result.current.isVisible).toBe(false);
    expect(mockEnableNotifications).not.toHaveBeenCalled();
  });

  it('ignores button-driven close but hides on genuine dismissal', () => {
    const { result } = renderNudge();
    emit();

    act(() => {
      result.current.onClose(true);
    });
    expect(result.current.isVisible).toBe(true);

    act(() => {
      result.current.onClose(false);
    });
    expect(result.current.isVisible).toBe(false);
    expect(mockEnableNotifications).not.toHaveBeenCalled();
  });
});
