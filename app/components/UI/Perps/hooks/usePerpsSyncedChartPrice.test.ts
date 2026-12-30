import { renderHook, act } from '@testing-library/react-native';
import { CandlePeriod, type CandleData } from '@metamask/perps-controller';
import { usePerpsLiveCandles } from './stream/usePerpsLiveCandles';
import { usePerpsMarketPrice } from './usePerpsMarketPrice';
import { usePerpsSyncedChartPrice } from './usePerpsSyncedChartPrice';

jest.mock('./stream/usePerpsLiveCandles', () => ({
  usePerpsLiveCandles: jest.fn(),
}));

jest.mock('./usePerpsMarketPrice', () => ({
  usePerpsMarketPrice: jest.fn(() => 0),
}));

const mockUsePerpsMarketPrice = usePerpsMarketPrice as jest.MockedFunction<
  typeof usePerpsMarketPrice
>;

const mockUsePerpsLiveCandles = usePerpsLiveCandles as jest.MockedFunction<
  typeof usePerpsLiveCandles
>;

const MOCK_CANDLE_DATA: CandleData = {
  symbol: 'BTC',
  interval: CandlePeriod.FifteenMinutes,
  candles: [
    {
      time: 1700000000000,
      open: '50000',
      high: '51000',
      low: '49000',
      close: '50500',
      volume: '100',
    },
  ],
};

const renderSyncedPrice = (
  overrides: Partial<Parameters<typeof usePerpsSyncedChartPrice>[0]> = {},
) =>
  renderHook(() =>
    usePerpsSyncedChartPrice({
      symbol: 'BTC',
      interval: CandlePeriod.FifteenMinutes,
      ...overrides,
    }),
  );

