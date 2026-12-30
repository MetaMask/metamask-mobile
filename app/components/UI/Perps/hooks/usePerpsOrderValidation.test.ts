import { act, renderHook, waitFor } from '@testing-library/react-native';
import {
  PERPS_CONSTANTS,
  PERPS_ERROR_CODES,
  PERFORMANCE_CONFIG,
  VALIDATION_THRESHOLDS,
  type OrderFormState,
} from '@metamask/perps-controller';
import {
  usePerpsOrderValidation,
  type ValidationAttempt,
} from './usePerpsOrderValidation';
import I18n from '../../../../../locales/i18n';
import { usePerpsTrading } from './usePerpsTrading';
import { usePerpsNetwork } from './usePerpsNetwork';

// Configure waitFor with a shorter timeout for all tests
const fastWaitFor = (callback: () => void, options = {}) =>
  waitFor(callback, { timeout: 1000, ...options });

jest.mock('./usePerpsTrading');
jest.mock('./usePerpsNetwork', () => ({
  usePerpsNetwork: jest.fn(),
}));
jest.mock('../../../../core/SDKConnect/utils/DevLogger', () => ({
  __esModule: true,
  default: {
    log: jest.fn(),
  },
}));
jest.mock('../../../../../locales/i18n', () => ({
  __esModule: true,
  default: { locale: 'en', translations: { en: {}, de: {} } },
  strings: jest.fn((key: string, values?: Record<string, unknown>) => {
    const translations: Record<string, string> = {
      'perps.order.validation.existing_position': `Existing position for ${values?.asset}`,
      'perps.order.validation.insufficient_balance': `Insufficient balance: need ${values?.required}, have ${values?.available}`,
      'perps.order.validation.minimum_amount': `Minimum order size is $${values?.amount}`,
      'perps.order.validation.high_leverage_warning': 'High leverage warning',
      'perps.order.validation.limit_price_required': 'Limit price required',
      'perps.order.validation.failed': 'Order validation failed',
      'perps.failed_to_load_market_data': 'Failed to load market data',
      'perps.order.validation.error': 'Validation error',
      'perps.order.validation.please_set_a_trigger_price':
        'Please set a trigger price',
      'perps.errors.orderValidation.triggerPricePositive':
        'Trigger price must be positive',
      'perps.order.validation.trigger_must_be_above_mid':
        'Trigger price must be higher than mid price',
      'perps.order.validation.trigger_must_be_below_mid':
        'Trigger price must be lower than mid price',
      'perps.order.validation.lighter_limit_tpsl_unsupported':
        "Take profit and stop loss can't both be set on a limit order for this provider yet",
      'perps.order.validation.invalid_leverage': `Leverage must be between ${values?.min}x and ${values?.max}x`,
    };
    return translations[key] || key;
  }),
}));

