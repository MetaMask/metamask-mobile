import { renderHookWithProvider } from '../../../../util/test/renderWithProvider';
import { usePerpsNotificationTooltip } from './usePerpsNotificationTooltip';
import { usePerpsSelector } from './usePerpsSelector';
import Engine from '../../../../core/Engine';
import { act, waitFor } from '@testing-library/react-native';
import { isPushPermissionGranted } from '../../../../util/notifications/services/NotificationService';

const mockGetPreferences = jest.fn();
jest.mock('../../../../actions/notification/helpers', () => ({
  getNotificationPreferences: () => mockGetPreferences(),
}));

jest.mock(
  '../../../../util/notifications/services/NotificationService',
  () => ({
    isPushPermissionGranted: jest.fn(),
  }),
);

// Mock Engine
jest.mock('../../../../core/Engine', () => ({
  context: {
    PerpsController: {
      markFirstOrderCompleted: jest.fn(),
    },
  },
}));

// Mock DevLogger
jest.mock('../../../../core/SDKConnect/utils/DevLogger', () => ({
  DevLogger: {
    log: jest.fn(),
  },
}));

jest.mock('./usePerpsSelector', () => ({
  usePerpsSelector: jest.fn(),
}));

describe('usePerpsNotificationTooltip', () => {
  // Reset mocks before each test
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(isPushPermissionGranted).mockResolvedValue(true);
    mockGetPreferences.mockResolvedValue({
      perps: {
        pushNotificationsEnabled: true,
        inAppNotificationsEnabled: true,
      },
    });
  });

  const setupHook = (
    registered: boolean,
    hasPlacedFirstOrder: boolean,
    isUpdatingFCMToken = false,
  ) => {
    jest.mocked(usePerpsSelector).mockReturnValue(hasPlacedFirstOrder);
    const state = {
      engine: {
        backgroundState: {
          NotificationServicesController: {
            isNotificationServicesEnabled: true,
          },
          NotificationServicesPushController: {
            isPushEnabled: true,
            fcmToken: registered ? 'test-token' : '',
            isUpdatingFCMToken,
          },
        },
      },
    };

    return renderHookWithProvider(() => usePerpsNotificationTooltip(), {
      state,
    });
  };

  it('should calculate shouldShowTooltip correctly - show when first order and notifications disabled', () => {
    const { result } = setupHook(false, false);
    expect(result.current.shouldShowTooltip).toBe(true);
    expect(result.current.isVisible).toBe(false);
  });

  it('should calculate shouldShowTooltip correctly - hide when not first order', () => {
    const { result } = setupHook(false, true);
    expect(result.current.shouldShowTooltip).toBe(false);
    expect(result.current.isVisible).toBe(false);
  });

  it('skips the nudge when device push and Perps channels are enabled', async () => {
    const { result } = setupHook(true, false);

    await waitFor(() => expect(result.current.isCheckingPush).toBe(false));

    expect(result.current.shouldShowTooltip).toBe(false);
    expect(result.current.isVisible).toBe(false);
  });

  it('nudges on the first order when both Perps channels are off on a ready device', async () => {
    mockGetPreferences.mockResolvedValue({
      perps: {
        pushNotificationsEnabled: false,
        inAppNotificationsEnabled: false,
      },
      agenticCli: {
        pushNotificationsEnabled: true,
        inAppNotificationsEnabled: true,
      },
    });

    const { result } = setupHook(true, false);

    await waitFor(() => expect(result.current.shouldShowTooltip).toBe(true));
  });

  it('does not check preferences after the first order has been consumed', () => {
    const { result } = setupHook(true, true);

    expect(result.current.shouldShowTooltip).toBe(false);
    expect(isPushPermissionGranted).not.toHaveBeenCalled();
    expect(mockGetPreferences).not.toHaveBeenCalled();
  });

  it('finishes the eligibility check without prompting if reading preferences fails', async () => {
    mockGetPreferences.mockRejectedValueOnce(new Error('offline'));

    const { result } = setupHook(true, false);

    await waitFor(() => expect(result.current.isCheckingPush).toBe(false));
    expect(result.current.shouldShowTooltip).toBe(false);
  });

  it('nudges after permission was revoked even with a cached token', async () => {
    jest.mocked(isPushPermissionGranted).mockResolvedValue(false);

    const { result } = setupHook(true, false);

    await waitFor(() => expect(result.current.shouldShowTooltip).toBe(true));
  });

  it('defers the first-order decision while registration is in flight', () => {
    const { result } = setupHook(false, false, true);

    expect(result.current.isCheckingPush).toBe(true);
    expect(result.current.shouldShowTooltip).toBe(false);
  });

  it('should make tooltip visible when showTooltip is called', () => {
    const { result } = setupHook(false, false);
    expect(result.current.isVisible).toBe(false);

    act(() => {
      result.current.showTooltip();
    });

    expect(result.current.isVisible).toBe(true);
  });

  it('should not make tooltip visible when showTooltip is called but shouldShowTooltip is false', () => {
    const { result } = setupHook(true, true);
    expect(result.current.shouldShowTooltip).toBe(false);
    expect(result.current.isVisible).toBe(false);

    act(() => {
      result.current.showTooltip();
    });

    expect(result.current.isVisible).toBe(false);
  });

  it('should make tooltip invisible when hideTooltip is called', () => {
    const { result } = setupHook(false, false);

    // First make visible
    act(() => {
      result.current.showTooltip();
    });
    expect(result.current.isVisible).toBe(true);

    // Then hide
    act(() => {
      result.current.hideTooltip();
    });

    expect(result.current.isVisible).toBe(false);
  });

  it('should call PerpsController.markFirstOrderCompleted when markFirstOrderCompleted is called', () => {
    const { result } = setupHook(false, false);

    result.current.markFirstOrderCompleted();

    expect(
      Engine.context.PerpsController.markFirstOrderCompleted,
    ).toHaveBeenCalled();
  });

  it('should set isVisible to false when markFirstOrderCompleted is called', () => {
    const { result } = setupHook(false, false);

    // First make visible
    act(() => {
      result.current.showTooltip();
    });
    expect(result.current.isVisible).toBe(true);

    // Mark completed should also hide tooltip
    act(() => {
      result.current.markFirstOrderCompleted();
    });

    expect(result.current.isVisible).toBe(false);
  });

  it('should expose hasPlacedFirstOrder from the selector', () => {
    const { result: resultWithoutFirstOrder } = setupHook(false, false);
    expect(resultWithoutFirstOrder.current.hasPlacedFirstOrder).toBe(false);

    const { result: resultWithFirstOrder } = setupHook(false, true);
    expect(resultWithFirstOrder.current.hasPlacedFirstOrder).toBe(true);
  });
});
