import { act, renderHook } from '@testing-library/react-hooks';
import { useSelector } from 'react-redux';
import { ChartType } from '../../Charts/AdvancedChart/AdvancedChart.types';
import { selectTokenDetailsOhlcvWsEnabled } from '../../../../selectors/featureFlagController/tokenDetailsOhlcvWsIntegration';
import {
  selectTokenIndicators,
  selectTokenOverviewChartInterval,
  selectTokenOverviewChartType,
} from '../../../../reducers/user/selectors';
import { resolveOhlcvChartAssetId } from './resolveOhlcvChartAssetId';
import {
  usePriceChartState,
  type UsePriceChartStateParams,
} from './usePriceChartState';

const mockTrace = jest.fn();
const mockUseOHLCVChart = jest.fn();
const mockUseOHLCVRealtime = jest.fn();
const mockUseLiveQuote = jest.fn();
const mockUseNetworkTier = jest.fn();
const mockGetHardwareTier = jest.fn();

jest.mock('../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: () => mockUseNetworkTier(),
}));

jest.mock('../../../../util/deviceCapability', () => ({
  getHardwareTier: () => mockGetHardwareTier(),
}));

jest.mock('../../../../hooks/assets/market-stats', () => ({
  useLiveQuote: (assetId: string | undefined) => mockUseLiveQuote(assetId),
}));

jest.mock('react-redux', () => ({
  useDispatch: () => jest.fn(),
  useSelector: jest.fn(),
}));

jest.mock(
  '../../../../selectors/featureFlagController/tokenDetailsOhlcvWsIntegration',
  () => ({
    selectTokenDetailsOhlcvWsEnabled: jest.fn(),
  }),
);

jest.mock('../../../../reducers/user/selectors', () => ({
  selectTokenOverviewChartType: jest.fn(),
  selectTokenOverviewChartInterval: jest.fn(),
  selectTokenIndicators: jest.fn(),
}));

jest.mock('../../../../util/trace', () => {
  const actual = jest.requireActual('../../../../util/trace');
  return {
    ...actual,
    trace: (...args: unknown[]) => mockTrace(...args),
    endTrace: jest.fn(),
  };
});

jest.mock('../../Charts/AdvancedChart/useOHLCVChart', () => ({
  useOHLCVChart: (...args: unknown[]) => mockUseOHLCVChart(...args),
}));

jest.mock('../../Charts/AdvancedChart/useOHLCVRealtime', () => ({
  useOHLCVRealtime: (...args: unknown[]) => mockUseOHLCVRealtime(...args),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: jest.fn(),
    goBack: jest.fn(),
  }),
}));

jest.mock('../../../hooks/useAnalytics/useAnalytics');

const mockNavigateWithDetails = jest.fn();
jest.mock('../../../../util/navigation/navUtils', () => ({
  ...jest.requireActual('../../../../util/navigation/navUtils'),
  navigateWithDetails: (...args: unknown[]) => mockNavigateWithDetails(...args),
}));

const persisted = { indicators: [] as string[] };

const ASSET_A = 'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
const ASSET_B = 'eip155:1/erc20:0xdac17f958d2ee523a2206206994597c13d831ec7';

const flags = {
  wsEnabled: false,
  chartType: ChartType.Candles as ChartType,
};

const bars = (closes: number[]) => {
  const start = Date.now() - closes.length * 1000;
  return closes.map((close, index) => ({
    time: start + index * 1000,
    open: close,
    high: close,
    low: close,
    close,
    volume: 1,
  }));
};

const setChart = ({
  closes,
  isLoading,
}: {
  closes: number[];
  isLoading: boolean;
}) => {
  mockUseOHLCVChart.mockReturnValue({
    ohlcvData: bars(closes),
    isLoading,
    error: undefined,
    hasMore: false,
    nextCursor: null,
    hasEmptyData: false,
  });
};

const paramsFor = (
  currency: string,
  caipAssetId: string,
): UsePriceChartStateParams => ({
  asset: {
    address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    chainId: '0x1',
    name: 'USD Coin',
    symbol: 'USDC',
    decimals: 6,
    image: '',
    balance: '0',
    logo: undefined,
    isETH: false,
    caipAssetId,
  },
  currentPrice: 5,
  currentCurrency: currency,
  priceDiff: 1,
  comparePrice: 4,
  isLoading: false,
});