describe('usePerpsSyncedChartPrice', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUsePerpsLiveCandles.mockReturnValue({
      candleData: MOCK_CANDLE_DATA,
      isLoading: false,
      isLoadingMore: false,
      hasHistoricalData: true,
      error: null,
      fetchMoreHistory: jest.fn(),
    });
  });

  it('subscribes to candles from the given exchange', () => {
    renderSyncedPrice({ providerId: 'lighter' });

    expect(mockUsePerpsLiveCandles).toHaveBeenCalledWith(
      expect.objectContaining({ symbol: 'BTC', providerId: 'lighter' }),
    );
  });

  it('leaves the exchange unset when none is given', () => {
    renderSyncedPrice();

    expect(mockUsePerpsLiveCandles).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: undefined }),
    );
  });

  it('uses the last candle close as the display price', () => {
    const { result } = renderSyncedPrice();

    expect(result.current.syncedChartCurrentPrice).toBe(50500);
  });

  it('prefers the Advanced Chart latest-bar close when it is reporting', () => {
    const { result } = renderSyncedPrice();

    act(() => {
      result.current.setAdvancedChartCurrentPrice(51000);
    });

    expect(result.current.syncedChartCurrentPrice).toBe(51000);
  });

  it('returns 0 when candle history has not loaded', () => {
    mockUsePerpsLiveCandles.mockReturnValue({
      candleData: null,
      isLoading: true,
      isLoadingMore: false,
      hasHistoricalData: false,
      error: null,
      fetchMoreHistory: jest.fn(),
    });

    const { result } = renderSyncedPrice();

    expect(result.current.syncedChartCurrentPrice).toBe(0);
  });

  it('rejects candle and Advanced Chart prices from the prior symbol', () => {
    const { result, rerender } = renderHook(
      ({ symbol }: { symbol: string }) =>
        usePerpsSyncedChartPrice({
          symbol,
          interval: CandlePeriod.FifteenMinutes,
        }),
      { initialProps: { symbol: 'BTC' } },
    );

    act(() => {
      result.current.setAdvancedChartCurrentPrice(51000);
    });
    const staleBtcSetter = result.current.setAdvancedChartCurrentPrice;
    expect(result.current.syncedChartCurrentPrice).toBe(51000);

    rerender({ symbol: 'ETH' });

    expect(result.current.syncedChartCurrentPrice).toBe(0);

    act(() => {
      staleBtcSetter(52000);
    });
    expect(result.current.syncedChartCurrentPrice).toBe(0);
  });

  it('rejects the Advanced Chart price from the prior exchange after a providerId switch', () => {
    const initialProps: { providerId?: 'hyperliquid' | 'lighter' } = {
      providerId: 'hyperliquid',
    };
    const { result, rerender } = renderHook(
      ({ providerId }: { providerId?: 'hyperliquid' | 'lighter' }) =>
        usePerpsSyncedChartPrice({
          symbol: 'BTC',
          interval: CandlePeriod.FifteenMinutes,
          providerId,
        }),
      { initialProps },
    );

    act(() => {
      result.current.setAdvancedChartCurrentPrice(51000);
    });
    const staleHyperliquidSetter = result.current.setAdvancedChartCurrentPrice;
    expect(result.current.syncedChartCurrentPrice).toBe(51000);

    // Switching exchange for the same symbol must drop the stale price
    // instead of continuing to show the previous exchange's last value.
    rerender({ providerId: 'lighter' });
    expect(result.current.syncedChartCurrentPrice).toBe(50500);

    act(() => {
      staleHyperliquidSetter(52000);
    });
    expect(result.current.syncedChartCurrentPrice).toBe(50500);
  });

  it('rejects prices until the new market context is ready', () => {
    const { result, rerender } = renderHook(
      ({ contextKey, isReady }) =>
        usePerpsSyncedChartPrice({
          symbol: 'BTC',
          interval: CandlePeriod.FifteenMinutes,
          marketContextKey: contextKey,
          isMarketContextReady: isReady,
        }),
      {
        initialProps: {
          contextKey: 'testnet|hyperliquid|1',
          isReady: true,
        },
      },
    );

    act(() => result.current.setAdvancedChartCurrentPrice(51000));
    const staleSetter = result.current.setAdvancedChartCurrentPrice;

    rerender({ contextKey: 'mainnet|hyperliquid|1', isReady: false });
    expect(result.current.syncedChartCurrentPrice).toBe(0);

    act(() => staleSetter(52000));
    rerender({ contextKey: 'mainnet|hyperliquid|1', isReady: true });
    expect(result.current.syncedChartCurrentPrice).toBe(50500);
  });

  describe('fallbackPrice', () => {
    const emptyCandles = {
      candleData: null,
      isLoading: true,
      isLoadingMore: false,
      hasHistoricalData: false,
      error: null,
      fetchMoreHistory: jest.fn(),
    };

    it('uses the fallback price before any candle has loaded', () => {
      mockUsePerpsLiveCandles.mockReturnValue(emptyCandles);

      const { result } = renderSyncedPrice({ fallbackPrice: 50123 });

      expect(result.current.syncedChartCurrentPrice).toBe(50123);
    });

    it('prefers the last candle close over the fallback price', () => {
      const { result } = renderSyncedPrice({ fallbackPrice: 50123 });

      expect(result.current.syncedChartCurrentPrice).toBe(50500);
    });

    it('prefers the Advanced Chart price over the fallback price', () => {
      mockUsePerpsLiveCandles.mockReturnValue(emptyCandles);
      const { result } = renderSyncedPrice({ fallbackPrice: 50123 });

      act(() => result.current.setAdvancedChartCurrentPrice(50600));

      expect(result.current.syncedChartCurrentPrice).toBe(50600);
    });

    it('ignores the fallback price until the market context is ready', () => {
      mockUsePerpsLiveCandles.mockReturnValue(emptyCandles);

      const { result } = renderSyncedPrice({
        fallbackPrice: 50123,
        isMarketContextReady: false,
      });

      expect(result.current.syncedChartCurrentPrice).toBe(0);
    });

    it('ignores a zero fallback price', () => {
      mockUsePerpsLiveCandles.mockReturnValue(emptyCandles);

      const { result } = renderSyncedPrice({ fallbackPrice: 0 });

      expect(result.current.syncedChartCurrentPrice).toBe(0);
    });
  });

  describe('useLiveFallback', () => {
    const emptyCandles = {
      candleData: null,
      isLoading: true,
      isLoadingMore: false,
      hasHistoricalData: false,
      error: null,
      fetchMoreHistory: jest.fn(),
    };

    beforeEach(() => {
      mockUsePerpsMarketPrice.mockReturnValue(101);
    });

    it('uses the live price while candles have not loaded', () => {
      mockUsePerpsLiveCandles.mockReturnValue(emptyCandles);

      const { result } = renderSyncedPrice({ useLiveFallback: true });

      expect(result.current.syncedChartCurrentPrice).toBe(101);
      expect(mockUsePerpsMarketPrice).toHaveBeenLastCalledWith(
        expect.objectContaining({ symbol: 'BTC', enabled: true }),
      );
    });

    it('drops the live price subscriptions once a candle exists', () => {
      const { result } = renderSyncedPrice({ useLiveFallback: true });

      expect(mockUsePerpsMarketPrice).toHaveBeenLastCalledWith(
        expect.objectContaining({ enabled: false }),
      );
      expect(result.current.syncedChartCurrentPrice).toBe(50500);
    });

    it('disables the live price when useLiveFallback is not set', () => {
      mockUsePerpsLiveCandles.mockReturnValue(emptyCandles);

      renderSyncedPrice();

      expect(mockUsePerpsMarketPrice).toHaveBeenLastCalledWith(
        expect.objectContaining({ enabled: false }),
      );
    });

    it('disables the live price when a fallback price is given', () => {
      mockUsePerpsLiveCandles.mockReturnValue(emptyCandles);

      renderSyncedPrice({ useLiveFallback: true, fallbackPrice: 50123 });

      expect(mockUsePerpsMarketPrice).toHaveBeenLastCalledWith(
        expect.objectContaining({ enabled: false }),
      );
    });
  });
});
