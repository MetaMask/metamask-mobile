import React from 'react';
import { PERPS_ERROR_CODES } from '@metamask/perps-controller';
import { renderHook, act } from '@testing-library/react-hooks';
import { useNavigation } from '@react-navigation/native';
import type { GestureResponderEvent } from 'react-native';
import {
  TextColor,
  toast,
  ToastSeverity,
} from '@metamask/design-system-react-native';
import { playNotification, NotificationMoment } from '../../../../util/haptics';
import Logger from '../../../../util/Logger';
import usePerpsToasts, {
  getPerpsToastLabels,
  PerpsToastOptions,
} from './usePerpsToasts';
import Routes from '../../../../constants/navigation/Routes';
import { strings } from '../../../../../locales/i18n';

jest.mock('@react-navigation/native', () => ({
  useNavigation: jest.fn(),
}));

jest.mock('../../../../util/haptics');
jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: {
    error: jest.fn(),
  },
}));

jest.mock('../../../../util/theme', () => {
  const { mockTheme: actualMockTheme } = jest.requireActual(
    '../../../../util/theme',
  );
  return {
    mockTheme: actualMockTheme,
    useAppThemeFromContext: jest.fn(() => actualMockTheme),
  };
});

let mockDepositMeta: { chainId: string } | undefined;

jest.mock('../../../../selectors/transactionController', () => ({
  selectTransactionMetadataById: jest.fn(() => mockDepositMeta),
}));

jest.mock('../../../../selectors/networkController', () => ({
  selectNetworkConfigurationsByCaipChainId: jest.fn(() => ({
    'eip155:1': { name: 'Ethereum' },
  })),
}));

jest.mock('../../../../store', () => ({
  store: { getState: jest.fn(() => ({})) },
}));

jest.mock('../utils/translatePerpsError', () => ({
  handlePerpsError: ({
    error,
    fallbackMessage,
  }: {
    error?: string;
    fallbackMessage: string;
  }): string => error || fallbackMessage,
}));

const pressEvent = {} as GestureResponderEvent;

describe('getPerpsToastLabels', () => {
  it('maps a title and description for the design-system toast', () => {
    expect(getPerpsToastLabels('Scale orders placed', '3 orders')).toEqual({
      title: 'Scale orders placed',
      description: '3 orders',
    });
  });
});