describe('usePriceChartState', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    flags.wsEnabled = false;
    flags.chartType = ChartType.Candles;
    persisted.indicators = [];
    jest.mocked(useSelector).mockImplementation((selector: unknown) => {
      if (selector === selectTokenDetailsOhlcvWsEnabled) return flags.wsEnabled;
      if (selector === selectTokenOverviewChartType) return flags.chartType;
      if (selector === selectTokenOverviewChartInterval) return '15m';
      if (selector === selectTokenIndicators) return persisted.indicators;
      if (typeof selector === 'function') {
        return selector({ user: { appTheme: 'light' } });
      }
      return undefined;
    });
    mockUseOHLCVRealtime.mockReturnValue({ latestBar: null });
    mockUseLiveQuote.mockReturnValue(undefined);
    mockUseNetworkTier.mockReturnValue('WIFI');
    mockGetHardwareTier.mockReturnValue('HIGH');
    setChart({ closes: [40, 50, 100], isLoading: false });
  });

  it('holds the previous compare price while the next series is loading', () => {
    const { result, rerender } = renderHook(
      (props: UsePriceChartStateParams) => usePriceChartState(props),
      { initialProps: paramsFor('usd', ASSET_A) },
    );

    expect(result.current.dynamicComparePrice).toBe(40);

    setChart({ closes: [], isLoading: true });
    rerender(paramsFor('eur', ASSET_A));

    expect(result.current.dynamicComparePrice).toBe(40);

    rerender(paramsFor('eur', ASSET_A));

    expect(result.current.dynamicComparePrice).toBe(40);
  });

  it('adopts the new compare price once that series finishes loading', () => {
    const { result, rerender } = renderHook(
      (props: UsePriceChartStateParams) => usePriceChartState(props),
      { initialProps: paramsFor('usd', ASSET_A) },
    );

    setChart({ closes: [], isLoading: true });
    rerender(paramsFor('eur', ASSET_A));

    setChart({ closes: [80, 90, 120], isLoading: false });
    rerender(paramsFor('eur', ASSET_A));

    expect(result.current.dynamicComparePrice).toBe(80);
  });

  it('keeps the last realtime close after the websocket price drops', () => {
    flags.wsEnabled = true;
    mockUseOHLCVRealtime.mockReturnValue({
      latestBar: {
        timestamp: 1_700_000_000,
        open: 70,
        high: 80,
        low: 60,
        close: 77,
        volume: 1,
      },
    });

    const { result, rerender } = renderHook(
      (props: UsePriceChartStateParams) => usePriceChartState(props),
      { initialProps: paramsFor('usd', ASSET_A) },
    );

    expect(result.current.displayPrice).toBe(77);

    mockUseOHLCVRealtime.mockReturnValue({ latestBar: null });
    rerender(paramsFor('usd', ASSET_A));

    expect(result.current.displayPrice).toBe(77);
  });

  it('forwards the live bar to the candle chart in candle mode', () => {
    flags.wsEnabled = true;
    mockUseOHLCVRealtime.mockReturnValue({
      latestBar: {
        timestamp: 1_700_000_000,
        open: 70,
        high: 80,
        low: 60,
        close: 77,
        volume: 1,
      },
    });

    const { result } = renderHook(() =>
      usePriceChartState(paramsFor('usd', ASSET_A)),
    );

    expect(result.current.realtimeBar).toStrictEqual({
      time: 1_700_000_000_000,
      open: 70,
      high: 80,
      low: 60,
      close: 77,
      volume: 1,
    });
  });

  describe('line chart realtime point', () => {
    const NOW = Date.parse('2026-12-02T07:09:41Z');
    const CANDLE_OPEN = Date.parse('2026-12-02T07:00:00Z');
    const linePrices: [string, number][] = [
      [String(Date.parse('2026-12-02T07:05:00Z')), 107.2],
      [String(Date.parse('2026-12-02T07:08:30Z')), 107.3],
    ];

    beforeEach(() => {
      jest.useFakeTimers({ now: NOW });
      flags.wsEnabled = true;
      jest.mocked(useSelector).mockImplementation((selector: unknown) => {
        if (selector === selectTokenDetailsOhlcvWsEnabled) return true;
        if (selector === selectTokenOverviewChartType) return ChartType.Line;
        if (selector === selectTokenOverviewChartInterval) return '15m';
        if (selector === selectTokenIndicators) return persisted.indicators;
        if (typeof selector === 'function') {
          return selector({ user: { appTheme: 'light' } });
        }
        return undefined;
      });
      mockUseOHLCVRealtime.mockReturnValue({
        latestBar: {
          timestamp: CANDLE_OPEN / 1000,
          open: 107.1,
          high: 107.4,
          low: 107.0,
          close: 107.36,
          volume: 1,
        },
      });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('stamps the live close at the current time instead of the candle open time', () => {
      const { result } = renderHook(() =>
        usePriceChartState({
          ...paramsFor('usd', ASSET_A),
          prices: linePrices,
        }),
      );

      const last = result.current.distributedRealtimePrices.at(-1);
      expect(Number(last?.[0])).toBe(NOW);
      expect(last?.[1]).toBe(107.36);
    });

    it('never places the live point before earlier historical points', () => {
      const { result } = renderHook(() =>
        usePriceChartState({
          ...paramsFor('usd', ASSET_A),
          prices: linePrices,
        }),
      );

      const timestamps = result.current.distributedRealtimePrices.map((p) =>
        Number(p[0]),
      );
      expect(timestamps).toStrictEqual([...timestamps].sort((a, b) => a - b));
      expect(timestamps.at(-1)).toBeGreaterThan(CANDLE_OPEN);
    });

    it('does not forward the live bar to the hidden candle chart', () => {
      const { result } = renderHook(() =>
        usePriceChartState({
          ...paramsFor('usd', ASSET_A),
          prices: linePrices,
        }),
      );

      expect(result.current.realtimeBar).toBeUndefined();
      expect(result.current.distributedRealtimePrices.at(-1)?.[1]).toBe(107.36);
    });

    it('keeps the last historical timestamp when it is ahead of the device clock', () => {
      const aheadTs = NOW + 60_000;
      const { result } = renderHook(() =>
        usePriceChartState({
          ...paramsFor('usd', ASSET_A),
          prices: [linePrices[0], [String(aheadTs), 107.3]],
        }),
      );

      const last = result.current.distributedRealtimePrices.at(-1);
      expect(Number(last?.[0])).toBe(aheadTs);
    });
  });

  it('does not start another visibility trace when the candle series becomes empty', () => {
    const { rerender } = renderHook(
      (props: UsePriceChartStateParams) => usePriceChartState(props),
      { initialProps: paramsFor('usd', ASSET_A) },
    );

    expect(mockTrace).toHaveBeenCalledTimes(1);

    setChart({ closes: [], isLoading: false });
    rerender(paramsFor('eur', ASSET_A));

    expect(mockTrace).toHaveBeenCalledTimes(1);
  });

  it('records the latest asset id on the visibility trace', () => {
    const { rerender } = renderHook(
      (props: UsePriceChartStateParams) => usePriceChartState(props),
      { initialProps: paramsFor('usd', ASSET_A) },
    );

    setChart({ closes: [40, 50, 100], isLoading: false });
    rerender(paramsFor('usd', ASSET_B));

    expect(mockTrace).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: {
          assetId: resolveOhlcvChartAssetId({
            caipAssetId: ASSET_B,
            address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
            chainId: '0x1',
          }),
        },
      }),
    );
  });

  describe('MA picker (S12 open item: removing an MA)', () => {
    const openPickerAndGetOnDone = (result: {
      current: ReturnType<typeof usePriceChartState>;
    }): ((selected: string[]) => void) => {
      act(() => {
        result.current.handleMAPress();
      });
      const [, details] = mockNavigateWithDetails.mock.calls.at(-1) as [
        unknown,
        [string, { params: { onDone: (selected: string[]) => void } }],
      ];
      return details[1].params.onDone;
    };

    it('removes MA200 from the chart indicators when it is unticked', () => {
      persisted.indicators = ['MA200', 'MA50', 'RSI'];
      const { result } = renderHook(() =>
        usePriceChartState(paramsFor('usd', ASSET_A)),
      );
      expect(result.current.indicatorsArray).toEqual(['MA200', 'MA50', 'RSI']);

      const onDone = openPickerAndGetOnDone(result);
      act(() => onDone(['MA50']));

      expect(result.current.indicatorsArray).toEqual(['RSI', 'MA50']);
    });

    it('passes the currently active MAs to the picker', () => {
      persisted.indicators = ['MA200', 'RSI', 'MA5'];
      const { result } = renderHook(() =>
        usePriceChartState(paramsFor('usd', ASSET_A)),
      );

      act(() => {
        result.current.handleMAPress();
      });
      const [, details] = mockNavigateWithDetails.mock.calls.at(-1) as [
        unknown,
        [string, { params: { selectedMAs: string[] } }],
      ];

      expect(details[1].params.selectedMAs).toEqual(['MA200', 'MA5']);
    });

    it('removes the last MA (empty selection) and keeps non-MA indicators', () => {
      persisted.indicators = ['MA200', 'RSI'];
      const { result } = renderHook(() =>
        usePriceChartState(paramsFor('usd', ASSET_A)),
      );

      const onDone = openPickerAndGetOnDone(result);
      act(() => onDone([]));

      expect(result.current.indicatorsArray).toEqual(['RSI']);
    });
  });

  describe('indicators and legend mode', () => {
    it('excludes Volume from indicatorsArray (drawn via showVolume)', () => {
      persisted.indicators = ['Volume', 'MA20', 'MACD'];
      const { result } = renderHook(() =>
        usePriceChartState(paramsFor('usd', ASSET_A)),
      );

      expect(result.current.indicatorsArray).toEqual(['MA20', 'MACD']);
    });

    it('returns legendMode overlay', () => {
      const { result } = renderHook(() =>
        usePriceChartState(paramsFor('usd', ASSET_A)),
      );

      expect(result.current.legendMode).toBe('overlay');
    });
  });

  describe('resting header', () => {
    const withAsset = (
      overrides: Partial<UsePriceChartStateParams> = {},
    ): UsePriceChartStateParams => ({
      ...paramsFor('usd', ASSET_A),
      marketStatsAssetId: ASSET_A,
      ...overrides,
    });
    const liveBar = (close: number) => ({
      latestBar: {
        timestamp: Math.floor(Date.now() / 1000),
        open: close,
        high: close,
        low: close,
        close,
        volume: 1,
      },
    });

    it('shows the streamed price and 24h change in candle mode', () => {
      mockUseLiveQuote.mockReturnValue({
        price: 120,
        pricePercentChange1d: 20,
      });
      const { result } = renderHook(() => usePriceChartState(withAsset()));

      expect(mockUseLiveQuote).toHaveBeenCalledWith(ASSET_A);
      expect(result.current.displayPrice).toBe(120);
      expect(result.current.headerComparePrice).toBeCloseTo(100);
      expect(result.current.displayDiff).toBeCloseTo(20);
    });

    it('shows the same price and 24h change in line mode on 1D', () => {
      flags.chartType = ChartType.Line;
      mockUseLiveQuote.mockReturnValue({
        price: 120,
        pricePercentChange1d: 20,
      });
      const { result } = renderHook(() => usePriceChartState(withAsset()));

      expect(mockUseLiveQuote).toHaveBeenCalledWith(ASSET_A);
      expect(result.current.lineTitlePrice).toBe(120);
      expect(result.current.lineTitleComparePrice).toBeCloseTo(100);
      expect(result.current.lineTitleDiff).toBeCloseTo(20);
    });

    it('keeps the range change in line mode on other ranges', () => {
      flags.chartType = ChartType.Line;
      mockUseLiveQuote.mockReturnValue({
        price: 120,
        pricePercentChange1d: 20,
      });
      const { result } = renderHook(() => usePriceChartState(withAsset()));

      act(() => result.current.handleLineTimeRangeSelect('1W'));

      expect(result.current.lineTitlePrice).toBe(120);
      expect(result.current.lineTitleComparePrice).toBe(4);
      expect(result.current.lineTitleDiff).toBe(116);
    });

    it('prefers the streamed price over the realtime OHLCV close', () => {
      flags.wsEnabled = true;
      mockUseOHLCVRealtime.mockReturnValue(liveBar(110));
      mockUseLiveQuote.mockReturnValue({
        price: 120,
        pricePercentChange1d: 20,
      });
      const { result } = renderHook(() => usePriceChartState(withAsset()));

      expect(result.current.displayPrice).toBe(120);
    });

    it('uses the realtime OHLCV close when there is no streamed price', () => {
      flags.wsEnabled = true;
      mockUseOHLCVRealtime.mockReturnValue(liveBar(110));
      const { result } = renderHook(() => usePriceChartState(withAsset()));

      expect(result.current.displayPrice).toBe(110);
    });

    it('falls back to the last candle close, then the polled price', () => {
      const { result, rerender } = renderHook(() =>
        usePriceChartState(withAsset()),
      );
      expect(result.current.displayPrice).toBe(100);

      setChart({ closes: [], isLoading: false });
      rerender();

      expect(result.current.displayPrice).toBe(5);
    });

    it('uses the polled 24h % when the stream has none', () => {
      mockUseLiveQuote.mockReturnValue({ price: 120 });
      const { result } = renderHook(() =>
        usePriceChartState(withAsset({ pricePercentChange1d: 50 })),
      );

      expect(result.current.headerComparePrice).toBeCloseTo(80);
      expect(result.current.displayDiff).toBeCloseTo(40);
    });

    it('uses the OHLCV bar about 24h back when no 24h % is known', () => {
      mockUseLiveQuote.mockReturnValue({ price: 120 });
      const { result } = renderHook(() => usePriceChartState(withAsset()));

      expect(result.current.headerComparePrice).toBe(40);
      expect(result.current.displayDiff).toBe(80);
    });

    it('keeps the OHLCV values while a candle is selected', () => {
      mockUseLiveQuote.mockReturnValue({
        price: 120,
        pricePercentChange1d: 20,
      });
      const { result } = renderHook(() => usePriceChartState(withAsset()));

      act(() =>
        result.current.handleCrosshairMove({
          time: Date.now(),
          open: 60,
          high: 80,
          low: 55,
          close: 70,
          volume: 1,
        }),
      );

      expect(result.current.displayPrice).toBe(70);
      expect(result.current.headerComparePrice).toBe(40);
      expect(result.current.displayDiff).toBe(30);
    });
  });

  describe('OHLCV subscription', () => {
    const expectedArgs = {
      assetId: ASSET_A,
      interval: '15m',
      currency: 'usd',
      timePeriod: '1d',
      enabled: true,
    };

    beforeEach(() => {
      flags.wsEnabled = true;
    });

    it('keeps one subscription across chart types and line ranges', () => {
      const { result, rerender } = renderHook(() =>
        usePriceChartState(paramsFor('usd', ASSET_A)),
      );

      flags.chartType = ChartType.Line;
      rerender();
      act(() => result.current.handleLineTimeRangeSelect('1W'));
      act(() => result.current.handleLineTimeRangeSelect('1Y'));
      flags.chartType = ChartType.Candles;
      rerender();

      const distinctArgs = new Set(
        mockUseOHLCVRealtime.mock.calls.map(([args]) => JSON.stringify(args)),
      );
      expect([...distinctArgs]).toStrictEqual([JSON.stringify(expectedArgs)]);
    });

    it('subscribes before the candle data has loaded', () => {
      setChart({ closes: [], isLoading: true });

      renderHook(() => usePriceChartState(paramsFor('usd', ASSET_A)));

      expect(mockUseOHLCVRealtime).toHaveBeenLastCalledWith(expectedArgs);
    });

    it.each([
      {
        name: 'there is no usable internet',
        hardware: 'HIGH',
        network: 'NONE',
      },
      {
        name: 'LOW hardware is on slow cellular',
        hardware: 'LOW',
        network: 'SLOW_CELLULAR',
      },
    ])('does not stream when $name', ({ hardware, network }) => {
      mockGetHardwareTier.mockReturnValue(hardware);
      mockUseNetworkTier.mockReturnValue(network);

      renderHook(() => usePriceChartState(paramsFor('usd', ASSET_A)));

      expect(mockUseOHLCVRealtime).toHaveBeenLastCalledWith({
        ...expectedArgs,
        enabled: false,
      });
    });

    it.each([
      { name: 'both tiers are unknown', hardware: null, network: null },
      { name: 'LOW hardware is on Wi-Fi', hardware: 'LOW', network: 'WIFI' },
      {
        name: 'HIGH hardware is on slow cellular',
        hardware: 'HIGH',
        network: 'SLOW_CELLULAR',
      },
    ])('streams when $name', ({ hardware, network }) => {
      mockGetHardwareTier.mockReturnValue(hardware);
      mockUseNetworkTier.mockReturnValue(network);

      renderHook(() => usePriceChartState(paramsFor('usd', ASSET_A)));

      expect(mockUseOHLCVRealtime).toHaveBeenLastCalledWith(expectedArgs);
    });

    it('resubscribes when the candle interval changes', () => {
      const { result } = renderHook(() =>
        usePriceChartState(paramsFor('usd', ASSET_A)),
      );

      act(() => result.current.handleInlineIntervalSelect('1H'));

      expect(mockUseOHLCVRealtime).toHaveBeenLastCalledWith({
        ...expectedArgs,
        interval: '1h',
        timePeriod: '1w',
      });
    });
  });
});
