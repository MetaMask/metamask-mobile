import { act, renderHook } from '@testing-library/react-native';
import { useContext } from 'react';
import { IconName } from '../../../../component-library/components/Icons/Icon';
import { ToastVariants } from '../../../../component-library/components/Toast';
import { DevLogger } from '../../../../core/SDKConnect/utils/DevLogger';
import { type OrderPreview, Result, Side } from '../types';
import {
  usePredictPlaceOrder,
  PlaceOrderOutcome,
} from './usePredictPlaceOrder';
import { usePredictTrading } from './usePredictTrading';
import { usePredictBalance } from './usePredictBalance';
import { usePredictDeposit } from './usePredictDeposit';

import { POLYMARKET_PROVIDER_ID } from '../providers/polymarket/constants';
import { mockTheme } from '../../../../util/theme';
// Mock dependencies
jest.mock('../../../../component-library/components/Toast');
jest.mock('../../../../core/SDKConnect/utils/DevLogger');
jest.mock('../../../../util/theme', () => {
  const actual = jest.requireActual('../../../../util/theme');
  return {
    ...actual,
    // useContext is stubbed below for ToastContext only; keep useTheme on
    // mockTheme so colors.success.default is defined in toast callbacks.
    useTheme: () => actual.mockTheme,
  };
});
jest.mock('./usePredictTrading');
jest.mock('./usePredictBalance');
jest.mock('./usePredictDeposit');
const mockQueryClient = {
  invalidateQueries: jest.fn(),
  getQueryData: jest.fn(),
};
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQueryClient: () => mockQueryClient,
}));
const mockGetEvmAccountFromSelectedAccountGroup = jest.fn();
jest.mock('../utils/accounts', () => ({
  getEvmAccountFromSelectedAccountGroup: () =>
    mockGetEvmAccountFromSelectedAccountGroup(),
}));
const mockStartPositionsSettling = jest.fn();
jest.mock('../utils/positionsSettling', () => ({
  ...jest.requireActual('../utils/positionsSettling'),
  startPositionsSettling: (...args: unknown[]) =>
    mockStartPositionsSettling(...args),
}));
jest.mock('../../../../../locales/i18n', () => ({
  strings: (key: string, options?: Record<string, unknown>) => {
    const translations: Record<string, string> = {
      'predict.order.placing_prediction': 'Placing a prediction',
      'predict.order.prediction_placed': 'Prediction placed',
      'predict.order.cashed_out': 'Cashed out',
      'predict.order.cashed_out_subtitle': `${
        options?.amount || '0'
      } added to your balance`,
      'predict.order.cashing_out': `Cashing out ${options?.amount || '0'}`,
      'predict.order.cashing_out_subtitle': `Estimated ${
        options?.time || 5
      } seconds`,
      'predict.order.order_failed': 'Order failed',
      'predict.error_messages.place_order_failed': 'Failed to place order',
      'predict.error_messages.preview_failed': 'Failed to preview order',
      'predict.error_messages.claim_failed': 'Failed to claim',
      'predict.error_messages.unknown_error': 'An unknown error occurred',
    };
    return translations[key] || key;
  },
}));
jest.mock('../utils/format', () => ({
  formatPrice: (value: number) => value.toFixed(2),
}));
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useContext: jest.fn(),
}));

const mockUseContext = useContext as jest.MockedFunction<typeof useContext>;
const mockUsePredictTrading = usePredictTrading as jest.MockedFunction<
  typeof usePredictTrading
>;
const mockUsePredictBalance = usePredictBalance as jest.Mock;
const mockUsePredictDeposit = usePredictDeposit as jest.MockedFunction<
  typeof usePredictDeposit
>;
const mockDevLoggerLog = DevLogger.log as jest.MockedFunction<
  typeof DevLogger.log
>;
const mockCloseToast = jest.fn();
const mockToastRef = {
  current: {
    showToast: jest.fn(),
    closeToast: mockCloseToast,
  },
};