describe('usePerpsToasts', () => {
  let mockNavigate: jest.Mock;

  const mockTransactionId = 'c9a6ab70-8e70-11f0-8de9-353809172f0a';

  beforeEach(() => {
    jest.clearAllMocks();

    mockDepositMeta = undefined;
    mockNavigate = jest.fn();
    (useNavigation as jest.Mock).mockReturnValue({ navigate: mockNavigate });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('showToast function', () => {
    it('calls toast and triggers haptic feedback', () => {
      const { result } = renderHook(() => usePerpsToasts());
      const testConfig = {
        severity: ToastSeverity.Success,
        hapticsType: NotificationMoment.Success,
        title: 'Test',
        hasNoTimeout: false,
      } as unknown as PerpsToastOptions;

      act(() => {
        result.current.showToast(testConfig);
      });

      expect(toast).toHaveBeenCalledWith({
        severity: ToastSeverity.Success,
        title: 'Test',
        hasNoTimeout: false,
      });
      expect(playNotification).toHaveBeenCalledWith(NotificationMoment.Success);
    });

    it('passes retryable withdrawal start failed toast options to toast', () => {
      const onRetry = jest.fn();
      const { result } = renderHook(() => usePerpsToasts());
      const config =
        result.current.PerpsToastOptions.accountManagement.withdrawal.withdrawalStartFailed(
          onRetry,
        );

      act(() => {
        result.current.showToast(config);
      });

      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: ToastSeverity.Danger,
          actionButtonLabel: 'Try again',
          actionButtonOnPress: onRetry,
        }),
      );
      expect(playNotification).toHaveBeenCalledWith(NotificationMoment.Error);
    });

    it('logs an error and still triggers haptics when toast throws', () => {
      const error = new Error('toast called before <Toaster /> mounted');
      (toast as unknown as jest.Mock).mockImplementationOnce(() => {
        throw error;
      });
      const { result } = renderHook(() => usePerpsToasts());
      const testConfig = {
        severity: ToastSeverity.Success,
        hapticsType: NotificationMoment.Success,
        title: 'Test',
      } as unknown as PerpsToastOptions;

      act(() => {
        result.current.showToast(testConfig);
      });

      expect(Logger.error).toHaveBeenCalledWith(
        error,
        'usePerpsToasts: toast failed',
      );
      expect(playNotification).toHaveBeenCalledWith(NotificationMoment.Success);
    });

    it('logs an error and still navigates when toast.dismiss throws', () => {
      const error = new Error('dismiss called before <Toaster /> mounted');
      (toast.dismiss as jest.Mock).mockImplementationOnce(() => {
        throw error;
      });
      const { result } = renderHook(() => usePerpsToasts());
      const config =
        result.current.PerpsToastOptions.accountManagement.deposit.inProgress(
          60,
          mockTransactionId,
        );

      act(() => {
        config.actionButtonOnPress?.(pressEvent);
      });

      expect(Logger.error).toHaveBeenCalledWith(
        error,
        'usePerpsToasts: toast.dismiss failed',
      );
      expect(mockNavigate).toHaveBeenCalled();
    });
  });

  describe('PerpsToastOptions configurations', () => {
    describe('accountManagement.deposit', () => {
      it('returns success configuration reporting the amount added', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.accountManagement.deposit.success(
            '100',
          );

        expect(config).toMatchObject({
          severity: ToastSeverity.Success,
          hapticsType: NotificationMoment.Success,
          hasNoTimeout: false,
        });
        expect(config.title).toBe('Your Perps account was funded');
        expect(config.description).toBe('$100 was added to Perps');
      });

      it('reports sub-dollar amounts added without rounding them away', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.accountManagement.deposit.success(
            '0.97',
          );

        expect(config.description).toBe('$0.97 was added to Perps');
      });

      it.each(['', '0', 'not-a-number'])(
        'falls back to the generic success subtext when the amount added is %p',
        (amountAdded) => {
          const { result } = renderHook(() => usePerpsToasts());
          const config =
            result.current.PerpsToastOptions.accountManagement.deposit.success(
              amountAdded,
            );

          expect(config.description).toBe('Funds are ready to trade');
        },
      );

      it('returns in progress configuration with processing time', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.accountManagement.deposit.inProgress(
            60,
            mockTransactionId,
          );

        expect(config).toMatchObject({
          hapticsType: NotificationMoment.Warning,
        });
        expect(config.startAccessory).toBeTruthy();
        expect(config.actionButtonLabel).toBe('Track');
        expect(typeof config.actionButtonOnPress).toBe('function');
      });

      it('tracks to the redesigned details screen when deposit metadata has a chain id', () => {
        mockDepositMeta = { chainId: '0xa4b1' };
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.accountManagement.deposit.inProgress(
            60,
            mockTransactionId,
          );

        act(() => {
          config.actionButtonOnPress?.(pressEvent);
        });

        expect(mockNavigate).toHaveBeenCalledWith(Routes.ACTIVITY_DETAILS, {
          activityKind: 'perpsAddFunds',
          chainId: 'eip155:42161',
          txIdentifier: mockTransactionId,
        });
        expect(mockNavigate).not.toHaveBeenCalledWith(
          Routes.TRANSACTION_DETAILS,
          expect.anything(),
        );
      });

      it('tracks to the legacy details screen when the deposit metadata has no chainId', () => {
        mockDepositMeta = undefined;
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.accountManagement.deposit.inProgress(
            60,
            mockTransactionId,
          );

        act(() => {
          config.actionButtonOnPress?.(pressEvent);
        });

        expect(mockNavigate).toHaveBeenCalledWith(Routes.TRANSACTION_DETAILS, {
          transactionId: mockTransactionId,
        });
      });

      it('returns in progress configuration without processing time', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.accountManagement.deposit.inProgress(
            undefined,
            mockTransactionId,
          );

        expect(config.description).toBe('Funds will be available momentarily');
      });

      it('returns error configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.accountManagement.deposit.error;

        expect(config).toMatchObject({
          severity: ToastSeverity.Danger,
          hapticsType: NotificationMoment.Error,
        });
      });
    });

    describe('accountManagement.withdrawal', () => {
      it('returns withdrawal in progress configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.accountManagement.withdrawal
            .withdrawalInProgress;

        expect(config.title).toBe('Withdrawal initiated');
        expect(config.startAccessory).toBeTruthy();
        expect(config).toMatchObject({
          hapticsType: NotificationMoment.Warning,
        });
      });

      it('returns withdrawal success configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.accountManagement.withdrawal.withdrawalSuccess(
            '100',
            'USDC',
            {
              assetId:
                'eip155:1/erc20:0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48/default',
              chainId: 'eip155:1',
              contractAddress: '0x0000000000000000000000000000000000000001',
              constraints: { fees: { fixed: 0.5, token: 'USDC' } },
            },
          );

        expect(config.title).toBe('Withdrawal confirmed');
        expect(config.description).toBe(
          "You'll receive 99.5 USDC on Ethereum within 5 minutes",
        );
      });

      it('shows placeholders when the withdrawal route is unknown', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.accountManagement.withdrawal.withdrawalSuccess(
            '100',
            'USDC',
          );

        expect(config.description).toBe(
          "You'll receive -- USDC on -- within 5 minutes",
        );
      });

      it('returns withdrawal failed configuration with custom error', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.accountManagement.withdrawal.withdrawalFailed(
            'Custom error',
          );

        expect(config.description).toBe('Custom error');
      });

      it('returns withdrawal failed configuration with default error', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.accountManagement.withdrawal.withdrawalFailed();

        expect(config.description).toBe('An error occurred during withdrawal');
      });

      it('returns withdrawal start failed configuration with retry action', () => {
        const onRetry = jest.fn();
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.accountManagement.withdrawal.withdrawalStartFailed(
            onRetry,
          );

        expect(config.title).toBe('Something went wrong');
        expect(config.description).toBe('Your withdrawal wasn’t started.');
        expect(config.actionButtonLabel).toBe('Try again');
        expect(config.actionButtonOnPress).toBe(onRetry);
        expect(config).toMatchObject({
          severity: ToastSeverity.Danger,
        });
      });
    });

    describe('orderManagement.market', () => {
      it('returns market order submitted configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.market.submitted(
            'long',
            '0.5',
            'ETH',
          );

        expect(config.title).toBe('Order submitted');
        expect(config.description).toBe('Long 0.5 ETH');
        expect(config.startAccessory).toBeTruthy();
        expect(config).toMatchObject({
          hapticsType: NotificationMoment.Warning,
        });
      });

      it('returns market order confirmed configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.market.confirmed(
            'short',
            '1.0',
            'BTC',
          );

        expect(config).toMatchObject({
          severity: ToastSeverity.Success,
        });
        expect(config.title).toBe('Order filled');
      });

      it('returns market order creation failed configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.market.creationFailed(
            'Network error',
          );

        expect(config.description).toBe('Network error');
      });

      it('strips hip3 prefix from asset symbol in market order submitted', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.market.submitted(
            'long',
            '0.5',
            'hip3:BTC',
          );

        expect(config.description).toBe('Long 0.5 BTC');
      });

      it('strips DEX prefix from asset symbol in market order confirmed', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.market.confirmed(
            'short',
            '10',
            'xyz:TSLA',
          );

        expect(config.description).toBe('Short 10 TSLA');
      });

      it('keeps regular asset symbols unchanged in market orders', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.market.submitted(
            'long',
            '2',
            'SOL',
          );

        expect(config.description).toBe('Long 2 SOL');
      });
    });

    describe('orderManagement.limit', () => {
      it('returns limit order submitted configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.limit.submitted(
            'long',
            '0.5',
            'ETH',
          );

        expect(config.title).toBe('Order submitted');
        expect(config.description).toBe('Long 0.5 ETH');
        expect(config.startAccessory).toBeTruthy();
        expect(config).toMatchObject({
          hapticsType: NotificationMoment.Warning,
        });
      });

      it('returns limit order confirmed configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.limit.confirmed(
            'short',
            '1.0',
            'BTC',
          );

        expect(config).toMatchObject({
          severity: ToastSeverity.Success,
        });
        expect(config.title).toBe('Order placed');
      });

      it('returns limit order creation failed configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.limit.creationFailed(
            'Network error',
          );

        expect(config.description).toBe('Network error');
      });

      it('retains a supplied definite refusal reason without changing default failure copy', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.limit.creationFailed(
            undefined,
            'Review existing Scale orders before placing another',
          );

        expect(config.title).toBe('Order failed');
        expect(config.description).toBe(
          'Review existing Scale orders before placing another',
        );
      });

      it('strips hip3 prefix from asset symbol in limit order submitted', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.limit.submitted(
            'short',
            '1.5',
            'hip3:ETH',
          );

        expect(config.description).toBe('Short 1.5 ETH');
      });

      it('strips DEX prefix from asset symbol in limit order confirmed', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.limit.confirmed(
            'long',
            '100',
            'abc:AAPL',
          );

        expect(config.description).toBe('Long 100 AAPL');
      });

      it('keeps regular asset symbols unchanged in limit orders', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.limit.submitted(
            'long',
            '5',
            'BTC',
          );

        expect(config.description).toBe('Long 5 BTC');
      });

      describe('post-only edit failures', () => {
        it('says the order was cancelled when the rejection reports a cancelled original', () => {
          const error = PERPS_ERROR_CODES.ORDER_POST_ONLY_WOULD_CROSS;
          const { result } = renderHook(() => usePerpsToasts());
          const config =
            result.current.PerpsToastOptions.orderManagement.limit.editFailed({
              reason: 'post_only_would_cross',
              originalOrder: 'cancelled',
              error,
            });

          expect(config.title).toBe(strings('perps.order.order_update_failed'));
          expect(config.description).toBe(
            strings('perps.order.order_update_post_only_would_cross'),
          );
          expect(
            JSON.stringify([config.title, config.description]),
          ).not.toMatch(/bbo|2347|still open|\[missing/i);
        });

        it('keeps the previous-order fallback for edit failures that are not post-only', () => {
          const { result } = renderHook(() => usePerpsToasts());
          const config =
            result.current.PerpsToastOptions.orderManagement.limit.editFailed();

          expect(config.description).toBe(
            strings('perps.order.order_update_failed_subtitle'),
          );
          expect(config.description).not.toMatch(/\[missing/);
        });
      });
    });

    describe('orderManagement.chase', () => {
      it('identifies Chase while placement is submitted', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.chase.submitted(
            'long',
            '0.5',
            'ETH',
          );

        expect(config.title).toBe('Chase order submitted');
        expect(config.description).toBe('Long 0.5 ETH');
      });

      it('identifies a running Chase after confirmation', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.chase.confirmed(
            'short',
            '1',
            'BTC',
          );

        expect(config.title).toBe('Chase started');
        expect(config.description).toBe('Short 1 BTC');
      });
    });

    describe('orderManagement.twap', () => {
      it('describes the TWAP window while placement is submitted', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.twap.submitted(
            'long',
            '0.5',
            'ETH',
            90,
          );

        expect(config.title).toBe(strings('perps.order.order_submitted'));
        expect(config.description).toBe(
          strings('perps.order.twap_placement_subtitle', {
            direction: 'Long',
            amount: '0.5',
            assetSymbol: 'ETH',
            duration: `${strings('perps.order.twap_duration_hour', {
              count: 1,
            })} ${strings('perps.order.twap_duration_minutes', {
              count: 30,
            })}`,
          }),
        );
      });

      it('confirms TWAP placement without claiming a fill', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.twap.confirmed(
            'short',
            '1.0',
            'BTC',
            45,
          );

        expect(config.title).toBe(strings('perps.order.twap_started'));
        expect(config.description).toBe(
          strings('perps.order.twap_placement_subtitle', {
            direction: 'Short',
            amount: '1.0',
            assetSymbol: 'BTC',
            duration: strings('perps.order.twap_duration_minutes', {
              count: 45,
            }),
          }),
        );
      });
    });

    describe('orderManagement.shared', () => {
      it('returns submitting your trade configuration with dismiss option', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.shared.submitting();

        expect(config.title).toBe('Submitting your trade');
        expect(config.hasNoTimeout).toBe(true);
        expect(config.showCloseButton).toBe(true);
        expect(config).toMatchObject({
          hapticsType: NotificationMoment.Warning,
        });
      });

      it('returns cancellation in progress configuration with detailed order type', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.shared.cancellationInProgress(
            'long',
            '2.5',
            'SOL',
            'Take Profit Limit',
          );

        expect(config.title).toBe('Cancelling take profit limit order');
        expect(config.description).toBe('long 2.5 SOL');
        expect(config.startAccessory).toBeTruthy();
        expect(config).toMatchObject({
          hapticsType: NotificationMoment.Warning,
        });
      });

      it('labels a normalized order type with its Core label when cancelling', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const shared = result.current.PerpsToastOptions.orderManagement.shared;

        expect(
          shared.cancellationInProgress(
            'long',
            '2.5',
            'SOL',
            'take_profit_limit',
          ).title,
        ).toBe('Cancelling take limit order');
        expect(shared.cancellationSuccess(true, 'stop_market').title).toBe(
          'Stop market order cancelled',
        );
      });

      it('returns cancellation in progress configuration without detailed order type', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.shared.cancellationInProgress(
            'short',
            '1.0',
            'ETH',
          );

        expect(config.title).toBe('Cancelling order');
        expect(config.description).toBe('short 1.0 ETH');
        expect(config.startAccessory).toBeTruthy();
        expect(config).toMatchObject({
          hapticsType: NotificationMoment.Warning,
        });
      });

      it('returns cancellation success configuration with detailed order type and position details', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.shared.cancellationSuccess(
            false,
            'Stop Market',
            'long',
            '0.5',
            'BTC',
          );

        expect(config.title).toBe('Stop market order cancelled');
        expect(config.description).toBe('long 0.5 BTC');
        expect(config).toMatchObject({
          severity: ToastSeverity.Success,
          hapticsType: NotificationMoment.Success,
        });
      });

      it('returns TWAP-specific cancellation success copy', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.shared.cancellationSuccess(
            false,
            'TWAP',
          );

        expect(config.title).toBe('Twap order cancelled');
      });

      it('returns cancellation success configuration without detailed order type (non-reduce only)', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.shared.cancellationSuccess(
            false,
          );

        expect(config.title).toBe('Order cancelled');
        expect(config.description).toBe('Funds are available to trade');
        expect(config).toMatchObject({
          severity: ToastSeverity.Success,
          hapticsType: NotificationMoment.Success,
        });
      });

      it('returns cancellation success configuration for reduce only orders', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.shared.cancellationSuccess(
            true,
            'Limit Close',
          );

        expect(config.title).toBe('Limit close order cancelled');
        // Should not have the "funds available" message for reduce-only orders
        expect(config.description).not.toBe('Funds are available to trade');
        expect(config).toMatchObject({
          severity: ToastSeverity.Success,
          hapticsType: NotificationMoment.Success,
        });
      });

      it('returns cancellation failed configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.shared
            .cancellationFailed;

        expect(config.title).toBe('Failed to cancel order');
        expect(config.description).toBe('Order still active');
        expect(config).toMatchObject({
          severity: ToastSeverity.Danger,
          hapticsType: NotificationMoment.Error,
        });
      });

      it('returns cancel all success configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.shared.cancelAllSuccess(
            3,
          );

        expect(config.title).toBe('Orders canceled');
        expect(config.description).toBe('Successfully canceled 3 order(s)');
        expect(config).toMatchObject({
          severity: ToastSeverity.Success,
          hapticsType: NotificationMoment.Success,
        });
      });

      it('returns cancel all partial success configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.shared.cancelAllPartialSuccess(
            2,
            5,
          );

        expect(config.title).toBe('Orders canceled');
        expect(config.description).toBe('Canceled 2 of 5 orders');
        expect(config).toMatchObject({
          severity: ToastSeverity.Success,
          hapticsType: NotificationMoment.Success,
        });
      });

      it('returns cancel all failed configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.shared.cancelAllFailed(
            'Network error',
          );

        expect(config.title).toBe('Failed to cancel orders');
        expect(config.description).toBe('Network error');
        expect(config).toMatchObject({
          severity: ToastSeverity.Danger,
          hapticsType: NotificationMoment.Error,
        });
      });

      it('returns cancel all failed configuration with default error message', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.shared.cancelAllFailed();

        expect(config.title).toBe('Failed to cancel orders');
        expect(config.description).toBe('Unknown error');
        expect(config).toMatchObject({
          severity: ToastSeverity.Danger,
          hapticsType: NotificationMoment.Error,
        });
      });

      it('strips hip3 prefix from asset symbol in cancellation in progress', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.shared.cancellationInProgress(
            'long',
            '3',
            'hip3:SOL',
            'Stop Loss',
          );

        expect(config.description).toBe('long 3 SOL');
      });

      it('strips DEX prefix from asset symbol in cancellation success', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.shared.cancellationSuccess(
            false,
            'Take Profit',
            'short',
            '50',
            'xyz:TSLA',
          );

        expect(config.description).toBe('short 50 TSLA');
      });

      it('keeps regular asset symbols unchanged in cancellation', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.orderManagement.shared.cancellationInProgress(
            'long',
            '1.5',
            'ETH',
          );

        expect(config.description).toBe('long 1.5 ETH');
      });
    });

    describe('positionManagement.closePosition', () => {
      it('returns position already closed configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.positionManagement.closePosition
            .positionAlreadyClosed;

        expect(config).toMatchObject({
          severity: ToastSeverity.Default,
          hapticsType: NotificationMoment.Warning,
          startAccessory: expect.anything(),
        });
        expect(config.title).toBe(
          strings('perps.close_position.already_closed'),
        );
        expect(config.description).toBe(
          strings('perps.close_position.already_closed_subtitle'),
        );
      });

      it('returns close full position in progress configuration with details', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.positionManagement.closePosition.marketClose.full.closeFullPositionInProgress(
            'long',
            '1.5',
            'ETH',
          );

        expect(config.title).toBe('Closing position');
        expect(config.description).toBe('long 1.5 ETH');
        expect(config.startAccessory).toBeTruthy();
        expect(config).toMatchObject({
          hapticsType: NotificationMoment.Warning,
        });
      });

      it('returns close full position success configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const mockPosition = {
          symbol: 'ETH',
          size: '1.5',
          unrealizedPnl: '100',
          returnOnEquity: '0.15',
        } as never;

        const config =
          result.current.PerpsToastOptions.positionManagement.closePosition.marketClose.full.closeFullPositionSuccess(
            mockPosition,
          );

        expect(config).toMatchObject({
          severity: ToastSeverity.Success,
          hapticsType: NotificationMoment.Success,
        });
        expect(config.title).toBe('Position closed');
        expect(React.isValidElement(config.description)).toBe(true);
        const fullDesc = config.description as React.ReactElement<{
          children: [
            string,
            React.ReactElement<{
              color: TextColor;
              children: [string, string];
            }>,
          ];
        }>;
        expect(fullDesc.props.children[0]).toBe('Your P&L is');
        expect(fullDesc.props.children[1].props.color).toBe(
          TextColor.SuccessDefault,
        );
        expect(fullDesc.props.children[1].props.children.join('')).toBe(
          ' +15.0%',
        );
        expect(config.actionButtonLabel).toBe('Share');
        expect(typeof config.actionButtonOnPress).toBe('function');
      });

      it('colours negative ROE red in close full position success configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const mockPosition = {
          symbol: 'ETH',
          size: '1.5',
          unrealizedPnl: '-50',
          returnOnEquity: '-0.12',
        } as never;

        const config =
          result.current.PerpsToastOptions.positionManagement.closePosition.marketClose.full.closeFullPositionSuccess(
            mockPosition,
          );

        const desc = config.description as React.ReactElement<{
          children: [
            string,
            React.ReactElement<{
              color: TextColor;
              children: [string, string];
            }>,
          ];
        }>;
        expect(desc.props.children[1].props.color).toBe(TextColor.ErrorDefault);
        expect(desc.props.children[1].props.children.join('')).toBe(' -12.0%');
      });

      it('returns close full position failed configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.positionManagement.closePosition
            .marketClose.full.closeFullPositionFailed;

        expect(config).toMatchObject({
          severity: ToastSeverity.Danger,
          hapticsType: NotificationMoment.Error,
        });
        expect(config.title).toBe('Failed to close position');
        expect(config.description).toBe('Your position is still active');
      });

      it('returns partial position close in progress configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.positionManagement.closePosition.marketClose.partial.closePartialPositionInProgress(
            'short',
            '-0.5',
            'BTC',
          );

        expect(config).toMatchObject({
          hapticsType: NotificationMoment.Warning,
        });
        expect(config.title).toBe('Partially closing position');
        expect(config.description).toBe('short 0.5 BTC');
        expect(config.startAccessory).toBeTruthy();
      });

      it('returns partial position close success configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const mockPosition = {
          symbol: 'BTC',
          size: '-0.5',
          unrealizedPnl: '50',
          returnOnEquity: '0.08',
        } as never;

        const config =
          result.current.PerpsToastOptions.positionManagement.closePosition.marketClose.partial.closePartialPositionSuccess(
            mockPosition,
          );

        expect(config).toMatchObject({
          severity: ToastSeverity.Success,
          hapticsType: NotificationMoment.Success,
        });
        expect(config.title).toBe('Position partially closed');
        expect(React.isValidElement(config.description)).toBe(true);
        const partialDesc = config.description as React.ReactElement<{
          children: [
            string,
            React.ReactElement<{
              color: TextColor;
              children: [string, string];
            }>,
          ];
        }>;
        expect(partialDesc.props.children[0]).toBe('Your P&L is');
        expect(partialDesc.props.children[1].props.color).toBe(
          TextColor.SuccessDefault,
        );
        expect(partialDesc.props.children[1].props.children.join('')).toBe(
          ' +8.0%',
        );
        expect(config.actionButtonLabel).toBe('Share');
        expect(typeof config.actionButtonOnPress).toBe('function');
      });

      it('returns partial position close failed configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.positionManagement.closePosition
            .marketClose.partial.closePartialPositionFailed;

        expect(config).toMatchObject({
          severity: ToastSeverity.Danger,
          hapticsType: NotificationMoment.Error,
        });
        expect(config.title).toBe('Failed to partially close position');
        expect(config.description).toBe('Your position is still active');
      });

      it('returns limit close full position submitted configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.positionManagement.closePosition.limitClose.full.fullPositionCloseSubmitted(
            'long',
            '1.0',
            'ETH',
          );

        // Terminal toast (no follow-up), so it uses the success/green-tick
        // style rather than an in-progress spinner that never resolves.
        expect(config).toMatchObject({
          severity: ToastSeverity.Success,
          hapticsType: NotificationMoment.Success,
        });
        expect(config.startAccessory).toBeUndefined();
        expect(config.title).toBe('Placed order to close position');
        expect(config.description).toBe('long 1 ETH');
      });

      it('returns limit close partial position submitted configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.positionManagement.closePosition.limitClose.partial.partialPositionCloseSubmitted(
            'long',
            '1.0',
            'ETH',
          );

        expect(config).toMatchObject({
          severity: ToastSeverity.Success,
          hapticsType: NotificationMoment.Success,
        });
        expect(config.title).toBe('Partial close submitted');
        expect(config.description).toBe('long 1 ETH');
      });

      it('returns limit close full position failed configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.positionManagement.closePosition
            .limitClose.full.fullPositionCloseFailed;

        expect(config).toMatchObject({
          severity: ToastSeverity.Danger,
          hapticsType: NotificationMoment.Error,
        });
        expect(config.title).toBe('Failed to place close order');
        expect(config.description).toBe('Your position is still active');
      });

      it('returns limit close partial position failed configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.positionManagement.closePosition
            .limitClose.partial.partialPositionCloseFailed;

        expect(config).toMatchObject({
          severity: ToastSeverity.Danger,
          hapticsType: NotificationMoment.Error,
        });
        expect(config.title).toBe('Failed to place partial close order');
        expect(config.description).toBe('Your position is still active');
      });
    });

    describe('positionManagement.margin', () => {
      it('returns add margin success configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.positionManagement.margin.addSuccess(
            'ETH',
            '100',
          );

        expect(config).toMatchObject({
          severity: ToastSeverity.Success,
          hapticsType: NotificationMoment.Success,
          hasNoTimeout: false,
        });
        expect(config.title).toEqual(expect.any(String));
      });

      it('returns remove margin success configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.positionManagement.margin.removeSuccess(
            'BTC',
            '50',
          );

        expect(config).toMatchObject({
          severity: ToastSeverity.Success,
          hapticsType: NotificationMoment.Success,
          hasNoTimeout: false,
        });
        expect(config.title).toEqual(expect.any(String));
      });

      it('returns remove amount changed configuration with the new max', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.positionManagement.margin.removeAmountChanged(
            '7.00',
          );

        expect(config.title).toBe(
          strings('perps.position.margin.remove_amount_changed_title'),
        );
        expect(config.description).toContain('7.00');
      });

      it('explains nothing is removable when the new max is zero', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.positionManagement.margin.removeAmountChanged(
            '0.00',
          );

        expect(config.description).not.toContain('0.00');
        expect(config.description).toBe(
          strings('perps.adjust_margin.no_removable_margin'),
        );
      });

      it('returns adjustment failed configuration with custom error', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const customError = 'Insufficient funds';
        const config =
          result.current.PerpsToastOptions.positionManagement.margin.adjustmentFailed(
            customError,
          );

        expect(config).toMatchObject({
          severity: ToastSeverity.Danger,
          hapticsType: NotificationMoment.Error,
          hasNoTimeout: false,
        });
        expect(config.title).toEqual(expect.any(String));
        expect(config.description).toBe(customError);
      });

      it('returns adjustment failed configuration with default error', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.positionManagement.margin.adjustmentFailed();

        expect(config).toMatchObject({
          severity: ToastSeverity.Danger,
          hapticsType: NotificationMoment.Error,
          hasNoTimeout: false,
        });
        expect(config.title).toEqual(expect.any(String));
        expect(config.description).toEqual(expect.any(String));
      });
    });

    describe('positionManagement.tpsl', () => {
      it('returns update TPSL in progress configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.positionManagement.tpsl
            .updateTPSLInProgress;

        expect(config.title).toBe(
          strings('perps.position.tpsl.update_in_progress'),
        );
        expect(config.startAccessory).toBeTruthy();
      });

      it('returns update TPSL success configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.positionManagement.tpsl
            .updateTPSLSuccess;

        expect(config).toMatchObject({
          severity: ToastSeverity.Success,
          hapticsType: NotificationMoment.Success,
          hasNoTimeout: false,
        });
        expect(config.title).toBe('TP/SL updated successfully');
      });

      it('returns update TPSL error configuration with custom error', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const customError = 'Network connection failed';
        const config =
          result.current.PerpsToastOptions.positionManagement.tpsl.updateTPSLError(
            customError,
          );

        expect(config).toMatchObject({
          severity: ToastSeverity.Danger,
          hapticsType: NotificationMoment.Error,
          hasNoTimeout: false,
        });
        expect(config.title).toBe('Failed to update TP/SL');
        expect(config.description).toBe(customError);
      });

      it('returns update TPSL error configuration with default error', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.positionManagement.tpsl.updateTPSLError();

        expect(config).toMatchObject({
          severity: ToastSeverity.Danger,
          hapticsType: NotificationMoment.Error,
          hasNoTimeout: false,
        });
        expect(config.title).toBe('Failed to update TP/SL');
        expect(config.description).toBe(
          'Unable to update take profit/stop loss. Try again.',
        );
      });

      it('returns update TPSL error configuration with undefined error', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.positionManagement.tpsl.updateTPSLError(
            undefined,
          );

        expect(config).toMatchObject({
          severity: ToastSeverity.Danger,
          hapticsType: NotificationMoment.Error,
          hasNoTimeout: false,
        });
        expect(config.title).toBe('Failed to update TP/SL');
        expect(config.description).toBe(
          'Unable to update take profit/stop loss. Try again.',
        );
      });
    });

    describe('formValidation.orderForm', () => {
      it('returns validation error configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config =
          result.current.PerpsToastOptions.formValidation.orderForm.validationError(
            'Insufficient balance',
          );

        expect(config.title).toBe('Order validation failed');
        expect(config.description).toBe('Insufficient balance');
      });

      it.each([
        ['open_order', 'perps.margin_mode.locked_by_open_order'],
        ['position', 'perps.margin_mode.locked_by_position'],
      ] as const)(
        'returns a titled margin mode locked toast for %s',
        (reason, key) => {
          const { result } = renderHook(() => usePerpsToasts());
          const config =
            result.current.PerpsToastOptions.formValidation.orderForm.marginModeLocked(
              reason,
            );

          expect(config.title).toBe(strings(key));
          expect(config).not.toHaveProperty('labelOptions');
        },
      );
    });

    describe('dataFetching.market', () => {
      it('returns market data unavailable configuration with navigation', () => {
        const { result } = renderHook(() => usePerpsToasts());

        const config =
          result.current.PerpsToastOptions.dataFetching.market.error.marketDataUnavailable(
            'DOGE',
          );

        expect(config.description).toBe('DOGE is not a tradable asset');
        expect(config.actionButtonLabel).toBe('Go back');

        // Test navigation handler
        act(() => {
          config.actionButtonOnPress?.(pressEvent);
        });

        expect(jest.mocked(toast.dismiss)).toHaveBeenCalled();
        expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT);
      });
    });

    describe('contentSharing.pnlHeroCard', () => {
      it('returns share success configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());

        const config =
          result.current.PerpsToastOptions.contentSharing.pnlHeroCard
            .shareSuccess;

        expect(config).toMatchObject({
          severity: ToastSeverity.Success,
          hapticsType: NotificationMoment.Success,
          hasNoTimeout: false,
        });
        expect(config.title).toBe('Exported image');
      });

      it('returns share failed configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());

        const config =
          result.current.PerpsToastOptions.contentSharing.pnlHeroCard
            .shareFailed;

        expect(config).toMatchObject({
          severity: ToastSeverity.Danger,
          hapticsType: NotificationMoment.Error,
          hasNoTimeout: false,
        });
        expect(config.title).toBe('Failed to export image');
      });
    });

    describe('watchlist', () => {
      it('returns added configuration for the given symbol', () => {
        const { result } = renderHook(() => usePerpsToasts());

        const config = result.current.PerpsToastOptions.watchlist.added('BTC');

        expect(config).toMatchObject({
          severity: ToastSeverity.Success,
          hapticsType: NotificationMoment.Success,
          hasNoTimeout: false,
        });
        expect(config.title).toBe('Added BTC to watchlist');
      });

      it('returns removed configuration for the given symbol', () => {
        const { result } = renderHook(() => usePerpsToasts());

        const config =
          result.current.PerpsToastOptions.watchlist.removed('ETH');

        expect(config).toMatchObject({
          severity: ToastSeverity.Default,
          hapticsType: NotificationMoment.Warning,
          hasNoTimeout: false,
          startAccessory: expect.anything(),
        });
        expect(config.title).toBe('Removed ETH from watchlist');
      });

      it('strips the dex prefix from HIP-3 market symbols', () => {
        const { result } = renderHook(() => usePerpsToasts());

        expect(
          result.current.PerpsToastOptions.watchlist.added('somedex:BTC').title,
        ).toBe('Added BTC to watchlist');
        expect(
          result.current.PerpsToastOptions.watchlist.removed('somedex:ETH')
            .title,
        ).toBe('Removed ETH from watchlist');
      });

      it('returns add error configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());

        const config = result.current.PerpsToastOptions.watchlist.addError;

        expect(config).toMatchObject({
          severity: ToastSeverity.Danger,
          hapticsType: NotificationMoment.Error,
        });
        expect(config.title).toBe('Failed to add market to watchlist');
      });

      it('returns remove error configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());
        const config = result.current.PerpsToastOptions.watchlist.removeError;

        expect(config).toMatchObject({
          severity: ToastSeverity.Danger,
          hapticsType: NotificationMoment.Error,
        });
        expect(config.title).toBe('Failed to remove market from watchlist');
      });

      it('returns limit reached configuration', () => {
        const { result } = renderHook(() => usePerpsToasts());

        const config = result.current.PerpsToastOptions.watchlist.limitReached;

        expect(config).toMatchObject({
          severity: ToastSeverity.Default,
          startAccessory: expect.anything(),
        });
        expect(config.title).toContain('Watchlist limit reached');
      });
    });
  });

  describe('theme integration', () => {
    it('uses correct icon variants and names in toast configurations', () => {
      const { result } = renderHook(() => usePerpsToasts());

      const successConfig =
        result.current.PerpsToastOptions.accountManagement.deposit.success(
          '100',
        );
      const errorConfig =
        result.current.PerpsToastOptions.accountManagement.deposit.error;

      // Check that the configs use the correct variants and icons
      expect(successConfig).toMatchObject({
        severity: ToastSeverity.Success,
      });
      expect(errorConfig).toMatchObject({
        severity: ToastSeverity.Danger,
      });
    });
  });

  describe('haptic feedback types', () => {
    it('assigns correct haptic types to different toast variants', () => {
      const { result } = renderHook(() => usePerpsToasts());

      const successToast =
        result.current.PerpsToastOptions.accountManagement.deposit.success(
          '100',
        );
      const inProgressToast =
        result.current.PerpsToastOptions.accountManagement.deposit.inProgress(
          30,
          mockTransactionId,
        );
      const errorToast =
        result.current.PerpsToastOptions.accountManagement.deposit.error;

      expect(successToast.hapticsType).toBe(NotificationMoment.Success);
      expect(inProgressToast.hapticsType).toBe(NotificationMoment.Warning);
      expect(inProgressToast.startAccessory).toBeTruthy();
      expect(inProgressToast.actionButtonLabel).toBe('Track');
      expect(errorToast.hapticsType).toBe(NotificationMoment.Error);
    });
  });
});
