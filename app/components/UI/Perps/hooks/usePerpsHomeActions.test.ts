import { renderHook, act, waitFor } from '@testing-library/react-native';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import {
  ConfirmationLaunchSource,
  ConfirmationLoader,
} from '../../../Views/confirmations/components/confirm/confirm-component';
import { playImpact, ImpactMoment } from '../../../../util/haptics';
import { usePerpsHomeActions } from './usePerpsHomeActions';
import { usePerpsTrading } from './usePerpsTrading';
import { useConfirmNavigation } from '../../../Views/confirmations/hooks/useConfirmNavigation';
import Routes from '../../../../constants/navigation/Routes';
import Logger from '../../../../util/Logger';
import { MetaMetricsEvents } from '../../../../core/Analytics/MetaMetrics.events';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '@metamask/perps-controller';

const mockShowToast = jest.fn();
const mockWithdrawalToasts = {
  showToast: mockShowToast,
  PerpsToastOptions: {
    accountManagement: {
      withdrawal: { withdrawalFailed: (error: string) => ({ error }) },
    },
  },
};
jest.mock('./usePerpsToasts', () => () => mockWithdrawalToasts);
const mockCheckAccountSupport = jest.fn();
const mockReadContextKey = jest.fn(() => 'signing-context');
const mockResolveWithdrawalRoute = jest.fn();

jest.mock('../../../../core/Engine', () => ({
  context: {
    PerpsController: {
      resolveWithdrawalRoute: (...args: unknown[]) =>
        mockResolveWithdrawalRoute(...args),
    },
  },
}));

// Mock dependencies
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: jest.fn(() => ({
      navigate: jest.fn(),
      dispatch: jest.fn(),
      goBack: jest.fn(),
      getState: jest.fn(() => ({
        index: 1,
        routes: [{ name: 'PerpsMarketListView' }, { name: 'Confirmations' }],
      })),
      addListener: jest.fn(() => jest.fn()),
    })),
  };
});

jest.mock('../../../../util/haptics', () => ({
  playImpact: jest.fn().mockResolvedValue(undefined),
  ImpactMoment: { PrimaryCTA: 'primaryCta' },
}));

jest.mock('react-redux', () => {
  const store = { getState: () => ({}) };
  return {
    useSelector: jest.fn(),
    useStore: () => store,
  };
});

jest.mock('../selectors/perpsController', () => ({
  selectPerpsEligibility: jest.fn(),
  selectPerpsProvider: jest.fn(),
}));

jest.mock('./usePerpsTrading', () => ({
  usePerpsTrading: jest.fn(() => ({
    depositWithConfirmation: jest.fn().mockReturnValue(Promise.resolve()),
  })),
}));

jest.mock('./usePerpsAccountSupport', () => ({
  usePerpsAccountSupport: () => ({
    unsupportedContentKey: null,
    readContextKey: mockReadContextKey,
    checkAccountSupport: mockCheckAccountSupport,
    closeAccountUnsupportedModal: jest.fn(),
  }),
}));

jest.mock('../../../Views/confirmations/hooks/useConfirmNavigation', () => ({
  useConfirmNavigation: jest.fn(() => ({
    navigateToConfirmation: jest.fn(),
  })),
}));

jest.mock('@sentry/react-native', () => ({
  captureException: jest.fn(),
}));

jest.mock('../../../../util/Logger', () => ({
  error: jest.fn(),
  log: jest.fn(),
}));

const mockTrack = jest.fn();
jest.mock('./usePerpsEventTracking', () => ({
  usePerpsEventTracking: jest.fn(() => ({
    track: mockTrack,
  })),
}));

const mockWithdrawWithConfirmation = jest.fn().mockResolvedValue(undefined);
jest.mock('./usePerpsWithdrawConfirmation', () => ({
  usePerpsWithdrawConfirmation: jest.fn(() => ({
    withdrawWithConfirmation: mockWithdrawWithConfirmation,
  })),
}));