describe('usePredictPlaceOrder', () => {
  const mockPlaceOrder = jest.fn();
  const mockClaim = jest.fn();
  const mockGetBalance = jest.fn();
  const mockDeposit = jest.fn();
  const mockRefetchBalance = jest.fn();

  function createMockOrderPreview(
    overrides?: Partial<OrderPreview>,
  ): OrderPreview {
    return {
      marketId: 'market-123',
      outcomeId: 'outcome-123',
      outcomeTokenId: 'token-456',
      timestamp: Date.now(),
      side: Side.BUY,
      sharePrice: 0.5,
      maxAmountSpent: 100,
      minAmountReceived: 200,
      slippage: 0.005,
      tickSize: 0.01,
      minOrderSize: 0.01,
      negRisk: false,
      ...overrides,
    };
  }

  const mockOrderParams = {
    providerId: POLYMARKET_PROVIDER_ID,
    preview: createMockOrderPreview(),
  };

  const mockSuccessResult: Result<{ transactionHash: string }> = {
    success: true,
    response: { transactionHash: '0xabc123' },
  };

  const mockFailureResult: Result = {
    success: false,
    error: 'Order placement failed',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockUsePredictTrading.mockReturnValue({
      placeOrder: mockPlaceOrder,
      claim: mockClaim,
      getBalance: mockGetBalance,
      previewOrder: jest.fn(),
      prepareWithdraw: jest.fn(),
      deposit: jest.fn(),
      initPayWithAnyToken: jest.fn(),
    });
    mockRefetchBalance.mockResolvedValue({ data: 1000 });
    mockUsePredictBalance.mockReturnValue({
      data: 1000,
      refetch: mockRefetchBalance,
    } as never);
    mockUsePredictDeposit.mockReturnValue({
      deposit: mockDeposit,
      isDepositPending: false,
    });
    mockUseContext.mockReturnValue({ toastRef: mockToastRef });
    mockGetEvmAccountFromSelectedAccountGroup.mockReturnValue(null);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('initial state', () => {
    it('returns initial state with no loading, error, or result', () => {
      const { result } = renderHook(() => usePredictPlaceOrder());

      expect(result.current.isLoading).toBe(false);
      expect(result.current.error).toBeUndefined();
      expect(result.current.result).toBeNull();
      expect(typeof result.current.placeOrder).toBe('function');
      expect(typeof result.current.invalidateOrderQueries).toBe('function');
    });

    it('starts in the unknown retry order state', () => {
      const { result } = renderHook(() => usePredictPlaceOrder());

      expect(result.current.retryOrderState).toBe('unknown');
    });
  });

  describe('retryOrderState', () => {
    it("returns 'pending' while a submission is in flight", async () => {
      type MockOrderResult = Result<{ transactionHash: string }>;
      let resolvePlaceOrder!: (result: MockOrderResult) => void;
      mockPlaceOrder.mockImplementation(
        () =>
          new Promise<MockOrderResult>((resolve) => {
            resolvePlaceOrder = resolve;
          }),
      );
      const { result } = renderHook(() => usePredictPlaceOrder());

      let placing!: Promise<PlaceOrderOutcome>;
      await act(async () => {
        placing = result.current.placeOrder(mockOrderParams);
      });

      expect(result.current.retryOrderState).toBe('pending');

      await act(async () => {
        resolvePlaceOrder(mockSuccessResult);
        await placing;
      });

      expect(result.current.retryOrderState).toBe('filled');
    });

    it("returns 'filled' after a successful submission", async () => {
      mockPlaceOrder.mockResolvedValue(mockSuccessResult);
      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(result.current.retryOrderState).toBe('filled');
    });

    it("returns 'unknown' after a failed submission", async () => {
      mockPlaceOrder.mockRejectedValue(new Error('Order not fully filled'));
      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(result.current.retryOrderState).toBe('unknown');
    });
  });

  describe('placeOrder - success scenario', () => {
    it('places order and updates state with result', async () => {
      mockPlaceOrder.mockResolvedValue(mockSuccessResult);
      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(mockPlaceOrder).toHaveBeenCalledWith(mockOrderParams);
      expect(mockPlaceOrder).toHaveBeenCalledTimes(1);
      expect(result.current.isLoading).toBe(false);
      expect(result.current.error).toBeUndefined();
      expect(result.current.result).toEqual(mockSuccessResult);
    });

    it('shows success toast when BUY order is placed', async () => {
      mockPlaceOrder.mockResolvedValue(mockSuccessResult);
      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(mockToastRef.current?.showToast).toHaveBeenCalledTimes(1);

      expect(mockToastRef.current?.showToast).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: ToastVariants.Icon,
          iconName: IconName.Confirmation,
          iconColor: mockTheme.colors.success.default,
          labelOptions: expect.arrayContaining([
            expect.objectContaining({
              label: expect.stringContaining('Prediction placed'),
              isBold: true,
            }),
          ]),
          hasNoTimeout: false,
        }),
      );

      expect(mockQueryClient.invalidateQueries).toHaveBeenCalledWith(
        expect.objectContaining({
          queryKey: ['predict', 'balance'],
        }),
      );
      expect(mockQueryClient.invalidateQueries).toHaveBeenCalledWith(
        expect.objectContaining({
          queryKey: ['predict', 'positions'],
        }),
      );
      expect(mockQueryClient.invalidateQueries).toHaveBeenCalledWith(
        expect.objectContaining({
          queryKey: ['predict', 'activity'],
        }),
      );
      expect(mockQueryClient.invalidateQueries).toHaveBeenCalledWith(
        expect.objectContaining({
          queryKey: ['predict', 'unrealizedPnL'],
        }),
      );
    });

    it('shows cashed out toast when SELL order is placed', async () => {
      mockPlaceOrder.mockResolvedValue(mockSuccessResult);
      const sellOrderParams = {
        ...mockOrderParams,
        preview: createMockOrderPreview({
          side: Side.SELL,
          minAmountReceived: 150,
          fees: {
            metamaskFee: 4.5,
            providerFee: 1.5,
            marketFee: 1,
            totalFee: 6,
            totalFeePercentage: 4,
            collector: '0x100c7b833bbd604a77890783439bbb9d65e31de7',
          },
        }),
      };
      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(sellOrderParams);
      });

      expect(mockToastRef.current?.showToast).toHaveBeenCalledTimes(1);

      expect(mockToastRef.current?.showToast).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: ToastVariants.Icon,
          iconName: IconName.Confirmation,
          iconColor: mockTheme.colors.success.default,
          labelOptions: expect.arrayContaining([
            expect.objectContaining({
              label: expect.stringContaining('Cashed out'),
              isBold: true,
            }),
            expect.objectContaining({
              label: '143.00 added to your balance',
              isBold: false,
            }),
          ]),
          hasNoTimeout: false,
        }),
      );
    });

    it('calls onComplete callback when provided and order succeeds', async () => {
      mockPlaceOrder.mockResolvedValue(mockSuccessResult);
      const mockOnComplete = jest.fn();

      const { result } = renderHook(() =>
        usePredictPlaceOrder({ onComplete: mockOnComplete }),
      );

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(mockOnComplete).toHaveBeenCalledWith(mockSuccessResult);
      expect(mockOnComplete).toHaveBeenCalledTimes(1);
    });

    it('logs order placement success', async () => {
      mockPlaceOrder.mockResolvedValue(mockSuccessResult);

      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(mockDevLoggerLog).toHaveBeenCalledWith(
        'usePredictPlaceOrder: Order placed successfully',
      );
    });

    it('sets loading to true during order placement', async () => {
      let resolvePromise: (value: Result<{ transactionHash: string }>) => void;
      const promise = new Promise<Result<{ transactionHash: string }>>(
        (resolve) => {
          resolvePromise = resolve;
        },
      );

      mockPlaceOrder.mockReturnValue(promise);

      const { result } = renderHook(() => usePredictPlaceOrder());

      act(() => {
        result.current.placeOrder(mockOrderParams);
      });

      await act(async () => {
        await Promise.resolve();
      });

      expect(result.current.isLoading).toBe(true);

      await act(async () => {
        resolvePromise(mockSuccessResult);
      });

      expect(result.current.isLoading).toBe(false);
    });
  });

  describe('positions settling', () => {
    const ADDRESS = '0x1234567890123456789012345678901234567890';
    const positionsBeforeOrder = [{ id: 'position-1' }];
    const emptyFillResult = {
      success: true,
      response: { id: 'order-1', spentAmount: '', receivedAmount: '' },
    };
    const filledResult = {
      success: true,
      response: { id: 'order-1', spentAmount: '10', receivedAmount: '20' },
    };

    beforeEach(() => {
      mockGetEvmAccountFromSelectedAccountGroup.mockReturnValue({
        address: ADDRESS,
        type: 'eip155:eoa',
      });
      mockQueryClient.getQueryData.mockReturnValue(positionsBeforeOrder);
    });

    it('starts settling after a buy without fill amounts', async () => {
      mockPlaceOrder.mockResolvedValue(emptyFillResult);
      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(mockQueryClient.getQueryData).toHaveBeenCalledWith([
        'predict',
        'positions',
        ADDRESS,
      ]);
      expect(mockStartPositionsSettling).toHaveBeenCalledWith({
        queryClient: mockQueryClient,
        address: ADDRESS,
        side: Side.BUY,
        outcomeTokenId: 'token-456',
        positionsBeforeOrder,
      });
    });

    it('does not start settling after a buy with fill amounts', async () => {
      mockPlaceOrder.mockResolvedValue(filledResult);
      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(mockStartPositionsSettling).not.toHaveBeenCalled();
    });

    it('starts settling after a cash out', async () => {
      mockPlaceOrder.mockResolvedValue(filledResult);
      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder({
          ...mockOrderParams,
          preview: createMockOrderPreview({ side: Side.SELL }),
        });
      });

      expect(mockStartPositionsSettling).toHaveBeenCalledWith(
        expect.objectContaining({ address: ADDRESS, side: Side.SELL }),
      );
    });

    it('does not start settling without an EVM account', async () => {
      mockGetEvmAccountFromSelectedAccountGroup.mockReturnValue(null);
      mockPlaceOrder.mockResolvedValue(emptyFillResult);
      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(mockStartPositionsSettling).not.toHaveBeenCalled();
    });

    it('does not start settling when the order fails', async () => {
      mockPlaceOrder.mockRejectedValue(new Error('Order placement failed'));
      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(mockStartPositionsSettling).not.toHaveBeenCalled();
    });
  });

  describe('placeOrder - failure scenario', () => {
    it('updates error state when order fails', async () => {
      mockPlaceOrder.mockRejectedValue(new Error('Order placement failed'));
      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(result.current.isLoading).toBe(false);
      expect(result.current.error).toBe('Failed to place order');
      expect(result.current.result).toBeNull();
    });

    it('does not show toast when order placement fails', async () => {
      mockPlaceOrder.mockRejectedValue(new Error('Order placement failed'));

      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(mockToastRef.current?.showToast).not.toHaveBeenCalled();
    });

    it('calls onError callback when provided and order fails', async () => {
      mockPlaceOrder.mockRejectedValue(new Error('Order placement failed'));
      const mockOnError = jest.fn();

      const { result } = renderHook(() =>
        usePredictPlaceOrder({ onError: mockOnError }),
      );

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(mockOnError).toHaveBeenCalledWith('Failed to place order');
      expect(mockOnError).toHaveBeenCalledTimes(1);
    });

    it('sets error state when controller throws error', async () => {
      const mockError = new Error('Network error');
      mockPlaceOrder.mockRejectedValue(mockError);
      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(result.current.error).toBe('Failed to place order');
      expect(result.current.result).toBeNull();
    });

    it('does not show toast when controller throws exception', async () => {
      const mockError = new Error('Network error');
      mockPlaceOrder.mockRejectedValue(mockError);

      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(mockToastRef.current?.showToast).not.toHaveBeenCalled();
    });

    it('provides default error message for non-Error thrown values', async () => {
      mockPlaceOrder.mockRejectedValue('String error');

      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(result.current.error).toBe('Failed to place order');
    });

    it('logs error details when order placement fails', async () => {
      const mockError = new Error('Controller error');
      mockPlaceOrder.mockRejectedValue(mockError);

      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(mockDevLoggerLog).toHaveBeenCalledWith(
        'usePredictPlaceOrder: Error placing order',
        {
          error: 'Failed to place order',
          orderParams: mockOrderParams,
        },
      );
    });
  });

  describe('callback behavior', () => {
    it('does not call onComplete when not provided', async () => {
      mockPlaceOrder.mockResolvedValue(mockSuccessResult);
      const mockOnComplete = jest.fn();

      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(mockOnComplete).not.toHaveBeenCalled();
    });

    it('does not call onError when not provided', async () => {
      mockPlaceOrder.mockResolvedValue(mockFailureResult);
      const mockOnError = jest.fn();

      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(mockOnError).not.toHaveBeenCalled();
    });

    it('calls both onComplete and onError appropriately', async () => {
      const mockOnComplete = jest.fn();
      const mockOnError = jest.fn();

      // Test success
      mockPlaceOrder.mockResolvedValueOnce(mockSuccessResult);

      const { result, rerender } = renderHook(() =>
        usePredictPlaceOrder({
          onComplete: mockOnComplete,
          onError: mockOnError,
        }),
      );

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(mockOnComplete).toHaveBeenCalledWith(mockSuccessResult);
      expect(mockOnError).not.toHaveBeenCalled();

      // Reset mocks
      mockOnComplete.mockClear();
      mockOnError.mockClear();

      // Test failure
      mockPlaceOrder.mockRejectedValueOnce(new Error('Order placement failed'));

      rerender({});

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(mockOnError).toHaveBeenCalledWith('Failed to place order');
      expect(mockOnComplete).not.toHaveBeenCalled();
    });
  });

  describe('state management', () => {
    it('resets error state when order placement succeeds after failure', async () => {
      // First fail an order
      mockPlaceOrder.mockRejectedValueOnce(new Error('Order placement failed'));
      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(result.current.error).toBe('Failed to place order');

      // Then succeed
      mockPlaceOrder.mockResolvedValueOnce(mockSuccessResult);

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(result.current.error).toBeUndefined();
      expect(result.current.result).toEqual(mockSuccessResult);
    });

    it('maintains result state until next order placement', async () => {
      mockPlaceOrder.mockResolvedValue(mockSuccessResult);

      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(result.current.result).toEqual(mockSuccessResult);

      // Second call should maintain the result until completion
      await act(async () => {
        const updatedPreview = createMockOrderPreview({ maxAmountSpent: 200 });
        await result.current.placeOrder({
          preview: updatedPreview,
        });
      });

      expect(result.current.result).toEqual(mockSuccessResult);
    });
  });

  describe('balance check and deposit flow', () => {
    const INSUFFICIENT_BALANCE = 50;
    const SUFFICIENT_BALANCE = 150;
    const ZERO_BALANCE = 0;
    const EXACT_BALANCE_MATCH = 100;

    it('triggers deposit with analytics properties when balance is insufficient for BUY order', async () => {
      mockUsePredictBalance.mockReturnValue({
        data: INSUFFICIENT_BALANCE,
      } as never);

      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(mockDeposit).toHaveBeenCalledTimes(1);
      expect(mockDeposit).toHaveBeenCalledWith({
        amountUsd: mockOrderParams.preview.maxAmountSpent,
        analyticsProperties: {
          marketId: mockOrderParams.preview.marketId,
          entryPoint: 'buy_preview',
        },
      });
      expect(mockPlaceOrder).not.toHaveBeenCalled();
      expect(mockToastRef.current?.showToast).not.toHaveBeenCalled();
    });

    it('uses rounded BUY all-in cost including market fee for balance check and deposit', async () => {
      mockUsePredictBalance.mockReturnValue({
        data: 105,
      } as never);

      const orderParamsWithMarketFee = {
        ...mockOrderParams,
        preview: createMockOrderPreview({
          maxAmountSpent: 100,
          fees: {
            totalFee: 5,
            metamaskFee: 2,
            providerFee: 3,
            marketFee: 0.001,
            totalFeePercentage: 5,
            collector: '0xCollector',
          },
        }),
      };

      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(orderParamsWithMarketFee);
      });

      expect(mockDeposit).toHaveBeenCalledTimes(1);
      expect(mockDeposit).toHaveBeenCalledWith({
        amountUsd: 105.01,
        analyticsProperties: {
          marketId: mockOrderParams.preview.marketId,
          entryPoint: 'buy_preview',
        },
      });
      expect(mockPlaceOrder).not.toHaveBeenCalled();
    });

    it('triggers deposit with merged analytics properties when orderParams has analyticsProperties', async () => {
      mockUsePredictBalance.mockReturnValue({ data: INSUFFICIENT_BALANCE });

      const orderParamsWithAnalytics = {
        ...mockOrderParams,
        analyticsProperties: {
          marketTitle: 'Test Market',
          marketCategory: 'sports',
        },
      };

      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(orderParamsWithAnalytics);
      });

      expect(mockDeposit).toHaveBeenCalledTimes(1);
      expect(mockDeposit).toHaveBeenCalledWith({
        amountUsd: mockOrderParams.preview.maxAmountSpent,
        analyticsProperties: {
          marketTitle: 'Test Market',
          marketCategory: 'sports',
          marketId: mockOrderParams.preview.marketId,
          entryPoint: 'buy_preview',
        },
      });
    });

    it('does not trigger deposit when balance is sufficient for BUY order', async () => {
      mockPlaceOrder.mockResolvedValue(mockSuccessResult);
      mockUsePredictBalance.mockReturnValue({
        data: SUFFICIENT_BALANCE,
      } as never);

      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(mockDeposit).not.toHaveBeenCalled();
      expect(mockPlaceOrder).toHaveBeenCalledTimes(1);
    });

    it('does not check balance for SELL orders', async () => {
      mockPlaceOrder.mockResolvedValue(mockSuccessResult);
      mockUsePredictBalance.mockReturnValue({ data: ZERO_BALANCE } as never);

      const sellOrderParams = {
        ...mockOrderParams,
        preview: createMockOrderPreview({
          side: Side.SELL,
          minAmountReceived: 150,
          fees: {
            totalFee: 5,
            metamaskFee: 2,
            providerFee: 3,
            marketFee: 0.001,
            totalFeePercentage: 5,
            collector: '0xCollector',
          },
        }),
      };

      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(sellOrderParams);
      });

      expect(mockDeposit).not.toHaveBeenCalled();
      expect(mockRefetchBalance).not.toHaveBeenCalled();
      expect(mockPlaceOrder).toHaveBeenCalledTimes(1);
    });

    it('proceeds with order when balance exactly equals maxAmountSpent', async () => {
      mockPlaceOrder.mockResolvedValue(mockSuccessResult);
      mockUsePredictBalance.mockReturnValue({
        data: EXACT_BALANCE_MATCH,
      } as never);

      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(mockDeposit).not.toHaveBeenCalled();
      expect(mockPlaceOrder).toHaveBeenCalledTimes(1);
    });

    it('shows toast and returns deposit_in_progress when deposit is already pending', async () => {
      mockUsePredictBalance.mockReturnValue({
        data: INSUFFICIENT_BALANCE,
      } as never);
      mockUsePredictDeposit.mockReturnValue({
        deposit: mockDeposit,
        isDepositPending: true,
      });

      const { result } = renderHook(() => usePredictPlaceOrder());

      let outcome: PlaceOrderOutcome | undefined;
      await act(async () => {
        outcome = await result.current.placeOrder(mockOrderParams);
      });

      expect(outcome).toEqual({ status: 'deposit_in_progress' });
      expect(mockDeposit).not.toHaveBeenCalled();
      expect(mockPlaceOrder).not.toHaveBeenCalled();
      expect(mockToastRef.current?.showToast).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: ToastVariants.Icon,
          iconName: IconName.Loading,
          hasNoTimeout: false,
        }),
      );
    });

    it('does not set loading state when deposit is already pending', async () => {
      mockUsePredictBalance.mockReturnValue({
        data: INSUFFICIENT_BALANCE,
      } as never);
      mockUsePredictDeposit.mockReturnValue({
        deposit: mockDeposit,
        isDepositPending: true,
      });

      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(result.current.isLoading).toBe(false);
    });

    it('uses refreshed balance to avoid unnecessary deposit retries', async () => {
      mockPlaceOrder.mockResolvedValue(mockSuccessResult);
      mockRefetchBalance.mockResolvedValueOnce({
        data: SUFFICIENT_BALANCE,
      });
      mockUsePredictBalance.mockReturnValue({
        data: INSUFFICIENT_BALANCE,
        refetch: mockRefetchBalance,
      } as never);

      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(mockRefetchBalance).toHaveBeenCalledTimes(1);
      expect(mockDeposit).not.toHaveBeenCalled();
      expect(mockPlaceOrder).toHaveBeenCalledTimes(1);
    });
  });

  describe('loading state', () => {
    it('sets loading state before the pre-submit balance refetch resolves', async () => {
      let resolveBalance: (value: { data: number }) => void = () => undefined;
      mockRefetchBalance.mockReturnValue(
        new Promise((resolve) => {
          resolveBalance = resolve;
        }),
      );
      mockPlaceOrder.mockResolvedValue(mockSuccessResult);
      const { result } = renderHook(() => usePredictPlaceOrder());

      let pendingOrder: Promise<PlaceOrderOutcome> | undefined;
      act(() => {
        pendingOrder = result.current.placeOrder(mockOrderParams);
      });
      await act(async () => {
        await Promise.resolve();
      });
      const isLoadingDuringRefetch = result.current.isLoading;
      const refetchCallsDuringRefetch = mockRefetchBalance.mock.calls.length;
      const orderCallsDuringRefetch = mockPlaceOrder.mock.calls.length;
      await act(async () => {
        resolveBalance({ data: 1000 });
        await pendingOrder;
      });

      expect(refetchCallsDuringRefetch).toBe(1);
      expect(orderCallsDuringRefetch).toBe(0);
      expect(isLoadingDuringRefetch).toBe(true);
      expect(result.current.isLoading).toBe(false);
    });
  });

  describe('order not filled detection', () => {
    it('sets isOrderNotFilled to true when BUY order throws BUY_ORDER_NOT_FULLY_FILLED', async () => {
      mockPlaceOrder.mockRejectedValue(
        new Error('PREDICT_BUY_ORDER_NOT_FULLY_FILLED'),
      );
      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(result.current.isOrderNotFilled).toBe(true);
    });

    it('sets isOrderNotFilled to true when SELL order throws SELL_ORDER_NOT_FULLY_FILLED', async () => {
      mockPlaceOrder.mockRejectedValue(
        new Error('PREDICT_SELL_ORDER_NOT_FULLY_FILLED'),
      );
      const sellParams = {
        ...mockOrderParams,
        preview: createMockOrderPreview({ side: Side.SELL }),
      };
      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(sellParams);
      });

      expect(result.current.isOrderNotFilled).toBe(true);
    });

    it('does not set inline error when order is not filled', async () => {
      mockPlaceOrder.mockRejectedValue(
        new Error('PREDICT_BUY_ORDER_NOT_FULLY_FILLED'),
      );
      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(result.current.error).toBeUndefined();
    });

    it('does not call onError when order is not filled', async () => {
      mockPlaceOrder.mockRejectedValue(
        new Error('PREDICT_BUY_ORDER_NOT_FULLY_FILLED'),
      );
      const mockOnError = jest.fn();
      const { result } = renderHook(() =>
        usePredictPlaceOrder({ onError: mockOnError }),
      );

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(mockOnError).not.toHaveBeenCalled();
    });

    it('keeps the submitted preview recorded when the order is not filled', async () => {
      mockPlaceOrder.mockRejectedValue(
        new Error('PREDICT_BUY_ORDER_NOT_FULLY_FILLED'),
      );
      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      // The recorded preview is the 1-tick baseline for the retry flow: it
      // must be written before the submit attempt and survive a not-filled
      // failure. Without it, a retry treats the fresh quote as zero ticks
      // worse and submits on a single confirmation.
      expect(result.current.lastSubmittedPreview).toBe(mockOrderParams.preview);
    });

    it('resets isOrderNotFilled and error when resetOrderNotFilled is called', async () => {
      mockPlaceOrder.mockRejectedValue(
        new Error('PREDICT_BUY_ORDER_NOT_FULLY_FILLED'),
      );
      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(result.current.isOrderNotFilled).toBe(true);

      act(() => {
        result.current.resetOrderNotFilled();
      });

      expect(result.current.isOrderNotFilled).toBe(false);
      expect(result.current.error).toBeUndefined();
    });

    it('returns isOrderNotFilled as false in initial state', () => {
      const { result } = renderHook(() => usePredictPlaceOrder());

      expect(result.current.isOrderNotFilled).toBe(false);
    });

    it('sets inline error for non-not-filled errors', async () => {
      mockPlaceOrder.mockRejectedValue(new Error('Network error'));
      const { result } = renderHook(() => usePredictPlaceOrder());

      await act(async () => {
        await result.current.placeOrder(mockOrderParams);
      });

      expect(result.current.isOrderNotFilled).toBe(false);
      expect(result.current.error).toBe('Failed to place order');
    });
  });

  describe('hook stability', () => {
    it('returns stable function references across renders', () => {
      const { result, rerender } = renderHook(() => usePredictPlaceOrder());

      const initialPlaceOrder = result.current.placeOrder;

      rerender({});

      expect(result.current.placeOrder).toBe(initialPlaceOrder);
    });
  });
});
