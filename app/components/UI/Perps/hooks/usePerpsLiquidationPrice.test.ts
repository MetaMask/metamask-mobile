import { act, renderHook, waitFor } from '@testing-library/react-native';
import { PERPS_ERROR_CODES } from '@metamask/perps-controller';
import { usePerpsLiquidationPrice } from './usePerpsLiquidationPrice';
import { usePerpsTrading } from './usePerpsTrading';

// Mock the usePerpsTrading hook
jest.mock('./usePerpsTrading');

// Mock DevLogger
jest.mock('../../../../core/SDKConnect/utils/DevLogger', () => ({
  __esModule: true,
  default: {
    log: jest.fn(),
  },
}));

describe('usePerpsLiquidationPrice', () => {
  const mockCalculateLiquidationPrice = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockCalculateLiquidationPrice.mockReset();
    (usePerpsTrading as jest.Mock).mockReturnValue({
      calculateLiquidationPrice: mockCalculateLiquidationPrice,
    });
  });

  it('calculates a liquidation price', async () => {
    mockCalculateLiquidationPrice.mockResolvedValue('45000.00');

    const params = {
      entryPrice: 50000,
      leverage: 10,
      direction: 'long' as const,
      asset: 'BTC',
    };

    const { result } = renderHook(() => usePerpsLiquidationPrice(params));

    // With 0ms debounce, still need to wait for async debounced function
    await waitFor(() => {
      expect(result.current.isCalculating).toBe(false);
    });
    expect(result.current.liquidationPrice).toBe('45000.00');
    expect(result.current.error).toBe(null);
    expect(mockCalculateLiquidationPrice).toHaveBeenCalledWith({
      entryPrice: 50000,
      leverage: 10,
      direction: 'long',
      asset: 'BTC',
      marginType: 'isolated',
    });
  });

  it('calculates against the given venue', async () => {
    mockCalculateLiquidationPrice.mockResolvedValue('1000.00');

    const { result } = renderHook(() =>
      usePerpsLiquidationPrice({
        entryPrice: 1500,
        leverage: 30,
        direction: 'long',
        asset: 'ETH',
        providerId: 'lighter',
      }),
    );

    await waitFor(() => {
      expect(result.current.isCalculating).toBe(false);
    });
    expect(mockCalculateLiquidationPrice).toHaveBeenCalledWith(
      expect.objectContaining({ asset: 'ETH', providerId: 'lighter' }),
    );
  });

  it('marks a rejected calculation as unavailable', async () => {
    const error = new Error('Calculation failed');
    mockCalculateLiquidationPrice.mockRejectedValue(error);

    const params = {
      entryPrice: 50000,
      leverage: 10,
      direction: 'short' as const,
      asset: 'ETH',
    };

    const { result } = renderHook(() => usePerpsLiquidationPrice(params));

    await waitFor(() => {
      expect(result.current.isCalculating).toBe(false);
    });
    expect(result.current.liquidationPrice).toBeUndefined();
    expect(result.current.error).toBe('Calculation failed');
  });

  it('clears a stale price when Core rejects an unavailable estimate', async () => {
    mockCalculateLiquidationPrice
      .mockResolvedValueOnce('45000.00')
      .mockRejectedValueOnce(
        new Error(PERPS_ERROR_CODES.LIQUIDATION_PRICE_UNAVAILABLE),
      );
    const params = {
      entryPrice: 50000,
      leverage: 10,
      direction: 'long' as const,
      asset: 'BTC',
    };
    const { result, rerender } = renderHook(
      (props) => usePerpsLiquidationPrice(props),
      { initialProps: params },
    );
    await waitFor(() => {
      expect(result.current.liquidationPrice).toBe('45000.00');
    });

    rerender({ ...params, leverage: 20 });

    await waitFor(() => {
      expect(result.current.isCalculating).toBe(false);
      expect(result.current.liquidationPrice).toBeUndefined();
    });
    expect(result.current.error).toBe(
      PERPS_ERROR_CODES.LIQUIDATION_PRICE_UNAVAILABLE,
    );
  });

  it('preserves a determinate isolated zero returned by Core', async () => {
    mockCalculateLiquidationPrice.mockResolvedValue('0.00');
    const params = {
      entryPrice: 50000,
      leverage: 1,
      direction: 'long' as const,
      asset: 'BTC',
    };

    const { result } = renderHook(() => usePerpsLiquidationPrice(params));

    await waitFor(() => {
      expect(result.current.isCalculating).toBe(false);
      expect(result.current.liquidationPrice).toBe('0.00');
    });
    expect(result.current.error).toBeNull();
  });

  it('marks a rejected leverage estimate as unavailable', async () => {
    const error = new Error(
      'Invalid leverage: 100x exceeds maximum allowed leverage of 40x',
    );
    mockCalculateLiquidationPrice.mockRejectedValue(error);

    const params = {
      entryPrice: 50000,
      leverage: 100,
      direction: 'long' as const,
      asset: 'BTC',
    };

    const { result } = renderHook(() => usePerpsLiquidationPrice(params));

    await waitFor(() => {
      expect(result.current.isCalculating).toBe(false);
    });
    expect(result.current.liquidationPrice).toBeUndefined();
    expect(result.current.error).toBe(
      'Invalid leverage: 100x exceeds maximum allowed leverage of 40x',
    );
  });

  it('skips calculation for invalid entry price', () => {
    const params = {
      entryPrice: 0,
      leverage: 10,
      direction: 'long' as const,
      asset: 'BTC',
    };

    const { result } = renderHook(() => usePerpsLiquidationPrice(params));

    // Should immediately return without calculating
    expect(result.current.isCalculating).toBe(false);
    expect(result.current.liquidationPrice).toBeUndefined();
    expect(result.current.error).toBe(null);
    expect(mockCalculateLiquidationPrice).not.toHaveBeenCalled();
  });

  it('skips calculation for invalid leverage', () => {
    const params = {
      entryPrice: 50000,
      leverage: 0,
      direction: 'long' as const,
      asset: 'BTC',
    };

    const { result } = renderHook(() => usePerpsLiquidationPrice(params));

    // Should immediately return without calculating
    expect(result.current.isCalculating).toBe(false);
    expect(result.current.liquidationPrice).toBeUndefined();
    expect(result.current.error).toBe(null);
    expect(mockCalculateLiquidationPrice).not.toHaveBeenCalled();
  });

  it('skips calculation for empty asset', () => {
    const params = {
      entryPrice: 50000,
      leverage: 10,
      direction: 'long' as const,
      asset: '',
    };

    const { result } = renderHook(() => usePerpsLiquidationPrice(params));

    // Should immediately return without calculating
    expect(result.current.isCalculating).toBe(false);
    expect(result.current.liquidationPrice).toBeUndefined();
    expect(result.current.error).toBe(null);
    expect(mockCalculateLiquidationPrice).not.toHaveBeenCalled();
  });

  it('recalculates when parameters change', async () => {
    mockCalculateLiquidationPrice
      .mockResolvedValueOnce('45000.00')
      .mockResolvedValueOnce('47500.00');

    const { result, rerender } = renderHook(
      (props) => usePerpsLiquidationPrice(props),
      {
        initialProps: {
          entryPrice: 50000,
          leverage: 10,
          direction: 'long' as const,
          asset: 'BTC',
        },
      },
    );

    await waitFor(() => {
      expect(result.current.liquidationPrice).toBe('45000.00');
    });

    // Change leverage
    rerender({
      entryPrice: 50000,
      leverage: 20,
      direction: 'long' as const,
      asset: 'BTC',
    });

    await waitFor(() => {
      expect(result.current.liquidationPrice).toBe('47500.00');
    });

    expect(mockCalculateLiquidationPrice).toHaveBeenCalledTimes(2);
    expect(mockCalculateLiquidationPrice).toHaveBeenLastCalledWith({
      entryPrice: 50000,
      leverage: 20,
      direction: 'long',
      asset: 'BTC',
      marginType: 'isolated',
    });
  });

  it('keeps the last quote while the same draft reprices, but not across markets', async () => {
    let resolveRepriced: (value: string) => void = () => undefined;
    mockCalculateLiquidationPrice
      .mockResolvedValueOnce('45000.00')
      .mockReturnValueOnce(
        new Promise<string>((resolve) => {
          resolveRepriced = resolve;
        }),
      )
      .mockReturnValueOnce(new Promise<string>(() => undefined));
    const draft = { leverage: 10, direction: 'long' as const, asset: 'BTC' };
    const { result, rerender } = renderHook(
      (props) => usePerpsLiquidationPrice(props),
      { initialProps: { ...draft, entryPrice: 50000 } },
    );
    await waitFor(() =>
      expect(result.current.liquidationPrice).toBe('45000.00'),
    );

    rerender({ ...draft, entryPrice: 50100 });

    expect(result.current.liquidationPrice).toBe('45000.00');
    expect(result.current.isCalculating).toBe(true);
    await waitFor(() =>
      expect(mockCalculateLiquidationPrice).toHaveBeenCalledTimes(2),
    );
    await act(async () => resolveRepriced('45090.00'));
    await waitFor(() =>
      expect(result.current.liquidationPrice).toBe('45090.00'),
    );

    rerender({ ...draft, asset: 'ETH', entryPrice: 3000 });

    expect(result.current.liquidationPrice).toBeUndefined();
    expect(result.current.isCalculating).toBe(true);
    await waitFor(() =>
      expect(mockCalculateLiquidationPrice).toHaveBeenCalledTimes(3),
    );
  });

  it.each([
    ['leverage', { leverage: 20 }],
    ['position size', { positionSize: 2 }],
  ])('drops the last quote when the %s changes', async (_label, change) => {
    mockCalculateLiquidationPrice
      .mockReset()
      .mockResolvedValueOnce('45000.00')
      .mockReturnValueOnce(new Promise<string>(() => undefined));
    const draft = {
      leverage: 10,
      direction: 'long' as const,
      asset: 'BTC',
      entryPrice: 50000,
      positionSize: 1,
    };
    const { result, rerender } = renderHook(
      (props) => usePerpsLiquidationPrice(props),
      { initialProps: draft },
    );
    await waitFor(() =>
      expect(result.current.liquidationPrice).toBe('45000.00'),
    );

    rerender({ ...draft, ...change });

    expect(result.current.liquidationPrice).toBeUndefined();
    expect(result.current.isCalculating).toBe(true);
    await waitFor(() =>
      expect(mockCalculateLiquidationPrice).toHaveBeenCalledTimes(2),
    );
  });

  it('ignores a result from the previous account', async () => {
    let resolvePrevious: (value: string) => void = () => undefined;
    mockCalculateLiquidationPrice
      .mockReturnValueOnce(
        new Promise<string>((resolve) => {
          resolvePrevious = resolve;
        }),
      )
      .mockResolvedValueOnce('44000');
    const params = {
      entryPrice: 50000,
      leverage: 10,
      direction: 'long' as const,
      asset: 'BTC',
    };
    const { result, rerender } = renderHook(
      ({ contextKey }) => usePerpsLiquidationPrice(params, { contextKey }),
      { initialProps: { contextKey: 'account-a' } },
    );
    await waitFor(() =>
      expect(mockCalculateLiquidationPrice).toHaveBeenCalledTimes(1),
    );

    rerender({ contextKey: 'account-b' });

    await waitFor(() => expect(result.current.liquidationPrice).toBe('44000'));
    await act(async () => resolvePrevious('45000'));
    expect(result.current.liquidationPrice).toBe('44000');
  });

  it('marks a non-Error rejection as unavailable', async () => {
    mockCalculateLiquidationPrice.mockRejectedValue('String error');

    const params = {
      entryPrice: 50000,
      leverage: 10,
      direction: 'long' as const,
      asset: 'BTC',
    };

    const { result } = renderHook(() => usePerpsLiquidationPrice(params));

    await waitFor(() => {
      expect(result.current.isCalculating).toBe(false);
    });
    expect(result.current.liquidationPrice).toBeUndefined();
    expect(result.current.error).toBe('Failed to calculate liquidation price');
  });
});