const mockComplianceGate = jest.fn((action: () => Promise<unknown>) =>
  action(),
);

jest.mock('../../Compliance', () => ({
  useComplianceGate: () => ({
    gate: mockComplianceGate,
    isBlocked: false,
    isComplianceEnabled: false,
    checkCompliance: jest.fn(),
  }),
}));

describe('usePerpsHomeActions', () => {
  const mockNavigation = {
    navigate: jest.fn(),
    dispatch: jest.fn(),
    goBack: jest.fn(),
    isFocused: jest.fn(() => true),
    getState: jest.fn(() => ({
      index: 1,
      routes: [{ name: 'PerpsMarketListView' }, { name: 'Confirmations' }],
    })),
    addListener: jest.fn<jest.Mock, [event: string, callback: () => void]>(() =>
      jest.fn(),
    ),
  };

  const mockDepositWithConfirmation = jest
    .fn()
    .mockReturnValue(Promise.resolve());
  const mockNavigateToConfirmation = jest.fn();

  beforeEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
    mockTrack.mockClear();
    mockDepositWithConfirmation.mockReset();
    mockDepositWithConfirmation.mockResolvedValue(undefined);
    mockWithdrawWithConfirmation.mockResolvedValue(undefined);
    mockCheckAccountSupport.mockResolvedValue('supported');
    mockResolveWithdrawalRoute.mockResolvedValue({
      status: 'resolved',
      providerId: 'hyperliquid',
    });
    mockNavigation.isFocused.mockReturnValue(true);
    mockComplianceGate.mockImplementation((action: () => Promise<unknown>) =>
      action(),
    );
    (useNavigation as jest.Mock).mockReturnValue(mockNavigation);
    (useSelector as jest.Mock).mockReturnValue(true);
    (usePerpsTrading as jest.Mock).mockReturnValue({
      depositWithConfirmation: mockDepositWithConfirmation,
    });
    (useConfirmNavigation as jest.Mock).mockReturnValue({
      navigateToConfirmation: mockNavigateToConfirmation,
    });
  });

  describe('initialization', () => {
    it('initializes with correct default state', () => {
      const { result } = renderHook(() => usePerpsHomeActions());

      expect(result.current.isEligible).toBe(true);
      expect(result.current.isEligibilityModalVisible).toBe(false);
      expect(result.current.isProcessing).toBe(false);
      expect(result.current.error).toBeNull();
      expect(typeof result.current.handleAddFunds).toBe('function');
      expect(typeof result.current.handleWithdraw).toBe('function');
      expect(typeof result.current.showEligibilityModal).toBe('function');
      expect(typeof result.current.closeEligibilityModal).toBe('function');
    });
  });

  describe('hook stability', () => {
    it('returns stable function references across re-renders', () => {
      const { result, rerender } = renderHook(() => usePerpsHomeActions());

      const initialFunctions = {
        handleAddFunds: result.current.handleAddFunds,
        handleWithdraw: result.current.handleWithdraw,
        showEligibilityModal: result.current.showEligibilityModal,
        closeEligibilityModal: result.current.closeEligibilityModal,
      };

      rerender({});

      expect(initialFunctions.handleAddFunds).toBe(
        result.current.handleAddFunds,
      );
      expect(initialFunctions.handleWithdraw).toBe(
        result.current.handleWithdraw,
      );
      expect(initialFunctions.showEligibilityModal).toBe(
        result.current.showEligibilityModal,
      );
      expect(initialFunctions.closeEligibilityModal).toBe(
        result.current.closeEligibilityModal,
      );
    });
  });

  describe('handleAddFunds - eligible user', () => {
    it('navigates to confirmation and initiates deposit', async () => {
      jest.useFakeTimers();
      try {
        const { result } = renderHook(() => usePerpsHomeActions());

        await act(async () => {
          await result.current.handleAddFunds();
        });

        expect(playImpact).toHaveBeenCalledWith(ImpactMoment.PrimaryCTA);
        expect(mockNavigateToConfirmation).toHaveBeenCalledWith({
          loader: ConfirmationLoader.CustomAmount,
          stack: Routes.PERPS.ROOT,
        });

        await act(async () => {
          await jest.runAllTimersAsync();
        });

        expect(mockDepositWithConfirmation).toHaveBeenCalledTimes(1);
      } finally {
        jest.useRealTimers();
      }
    });

    it('pushes confirmation on the current stack when opened in place', async () => {
      jest.useFakeTimers();
      try {
        const { result } = renderHook(() =>
          usePerpsHomeActions({ openConfirmationInPlace: true }),
        );

        await act(async () => {
          await result.current.handleAddFunds();
        });

        expect(mockNavigation.dispatch).not.toHaveBeenCalled();
        expect(mockNavigateToConfirmation).toHaveBeenCalledWith({
          loader: ConfirmationLoader.CustomAmount,
          launchedFrom: ConfirmationLaunchSource.PerpsAdjustMargin,
          pushOnCurrentStack: true,
        });

        await act(async () => {
          await jest.runAllTimersAsync();
        });

        expect(mockDepositWithConfirmation).toHaveBeenCalledTimes(1);
      } finally {
        jest.useRealTimers();
      }
    });

    it('opens one in-place confirmation when add funds is pressed twice before it appears', async () => {
      jest.useFakeTimers();
      const onBeforeOpenConfirmation = jest.fn();
      try {
        const { result } = renderHook(() =>
          usePerpsHomeActions({
            openConfirmationInPlace: true,
            onBeforeOpenConfirmation,
          }),
        );

        let firstTap: Promise<void> = Promise.resolve();
        let secondTap: Promise<void> = Promise.resolve();

        act(() => {
          firstTap = result.current.handleAddFunds();
          secondTap = result.current.handleAddFunds();
        });

        expect(mockNavigateToConfirmation).not.toHaveBeenCalled();

        await act(async () => {
          await jest.runAllTimersAsync();
          await Promise.all([firstTap, secondTap]);
        });

        expect(onBeforeOpenConfirmation).toHaveBeenCalledTimes(1);
        expect(mockNavigateToConfirmation).toHaveBeenCalledTimes(1);
      } finally {
        jest.useRealTimers();
      }
    });

    it('opens another in-place confirmation after the sheet is focused again', async () => {
      let focusListener: (() => void) | undefined;
      mockNavigation.addListener.mockImplementation(
        (event: string, callback: () => void) => {
          if (event === 'focus') {
            focusListener = callback;
          }
          return jest.fn();
        },
      );

      const { result } = renderHook(() =>
        usePerpsHomeActions({ openConfirmationInPlace: true }),
      );

      await act(async () => {
        await result.current.handleAddFunds();
      });
      await act(async () => {
        await result.current.handleAddFunds();
      });

      expect(mockNavigateToConfirmation).toHaveBeenCalledTimes(1);

      act(() => {
        focusListener?.();
      });

      await act(async () => {
        await result.current.handleAddFunds();
      });

      expect(mockNavigateToConfirmation).toHaveBeenCalledTimes(2);
    });

    describe('deferred deposit prep', () => {
      beforeEach(() => {
        jest.useFakeTimers();
      });

      afterEach(() => {
        jest.clearAllTimers();
        jest.useRealTimers();
      });

      it('navigates to confirmation without waiting for deposit prep', async () => {
        let resolveDeposit: () => void = () => undefined;
        mockDepositWithConfirmation.mockReturnValue(
          new Promise<void>((resolve) => {
            resolveDeposit = resolve;
          }),
        );

        const { result } = renderHook(() => usePerpsHomeActions());

        await act(async () => {
          await result.current.handleAddFunds();
        });

        expect(mockNavigateToConfirmation).toHaveBeenCalledTimes(1);
        expect(mockDepositWithConfirmation).not.toHaveBeenCalled();

        await act(async () => {
          jest.runAllTimers();
        });

        expect(mockDepositWithConfirmation).toHaveBeenCalledTimes(1);

        await act(async () => {
          resolveDeposit();
        });
      });

      it('starts deposit prep once when add funds is tapped twice', async () => {
        const { result } = renderHook(() => usePerpsHomeActions());

        await act(async () => {
          await result.current.handleAddFunds();
          await result.current.handleAddFunds();
        });

        await act(async () => {
          jest.runAllTimers();
        });

        expect(mockNavigateToConfirmation).toHaveBeenCalledTimes(2);
        expect(mockDepositWithConfirmation).toHaveBeenCalledTimes(1);
      });

      it('dismisses the latest confirmation when the first prep fails after a second tap', async () => {
        let rejectDeposit: (error: Error) => void = () => undefined;
        mockDepositWithConfirmation.mockImplementation(
          () =>
            new Promise<void>((_resolve, reject) => {
              rejectDeposit = reject;
            }),
        );

        const { result } = renderHook(() => usePerpsHomeActions());

        await act(async () => {
          await result.current.handleAddFunds();
        });
        await act(async () => {
          jest.runAllTimers();
        });
        await act(async () => {
          await result.current.handleAddFunds();
        });
        await act(async () => {
          rejectDeposit(new Error('stale prep failed'));
        });

        expect(mockDepositWithConfirmation).toHaveBeenCalledTimes(1);
        expect(mockNavigation.goBack).toHaveBeenCalledTimes(1);
      });

      it('triggers onAddFundsSuccess callback', async () => {
        const onAddFundsSuccess = jest.fn();
        const { result } = renderHook(() =>
          usePerpsHomeActions({ onAddFundsSuccess }),
        );

        await act(async () => {
          await result.current.handleAddFunds();
        });
        await act(async () => {
          await jest.runAllTimersAsync();
        });

        expect(onAddFundsSuccess).toHaveBeenCalledTimes(1);
      });

      it('resets isProcessing to false after operation completes', async () => {
        const { result } = renderHook(() => usePerpsHomeActions());

        await act(async () => {
          await result.current.handleAddFunds();
        });
        await act(async () => {
          await jest.runAllTimersAsync();
        });

        expect(result.current.isProcessing).toBe(false);
      });

      it('handles deposit error during add funds', async () => {
        const depositError = new Error('Deposit failed');
        mockDepositWithConfirmation.mockImplementationOnce(() =>
          Promise.reject(depositError),
        );

        const onError = jest.fn();
        const { result } = renderHook(() => usePerpsHomeActions({ onError }));

        await act(async () => {
          result.current.handleAddFunds();
        });
        await act(async () => {
          await jest.runAllTimersAsync();
        });

        expect(mockDepositWithConfirmation).toHaveBeenCalledTimes(1);
        expect(onError).toHaveBeenCalledWith(depositError, 'deposit');
        expect(result.current.error).toEqual(depositError);
        expect(mockNavigation.goBack).toHaveBeenCalledTimes(1);
        expect(Logger.error).toHaveBeenCalledWith(depositError, {
          tags: {
            feature: 'perps',
            component: 'usePerpsHomeActions',
            action: 'financial_deposit',
            operation: 'financial_operations',
          },
        });
      });
    });
  });

  describe('handleAddFunds - ineligible user', () => {
    it('opens eligibility modal without calling deposit functions', async () => {
      (useSelector as jest.Mock).mockReturnValue(false);

      const { result } = renderHook(() => usePerpsHomeActions());

      await act(async () => {
        await result.current.handleAddFunds();
      });

      expect(result.current.isEligibilityModalVisible).toBe(true);
      expect(mockDepositWithConfirmation).not.toHaveBeenCalled();
    });

    it('opens the eligibility modal again on a later in-place tap', async () => {
      (useSelector as jest.Mock).mockReturnValue(false);

      const { result } = renderHook(() =>
        usePerpsHomeActions({ openConfirmationInPlace: true }),
      );

      await act(async () => {
        await result.current.handleAddFunds();
        await result.current.handleAddFunds();
      });

      expect(mockNavigateToConfirmation).not.toHaveBeenCalled();
      const depositClicks = mockTrack.mock.calls.filter(
        ([event, properties]) =>
          event === MetaMetricsEvents.PERPS_UI_INTERACTION &&
          properties?.[PERPS_EVENT_PROPERTY.BUTTON_CLICKED] ===
            PERPS_EVENT_VALUE.BUTTON_CLICKED.DEPOSIT,
      );
      expect(depositClicks).toHaveLength(2);
    });

    it('tracks geo-block screen viewed event for deposit action', async () => {
      (useSelector as jest.Mock).mockReturnValue(false);

      const { result } = renderHook(() => usePerpsHomeActions());

      await act(async () => {
        await result.current.handleAddFunds();
      });

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.PERPS_SCREEN_VIEWED,
        {
          [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
            PERPS_EVENT_VALUE.SCREEN_TYPE.GEO_BLOCK_NOTIF,
          [PERPS_EVENT_PROPERTY.SOURCE]:
            PERPS_EVENT_VALUE.SOURCE.DEPOSIT_BUTTON,
        },
      );
    });
  });

  describe('handleAddFunds - compliance blocked', () => {
    it('does not call deposit functions when compliance gate blocks the action', async () => {
      mockComplianceGate.mockResolvedValue(undefined);

      const { result } = renderHook(() => usePerpsHomeActions());

      await act(async () => {
        await result.current.handleAddFunds();
      });

      expect(mockDepositWithConfirmation).not.toHaveBeenCalled();
      expect(mockComplianceGate).toHaveBeenCalledTimes(1);
    });

    it('does not set processing state when compliance gate blocks', async () => {
      mockComplianceGate.mockResolvedValue(undefined);

      const { result } = renderHook(() => usePerpsHomeActions());

      await act(async () => {
        await result.current.handleAddFunds();
      });

      expect(result.current.isProcessing).toBe(false);
      expect(result.current.error).toBeNull();
    });
  });

  // Unit fallback. The unsupported-account explanation is covered through the
  // rendered home view in PerpsHomeView.view.test.tsx; losing focus while the
  // support read is held is not drivable there.
  describe('handleWithdraw - account support', () => {
    it('does not start a withdrawal after the screen loses focus during the support check', async () => {
      let resolveSupport:
        | ((support: 'supported' | 'unsupported' | 'stale') => void)
        | undefined;
      mockCheckAccountSupport.mockReturnValueOnce(
        new Promise<'supported' | 'unsupported' | 'stale'>((resolve) => {
          resolveSupport = resolve;
        }),
      );
      const { result } = renderHook(() => usePerpsHomeActions());
      let withdrawPromise: Promise<void> | undefined;

      act(() => {
        withdrawPromise = result.current.handleWithdraw();
      });
      mockNavigation.isFocused.mockReturnValue(false);
      await act(async () => {
        resolveSupport?.('supported');
        await withdrawPromise;
      });

      expect(mockWithdrawWithConfirmation).not.toHaveBeenCalled();
      expect(mockNavigation.navigate).not.toHaveBeenCalled();
    });

    it('starts one withdrawal when the button is pressed again during the support check', async () => {
      let resolveSupport:
        | ((support: 'supported' | 'unsupported' | 'stale') => void)
        | undefined;
      mockCheckAccountSupport.mockReturnValueOnce(
        new Promise<'supported' | 'unsupported' | 'stale'>((resolve) => {
          resolveSupport = resolve;
        }),
      );
      const { result } = renderHook(() => usePerpsHomeActions());
      let firstPress: Promise<void> | undefined;
      let secondPress: Promise<void> | undefined;

      act(() => {
        firstPress = result.current.handleWithdraw();
        secondPress = result.current.handleWithdraw();
      });
      await act(async () => {
        resolveSupport?.('supported');
        await Promise.all([firstPress, secondPress]);
      });

      expect(mockCheckAccountSupport).toHaveBeenCalledTimes(1);
      expect(mockNavigation.navigate).toHaveBeenCalledTimes(1);
    });

    it('abandons withdrawal if the signer changes during route resolution', async () => {
      mockReadContextKey.mockReturnValueOnce('old').mockReturnValueOnce('new');
      const { result } = renderHook(() => usePerpsHomeActions());
      await act(async () => {
        await result.current.handleWithdraw();
      });
      expect(mockResolveWithdrawalRoute).toHaveBeenCalledTimes(1);
      expect(mockCheckAccountSupport).not.toHaveBeenCalled();
      expect(mockWithdrawWithConfirmation).not.toHaveBeenCalled();
    });

    it('checks the venue Core resolves for the withdrawal', async () => {
      mockResolveWithdrawalRoute.mockResolvedValue({
        status: 'resolved',
        providerId: 'lighter',
      });
      const { result } = renderHook(() => usePerpsHomeActions());

      await act(async () => {
        await result.current.handleWithdraw();
      });

      expect(mockCheckAccountSupport).toHaveBeenCalledWith('lighter', {
        bindActiveProvider: true,
      });
    });

    it('does not start a withdrawal when Core cannot route it', async () => {
      mockResolveWithdrawalRoute.mockResolvedValue({
        status: 'route_required',
        error: 'PROVIDER_ROUTE_REQUIRED',
      });
      const onError = jest.fn();
      const { result } = renderHook(() => usePerpsHomeActions({ onError }));

      await act(async () => {
        await result.current.handleWithdraw();
      });

      expect(result.current.error).toEqual(
        new Error('PROVIDER_ROUTE_REQUIRED'),
      );
      expect(onError).toHaveBeenCalledWith(result.current.error, 'withdraw');
      expect(mockShowToast).toHaveBeenCalledWith({
        error: 'PROVIDER_ROUTE_REQUIRED',
      });
      expect(mockCheckAccountSupport).not.toHaveBeenCalled();
      expect(mockWithdrawWithConfirmation).not.toHaveBeenCalled();
      expect(mockNavigation.navigate).not.toHaveBeenCalled();
    });

    it('does not start a withdrawal when the signing venue check is stale', async () => {
      mockCheckAccountSupport.mockResolvedValue('stale');
      const { result } = renderHook(() => usePerpsHomeActions());

      await act(async () => {
        await result.current.handleWithdraw();
      });

      expect(mockWithdrawWithConfirmation).not.toHaveBeenCalled();
      expect(mockNavigation.navigate).not.toHaveBeenCalled();
    });

    it('accepts a new withdrawal once the previous one has finished', async () => {
      const { result } = renderHook(() => usePerpsHomeActions());

      await act(async () => {
        await result.current.handleWithdraw();
      });
      await act(async () => {
        await result.current.handleWithdraw();
      });

      expect(mockNavigation.navigate).toHaveBeenCalledTimes(2);
    });
  });

  describe('handleWithdraw - eligible user', () => {
    it('navigates to withdraw screen', async () => {
      const { result } = renderHook(() => usePerpsHomeActions());

      await act(async () => {
        await result.current.handleWithdraw();
      });
      expect(mockNavigation.navigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
        screen: Routes.PERPS.WITHDRAW,
      });
    });

    it('triggers onWithdrawSuccess callback', async () => {
      const onWithdrawSuccess = jest.fn();
      const { result } = renderHook(() =>
        usePerpsHomeActions({ onWithdrawSuccess }),
      );

      await act(async () => {
        await result.current.handleWithdraw();
      });

      await waitFor(() => {
        expect(onWithdrawSuccess).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('handleWithdraw - ineligible user (TAT-2337: withdrawals not geo-blocked)', () => {
    it('allows withdrawal navigation even for ineligible users', async () => {
      (useSelector as jest.Mock).mockReturnValue(false);

      const { result } = renderHook(() => usePerpsHomeActions());

      await act(async () => {
        await result.current.handleWithdraw();
      });

      // Withdrawal should proceed regardless of eligibility
      expect(result.current.isEligibilityModalVisible).toBe(false);
      expect(mockNavigation.navigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
        screen: Routes.PERPS.WITHDRAW,
      });
    });

    it('does not show geo-block notification for withdraw action', async () => {
      (useSelector as jest.Mock).mockReturnValue(false);

      const { result } = renderHook(() => usePerpsHomeActions());

      await act(async () => {
        await result.current.handleWithdraw();
      });

      // Should NOT track geo-block screen for withdrawals
      expect(mockTrack).not.toHaveBeenCalledWith(
        MetaMetricsEvents.PERPS_SCREEN_VIEWED,
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
            PERPS_EVENT_VALUE.SCREEN_TYPE.GEO_BLOCK_NOTIF,
        }),
      );
    });

    it('tracks geo-blocked withdrawal with IS_GEO_BLOCKED property for monitoring', async () => {
      (useSelector as jest.Mock).mockReturnValue(false);

      const { result } = renderHook(() => usePerpsHomeActions());

      await act(async () => {
        await result.current.handleWithdraw();
      });

      // Should track withdrawal with IS_GEO_BLOCKED: true for monitoring
      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.PERPS_UI_INTERACTION,
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
            PERPS_EVENT_VALUE.BUTTON_CLICKED.WITHDRAW,
          [PERPS_EVENT_PROPERTY.IS_GEO_BLOCKED]: true,
        }),
      );
    });
  });

  describe('handleWithdraw - eligible user geo-block tracking', () => {
    it('tracks eligible withdrawal with IS_GEO_BLOCKED: false', async () => {
      (useSelector as jest.Mock).mockReturnValue(true);

      const { result } = renderHook(() => usePerpsHomeActions());

      await act(async () => {
        await result.current.handleWithdraw();
      });

      // Should track withdrawal with IS_GEO_BLOCKED: false
      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.PERPS_UI_INTERACTION,
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
            PERPS_EVENT_VALUE.BUTTON_CLICKED.WITHDRAW,
          [PERPS_EVENT_PROPERTY.IS_GEO_BLOCKED]: false,
        }),
      );
    });
  });

  describe('handleWithdraw - feature flag enabled (withdraw to any token)', () => {
    beforeEach(() => {
      // First call: selectPerpsEligibility → true
      // Second call: selectSelectedInternalAccountAddress → address string
      // Third call: selectPayQuoteConfig → { enabled: true }
      (useSelector as jest.Mock)
        .mockReturnValueOnce(true)
        .mockReturnValueOnce('0x1234567890abcdef1234567890abcdef12345678')
        .mockReturnValueOnce({ enabled: true });
    });

    it('calls withdrawWithConfirmation instead of legacy navigation', async () => {
      const { result } = renderHook(() => usePerpsHomeActions());

      await act(async () => {
        await result.current.handleWithdraw();
      });

      expect(mockWithdrawWithConfirmation).toHaveBeenCalledTimes(1);
      expect(mockNavigation.navigate).not.toHaveBeenCalled();
    });

    it('resolves the route and rechecks support before retrying confirmation', async () => {
      const { result } = renderHook(() => usePerpsHomeActions());
      await act(async () => {
        await result.current.handleWithdraw();
      });
      const [retry] = mockWithdrawWithConfirmation.mock.calls[0];
      mockCheckAccountSupport.mockResolvedValueOnce('unsupported');
      await act(async () => {
        await retry();
      });
      expect(mockResolveWithdrawalRoute).toHaveBeenCalledTimes(2);
      expect(mockCheckAccountSupport).toHaveBeenCalledTimes(2);
      expect(mockWithdrawWithConfirmation).toHaveBeenCalledTimes(1);
    });

    it('triggers onWithdrawSuccess after withdrawWithConfirmation', async () => {
      const onWithdrawSuccess = jest.fn();
      const { result } = renderHook(() =>
        usePerpsHomeActions({ onWithdrawSuccess }),
      );

      await act(async () => {
        await result.current.handleWithdraw();
      });

      await waitFor(() => {
        expect(onWithdrawSuccess).toHaveBeenCalledTimes(1);
      });
    });

    it('handles error from withdrawWithConfirmation', async () => {
      mockWithdrawWithConfirmation.mockRejectedValueOnce(
        new Error('Withdraw failed'),
      );

      const onError = jest.fn();
      const { result } = renderHook(() => usePerpsHomeActions({ onError }));

      await act(async () => {
        await result.current.handleWithdraw();
      });

      await waitFor(() => {
        expect(result.current.error).toEqual(new Error('Withdraw failed'));
        expect(onError).toHaveBeenCalledWith(expect.any(Error), 'withdraw');
      });
      expect(Logger.error).toHaveBeenCalledWith(expect.any(Error), {
        tags: {
          feature: 'perps',
          component: 'usePerpsHomeActions',
          action: 'financial_withdrawal',
          operation: 'financial_operations',
        },
      });
    });

    it('does not report user-rejected withdrawals to Sentry', async () => {
      mockWithdrawWithConfirmation.mockRejectedValueOnce(
        new Error('MetaMask Tx Signature: User denied transaction signature.'),
      );

      const { result } = renderHook(() => usePerpsHomeActions());

      await act(async () => {
        await result.current.handleWithdraw();
      });

      expect(Logger.error).not.toHaveBeenCalled();
    });

    it('does not report user-rejected withdrawals (code 4001) to Sentry', async () => {
      mockWithdrawWithConfirmation.mockRejectedValueOnce(
        Object.assign(new Error('Rejected'), { code: 4001 }),
      );

      const { result } = renderHook(() => usePerpsHomeActions());

      await act(async () => {
        await result.current.handleWithdraw();
      });

      expect(Logger.error).not.toHaveBeenCalled();
    });

    it('resets isProcessing after completion', async () => {
      const { result } = renderHook(() => usePerpsHomeActions());

      await act(async () => {
        await result.current.handleWithdraw();
      });

      await waitFor(() => {
        expect(result.current.isProcessing).toBe(false);
      });
    });
  });

  describe('eligibility modal management', () => {
    it('opens eligibility modal and tracks the supplied source', () => {
      const { result } = renderHook(() => usePerpsHomeActions());

      act(() => {
        result.current.showEligibilityModal(
          PERPS_EVENT_VALUE.SOURCE.TRADE_ACTION,
        );
      });

      expect(result.current.isEligibilityModalVisible).toBe(true);
      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.PERPS_SCREEN_VIEWED,
        {
          [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
            PERPS_EVENT_VALUE.SCREEN_TYPE.GEO_BLOCK_NOTIF,
          [PERPS_EVENT_PROPERTY.SOURCE]: PERPS_EVENT_VALUE.SOURCE.TRADE_ACTION,
        },
      );
    });

    it('closes eligibility modal when closeEligibilityModal is called', async () => {
      (useSelector as jest.Mock).mockReturnValue(false);

      const { result } = renderHook(() => usePerpsHomeActions());

      await act(async () => {
        await result.current.handleAddFunds();
      });

      expect(result.current.isEligibilityModalVisible).toBe(true);

      act(() => {
        result.current.closeEligibilityModal();
      });

      expect(result.current.isEligibilityModalVisible).toBe(false);
    });
  });

  describe('error handling with non-Error objects', () => {
    it('converts string error to Error object', async () => {
      jest.useFakeTimers();
      try {
        mockDepositWithConfirmation.mockRejectedValueOnce('String error');

        const onError = jest.fn();
        const { result } = renderHook(() => usePerpsHomeActions({ onError }));

        await act(async () => {
          await result.current.handleAddFunds();
        });

        await act(async () => {
          await jest.runAllTimersAsync();
        });

        expect(result.current.error).toBeInstanceOf(Error);
        expect(result.current.error?.message).toBe('String error');
        expect(onError).toHaveBeenCalledWith(expect.any(Error), 'deposit');
      } finally {
        jest.useRealTimers();
      }
    });
  });
});