describe('usePerpsOrderValidation', () => {
  const mockValidateOrder = jest.fn();
  const mockUsePerpsNetwork = usePerpsNetwork as jest.MockedFunction<
    typeof usePerpsNetwork
  >;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    // Default to immediate resolution
    mockValidateOrder.mockResolvedValue({ isValid: true });
    (usePerpsTrading as jest.Mock).mockReturnValue({
      validateOrder: mockValidateOrder,
    });
    // Default to mainnet for tests
    mockUsePerpsNetwork.mockReturnValue('mainnet');
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  const defaultOrderForm: OrderFormState = {
    asset: 'BTC',
    direction: 'long',
    amount: '100',
    leverage: 10,
    balancePercent: 10,
    type: 'market',
  };

  const defaultParams = {
    orderForm: defaultOrderForm,
    positionSize: '0.002',
    assetPrice: 50000,
    spendableBalance: 1000,
    marginRequired: '10.00',
  };

  const createDeferred = <T>() => {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((promiseResolve) => {
      resolve = promiseResolve;
    });
    return { promise, resolve };
  };

  describe('protocol validation', () => {
    it('passes TWAP fields and provider route to protocol validation', async () => {
      const twapOrderForm: OrderFormState = {
        ...defaultOrderForm,
        type: 'twap',
      };

      const { result } = renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
          orderForm: twapOrderForm,
          twapDuration: 90,
          twapRandomize: true,
          providerId: 'hyperliquid',
        }),
      );
      await act(async () => {
        await Promise.resolve();
      });

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });
      expect(mockValidateOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          orderType: 'twap',
          twapDuration: 90,
          twapRandomize: true,
          providerId: 'hyperliquid',
        }),
      );
    });

    it.each([25, 40])(
      'uses market max leverage %s in the leverage range error',
      async (marketMaxLeverage) => {
        mockValidateOrder.mockResolvedValue({
          isValid: false,
          error: PERPS_ERROR_CODES.ORDER_LEVERAGE_INVALID,
        });

        const { result } = renderHook(() =>
          usePerpsOrderValidation({
            ...defaultParams,
            maxLeverage: marketMaxLeverage,
          }),
        );
        await act(async () => {
          await Promise.resolve();
        });

        await fastWaitFor(() => {
          expect(result.current.errors).toContain(
            `Leverage must be between 1x and ${marketMaxLeverage}x`,
          );
        });
      },
    );

    it('uses the controller default max leverage in the leverage range error when market max is undefined', async () => {
      mockValidateOrder.mockResolvedValue({
        isValid: false,
        error: PERPS_ERROR_CODES.ORDER_LEVERAGE_INVALID,
      });

      const { result } = renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
          maxLeverage: undefined,
        }),
      );
      await act(async () => {
        await Promise.resolve();
      });

      await fastWaitFor(() => {
        expect(result.current.errors).toContain(
          `Leverage must be between 1x and ${PERPS_CONSTANTS.DefaultMaxLeverage}x`,
        );
      });
    });

    it('suppresses protocol errors owned by the calling form by code', async () => {
      mockValidateOrder.mockResolvedValue({
        isValid: false,
        error: PERPS_ERROR_CODES.ORDER_TWAP_DURATION_INVALID,
      });

      const { result } = renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
          orderForm: { ...defaultOrderForm, type: 'twap' },
          twapDuration: 1,
          suppressedProtocolErrorCodes: [
            PERPS_ERROR_CODES.ORDER_TWAP_DURATION_INVALID,
          ],
        }),
      );
      await act(async () => {
        await Promise.resolve();
      });

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });
      expect(result.current.errors).toEqual([]);
    });

    it('keeps zero position size invalid without an amount message', async () => {
      // Arrange
      mockValidateOrder.mockResolvedValue({
        isValid: false,
        error: PERPS_ERROR_CODES.ORDER_SIZE_MIN,
      });
      const { result, rerender } = renderHook(
        (params) => usePerpsOrderValidation(params),
        { initialProps: { ...defaultParams, minimumOrderAmount: 10 } },
      );
      await act(async () => {
        await Promise.resolve();
      });
      await fastWaitFor(() => {
        expect(result.current.errors).toContain('Minimum order size is $10');
      });

      // Act
      rerender({
        ...defaultParams,
        minimumOrderAmount: 10,
        positionSize: '0',
      });

      // Assert
      expect(mockValidateOrder).toHaveBeenCalledTimes(1);
      await fastWaitFor(() => {
        expect(result.current.errors).toEqual([]);
      });
      expect(result.current.isValid).toBe(false);
    });

    it('passes when protocol validation passes', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });

      const { result } = renderHook(() =>
        usePerpsOrderValidation(defaultParams),
      );

      // Wait a tick for initial validation
      await act(async () => {
        await Promise.resolve();
      });

      // Advance timers to trigger debounced validation
      act(() => {
        jest.advanceTimersByTime(1000);
      });

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      expect(result.current.isValid).toBe(true);
      expect(result.current.errors).toEqual([]);
    });

    it.each([
      'Limit order requires a price',
      'Order size must be positive',
      'Unknown Lighter market: BTC',
    ])('uses validation fallback for unclassified text: %s', async (error) => {
      mockValidateOrder.mockResolvedValue({ isValid: false, error });

      const { result } = renderHook(() =>
        usePerpsOrderValidation(defaultParams),
      );
      await act(async () => {
        jest.advanceTimersByTime(1000);
      });

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });
      expect(result.current.isValid).toBe(false);
      expect(result.current.errors).toEqual(['Order validation failed']);
    });

    it('returns false when protocol validation fails', async () => {
      mockValidateOrder.mockResolvedValue({
        isValid: false,
        error: PERPS_ERROR_CODES.ORDER_SIZE_MIN,
      });

      const { result } = renderHook(() =>
        usePerpsOrderValidation({ ...defaultParams, minimumOrderAmount: 10 }),
      );

      // Wait a tick for initial validation
      await act(async () => {
        await Promise.resolve();
      });

      // Advance timers to trigger debounced validation
      act(() => {
        jest.advanceTimersByTime(1000);
      });

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      expect(result.current.isValid).toBe(false);
      expect(result.current.errors).toContain('Minimum order size is $10');
    });
  });

  describe('existing position validation', () => {
    it('allows an order when the account has an existing position', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });

      const { result } = renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
        }),
      );

      // Advance timers to trigger debounced validation
      act(() => {
        jest.advanceTimersByTime(1000);
      });

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      expect(result.current.isValid).toBe(true);
      expect(result.current.errors).toEqual([]);
    });
  });

  describe('balance validation', () => {
    it('returns an error when the balance is insufficient', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });

      const { result } = renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
          spendableBalance: 5,
          marginRequired: '10.00',
        }),
      );

      expect(result.current.isValid).toBe(false);
      expect(result.current.errors).toContain(
        'Insufficient balance: need 10.00, have 5',
      );
      expect(result.current.insufficientBalanceErrors).toEqual([
        'Insufficient balance: need 10.00, have 5',
      ]);

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });
    });

    it('reports no insufficient balance while the balance is unknown', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });

      const { result } = renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
          spendableBalance: undefined,
          marginRequired: '10.00',
        }),
      );

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      expect(result.current.insufficientBalanceErrors).toEqual([]);
    });

    it('blocks the order while the balance is unknown', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });

      const { result } = renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
          spendableBalance: undefined,
          marginRequired: '10.00',
        }),
      );

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      expect(result.current.isValid).toBe(false);
      let attempt: ValidationAttempt | undefined;
      await act(async () => {
        attempt = await result.current.validateNow();
      });
      expect(attempt?.isValid).toBe(false);
    });

    it('excludes the minimum amount error from the insufficient balance errors', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });

      const { result } = renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
          spendableBalance: 5,
          marginRequired: '10.00',
          originalUsdAmount: '3.59',
          minimumOrderAmount: 10,
        }),
      );

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      expect(result.current.errors).toContain('Minimum order size is $10');
      expect(result.current.insufficientBalanceErrors).toEqual([
        'Insufficient balance: need 10.00, have 5',
      ]);
    });

    it('reports protocol insufficient balance errors alongside the local ones', async () => {
      mockValidateOrder.mockResolvedValue({
        isValid: false,
        error: PERPS_ERROR_CODES.INSUFFICIENT_MARGIN,
      });

      const { result } = renderHook(() =>
        usePerpsOrderValidation(defaultParams),
      );

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      expect(result.current.insufficientBalanceErrors).toEqual([
        'perps.errors.insufficientMargin',
      ]);
      expect(result.current.errors).toContain(
        'perps.errors.insufficientMargin',
      );
    });

    it('clears the insufficient balance errors once the required margin fits the balance', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });

      const { result, rerender } = renderHook(
        (marginRequired: string) =>
          usePerpsOrderValidation({
            ...defaultParams,
            spendableBalance: 5,
            marginRequired,
          }),
        { initialProps: '10.00' },
      );

      await fastWaitFor(() => {
        expect(result.current.insufficientBalanceErrors).toHaveLength(1);
      });

      rerender('1.00');

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      expect(result.current.errors).toEqual([]);
      expect(result.current.insufficientBalanceErrors).toEqual([]);
    });
  });

  describe('leverage warnings', () => {
    it('warns about high leverage', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });

      const { result } = renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
          orderForm: {
            ...defaultOrderForm,
            leverage: VALIDATION_THRESHOLDS.HighLeverageWarning + 5, // Test with leverage above threshold
          },
        }),
      );

      // Advance timers to trigger debounced validation
      act(() => {
        jest.advanceTimersByTime(1000);
      });

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      expect(result.current.isValid).toBe(true);
      expect(result.current.warnings).toContain('High leverage warning');
    });

    it('does not warn about normal leverage', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });

      const { result } = renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
          orderForm: {
            ...defaultOrderForm,
            leverage: VALIDATION_THRESHOLDS.HighLeverageWarning - 5, // Test with leverage below threshold
          },
        }),
      );

      // Advance timers to trigger debounced validation
      act(() => {
        jest.advanceTimersByTime(1000);
      });

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      expect(result.current.warnings).toEqual([]);
    });
  });

  describe('limit order validation', () => {
    it('reports a missing limit price as a field issue', async () => {
      mockValidateOrder.mockResolvedValue({
        isValid: true,
      });

      const { result } = renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
          orderForm: {
            ...defaultOrderForm,
            type: 'limit',
            limitPrice: undefined,
          },
        }),
      );

      // Advance timers to trigger debounced validation
      act(() => {
        jest.advanceTimersByTime(1000);
      });

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      expect(result.current.isValid).toBe(false);
      expect(result.current.errors).toEqual([]);
      expect(result.current.fieldIssues).toEqual([
        { field: 'limitPrice', issue: { code: 'required' } },
      ]);
    });

    it('passes with a limit price for limit orders', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });

      const { result } = renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
          orderForm: {
            ...defaultOrderForm,
            type: 'limit',
            limitPrice: '49500',
          },
        }),
      );

      // Advance timers to trigger debounced validation
      act(() => {
        jest.advanceTimersByTime(1000);
      });

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      expect(result.current.isValid).toBe(true);
      expect(result.current.errors).toEqual([]);
    });
  });

  describe('Lighter limit TP/SL gate', () => {
    const lighterTpSlError =
      "Take profit and stop loss can't both be set on a limit order for this provider yet";

    it('blocks a Lighter limit order with both TP and SL attached', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });

      const { result } = renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
          orderForm: {
            ...defaultOrderForm,
            type: 'limit',
            limitPrice: '49500',
            takeProfitPrice: '51000',
            stopLossPrice: '48000',
          },
          providerId: 'lighter',
        }),
      );

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      expect(result.current.isValid).toBe(false);
      expect(result.current.errors).toContain(lighterTpSlError);
    });

    it('allows a Lighter limit order with only a take profit attached', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });

      const { result } = renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
          orderForm: {
            ...defaultOrderForm,
            type: 'limit',
            limitPrice: '49500',
            takeProfitPrice: '51000',
          },
          providerId: 'lighter',
        }),
      );

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      expect(result.current.errors).not.toContain(lighterTpSlError);
      expect(result.current.isValid).toBe(true);
    });

    it('allows a Lighter limit order with only a stop loss attached', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });

      const { result } = renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
          orderForm: {
            ...defaultOrderForm,
            type: 'limit',
            limitPrice: '49500',
            stopLossPrice: '48000',
          },
          providerId: 'lighter',
        }),
      );

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      expect(result.current.errors).not.toContain(lighterTpSlError);
      expect(result.current.isValid).toBe(true);
    });

    it('allows a Lighter market order with both TP and SL attached', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });

      const { result } = renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
          orderForm: {
            ...defaultOrderForm,
            type: 'market',
            takeProfitPrice: '51000',
            stopLossPrice: '48000',
          },
          providerId: 'lighter',
        }),
      );

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      expect(result.current.errors).not.toContain(lighterTpSlError);
      expect(result.current.isValid).toBe(true);
    });

    it('allows a Hyperliquid limit order with both TP and SL attached', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });

      const { result } = renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
          orderForm: {
            ...defaultOrderForm,
            type: 'limit',
            limitPrice: '49500',
            takeProfitPrice: '51000',
            stopLossPrice: '48000',
          },
          providerId: 'hyperliquid',
        }),
      );

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      expect(result.current.errors).not.toContain(lighterTpSlError);
      expect(result.current.isValid).toBe(true);
    });

    it('does not re-run protocol validation when editing a trigger price on an already-gated Lighter limit order', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });
      const lighterLimitParams = {
        ...defaultParams,
        orderForm: {
          ...defaultOrderForm,
          type: 'limit' as const,
          limitPrice: '49500',
          takeProfitPrice: '51000',
          stopLossPrice: '48000',
        },
        providerId: 'lighter' as const,
      };
      const { result, rerender } = renderHook(
        (props) => usePerpsOrderValidation(props),
        { initialProps: lighterLimitParams },
      );

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });
      expect(result.current.errors).toContain(lighterTpSlError);
      expect(mockValidateOrder).toHaveBeenCalledTimes(1);

      rerender({
        ...lighterLimitParams,
        orderForm: {
          ...lighterLimitParams.orderForm,
          takeProfitPrice: '52000',
        },
      });

      expect(result.current.errors).toContain(lighterTpSlError);
      expect(mockValidateOrder).toHaveBeenCalledTimes(1);

      act(() => {
        jest.advanceTimersByTime(PERFORMANCE_CONFIG.ValidationDebounceMs);
      });

      expect(mockValidateOrder).toHaveBeenCalledTimes(1);
    });
  });

  describe('error handling', () => {
    it('reports validation errors gracefully', async () => {
      mockValidateOrder.mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() =>
        usePerpsOrderValidation(defaultParams),
      );

      // Advance timers to trigger debounced validation
      act(() => {
        jest.advanceTimersByTime(1000);
      });

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      expect(result.current.isValid).toBe(false);
      expect(result.current.errors).toContain('Validation error');
    });

    it('reports a generic message when protocol validation rejects without an error', async () => {
      // Arrange
      mockValidateOrder.mockResolvedValue({ isValid: false });

      // Act
      const { result } = renderHook(() =>
        usePerpsOrderValidation(defaultParams),
      );
      await act(async () => {
        await Promise.resolve();
      });

      // Assert
      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });
      expect(result.current.isValid).toBe(false);
      expect(result.current.errors).toContain('Order validation failed');
    });

    it('keeps unavailable market data invalid without requesting protocol validation', async () => {
      // Arrange
      const params = { ...defaultParams, assetPrice: 0 };

      // Act
      const { result } = renderHook(() => usePerpsOrderValidation(params));
      await act(async () => {
        await Promise.resolve();
      });

      // Assert
      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });
      expect(result.current.errors).toEqual([]);
      expect(result.current.isValid).toBe(false);
      expect(mockValidateOrder).not.toHaveBeenCalled();
    });
  });

  describe('immediate first validation and debounced subsequent validation', () => {
    it('runs first validation immediately without debounce', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });

      const { result } = renderHook(() =>
        usePerpsOrderValidation(defaultParams),
      );

      // First validation runs immediately (no timer advance needed)
      await act(async () => {
        await Promise.resolve();
      });

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      expect(mockValidateOrder).toHaveBeenCalledTimes(1);
      expect(result.current.isValid).toBe(true);
    });

    it('debounces subsequent validations after the first immediate one', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });

      const { result, rerender } = renderHook(
        (props) => usePerpsOrderValidation(props),
        { initialProps: defaultParams },
      );

      // First validation runs immediately
      await act(async () => {
        await Promise.resolve();
      });

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      expect(mockValidateOrder).toHaveBeenCalledTimes(1);

      // Change positionSize and assetPrice to trigger the effect's dependency array
      rerender({
        ...defaultParams,
        positionSize: '0.004',
        assetPrice: 51000,
      });

      await act(async () => {
        await Promise.resolve();
      });

      // Validation should not fire yet (debouncing)
      expect(mockValidateOrder).toHaveBeenCalledTimes(1);
      expect(result.current.isValidating).toBe(true);

      // Advance timers to fire the debounced callback
      act(() => {
        jest.advanceTimersByTime(1000);
      });

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      // Now the debounced validation should have fired
      expect(mockValidateOrder).toHaveBeenCalledTimes(2);
    });

    it('keeps validity false until a value entered during suspended validation is checked', async () => {
      const { result, rerender } = renderHook(
        (props) => usePerpsOrderValidation(props),
        {
          initialProps: {
            ...defaultParams,
            skipValidation: false,
          },
        },
      );

      await fastWaitFor(() => {
        expect(result.current.isValid).toBe(true);
      });

      rerender({
        ...defaultParams,
        positionSize: '0.003',
        skipValidation: true,
      });
      expect(result.current.isValid).toBe(false);

      rerender({
        ...defaultParams,
        positionSize: '0.003',
        skipValidation: false,
      });
      expect(result.current.isValid).toBe(false);
      expect(result.current.isValidating).toBe(true);

      act(() => {
        jest.advanceTimersByTime(1000);
      });

      await fastWaitFor(() => {
        expect(result.current.isValid).toBe(true);
      });
    });

    it('reports a new local error while protocol validation remains debounced', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });
      const { result, rerender } = renderHook(
        (props) => usePerpsOrderValidation(props),
        { initialProps: defaultParams },
      );
      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });
      expect(mockValidateOrder).toHaveBeenCalledTimes(1);

      rerender({
        ...defaultParams,
        spendableBalance: 5,
        marginRequired: '10.00',
      });

      expect(result.current.errors).toContain(
        'Insufficient balance: need 10.00, have 5',
      );
      expect(result.current.isValid).toBe(false);
      expect(mockValidateOrder).toHaveBeenCalledTimes(1);

      act(() => {
        jest.advanceTimersByTime(PERFORMANCE_CONFIG.ValidationDebounceMs);
      });
      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });
      expect(mockValidateOrder).toHaveBeenCalledTimes(2);
    });

    it('shows the venue minimum in the app language', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });
      I18n.locale = 'de';

      const { result } = renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
          originalUsdAmount: '1',
          minimumOrderAmount: 10.5,
        }),
      );
      I18n.locale = 'en';

      await fastWaitFor(() => {
        expect(result.current.errors).toContain('Minimum order size is $10,50');
      });
    });

    it('skips the local minimum check while the minimum is unknown', async () => {
      // Arrange
      mockValidateOrder.mockResolvedValue({ isValid: true });

      // Act
      const { result } = renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
          originalUsdAmount: '1',
          minimumOrderAmount: undefined,
        }),
      );
      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      // Assert: no Hyperliquid $10 fallback; protocol validation still runs
      expect(result.current.errors).not.toContain('Minimum order size is $10');
      expect(mockValidateOrder).toHaveBeenCalled();
    });

    it('shows the placeholder minimum in a protocol minimum error while the minimum is unknown', async () => {
      // Arrange
      mockValidateOrder.mockResolvedValue({
        isValid: false,
        error: PERPS_ERROR_CODES.ORDER_SIZE_MIN,
      });

      // Act
      const { result } = renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
          originalUsdAmount: '1',
          minimumOrderAmount: undefined,
        }),
      );

      // Assert
      await fastWaitFor(() => {
        expect(result.current.errors).toContain('Minimum order size is $---');
      });
      expect(result.current.errors).not.toContain(
        'Minimum order size is $undefined',
      );
    });

    it('validates immediately when the amount crosses above the minimum', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });
      const belowMinimumParams = {
        ...defaultParams,
        originalUsdAmount: '1',
        minimumOrderAmount: 10,
      };
      const { result, rerender } = renderHook(
        (props) => usePerpsOrderValidation(props),
        { initialProps: belowMinimumParams },
      );
      expect(result.current.errors).toContain('Minimum order size is $10');
      expect(result.current.isValid).toBe(false);
      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });
      mockValidateOrder.mockClear();

      rerender({
        ...belowMinimumParams,
        originalUsdAmount: '10',
      });

      expect(result.current.errors).not.toContain('Minimum order size is $10');
      expect(mockValidateOrder).toHaveBeenCalledTimes(1);
      await fastWaitFor(() => {
        expect(result.current.isValid).toBe(true);
      });
    });

    it('runs the current validation immediately when requested for submission', async () => {
      // Arrange
      const { result, rerender } = renderHook(
        (props) => usePerpsOrderValidation(props),
        { initialProps: defaultParams },
      );
      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });
      mockValidateOrder.mockClear();
      rerender({
        ...defaultParams,
        assetPrice: 50100,
      });

      // Act
      let attempt: { isValid: boolean } | undefined;
      await act(async () => {
        attempt = await result.current.validateNow();
      });

      // Assert
      expect(mockValidateOrder).toHaveBeenCalledTimes(1);
      expect(attempt?.isValid).toBe(true);

      act(() => {
        jest.advanceTimersByTime(PERFORMANCE_CONFIG.ValidationDebounceMs);
      });
      expect(mockValidateOrder).toHaveBeenCalledTimes(1);
    });

    it('returns the submit result and re-arms validation after a live price update', async () => {
      // Arrange
      const submitValidation = createDeferred<{
        isValid: boolean;
        error?: string;
      }>();
      const latestValidation = createDeferred<{
        isValid: boolean;
        error?: string;
      }>();
      const { result, rerender } = renderHook(
        (props) => usePerpsOrderValidation(props),
        { initialProps: defaultParams },
      );
      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });
      mockValidateOrder.mockClear();
      mockValidateOrder
        .mockReturnValueOnce(submitValidation.promise)
        .mockReturnValueOnce(latestValidation.promise);
      let validationPromise!: Promise<ValidationAttempt>;
      let attempt: ValidationAttempt | undefined;

      // Act
      act(() => {
        validationPromise = result.current.validateNow();
      });
      rerender({
        ...defaultParams,
        assetPrice: 50100,
      });
      expect(result.current.isValidating).toBe(true);
      act(() => {
        jest.advanceTimersByTime(PERFORMANCE_CONFIG.ValidationDebounceMs);
      });
      expect(mockValidateOrder).toHaveBeenCalledTimes(2);
      expect(result.current.isValidating).toBe(true);
      await act(async () => {
        submitValidation.resolve({ isValid: true });
        attempt = await validationPromise;
      });

      // The tap-time request returns its own result without overwriting the
      // newer background request's pending state.
      expect(attempt?.isValid).toBe(true);
      expect(attempt?.errors).toEqual([]);
      expect(result.current.isValidating).toBe(true);

      await act(async () => {
        latestValidation.resolve({
          isValid: false,
          error: 'latest validation error',
        });
        await Promise.resolve();
      });
      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });
      expect(result.current.isValid).toBe(false);
    });

    it('cleans up debounce timer on unmount', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });

      const { result, rerender, unmount } = renderHook(
        (props) => usePerpsOrderValidation(props),
        { initialProps: defaultParams },
      );

      // First immediate validation
      await act(async () => {
        await Promise.resolve();
      });

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      // Change deps to trigger debounced path
      rerender({
        ...defaultParams,
        positionSize: '0.005',
        assetPrice: 52000,
      });

      await act(async () => {
        await Promise.resolve();
      });

      // Unmount before debounce fires - should clean up without error
      unmount();

      act(() => {
        jest.advanceTimersByTime(1000);
      });

      // Validation should only have been called once (the initial immediate call)
      expect(mockValidateOrder).toHaveBeenCalledTimes(1);
    });

    it('applies a slow validation result across live price ticks', async () => {
      const slowValidation = createDeferred<{
        isValid: boolean;
        error?: string;
      }>();
      mockValidateOrder.mockReturnValueOnce(slowValidation.promise);
      const { result, rerender } = renderHook(
        (props) => usePerpsOrderValidation(props),
        { initialProps: defaultParams },
      );
      expect(result.current.isValidating).toBe(true);

      for (const assetPrice of [50100, 50200, 50300]) {
        rerender({ ...defaultParams, assetPrice });
        act(() => {
          jest.advanceTimersByTime(PERFORMANCE_CONFIG.ValidationDebounceMs);
        });
      }
      await act(async () => {
        slowValidation.resolve({ isValid: true });
        await Promise.resolve();
      });

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });
      expect(result.current.isValid).toBe(true);
      expect(mockValidateOrder).toHaveBeenCalledTimes(1);
    });

    it('applies a slow validation when a price tick also moves the size derived from a USD amount', async () => {
      const slowValidation = createDeferred<{
        isValid: boolean;
        error?: string;
      }>();
      mockValidateOrder.mockReturnValueOnce(slowValidation.promise);
      const usdParams = { ...defaultParams, originalUsdAmount: '100' };
      const { result, rerender } = renderHook(
        (props) => usePerpsOrderValidation(props),
        { initialProps: usdParams },
      );

      rerender({ ...usdParams, assetPrice: 50100, positionSize: '0.00199' });
      act(() => {
        jest.advanceTimersByTime(PERFORMANCE_CONFIG.ValidationDebounceMs);
      });
      await act(async () => {
        slowValidation.resolve({ isValid: true });
        await Promise.resolve();
      });

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });
      expect(result.current.isValid).toBe(true);
      expect(mockValidateOrder).toHaveBeenCalledTimes(1);
    });

    it('supersedes an in-flight validation when order inputs change', async () => {
      const staleValidation = createDeferred<{
        isValid: boolean;
        error?: string;
      }>();
      mockValidateOrder
        .mockReturnValueOnce(staleValidation.promise)
        .mockResolvedValueOnce({ isValid: false, error: 'latest error' });
      const { result, rerender } = renderHook(
        (props) => usePerpsOrderValidation(props),
        { initialProps: defaultParams },
      );

      rerender({ ...defaultParams, positionSize: '0.004' });
      act(() => {
        jest.advanceTimersByTime(PERFORMANCE_CONFIG.ValidationDebounceMs);
      });
      await act(async () => {
        staleValidation.resolve({ isValid: true });
        await Promise.resolve();
      });

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });
      expect(mockValidateOrder).toHaveBeenCalledTimes(2);
      expect(result.current.isValid).toBe(false);
    });

    it('revalidates when inputs change and revert while a validation is in flight', async () => {
      const staleValidation = createDeferred<{
        isValid: boolean;
        error?: string;
      }>();
      mockValidateOrder
        .mockReturnValueOnce(staleValidation.promise)
        .mockResolvedValueOnce({ isValid: true });
      const { result, rerender } = renderHook(
        (props) => usePerpsOrderValidation(props),
        { initialProps: defaultParams },
      );

      rerender({ ...defaultParams, positionSize: '0.004' });
      rerender(defaultParams);
      act(() => {
        jest.advanceTimersByTime(PERFORMANCE_CONFIG.ValidationDebounceMs);
      });
      await act(async () => {
        staleValidation.resolve({ isValid: true });
        await Promise.resolve();
      });

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });
      expect(mockValidateOrder).toHaveBeenCalledTimes(2);
    });

    it('revalidates on the next price tick after an in-flight validation settles', async () => {
      const slowValidation = createDeferred<{
        isValid: boolean;
        error?: string;
      }>();
      mockValidateOrder
        .mockReturnValueOnce(slowValidation.promise)
        .mockResolvedValueOnce({ isValid: true });
      const { result, rerender } = renderHook(
        (props) => usePerpsOrderValidation(props),
        { initialProps: defaultParams },
      );
      rerender({ ...defaultParams, assetPrice: 50100 });
      await act(async () => {
        slowValidation.resolve({ isValid: true });
        await Promise.resolve();
      });
      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      rerender({ ...defaultParams, assetPrice: 50200 });
      act(() => {
        jest.advanceTimersByTime(PERFORMANCE_CONFIG.ValidationDebounceMs);
      });

      await fastWaitFor(() => {
        expect(mockValidateOrder).toHaveBeenCalledTimes(2);
      });
    });

    it('invalidates synchronously before a debounced protocol request runs', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });

      const { result, rerender } = renderHook(
        (props) => usePerpsOrderValidation(props),
        {
          initialProps: {
            ...defaultParams,
            orderForm: {
              ...defaultOrderForm,
              type: 'limit' as const,
              limitPrice: '50000',
            },
          },
        },
      );

      await act(async () => {
        await Promise.resolve();
      });
      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      rerender({
        ...defaultParams,
        orderForm: {
          ...defaultOrderForm,
          type: 'limit',
          limitPrice: '',
        },
      });

      expect(result.current.isValid).toBe(false);
      expect(result.current.isValidating).toBe(true);
      expect(result.current.fieldIssues).toEqual([
        { field: 'limitPrice', issue: { code: 'required' } },
      ]);
    });

    it('retains confirmed validity while marking debounced validation pending', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });

      const { result, rerender } = renderHook(
        (params) => usePerpsOrderValidation(params),
        { initialProps: defaultParams },
      );

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });
      expect(result.current.isValid).toBe(true);

      rerender({
        ...defaultParams,
        assetPrice: 50100,
      });

      expect(result.current.isValid).toBe(true);
      expect(result.current.isValidating).toBe(true);

      act(() => {
        jest.advanceTimersByTime(1000);
      });

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });
      expect(result.current.isValid).toBe(true);
    });

    it('ignores an out-of-order protocol response from an older request', async () => {
      const firstValidation = createDeferred<{
        isValid: boolean;
        error?: string;
      }>();
      const secondValidation = createDeferred<{
        isValid: boolean;
        error?: string;
      }>();
      mockValidateOrder
        .mockReturnValueOnce(firstValidation.promise)
        .mockReturnValueOnce(secondValidation.promise);

      const { result, rerender } = renderHook(
        (props) => usePerpsOrderValidation(props),
        { initialProps: defaultParams },
      );

      expect(mockValidateOrder).toHaveBeenCalledTimes(1);

      rerender({
        ...defaultParams,
        positionSize: '0.004',
      });
      act(() => {
        jest.advanceTimersByTime(1000);
      });
      expect(mockValidateOrder).toHaveBeenCalledTimes(2);

      await act(async () => {
        secondValidation.resolve({ isValid: true });
        await Promise.resolve();
      });
      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      await act(async () => {
        firstValidation.resolve({
          isValid: false,
          error: 'stale protocol error',
        });
        await Promise.resolve();
      });

      expect(result.current.isValid).toBe(true);
      expect(result.current.errors).toEqual([]);
    });
  });

  describe('multiple errors', () => {
    it('combines a local balance error with the validation fallback for unclassified protocol text', async () => {
      const unclassifiedProtocolError = 'Order too small';
      mockValidateOrder.mockResolvedValue({
        isValid: false,
        error: unclassifiedProtocolError,
      });

      const { result } = renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
          spendableBalance: 5,
          marginRequired: '10.00',
        }),
      );

      // Advance timers to trigger debounced validation
      act(() => {
        jest.advanceTimersByTime(1000);
      });

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      expect(result.current.isValid).toBe(false);
      expect(result.current.errors).toHaveLength(2);
      expect(result.current.errors).toContain('Order validation failed');
      expect(result.current.errors).not.toContain(unclassifiedProtocolError);
      expect(result.current.errors).toContain(
        'Insufficient balance: need 10.00, have 5',
      );
    });
  });

  describe('reduce-only full close', () => {
    it('passes reduceOnly and isFullClose through to protocol validation', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });

      renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
          orderForm: { ...defaultOrderForm, amount: '5' },
          reduceOnly: true,
          isFullClose: true,
          marginRequired: '0',
        }),
      );

      act(() => {
        jest.advanceTimersByTime(1000);
      });

      await fastWaitFor(() => {
        expect(mockValidateOrder).toHaveBeenCalled();
      });

      expect(mockValidateOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          reduceOnly: true,
          isFullClose: true,
        }),
      );
      expect(mockValidateOrder.mock.calls[0][0]).not.toHaveProperty(
        'usdAmount',
      );
    });

    it('skips the UI minimum-amount error for a full reduce-only close', async () => {
      mockValidateOrder.mockResolvedValue({ isValid: true });

      const { result } = renderHook(() =>
        usePerpsOrderValidation({
          ...defaultParams,
          orderForm: { ...defaultOrderForm, amount: '5' },
          originalUsdAmount: '5',
          minimumOrderAmount: 10,
          reduceOnly: true,
          isFullClose: true,
          marginRequired: '0',
        }),
      );

      act(() => {
        jest.advanceTimersByTime(1000);
      });

      await fastWaitFor(() => {
        expect(result.current.isValidating).toBe(false);
      });

      expect(result.current.isValid).toBe(true);
      expect(result.current.errors).not.toContain('Minimum order size is $10');
    });
  });

  describe('trigger orders', () => {
    const triggerRequirementCases = (
      [
        { orderType: 'stop_market', direction: 'long' },
        { orderType: 'stop_market', direction: 'short' },
        { orderType: 'stop_limit', direction: 'long' },
        { orderType: 'stop_limit', direction: 'short' },
        { orderType: 'take_profit_market', direction: 'long' },
        { orderType: 'take_profit_market', direction: 'short' },
        { orderType: 'take_profit_limit', direction: 'long' },
        { orderType: 'take_profit_limit', direction: 'short' },
      ] as const
    ).flatMap((orderCase) => [
      {
        ...orderCase,
        triggerPrice: undefined,
        expectedCode: 'required' as const,
      },
      { ...orderCase, triggerPrice: '0', expectedCode: 'positive' as const },
    ]);

    it.each(triggerRequirementCases)(
      'reports $expectedCode for $direction $orderType trigger price',
      async ({ orderType, direction, triggerPrice, expectedCode }) => {
        mockValidateOrder.mockResolvedValue({ isValid: true });

        const { result } = renderHook(() =>
          usePerpsOrderValidation({
            ...defaultParams,
            orderForm: {
              ...defaultOrderForm,
              type: orderType,
              direction,
              ...(orderType.endsWith('_limit') ? { limitPrice: '50000' } : {}),
            },
            triggerPrice,
            assetPrice: 50000,
            midPrice: 50000,
            szDecimals: 4,
          }),
        );

        act(() => {
          jest.advanceTimersByTime(1000);
        });

        await fastWaitFor(() => {
          expect(result.current.isValidating).toBe(false);
        });

        expect(result.current.isValid).toBe(false);
        expect(result.current.fieldIssues).toContainEqual({
          field: 'triggerPrice',
          issue: { code: expectedCode },
        });
      },
    );

    it.each([
      {
        orderType: 'stop_market',
        direction: 'long',
        triggerPrice: '49999',
        requiredSide: 'above',
      },
      {
        orderType: 'stop_market',
        direction: 'short',
        triggerPrice: '50001',
        requiredSide: 'below',
      },
      {
        orderType: 'stop_limit',
        direction: 'long',
        triggerPrice: '49999',
        requiredSide: 'above',
      },
      {
        orderType: 'stop_limit',
        direction: 'short',
        triggerPrice: '50001',
        requiredSide: 'below',
      },
      {
        orderType: 'take_profit_market',
        direction: 'long',
        triggerPrice: '50001',
        requiredSide: 'below',
      },
      {
        orderType: 'take_profit_market',
        direction: 'short',
        triggerPrice: '49999',
        requiredSide: 'above',
      },
      {
        orderType: 'take_profit_limit',
        direction: 'long',
        triggerPrice: '50001',
        requiredSide: 'below',
      },
      {
        orderType: 'take_profit_limit',
        direction: 'short',
        triggerPrice: '49999',
        requiredSide: 'above',
      },
    ] as const)(
      'reports a typed trigger issue when $direction $orderType is on the wrong side of mid',
      async ({ orderType, direction, triggerPrice, requiredSide }) => {
        mockValidateOrder.mockResolvedValue({ isValid: true });

        const { result } = renderHook(() =>
          usePerpsOrderValidation({
            ...defaultParams,
            orderForm: {
              ...defaultOrderForm,
              type: orderType,
              direction,
              ...(orderType.endsWith('_limit') ? { limitPrice: '50000' } : {}),
            },
            triggerPrice,
            assetPrice: 50000,
            midPrice: 50000,
            szDecimals: 4,
          }),
        );

        act(() => {
          jest.advanceTimersByTime(1000);
        });

        await fastWaitFor(() => {
          expect(result.current.isValidating).toBe(false);
        });

        // A wrong-side trigger is advice, not a blocker: the user is told
        // about it and can still place the order.
        expect(result.current.isValid).toBe(true);
        expect(result.current.errors).toEqual([]);
        expect(result.current.fieldIssues).toEqual(
          expect.arrayContaining([
            {
              field: 'triggerPrice',
              issue: expect.objectContaining({
                code: 'wrong_side',
                requiredSide,
              }),
            },
          ]),
        );
      },
    );

    it.each([
      {
        orderType: 'stop_market',
        direction: 'long',
        triggerPrice: '51000',
        limitPrice: '48000',
        expectedPrice: undefined,
      },
      {
        orderType: 'stop_market',
        direction: 'short',
        triggerPrice: '49000',
        limitPrice: '48000',
        expectedPrice: undefined,
      },
      {
        orderType: 'stop_limit',
        direction: 'long',
        triggerPrice: '51000',
        limitPrice: '50500',
        expectedPrice: '50500',
      },
      {
        orderType: 'stop_limit',
        direction: 'short',
        triggerPrice: '49000',
        limitPrice: '49500',
        expectedPrice: '49500',
      },
      {
        orderType: 'take_profit_market',
        direction: 'long',
        triggerPrice: '49000',
        limitPrice: '48000',
        expectedPrice: undefined,
      },
      {
        orderType: 'take_profit_market',
        direction: 'short',
        triggerPrice: '51000',
        limitPrice: '48000',
        expectedPrice: undefined,
      },
      {
        orderType: 'take_profit_limit',
        direction: 'long',
        triggerPrice: '49000',
        limitPrice: '49500',
        expectedPrice: '49500',
      },
      {
        orderType: 'take_profit_limit',
        direction: 'short',
        triggerPrice: '51000',
        limitPrice: '50500',
        expectedPrice: '50500',
      },
    ] as const)(
      'passes valid $direction $orderType prices to protocol validation',
      async ({
        orderType,
        direction,
        triggerPrice,
        limitPrice,
        expectedPrice,
      }) => {
        mockValidateOrder.mockResolvedValue({ isValid: true });

        renderHook(() =>
          usePerpsOrderValidation({
            ...defaultParams,
            orderForm: {
              ...defaultOrderForm,
              type: orderType,
              direction,
              limitPrice,
            },
            triggerPrice,
            assetPrice: 50000,
            midPrice: 50000,
            szDecimals: 4,
          }),
        );

        act(() => {
          jest.advanceTimersByTime(1000);
        });

        await fastWaitFor(() => {
          expect(mockValidateOrder).toHaveBeenCalled();
        });

        const validationParams = mockValidateOrder.mock.calls[0][0];
        expect(validationParams).toEqual(
          expect.objectContaining({
            orderType,
            triggerPrice,
          }),
        );
        if (expectedPrice) {
          expect(validationParams.price).toBe(expectedPrice);
        } else {
          expect(validationParams).not.toHaveProperty('price');
        }
      },
    );

    it.each([
      {
        orderType: 'stop_limit',
        direction: 'long',
        triggerPrice: '51000',
        limitPrice: '49000',
      },
      {
        orderType: 'stop_limit',
        direction: 'short',
        triggerPrice: '49000',
        limitPrice: '51000',
      },
      {
        orderType: 'take_profit_limit',
        direction: 'long',
        triggerPrice: '49000',
        limitPrice: '51000',
      },
      {
        orderType: 'take_profit_limit',
        direction: 'short',
        triggerPrice: '51000',
        limitPrice: '49000',
      },
      {
        orderType: 'stop_limit',
        direction: 'long',
        triggerPrice: '51000',
        limitPrice: '51000',
      },
    ] as const)(
      'allows $direction $orderType when limit and trigger have no required relationship',
      async ({ orderType, direction, triggerPrice, limitPrice }) => {
        mockValidateOrder.mockResolvedValue({ isValid: true });

        const { result } = renderHook(() =>
          usePerpsOrderValidation({
            ...defaultParams,
            orderForm: {
              ...defaultOrderForm,
              type: orderType,
              direction,
              limitPrice,
            },
            triggerPrice,
            assetPrice: 50000,
            midPrice: 50000,
            szDecimals: 4,
          }),
        );

        act(() => {
          jest.advanceTimersByTime(1000);
        });

        await fastWaitFor(() => {
          expect(result.current.isValidating).toBe(false);
        });

        expect(result.current.isValid).toBe(true);
        expect(result.current.fieldIssues).toEqual([]);
      },
    );
  });
});
