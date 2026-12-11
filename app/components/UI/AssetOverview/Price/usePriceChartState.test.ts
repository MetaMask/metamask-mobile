import { act, renderHook } from '@testing-library/react-hooks';
import { useSelector } from 'react-redux';
import { ChartType } from '../../Charts/AdvancedChart/AdvancedChart.types';
import { selectTokenDetailsOhlcvWsEnabled } from '../../../../selectors/featureFlagController/tokenDetailsOhlcvWsIntegration';
import { selectTokenDetailsTechnicalIndicatorsEnabled } from '../../../../selectors/featureFlagController/tokenDetailsTechnicalIndicators';
import {
  selectTokenIndicators,
  selectTokenOverviewChartHeightRatio,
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

jest.mock(
  '../../../../selectors/featureFlagController/tokenDetailsTechnicalIndicators',
  () => ({
    selectTokenDetailsTechnicalIndicatorsEnabled: jest.fn(),
  }),
);

jest.mock('../../../../reducers/user/selectors', () => ({
  selectTokenOverviewChartType: jest.fn(),
  selectTokenOverviewChartInterval: jest.fn(),
  selectTokenIndicators: jest.fn(),
  selectTokenOverviewChartHeightRatio: jest.fn(),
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
  technicalIndicatorsEnabled: false,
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
    flags.technicalIndicatorsEnabled = false;
    flags.chartType = ChartType.Candles;
    persisted.indicators = [];
    jest.mocked(useSelector).mockImplementation((selector: unknown) => {
      if (selector === selectTokenDetailsOhlcvWsEnabled) return flags.wsEnabled;
      if (selector === selectTokenDetailsTechnicalIndicatorsEnabled) {
        return flags.technicalIndicatorsEnabled;
      }
      if (selector === selectTokenOverviewChartType) return flags.chartType;
      if (selector === selectTokenOverviewChartInterval) return '15m';
      if (selector === selectTokenIndicators) return persisted.indicators;
      if (selector === selectTokenOverviewChartHeightRatio) {
        return 0.25;
      }
      if (typeof selector === 'function') {
        return selector({ user: { appTheme: 'light' } });
      }
      return undefined;
    });
    mockUseOHLCVRealtime.mockReturnValue({ latestBar: null });
    mockUseLiveQuote.mockReturnValue(undefined);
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
        if (selector === selectTokenDetailsTechnicalIndicatorsEnabled) {
          return false;
        }
        if (selector === selectTokenOverviewChartType) return ChartType.Line;
        if (selector === selectTokenOverviewChartInterval) return '15m';
        if (selector === selectTokenIndicators) return persisted.indicators;
        if (selector === selectTokenOverviewChartHeightRatio) {
          return 0.25;
        }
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

    it('returns legendMode none when technical indicators are disabled', () => {
      const { result } = renderHook(() =>
        usePriceChartState(paramsFor('usd', ASSET_A)),
      );

      expect(result.current.legendMode).toBe('none');
    });

    it('returns legendMode overlay when technical indicators are enabled', () => {
      flags.technicalIndicatorsEnabled = true;
      const { result } = renderHook(() =>
        usePriceChartState(paramsFor('usd', ASSET_A)),
      );

      expect(result.current.legendMode).toBe('overlay');
    });
  });

  describe('market stats header', () => {
    const withAsset = (): UsePriceChartStateParams => ({
      ...paramsFor('usd', ASSET_A),
      marketStatsAssetId: ASSET_A,
    });

    it('shows the OHLCV price and the streamed 24h change', () => {
      mockUseLiveQuote.mockReturnValue({
        price: 120,
        pricePercentChange1d: 20,
      });
      const { result } = renderHook(() => usePriceChartState(withAsset()));

      expect(mockUseLiveQuote).toHaveBeenCalledWith(ASSET_A);
      expect(result.current.displayPrice).toBe(100);
      expect(result.current.headerComparePrice).toBeCloseTo(100);
      expect(result.current.displayDiff).toBeCloseTo(20);
    });

    it('prefers the realtime OHLCV close over the streamed price', () => {
      flags.wsEnabled = true;
      mockUseOHLCVRealtime.mockReturnValue({
        latestBar: {
          timestamp: Math.floor(Date.now() / 1000),
          open: 100,
          high: 110,
          low: 100,
          close: 110,
          volume: 1,
        },
      });
      mockUseLiveQuote.mockReturnValue({
        price: 120,
        pricePercentChange1d: 20,
      });
      const { result } = renderHook(() => usePriceChartState(withAsset()));

      expect(result.current.displayPrice).toBe(110);
    });

    it('falls back to the streamed price when there is no OHLCV data', () => {
      setChart({ closes: [], isLoading: false });
      mockUseLiveQuote.mockReturnValue({
        price: 120,
        pricePercentChange1d: 20,
      });
      const { result } = renderHook(() => usePriceChartState(withAsset()));

      expect(result.current.displayPrice).toBe(120);
      expect(result.current.displayDiff).toBeCloseTo(20);
    });

    it('falls back to the polled price with no OHLCV data and no quote', () => {
      setChart({ closes: [], isLoading: false });
      const { result } = renderHook(() => usePriceChartState(withAsset()));

      expect(result.current.displayPrice).toBe(5);
    });

    it('keeps the OHLCV reference price outside the 24h range', () => {
      mockUseLiveQuote.mockReturnValue({
        price: 120,
        pricePercentChange1d: 20,
      });
      const { result } = renderHook(() => usePriceChartState(withAsset()));

      act(() => result.current.handleTimeRangeSelect('1W'));

      expect(result.current.displayPrice).toBe(100);
      expect(result.current.headerComparePrice).toBe(40);
      expect(result.current.displayDiff).toBe(60);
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

    it('reads no quote in line mode and keeps the polled values', () => {
      flags.chartType = ChartType.Line;
      const { result } = renderHook(() => usePriceChartState(withAsset()));

      expect(mockUseLiveQuote).toHaveBeenCalledWith(undefined);
      expect(result.current.lineTitlePrice).toBe(5);
      expect(result.current.lineTitleDiff).toBe(1);
    });
  });
});
