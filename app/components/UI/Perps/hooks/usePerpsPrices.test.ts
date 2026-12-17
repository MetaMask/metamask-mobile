import { renderHook, act } from '@testing-library/react-hooks';
import { usePerpsPrices } from './usePerpsPrices';
import { usePerpsTrading } from './usePerpsTrading';

jest.mock('./usePerpsTrading');
jest.mock('./usePerpsConnection', () => ({
  usePerpsConnection: jest.fn(),
}));

describe('usePerpsPrices', () => {
  const mockSubscribeToPrices = jest.fn();
  const mockUnsubscribe = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();

    (usePerpsTrading as jest.Mock).mockReturnValue({
      subscribeToPrices: mockSubscribeToPrices,
    });

    const { usePerpsConnection } = jest.requireMock('./usePerpsConnection');
    usePerpsConnection.mockReturnValue({
      isInitialized: true,
    });

    mockSubscribeToPrices.mockReturnValue(mockUnsubscribe);
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  it('should return empty prices initially', () => {
    const { result } = renderHook(() => usePerpsPrices(['ETH', 'BTC'], {}));
    expect(result.current).toEqual({});
  });

  it('should subscribe to prices when initialized', () => {
    renderHook(() => usePerpsPrices(['ETH', 'BTC'], {}));

    expect(mockSubscribeToPrices).toHaveBeenCalledWith({
      symbols: ['ETH', 'BTC'],
      callback: expect.any(Function),
      includeOrderBook: false,
      includeMarketData: false,
    });
  });

  it('does not delay a pending update when a batch only has another exchange', () => {
    const { result } = renderHook(() =>
      usePerpsPrices(['ETH'], { providerId: 'lighter', throttleMs: 100 }),
    );
    const callback = mockSubscribeToPrices.mock.calls[0][0].callback;

    act(() => {
      callback([{ symbol: 'ETH', price: '3100', providerId: 'lighter' }]);
    });
    expect(result.current.ETH.price).toBe('3100');

    act(() => {
      callback([{ symbol: 'ETH', price: '3150', providerId: 'lighter' }]);
      jest.advanceTimersByTime(90);
      callback([{ symbol: 'ETH', price: '2900', providerId: 'hyperliquid' }]);
      jest.advanceTimersByTime(10);
    });

    expect(result.current.ETH.price).toBe('3150');
  });

  it('ignores updates from another exchange when a providerId is given', () => {
    const { result } = renderHook(() =>
      usePerpsPrices(['ETH'], { providerId: 'lighter' }),
    );
    const callback = mockSubscribeToPrices.mock.calls[0][0].callback;

    act(() => {
      callback([
        { symbol: 'ETH', price: '3100', providerId: 'lighter' },
        { symbol: 'ETH', price: '3000', providerId: 'hyperliquid' },
      ]);
      jest.advanceTimersByTime(1000);
    });

    expect(result.current.ETH.price).toBe('3100');
  });

  it('drops the previous exchange price and applies the new one immediately on a providerId switch', () => {
    const initialProps: { providerId?: 'hyperliquid' | 'lighter' } = {
      providerId: 'hyperliquid',
    };
    const { result, rerender } = renderHook(
      ({ providerId }: { providerId?: 'hyperliquid' | 'lighter' }) =>
        usePerpsPrices(['ETH'], { providerId }),
      { initialProps },
    );

    const hyperliquidCallback = mockSubscribeToPrices.mock.calls[0][0].callback;
    act(() => {
      hyperliquidCallback([
        { symbol: 'ETH', price: '3000', providerId: 'hyperliquid' },
      ]);
    });
    expect(result.current.ETH.price).toBe('3000');

    // Switching to Lighter must drop the Hyperliquid price immediately,
    // rather than keep showing it until a Lighter update happens to arrive.
    rerender({ providerId: 'lighter' });
    expect(result.current.ETH).toBeUndefined();

    const lighterCallback =
      mockSubscribeToPrices.mock.calls[
        mockSubscribeToPrices.mock.calls.length - 1
      ][0].callback;
    act(() => {
      // No jest.advanceTimersByTime: a provider switch must treat the first
      // matching update as a first update (immediate flush), not debounce
      // it behind the symbol's stale "already warm" tracking.
      lighterCallback([
        { symbol: 'ETH', price: '3200', providerId: 'lighter' },
      ]);
    });
    expect(result.current.ETH.price).toBe('3200');
  });

  it('never returns the previous exchange price on any render after a providerId switch', () => {
    const initialProps: { providerId?: 'hyperliquid' | 'lighter' } = {
      providerId: 'hyperliquid',
    };
    const renders: { providerId?: string; eth?: string }[] = [];
    const { rerender } = renderHook(
      ({ providerId }: { providerId?: 'hyperliquid' | 'lighter' }) => {
        const prices = usePerpsPrices(['ETH'], { providerId });
        renders.push({ providerId, eth: prices.ETH?.price });
        return prices;
      },
      { initialProps },
    );
    const hyperliquidCallback = mockSubscribeToPrices.mock.calls[0][0].callback;
    act(() => {
      hyperliquidCallback([
        { symbol: 'ETH', price: '3000', providerId: 'hyperliquid' },
      ]);
    });

    rerender({ providerId: 'lighter' });

    const afterSwitch = renders.filter(
      (render) => render.providerId === 'lighter',
    );
    expect(afterSwitch.length).toBeGreaterThan(0);
    expect(afterSwitch.every((render) => render.eth === undefined)).toBe(true);
  });

  it('should update prices when callback is triggered', () => {
    const { result } = renderHook(() => usePerpsPrices(['ETH'], {}));

    // Get the callback that was passed to subscribeToPrices
    const callback = mockSubscribeToPrices.mock.calls[0][0].callback;

    // Trigger price update
    act(() => {
      callback([
        {
          symbol: 'ETH',
          price: '3000.00',
          change24h: 2.5,
          markPrice: '3001.00',
        },
      ]);
      // Run the debounce timer (1000ms - from PERFORMANCE_CONFIG.PriceUpdateDebounceMs)
      jest.advanceTimersByTime(1000);
    });

    expect(result.current).toEqual({
      ETH: {
        symbol: 'ETH',
        price: '3000.00',
        change24h: 2.5,
        markPrice: '3001.00',
      },
    });
  });

  it('should unsubscribe on unmount', () => {
    const { unmount } = renderHook(() => usePerpsPrices(['ETH'], {}));

    unmount();

    expect(mockUnsubscribe).toHaveBeenCalled();
  });

  it('should not subscribe when not initialized', () => {
    const { usePerpsConnection } = jest.requireMock('./usePerpsConnection');
    usePerpsConnection.mockReturnValue({
      isInitialized: false,
    });

    renderHook(() => usePerpsPrices(['ETH'], {}));

    expect(mockSubscribeToPrices).not.toHaveBeenCalled();
  });

  it('should handle includeOrderBook parameter', () => {
    renderHook(() => usePerpsPrices(['ETH'], { includeOrderBook: true }));

    expect(mockSubscribeToPrices).toHaveBeenCalledWith({
      symbols: ['ETH'],
      callback: expect.any(Function),
      includeOrderBook: true,
      includeMarketData: false,
    });
  });
});
