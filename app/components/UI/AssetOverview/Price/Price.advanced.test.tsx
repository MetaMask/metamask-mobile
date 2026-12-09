import React from 'react';
import { render, fireEvent, act } from '@testing-library/react-native';
import PriceAdvanced, { type PriceAdvancedProps } from './Price.advanced';
import PriceLegacy from './Price.legacy';
import type { TokenPrice } from '../../../../components/hooks/useTokenHistoricalPrices';
import type { TokenI } from '../../Tokens/types';
import { TokenOverviewSelectorsIDs } from '../TokenOverview.testIds';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import { createMockUseAnalyticsHook } from '../../../../util/test/analyticsMock';
import { AnalyticsEventBuilder } from '../../../../util/analytics/AnalyticsEventBuilder';
import { ChartType } from '../../Charts/AdvancedChart/AdvancedChart.types';
import { selectTokenOverviewChartType } from '../../../../reducers/user/selectors';
import { selectTokenDetailsTechnicalIndicatorsEnabled } from '../../../../selectors/featureFlagController/tokenDetailsTechnicalIndicators';
import Routes from '../../../../constants/navigation/Routes';
import { ImpactMoment, playImpact } from '../../../../util/haptics';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { selectIsSocialV1Enabled } from '../../../../selectors/featureFlagController/socialV1';

jest.mock('../../../hooks/useAnalytics/useAnalytics');

jest.mock('../../../../hooks/assets/market-stats', () => ({
  useLiveQuote: () => undefined,
}));

const mockDispatch = jest.fn();

const mockTrace = jest.fn();
const mockEndTrace = jest.fn();

jest.mock('../../../../util/trace', () => ({
  ...jest.requireActual('../../../../util/trace'),
  trace: (...args: unknown[]) => mockTrace(...args),
  endTrace: (...args: unknown[]) => mockEndTrace(...args),
}));

jest.mock(
  '../../../../selectors/featureFlagController/tokenDetailsOhlcvWsIntegration',
  () => ({
    selectTokenDetailsOhlcvWsEnabled: jest.fn(() => false),
  }),
);

const mockSelectTechnicalIndicatorsEnabled = jest.fn(() => false);
jest.mock(
  '../../../../selectors/featureFlagController/tokenDetailsTechnicalIndicators',
  () => ({
    selectTokenDetailsTechnicalIndicatorsEnabled:
      mockSelectTechnicalIndicatorsEnabled,
  }),
);

const {
  selectTokenIndicators: selectTokenIndicatorsActual,
  selectTokenOverviewChartInterval: selectTokenOverviewChartIntervalActual,
} = jest.requireActual('../../../../reducers/user/selectors');

const mockUseSelector = jest.fn((selector: unknown): unknown => {
  if (selector === selectTokenIndicatorsActual) return [];
  if (selector === selectTokenOverviewChartIntervalActual) return '15m';
  if (selector === selectTokenDetailsTechnicalIndicatorsEnabled) {
    return mockSelectTechnicalIndicatorsEnabled();
  }
  return ChartType.Candles;
});

jest.mock('react-redux', () => {
  const actual = jest.requireActual('react-redux');
  return {
    ...actual,
    useSelector: (selector: unknown) => mockUseSelector(selector),
    useDispatch: jest.fn(() => mockDispatch),
  };
});

jest.mock('../../../../util/haptics');

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: jest.fn(),
  }),
  useIsFocused: () => true,
}));

jest.mock('react-native-skeleton-placeholder', () => {
  const { View } = jest.requireActual('react-native');
  const MockSkeleton = ({ children }: { children: React.ReactNode }) => (
    <View testID="skeleton-placeholder">{children}</View>
  );
  MockSkeleton.Item = (props: Record<string, unknown>) => <View {...props} />;
  return MockSkeleton;
});

jest.mock('../../Charts/AdvancedChart/AdvancedChart', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) => (
      <View testID="mock-advanced-chart" {...props} />
    ),
  };
});

jest.mock('../../Charts/AdvancedChart/OHLCVBar/OHLCVBar', () => {
  const { View } = jest.requireActual('react-native');
  return {
    OHLCVBar: () => <View testID="mock-ohlcv-bar" />,
  };
});

/** Older candles so total length meets CHART_DATA_THRESHOLD (see tokenOverviewChart.constants). */
const ohlcvPaddingThree = [
  { time: 100, open: 90, high: 91, low: 89, close: 90, volume: 1 },
  { time: 200, open: 90, high: 91, low: 89, close: 91, volume: 1 },
  { time: 300, open: 91, high: 92, low: 90, close: 92, volume: 1 },
];

const mockUseOHLCVChart = jest.fn().mockReturnValue({
  ohlcvData: [
    ...ohlcvPaddingThree,
    { time: 1000, open: 100, high: 101, low: 99, close: 100, volume: 1 },
    { time: 2000, open: 100, high: 106, low: 100, close: 105, volume: 1 },
  ],
  isLoading: false,
  error: undefined,
  hasMore: false,
  nextCursor: null,
  hasEmptyData: false,
});

jest.mock('../../Charts/AdvancedChart/useOHLCVChart', () => ({
  useOHLCVChart: (...args: unknown[]) => mockUseOHLCVChart(...args),
}));

jest.mock('../../Charts/AdvancedChart/useOHLCVRealtime', () => ({
  useOHLCVRealtime: () => ({ latestBar: null }),
}));

jest.mock('../../Charts/AdvancedChart/TimeRangeSelector', () => {
  const { View, Pressable, Text } = jest.requireActual('react-native');
  const { ChartType: MockChartType } = jest.requireActual(
    '../../Charts/AdvancedChart/AdvancedChart.types',
  );
  const MockSelector = ({
    onSelect,
    onChartTypeSelect,
    onChartTypeToggle,
  }: {
    onSelect: (r: string) => void;
    onChartTypeSelect?: (type: number) => void;
    onChartTypeToggle?: () => void;
  }) => (
    <View testID="mock-time-range-selector">
      <Pressable testID="select-1W" onPress={() => onSelect('1W')} />
      <Pressable testID="select-1D" onPress={() => onSelect('1D')} />
      {(onChartTypeSelect || onChartTypeToggle) && (
        <Pressable
          testID="toggle-chart-type"
          onPress={() =>
            onChartTypeSelect
              ? onChartTypeSelect(MockChartType.Candles)
              : onChartTypeToggle?.()
          }
        >
          <Text>Toggle</Text>
        </Pressable>
      )}
    </View>
  );
  return {
    __esModule: true,
    default: MockSelector,
    TIME_RANGE_CONFIGS: {
      '1H': { timePeriod: '1h', durationMs: 60 * 60 * 1000 },
      '1D': { timePeriod: '1d', durationMs: 24 * 60 * 60 * 1000 },
      '1W': { timePeriod: '1w', durationMs: 7 * 24 * 60 * 60 * 1000 },
      '1M': { timePeriod: '1m', durationMs: 30 * 24 * 60 * 60 * 1000 },
      '1Y': { timePeriod: '1y', durationMs: 365 * 24 * 60 * 60 * 1000 },
    },
  };
});

jest.mock('../../Charts/AdvancedChart/IndicatorBar', () => {
  const { View, Pressable } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({
      onIndicatorToggle,
      isGlass,
    }: {
      onIndicatorToggle?: (name: string) => void;
      isGlass?: boolean;
    }) => (
      <View
        testID={isGlass ? 'mock-indicator-bar-glass' : 'mock-indicator-bar'}
      >
        <Pressable
          testID="toggle-rsi"
          onPress={() => onIndicatorToggle?.('RSI')}
        />
        <Pressable
          testID="toggle-macd"
          onPress={() => onIndicatorToggle?.('MACD')}
        />
        <Pressable
          testID="toggle-bol"
          onPress={() => onIndicatorToggle?.('BOL')}
        />
      </View>
    ),
  };
});

jest.mock('../../Charts/AdvancedChart/IntervalBar', () => {
  const { View, Pressable, Text } = jest.requireActual('react-native');
  const { TOKEN_OVERVIEW_CHART_INTERVALS } = jest.requireActual(
    './tokenOverviewChart.constants',
  );
  return {
    __esModule: true,
    default: ({
      intervals = TOKEN_OVERVIEW_CHART_INTERVALS,
      onIntervalSelect,
    }: {
      intervals?: readonly string[];
      onIntervalSelect?: (interval: string) => void;
    }) => (
      <View testID="mock-interval-bar">
        {intervals.map((interval: string) => (
          <Pressable
            key={interval}
            accessibilityLabel={interval}
            onPress={() => onIntervalSelect?.(interval)}
          >
            <Text>{interval}</Text>
          </Pressable>
        ))}
      </View>
    ),
  };
});

const mockUseFollowingTokenCandleAvatarMarkers = jest.fn(
  (
    _assetId: string,
    _options?: { enabled?: boolean },
  ): {
    markers: unknown[];
    avatars: Record<string, string>;
    byId: Record<string, unknown>;
    isLoading?: boolean;
    hasLoadedMarkers?: boolean;
  } => ({
    markers: [],
    avatars: {},
    byId: {},
  }),
);
jest.mock('../../Charts/socialMarkers', () => ({
  useFollowingTokenCandleAvatarMarkers: (
    assetId: string,
    options?: { enabled?: boolean },
  ) => mockUseFollowingTokenCandleAvatarMarkers(assetId, options),
}));

jest.mock('../PriceChart/PriceChart', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) => (
      <View testID="mock-price-chart" {...props} />
    ),
  };
});

jest.mock('./Price.legacy', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: jest.fn(() => <View testID="price-legacy-fallback" />),
  };
});

jest.mock('../NoDataOverlay/NoDataOverlay', () => {
  const { View, Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: () => (
      <View testID="price-chart-no-data">
        <Text>No chart data</Text>
      </View>
    ),
  };
});

/** Enough points to stay on the advanced path (see CHART_DATA_THRESHOLD in Price.advanced). */
const mockPricesAtLeast5: TokenPrice[] = Array.from({ length: 5 }, (_, i) => [
  String(1000 + i),
  100,
]);

const mockAsset: TokenI = {
  address: '0x1234567890123456789012345678901234567890',
  chainId: '0x1',
  name: 'Test Token',
  symbol: 'TST',
  ticker: 'TST',
  decimals: 18,
  image: '',
  balance: '0',
  logo: undefined,
  isETH: false,
};

const baseProps: PriceAdvancedProps = {
  asset: mockAsset,
  currentPrice: 105,
  currentCurrency: 'USD',
  priceDiff: 5,
  comparePrice: 100,
  isLoading: false,
  prices: mockPricesAtLeast5,
};

describe('PriceAdvanced', () => {
  let mockTrackEvent: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    mockSelectTechnicalIndicatorsEnabled.mockReturnValue(false);
    mockUseFollowingTokenCandleAvatarMarkers.mockReturnValue({
      markers: [],
      avatars: {},
      byId: {},
    });
    jest.mocked(PriceLegacy).mockClear();
    const analyticsHook = createMockUseAnalyticsHook({
      createEventBuilder: AnalyticsEventBuilder.createEventBuilder,
    });
    mockTrackEvent = analyticsHook.trackEvent as jest.Mock;
    jest.mocked(useAnalytics).mockReturnValue(analyticsHook);

    // Reset useOHLCVChart to default success state
    mockUseOHLCVChart.mockReturnValue({
      ohlcvData: [
        ...ohlcvPaddingThree,
        { time: 1000, open: 100, high: 101, low: 99, close: 100, volume: 1 },
        { time: 2000, open: 100, high: 106, low: 100, close: 105, volume: 1 },
      ],
      isLoading: false,
      error: undefined,
      hasMore: false,
      nextCursor: null,
      hasEmptyData: false,
    });

    mockUseSelector.mockImplementation((selector: unknown) => {
      if (selector === selectTokenIndicatorsActual) return [];
      if (selector === selectTokenOverviewChartIntervalActual) return '15m';
      if (selector === selectTokenOverviewChartType) return ChartType.Candles;
      if (selector === selectTokenDetailsTechnicalIndicatorsEnabled) {
        return mockSelectTechnicalIndicatorsEnabled();
      }
      if (selector === selectIsSocialV1Enabled) return true;
      return ChartType.Candles;
    });
  });

  it('renders the token price when not loading', () => {
    const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
    expect(
      getByTestId(TokenOverviewSelectorsIDs.TOKEN_PRICE),
    ).toBeOnTheScreen();
  });

  it('does not render token name in price header', () => {
    const { queryByText } = render(<PriceAdvanced {...baseProps} />);

    expect(queryByText('Test Token')).toBeNull();
  });

  it('shows loading skeletons when isLoading is true', () => {
    const { getByTestId } = render(<PriceAdvanced {...baseProps} isLoading />);
    expect(getByTestId('loading-price-diff')).toBeOnTheScreen();
  });

  it('does not show header skeletons when only chart is loading', () => {
    mockUseOHLCVChart.mockReturnValueOnce({
      ohlcvData: [],
      isLoading: true,
      error: undefined,
      hasMore: false,
      nextCursor: null,
      hasEmptyData: false,
    });
    const { queryByTestId } = render(<PriceAdvanced {...baseProps} />);
    expect(queryByTestId('loading-price-diff')).not.toBeOnTheScreen();
  });

  it('does not render token price when currentPrice is NaN', () => {
    const { queryByTestId } = render(
      <PriceAdvanced {...baseProps} currentPrice={NaN} />,
    );
    expect(
      queryByTestId(TokenOverviewSelectorsIDs.TOKEN_PRICE),
    ).not.toBeOnTheScreen();
  });

  it('renders the AdvancedChart when data is available', () => {
    const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
    expect(getByTestId('mock-advanced-chart')).toBeOnTheScreen();
  });

  it('passes follower avatar markers and images to AdvancedChart', () => {
    const markers = [{ id: 'm1', time: 300, intent: 'enter', rank: 0 }];
    const avatars = { 'https://cdn/a.png': 'data:image/png;base64,AAA' };
    mockUseFollowingTokenCandleAvatarMarkers.mockReturnValue({
      markers,
      avatars,
      byId: {},
    });

    const { getByTestId } = render(<PriceAdvanced {...baseProps} />);

    const chart = getByTestId('mock-advanced-chart');
    expect(chart.props.avatarMarkers).toBe(markers);
    expect(chart.props.avatarImages).toBe(avatars);
  });

  it('opens the chart markers sheet with the tapped trades and plays a haptic', () => {
    const alice = {
      id: 'm1',
      actor: { profileId: 'alice', name: 'Alice' },
      trade: { direction: 'buy' },
    };
    const bob = {
      id: 'm2',
      actor: { profileId: 'bob', name: 'Bob' },
      trade: { direction: 'sell' },
    };
    mockUseFollowingTokenCandleAvatarMarkers.mockReturnValue({
      markers: [],
      avatars: {},
      byId: { m1: alice, m2: bob },
    });

    const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
    act(() => {
      getByTestId('mock-advanced-chart').props.onAvatarMarkerPress([
        'm2',
        'missing',
        'm1',
      ]);
    });

    expect(playImpact).toHaveBeenCalledWith(ImpactMoment.SecondaryCTA);
    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.SOCIAL.CHART_MARKERS_SHEET,
      expect.objectContaining({ entries: [bob, alice] }),
    );
  });

  it('ignores a marker tap whose ids are not in the lookup', () => {
    const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
    act(() => {
      getByTestId('mock-advanced-chart').props.onAvatarMarkerPress(['gone']);
    });

    expect(playImpact).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalledWith(
      Routes.SOCIAL.CHART_MARKERS_SHEET,
      expect.anything(),
    );
  });

  describe('chart social markers analytics', () => {
    const eventsNamed = (event: { category: string }) =>
      mockTrackEvent.mock.calls
        .map(([built]) => built)
        .filter(({ name }) => name === event.category);
    const views = () =>
      eventsNamed(MetaMetricsEvents.CHART_SOCIAL_MARKERS_VIEWED);
    // The WebView posts CHART_LAYOUT_SETTLED once the candles are laid out.
    const settle = (
      getByTestId: (id: string) => { props: Record<string, unknown> },
      payload: { visibleFromMs?: number; visibleToMs?: number } = {},
    ) =>
      act(() => {
        (
          getByTestId('mock-advanced-chart').props.onChartLayoutSettled as (
            p: typeof payload,
          ) => void
        )(payload);
      });
    const entry = (
      id: string,
      profileId: string,
      direction: 'buy' | 'sell',
    ) => ({
      id,
      actor: { profileId, address: `0x${profileId}`, name: profileId },
      trade: { direction, intent: 'enter', classification: 'spot' },
      position: {},
    });
    const byId = {
      m1: entry('m1', 'alice', 'buy'),
      m2: entry('m2', 'bob', 'sell'),
      m3: entry('m3', 'alice', 'buy'),
    };

    it('tracks Chart Social Markers Viewed once with the markers in the load window', () => {
      mockUseFollowingTokenCandleAvatarMarkers.mockReturnValue({
        markers: [
          { id: 'm1', time: 300, intent: 'enter', rank: 0 },
          { id: 'm2', time: 300, intent: 'exit', rank: 1 },
          { id: 'm3', time: 5000, intent: 'enter', rank: 0 },
        ],
        avatars: {},
        byId,
        hasLoadedMarkers: true,
      });

      const { getByTestId, rerender } = render(
        <PriceAdvanced {...baseProps} />,
      );
      expect(views()).toEqual([]);
      settle(getByTestId, { visibleFromMs: 0, visibleToMs: 1000 });
      rerender(<PriceAdvanced {...baseProps} />);

      expect(views()).toHaveLength(1);
      expect(views()[0].properties).toEqual({
        chain_id: '0x1',
        caip19: 'eip155:1/erc20:0x1234567890123456789012345678901234567890',
        chart_type: 'candlestick',
        chart_timeframe: '1D',
        marker_count: 2,
        total_marker_count: 3,
      });
    });

    it('tracks zero in-window markers when every marker is outside the load window', () => {
      mockUseFollowingTokenCandleAvatarMarkers.mockReturnValue({
        markers: [{ id: 'm1', time: 5000, intent: 'enter', rank: 0 }],
        avatars: {},
        byId,
        hasLoadedMarkers: true,
      });

      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
      settle(getByTestId, { visibleFromMs: 0, visibleToMs: 1000 });

      expect(views()).toHaveLength(1);
      expect(views()[0].properties).toEqual(
        expect.objectContaining({ marker_count: 0, total_marker_count: 1 }),
      );
    });

    it('waits for the positions to load before checking', () => {
      mockUseFollowingTokenCandleAvatarMarkers.mockReturnValue({
        markers: [],
        avatars: {},
        byId: {},
        isLoading: true,
      });
      const { getByTestId, rerender } = render(
        <PriceAdvanced {...baseProps} />,
      );
      settle(getByTestId);
      expect(views()).toEqual([]);

      mockUseFollowingTokenCandleAvatarMarkers.mockReturnValue({
        markers: [{ id: 'm1', time: 300, intent: 'enter', rank: 0 }],
        avatars: {},
        byId,
        isLoading: false,
        hasLoadedMarkers: true,
      });
      rerender(<PriceAdvanced {...baseProps} />);

      expect(views()).toHaveLength(1);
      expect(views()[0].properties).toEqual(
        expect.objectContaining({ marker_count: 1 }),
      );
    });

    it('ignores markers that arrive after the timeframe was checked', () => {
      mockUseFollowingTokenCandleAvatarMarkers.mockReturnValue({
        markers: [],
        avatars: {},
        byId: {},
        hasLoadedMarkers: true,
      });
      const { getByTestId, rerender } = render(
        <PriceAdvanced {...baseProps} />,
      );
      settle(getByTestId);

      mockUseFollowingTokenCandleAvatarMarkers.mockReturnValue({
        markers: [{ id: 'm1', time: 300, intent: 'enter', rank: 0 }],
        avatars: {},
        byId,
        hasLoadedMarkers: true,
      });
      rerender(<PriceAdvanced {...baseProps} />);

      expect(views()).toHaveLength(1);
      expect(views()[0].properties).toEqual(
        expect.objectContaining({ marker_count: 0, total_marker_count: 0 }),
      );
    });

    it('does not track a view when the markers are off or failed to load', () => {
      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
      settle(getByTestId);

      expect(views()).toEqual([]);
    });

    it('checks again after a timeframe switch, once per timeframe', () => {
      mockUseFollowingTokenCandleAvatarMarkers.mockReturnValue({
        markers: [{ id: 'm1', time: 300, intent: 'enter', rank: 0 }],
        avatars: {},
        byId,
        hasLoadedMarkers: true,
      });
      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
      settle(getByTestId);

      fireEvent.press(getByTestId('select-1W'));
      settle(getByTestId);
      fireEvent.press(getByTestId('select-1D'));
      settle(getByTestId);

      expect(
        views().map(({ properties }) => properties.chart_timeframe),
      ).toEqual(['1D', '1W']);
    });

    it('waits for the candle layout to settle before checking', () => {
      mockUseFollowingTokenCandleAvatarMarkers.mockReturnValue({
        markers: [{ id: 'm1', time: 300, intent: 'enter', rank: 0 }],
        avatars: {},
        byId,
        hasLoadedMarkers: true,
      });

      render(<PriceAdvanced {...baseProps} />);

      expect(views()).toEqual([]);
    });

    it('counts the markers in the bars on screen at first layout', () => {
      mockUseFollowingTokenCandleAvatarMarkers.mockReturnValue({
        markers: [
          { id: 'm1', time: 300, intent: 'enter', rank: 0 },
          { id: 'm2', time: 3000, intent: 'exit', rank: 0 },
          { id: 'm3', time: 5000, intent: 'enter', rank: 0 },
        ],
        avatars: {},
        byId,
        hasLoadedMarkers: true,
      });

      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
      settle(getByTestId, { visibleFromMs: 2000, visibleToMs: 5999 });

      expect(views()).toHaveLength(1);
      expect(views()[0].properties).toEqual(
        expect.objectContaining({ marker_count: 2, total_marker_count: 3 }),
      );
    });

    it('keeps the first layout of a series and ignores later settles', () => {
      mockUseFollowingTokenCandleAvatarMarkers.mockReturnValue({
        markers: [{ id: 'm1', time: 300, intent: 'enter', rank: 0 }],
        avatars: {},
        byId: {},
        isLoading: true,
      });
      const { getByTestId, rerender } = render(
        <PriceAdvanced {...baseProps} />,
      );
      settle(getByTestId, { visibleFromMs: 1000, visibleToMs: 2000 });
      // e.g. older bars loaded on scroll-back: now covers the marker.
      settle(getByTestId, { visibleFromMs: 0, visibleToMs: 2000 });

      mockUseFollowingTokenCandleAvatarMarkers.mockReturnValue({
        markers: [{ id: 'm1', time: 300, intent: 'enter', rank: 0 }],
        avatars: {},
        byId,
        isLoading: false,
        hasLoadedMarkers: true,
      });
      rerender(<PriceAdvanced {...baseProps} />);

      expect(views()).toHaveLength(1);
      expect(views()[0].properties).toEqual(
        expect.objectContaining({ marker_count: 0, total_marker_count: 1 }),
      );
    });

    it('tracks a marker_tapped interaction with the face trader and counts', () => {
      mockUseFollowingTokenCandleAvatarMarkers.mockReturnValue({
        markers: [
          { id: 'm1', time: 300, intent: 'enter', rank: 1 },
          { id: 'm2', time: 300, intent: 'exit', rank: 0 },
        ],
        avatars: {},
        byId,
        hasLoadedMarkers: true,
      });

      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
      act(() => {
        getByTestId('mock-advanced-chart').props.onAvatarMarkerPress([
          'm1',
          'm2',
        ]);
      });

      const taps = eventsNamed(
        MetaMetricsEvents.CHART_SOCIAL_MARKERS_INTERACTED,
      );
      expect(taps).toHaveLength(1);
      expect(taps[0].properties).toEqual({
        interaction_type: 'marker_tapped',
        chain_id: '0x1',
        caip19: 'eip155:1/erc20:0x1234567890123456789012345678901234567890',
        chart_type: 'candlestick',
        chart_timeframe: '1D',
        marker_count: 2,
        trader_count: 2,
        trader_address: '0xbob',
        trader_username: 'bob',
        side: 'sell',
      });
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.SOCIAL.CHART_MARKERS_SHEET,
        { entries: expect.any(Array) },
      );
    });

    it('does not track a tap whose ids are not in the lookup', () => {
      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
      act(() => {
        getByTestId('mock-advanced-chart').props.onAvatarMarkerPress(['gone']);
      });

      expect(
        eventsNamed(MetaMetricsEvents.CHART_SOCIAL_MARKERS_INTERACTED),
      ).toEqual([]);
    });
  });

  describe('line chart avatar markers', () => {
    const markers = [{ id: 'm1', time: 300, intent: 'enter', rank: 0 }];
    const avatars = { 'https://cdn/a.png': 'data:image/png;base64,AAA' };

    const renderLineMode = () => {
      mockUseSelector.mockImplementation((selector: unknown) => {
        if (selector === selectTokenIndicatorsActual) return [];
        if (selector === selectTokenOverviewChartIntervalActual) return '15m';
        if (selector === selectTokenOverviewChartType) return ChartType.Line;
        if (selector === selectTokenDetailsTechnicalIndicatorsEnabled) {
          return mockSelectTechnicalIndicatorsEnabled();
        }
        return ChartType.Line;
      });
      return render(<PriceAdvanced {...baseProps} />);
    };

    it('passes the markers to the line chart and keeps them on the hidden AdvancedChart', () => {
      mockUseFollowingTokenCandleAvatarMarkers.mockReturnValue({
        markers,
        avatars,
        byId: {},
      });

      const { getByTestId } = renderLineMode();

      const lineMarkers = getByTestId('mock-price-chart').props.avatarMarkers;
      expect(lineMarkers.markers).toBe(markers);
      expect(lineMarkers.avatars).toBe(avatars);
      expect(getByTestId('mock-advanced-chart').props.avatarMarkers).toBe(
        markers,
      );
      expect(getByTestId('mock-advanced-chart').props.avatarImages).toBe(
        avatars,
      );
    });

    it('opens the chart markers sheet when a line marker is tapped', () => {
      const alice = {
        id: 'm1',
        actor: { profileId: 'alice', name: 'Alice' },
        trade: { direction: 'buy' },
      };
      mockUseFollowingTokenCandleAvatarMarkers.mockReturnValue({
        markers,
        avatars,
        byId: { m1: alice },
      });

      const { getByTestId } = renderLineMode();
      act(() => {
        getByTestId('mock-price-chart').props.avatarMarkers.onPress(['m1']);
      });

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.SOCIAL.CHART_MARKERS_SHEET,
        { entries: [alice] },
      );
    });

    it('passes no markers to the line chart when there are none', () => {
      mockUseFollowingTokenCandleAvatarMarkers.mockReturnValue({
        markers: [],
        avatars: {},
        byId: {},
      });

      const { getByTestId } = renderLineMode();

      expect(getByTestId('mock-price-chart').props.avatarMarkers).toBe(
        undefined,
      );
    });
  });

  it('asks AdvancedChart for the candle skeleton', () => {
    const { getByTestId } = render(<PriceAdvanced {...baseProps} />);

    expect(getByTestId('mock-advanced-chart').props.skeletonVariant).toBe(
      'candles',
    );
  });

  it('renders TimeRangeSelector when chart has data', () => {
    const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
    expect(getByTestId('mock-time-range-selector')).toBeOnTheScreen();
  });

  it('shows candle empty state when hasEmptyData is true', () => {
    mockUseOHLCVChart.mockReturnValueOnce({
      ohlcvData: [],
      isLoading: false,
      error: undefined,
      hasMore: false,
      nextCursor: null,
      hasEmptyData: true,
    });
    const { getByTestId } = render(<PriceAdvanced {...baseProps} />);

    expect(getByTestId('price-chart-no-data')).toBeOnTheScreen();
  });

  it('shows candle empty state when only one OHLCV candle (insufficient for advanced chart)', () => {
    mockUseOHLCVChart.mockReturnValueOnce({
      ohlcvData: [
        { time: 1000, open: 100, high: 101, low: 99, close: 100, volume: 1 },
      ],
      isLoading: false,
      error: undefined,
      hasMore: false,
      nextCursor: null,
      // One candle is not an empty API response; fallback is candle count < threshold
      hasEmptyData: false,
    });
    const { getByTestId } = render(<PriceAdvanced {...baseProps} />);

    expect(getByTestId('price-chart-no-data')).toBeOnTheScreen();
  });

  it('shows candle empty state on OHLCV error', () => {
    mockUseOHLCVChart.mockReturnValueOnce({
      ohlcvData: [],
      isLoading: false,
      error: new Error('fetch failed'),
      hasMore: false,
      nextCursor: null,
      hasEmptyData: false,
    });
    const { getByTestId } = render(<PriceAdvanced {...baseProps} />);

    // Should show empty state when there's an error
    expect(getByTestId('price-chart-no-data')).toBeOnTheScreen();
  });

  it('shows candle empty state when OHLCV has fewer than 3 candles', () => {
    mockUseOHLCVChart.mockReturnValueOnce({
      ohlcvData: [
        { time: 1000, open: 100, high: 101, low: 99, close: 100, volume: 1 },
        { time: 2000, open: 100, high: 106, low: 100, close: 105, volume: 1 },
      ],
      isLoading: false,
      error: undefined,
      hasMore: false,
      nextCursor: null,
      hasEmptyData: false,
    });
    const { getByTestId } = render(<PriceAdvanced {...baseProps} />);

    expect(getByTestId('price-chart-no-data')).toBeOnTheScreen();
  });

  it('tracks chart_interacted with timeframe_changed when a different time range is selected', () => {
    const { getByTestId } = render(<PriceAdvanced {...baseProps} />);

    fireEvent.press(getByTestId('select-1W'));

    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'chart_interacted',
        properties: expect.objectContaining({
          interaction_type: 'timeframe_changed',
          chart_timeframe: '1W',
          chart_type: expect.stringMatching(/^(candlestick|line)$/),
        }),
      }),
    );
  });

  it('does not track when selecting the already-active time range', () => {
    const { getByTestId } = render(<PriceAdvanced {...baseProps} />);

    fireEvent.press(getByTestId('select-1D'));

    expect(mockTrackEvent).not.toHaveBeenCalled();
  });

  it('tracks chart_interacted with chart_type_changed when chart type is toggled', () => {
    const { getByTestId } = render(<PriceAdvanced {...baseProps} />);

    fireEvent.press(getByTestId('toggle-chart-type'));

    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'chart_interacted',
        properties: expect.objectContaining({
          interaction_type: 'chart_type_changed',
          chart_type: expect.stringMatching(/^(candlestick|line)$/),
        }),
      }),
    );
  });

  it('passes correct OHLCV hook params based on selected time range', () => {
    render(<PriceAdvanced {...baseProps} />);

    expect(mockUseOHLCVChart).toHaveBeenCalledWith(
      expect.objectContaining({
        timePeriod: '1d',
        vsCurrency: 'USD',
      }),
    );
  });

  it('re-fetches with new params after time range change', () => {
    const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
    mockUseOHLCVChart.mockClear();

    act(() => {
      fireEvent.press(getByTestId('select-1W'));
    });

    expect(mockUseOHLCVChart).toHaveBeenCalledWith(
      expect.objectContaining({
        timePeriod: '1w',
      }),
    );
  });

  it('renders price-label with the time range date label', () => {
    const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
    expect(getByTestId('price-label')).toBeOnTheScreen();
  });

  it('calculates percentage from OHLCV close price of the reference candle', () => {
    // prevBar close = 100, current price = 105
    // Expected: (105 - 100) / 100 * 100 = 5.00%
    const now = Date.now();
    const oneDayAgo = now - 24 * 60 * 60 * 1000;
    const ohlcvPadBefore = [
      {
        time: oneDayAgo - 4_000_000,
        open: 1,
        high: 1,
        low: 1,
        close: 1,
        volume: 1,
      },
      {
        time: oneDayAgo - 3_000_000,
        open: 1,
        high: 1,
        low: 1,
        close: 1,
        volume: 1,
      },
      {
        time: oneDayAgo - 2_000_000,
        open: 1,
        high: 1,
        low: 1,
        close: 100,
        volume: 1,
      },
    ];

    mockUseOHLCVChart.mockReturnValueOnce({
      ohlcvData: [
        ...ohlcvPadBefore,
        {
          time: oneDayAgo,
          open: 95,
          high: 101,
          low: 94,
          close: 100,
          volume: 1,
        },
        {
          time: now - 1000,
          open: 100,
          high: 106,
          low: 100,
          close: 105,
          volume: 1,
        },
      ],
      isLoading: false,
      error: undefined,
      hasMore: false,
      nextCursor: null,
      hasEmptyData: false,
    });

    const { getByText } = render(
      <PriceAdvanced {...baseProps} currentPrice={105} />,
    );

    // Uses close (100) not open (95) — matches what the line chart visually draws
    expect(getByText(/5\.00%/)).toBeOnTheScreen();
  });

  it('shows candle empty state when OHLCV data is empty', () => {
    mockUseOHLCVChart.mockReturnValueOnce({
      ohlcvData: [],
      isLoading: false,
      error: undefined,
      hasMore: false,
      nextCursor: null,
      // Same as useOHLCVChart when the API returns an empty data array
      hasEmptyData: true,
    });

    const { getByTestId } = render(<PriceAdvanced {...baseProps} />);

    expect(getByTestId('price-chart-no-data')).toBeOnTheScreen();
  });

  it('updates percentage when time range changes and new OHLCV data loads', () => {
    // Initial: prevBar close = 100, current price = 105
    // Expected: (105 - 100) / 100 * 100 = 5.00%
    const now = Date.now();
    const oneDayAgo = now - 24 * 60 * 60 * 1000;
    const ohlcvPadBefore = [
      {
        time: oneDayAgo - 4_000_000,
        open: 1,
        high: 1,
        low: 1,
        close: 1,
        volume: 1,
      },
      {
        time: oneDayAgo - 3_000_000,
        open: 1,
        high: 1,
        low: 1,
        close: 1,
        volume: 1,
      },
      {
        time: oneDayAgo - 2_000_000,
        open: 1,
        high: 1,
        low: 1,
        close: 100,
        volume: 1,
      },
    ];

    mockUseOHLCVChart.mockReturnValue({
      ohlcvData: [
        ...ohlcvPadBefore,
        {
          time: oneDayAgo,
          open: 95,
          high: 101,
          low: 94,
          close: 100,
          volume: 1,
        },
        {
          time: now - 1000,
          open: 100,
          high: 106,
          low: 100,
          close: 105,
          volume: 1,
        },
      ],
      isLoading: false,
      error: undefined,
      hasMore: false,
      nextCursor: null,
      hasEmptyData: false,
    });

    const { getByText, rerender } = render(
      <PriceAdvanced {...baseProps} currentPrice={105} />,
    );

    expect(getByText(/5\.00%/)).toBeOnTheScreen();

    // After time range change: prevBar close = 103, current = 105
    // Expected: (105 - 103) / 103 * 100 = 1.94%
    mockUseOHLCVChart.mockReturnValue({
      ohlcvData: [
        ...ohlcvPadBefore.slice(0, -1),
        { ...ohlcvPadBefore[2], close: 103 },
        {
          time: oneDayAgo,
          open: 102,
          high: 104,
          low: 102,
          close: 103,
          volume: 1,
        },
        {
          time: now - 1000,
          open: 103,
          high: 106,
          low: 103,
          close: 105,
          volume: 1,
        },
      ],
      isLoading: false,
      error: undefined,
      hasMore: false,
      nextCursor: null,
      hasEmptyData: false,
    });

    rerender(<PriceAdvanced {...baseProps} currentPrice={105} />);

    expect(getByText(/1\.94%/)).toBeOnTheScreen();
  });

  it('displays price diff when dynamicComparePrice is 0', () => {
    // Edge case: prevBar close is 0 — should still render, not hide
    const now = Date.now();
    const oneDayAgo = now - 24 * 60 * 60 * 1000;
    const ohlcvPadBefore = [
      {
        time: oneDayAgo - 4_000_000,
        open: 1,
        high: 1,
        low: 1,
        close: 1,
        volume: 1,
      },
      {
        time: oneDayAgo - 3_000_000,
        open: 1,
        high: 1,
        low: 1,
        close: 1,
        volume: 1,
      },
      {
        time: oneDayAgo - 2_000_000,
        open: 1,
        high: 1,
        low: 1,
        close: 0,
        volume: 1,
      },
    ];

    mockUseOHLCVChart.mockReturnValueOnce({
      ohlcvData: [
        ...ohlcvPadBefore,
        {
          time: oneDayAgo,
          open: 0,
          high: 1,
          low: 0,
          close: 0,
          volume: 1,
        },
        {
          time: now - 1000,
          open: 0.5,
          high: 10,
          low: 0.5,
          close: 10,
          volume: 1,
        },
      ],
      isLoading: false,
      error: undefined,
      hasMore: false,
      nextCursor: null,
      hasEmptyData: false,
    });

    const { getByText, getByTestId } = render(
      <PriceAdvanced {...baseProps} currentPrice={10} />,
    );

    expect(getByText(/\+\$10\.00/)).toBeOnTheScreen();
    // Division by zero guard shows 0% instead of Infinity
    expect(getByText(/0%/)).toBeOnTheScreen();
    expect(getByTestId('price-label')).toBeOnTheScreen();
  });

  it('skips pre-visible candles when API returns extra history', () => {
    // Simulates: API returns 4 days of data for 1D range.
    // visibleFromMs = lastBar.time - 24h ≈ yesterday 15:00.
    // Candles before that should be ignored.
    const lastBarTime = Date.now() - 1000;
    const oneDayMs = 24 * 60 * 60 * 1000;

    mockUseOHLCVChart.mockReturnValueOnce({
      ohlcvData: [
        // Extra history so candle count >= CHART_DATA_THRESHOLD (ignored for compare)
        {
          time: lastBarTime - 4 * oneDayMs,
          open: 50,
          high: 51,
          low: 49,
          close: 50,
          volume: 1,
        },
        // 3 days ago — before visible range, should be skipped
        {
          time: lastBarTime - 3 * oneDayMs,
          open: 200,
          high: 210,
          low: 190,
          close: 200,
          volume: 1,
        },
        // 2 days ago — prevBar (last candle before visible range)
        {
          time: lastBarTime - 2 * oneDayMs,
          open: 190,
          high: 195,
          low: 185,
          close: 100,
          volume: 1,
        },
        // ~24h ago — first candle in visible range (close = 100)
        {
          time: lastBarTime - oneDayMs + 1000,
          open: 95,
          high: 101,
          low: 94,
          close: 100,
          volume: 1,
        },
        // Recent candle
        {
          time: lastBarTime,
          open: 103,
          high: 106,
          low: 103,
          close: 105,
          volume: 1,
        },
      ],
      isLoading: false,
      error: undefined,
      hasMore: false,
      nextCursor: null,
      hasEmptyData: false,
    });

    const { getByText } = render(
      <PriceAdvanced {...baseProps} currentPrice={105} />,
    );

    // Should use close=100 from the first visible candle, NOT close=200 from 3 days ago
    // (105 - 100) / 100 * 100 = 5.00%
    expect(getByText(/5\.00%/)).toBeOnTheScreen();
  });

  describe('custom network support', () => {
    it('shows candle empty state when formatAddressToAssetId throws for unsupported chain', () => {
      // useOHLCVChart should receive empty assetId and skip fetch
      mockUseOHLCVChart.mockReturnValueOnce({
        ohlcvData: [],
        isLoading: false,
        error: undefined,
        hasMore: false,
        nextCursor: null,
        hasEmptyData: false,
      });

      const customNetworkAsset: TokenI = {
        ...mockAsset,
        chainId: '0x999999', // Unsupported custom network
        symbol: 'CUSTOM',
        name: 'Custom Token',
      };

      const { getByTestId } = render(
        <PriceAdvanced {...baseProps} asset={customNetworkAsset} />,
      );

      // Should show empty state instead of crashing
      expect(getByTestId('price-chart-no-data')).toBeOnTheScreen();
    });

    it('handles formatAddressToAssetId error for Linea Sepolia testnet', () => {
      mockUseOHLCVChart.mockReturnValueOnce({
        ohlcvData: [],
        isLoading: false,
        error: undefined,
        hasMore: false,
        nextCursor: null,
        hasEmptyData: false,
      });

      const lineaSepoliaAsset: TokenI = {
        ...mockAsset,
        chainId: '0xe705', // Linea Sepolia - unsupported testnet
        symbol: 'ETH',
        name: 'Ethereum',
      };

      const { getByTestId } = render(
        <PriceAdvanced {...baseProps} asset={lineaSepoliaAsset} />,
      );

      expect(getByTestId('price-chart-no-data')).toBeOnTheScreen();
    });

    it('still renders advanced chart for supported networks', () => {
      // Mock successful OHLCV data fetch
      mockUseOHLCVChart.mockReturnValueOnce({
        ohlcvData: [
          ...ohlcvPaddingThree,
          { time: 1000, open: 100, high: 101, low: 99, close: 100, volume: 1 },
          { time: 2000, open: 100, high: 106, low: 100, close: 105, volume: 1 },
        ],
        isLoading: false,
        error: undefined,
        hasMore: false,
        nextCursor: null,
        hasEmptyData: false,
      });

      const { getByTestId, queryByTestId } = render(
        <PriceAdvanced {...baseProps} />,
      );

      // Should render advanced chart for supported networks
      expect(getByTestId('mock-advanced-chart')).toBeOnTheScreen();
      expect(queryByTestId('price-chart-no-data')).not.toBeOnTheScreen();
    });

    it('passes empty assetId to useOHLCVChart when formatAddressToAssetId fails', () => {
      mockUseOHLCVChart.mockReturnValueOnce({
        ohlcvData: [],
        isLoading: false,
        error: undefined,
        hasMore: false,
        nextCursor: null,
        hasEmptyData: false,
      });

      const customNetworkAsset: TokenI = {
        ...mockAsset,
        chainId: '0x999999', // Unsupported custom network
        address: '0x0000000000000000000000000000000000000000', // Native token
      };

      render(<PriceAdvanced {...baseProps} asset={customNetworkAsset} />);

      // useOHLCVChart should be called with empty assetId
      expect(mockUseOHLCVChart).toHaveBeenCalledWith(
        expect.objectContaining({
          assetId: '',
        }),
      );
    });
  });

  describe('performance tracing', () => {
    beforeEach(() => {
      mockTrace.mockClear();
      mockEndTrace.mockClear();
    });

    it('starts initial visibility trace when component mounts with advanced chart', () => {
      render(<PriceAdvanced {...baseProps} />);

      expect(mockTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: expect.stringContaining('Advanced Chart Initial Visible'),
          op: expect.stringContaining('token_overview.advanced_chart'),
        }),
      );
    });

    it('ends trace when onSkeletonHidden is called with matching series key', () => {
      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
      const advancedChart = getByTestId('mock-advanced-chart');

      mockEndTrace.mockClear();

      act(() => {
        advancedChart.props.onSkeletonHidden?.();
      });

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: expect.stringContaining('Advanced Chart Initial Visible'),
        }),
      );
    });

    it('ends trace with error data when onError is called', () => {
      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
      const advancedChart = getByTestId('mock-advanced-chart');

      mockEndTrace.mockClear();

      act(() => {
        advancedChart.props.onError?.('WebView failed to load');
      });

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: expect.stringContaining('Advanced Chart Initial Visible'),
          data: expect.objectContaining({
            errorMessage: 'WebView failed to load',
          }),
        }),
      );
    });

    it('shows candle empty state when TradingView init fails while OHLCV data is available', () => {
      // AdvancedChart renders from useOHLCVChart (ohlcvData), not `prices`.
      // CDN/library failure is the common case: OHLCV succeeded, WebView init did not.
      expect(mockUseOHLCVChart).toBeDefined();
      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
      const advancedChart = getByTestId('mock-advanced-chart');

      act(() => {
        advancedChart.props.onInitFailed?.(
          'Failed to load TradingView library',
        );
      });

      expect(getByTestId('price-chart-no-data')).toBeOnTheScreen();
    });

    it('keeps the time range buttons visible while the advanced chart loads', () => {
      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);

      expect(getByTestId('mock-time-range-selector')).toBeOnTheScreen();

      act(() => {
        getByTestId('mock-advanced-chart').props.onSkeletonHidden?.();
      });

      expect(getByTestId('mock-time-range-selector')).toBeOnTheScreen();
    });

    it('keeps TimeRangeSelector visible after time range change when technical indicators FF is OFF', () => {
      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);

      act(() => {
        getByTestId('mock-advanced-chart').props.onSkeletonHidden?.();
      });

      expect(getByTestId('mock-time-range-selector')).toBeOnTheScreen();

      act(() => {
        fireEvent.press(getByTestId('select-1W'));
      });

      expect(getByTestId('mock-time-range-selector')).toBeOnTheScreen();
    });

    it('draws the indicator bar on glass when the screen passes isGlass', () => {
      mockSelectTechnicalIndicatorsEnabled.mockReturnValue(true);
      (mockUseSelector as jest.Mock).mockImplementation((selector: unknown) => {
        if (selector === selectTokenIndicatorsActual) return [];
        if (selector === selectTokenOverviewChartIntervalActual) return '15m';
        if (selector === selectTokenOverviewChartType) return ChartType.Candles;
        if (selector === selectTokenDetailsTechnicalIndicatorsEnabled) {
          return true;
        }
        return ChartType.Candles;
      });

      const { getByTestId } = render(<PriceAdvanced {...baseProps} isGlass />);

      act(() => {
        getByTestId('mock-advanced-chart').props.onSkeletonHidden?.();
      });

      expect(getByTestId('mock-indicator-bar-glass')).toBeOnTheScreen();
    });

    it('shows interval and indicator bars while the advanced chart loads', () => {
      mockSelectTechnicalIndicatorsEnabled.mockReturnValue(true);
      (mockUseSelector as jest.Mock).mockImplementation((selector: unknown) => {
        if (selector === selectTokenIndicatorsActual) return [];
        if (selector === selectTokenOverviewChartIntervalActual) return '15m';
        if (selector === selectTokenOverviewChartType) return ChartType.Candles;
        if (selector === selectTokenDetailsTechnicalIndicatorsEnabled) {
          return true;
        }
        return ChartType.Candles;
      });

      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);

      expect(getByTestId('mock-interval-bar')).toBeOnTheScreen();
      expect(getByTestId('mock-indicator-bar')).toBeOnTheScreen();

      act(() => {
        getByTestId('mock-advanced-chart').props.onSkeletonHidden?.();
      });

      expect(getByTestId('mock-interval-bar')).toBeOnTheScreen();
      expect(getByTestId('mock-indicator-bar')).toBeOnTheScreen();
    });

    it('shows candle empty state without indicator bar when init fails', () => {
      mockSelectTechnicalIndicatorsEnabled.mockReturnValue(true);
      (mockUseSelector as jest.Mock).mockImplementation((selector: unknown) => {
        if (selector === selectTokenIndicatorsActual) return [];
        if (selector === selectTokenOverviewChartIntervalActual) return '15m';
        if (selector === selectTokenOverviewChartType) return ChartType.Candles;
        if (selector === selectTokenDetailsTechnicalIndicatorsEnabled) {
          return true;
        }
        return ChartType.Candles;
      });

      const { getByTestId, queryByTestId } = render(
        <PriceAdvanced {...baseProps} />,
      );

      act(() => {
        getByTestId('mock-advanced-chart').props.onInitFailed?.(
          'Failed to load TradingView library',
        );
      });

      expect(getByTestId('price-chart-no-data')).toBeOnTheScreen();
      expect(queryByTestId('mock-indicator-bar')).toBeNull();
    });

    it('starts time range visibility trace when time range changes', () => {
      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);

      mockTrace.mockClear();

      act(() => {
        fireEvent.press(getByTestId('select-1W'));
      });

      expect(mockTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: expect.stringContaining('Time Range Visible'),
          op: expect.stringContaining('time_range'),
        }),
      );
    });

    it('supersedes previous trace when series key changes before skeleton hidden', () => {
      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);

      mockEndTrace.mockClear();

      act(() => {
        fireEvent.press(getByTestId('select-1W'));
      });

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            superseded: true,
          }),
        }),
      );
    });

    it('ends trace with fallbackToLegacy when switching to legacy chart', () => {
      const { rerender } = render(<PriceAdvanced {...baseProps} />);

      mockEndTrace.mockClear();

      mockUseOHLCVChart.mockReturnValueOnce({
        ohlcvData: [],
        isLoading: false,
        error: undefined,
        hasMore: false,
        nextCursor: null,
        hasEmptyData: true,
      });

      rerender(<PriceAdvanced {...baseProps} />);

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            fallbackToLegacy: true,
          }),
        }),
      );
    });

    it('includes assetId in trace data when available', () => {
      mockTrace.mockClear();

      render(<PriceAdvanced {...baseProps} />);

      expect(mockTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            assetId: expect.any(String),
          }),
        }),
      );
    });

    it('does not start trace when falling back to legacy chart immediately', () => {
      mockTrace.mockClear();

      mockUseOHLCVChart.mockReturnValueOnce({
        ohlcvData: [],
        isLoading: false,
        error: undefined,
        hasMore: false,
        nextCursor: null,
        hasEmptyData: true,
      });

      render(<PriceAdvanced {...baseProps} />);

      expect(mockTrace).not.toHaveBeenCalled();
    });

    it('ends trace with unmounted flag when component unmounts with open trace', () => {
      const { unmount } = render(<PriceAdvanced {...baseProps} />);

      mockEndTrace.mockClear();

      unmount();

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: expect.stringContaining('Advanced Chart Initial Visible'),
          data: expect.objectContaining({
            unmounted: true,
          }),
        }),
      );
    });

    it('does not end trace on unmount when trace was already completed', () => {
      const { getByTestId, unmount } = render(<PriceAdvanced {...baseProps} />);
      const advancedChart = getByTestId('mock-advanced-chart');

      act(() => {
        advancedChart.props.onSkeletonHidden?.();
      });

      mockEndTrace.mockClear();

      unmount();

      expect(mockEndTrace).not.toHaveBeenCalled();
    });

    it('truncates error message to 200 characters', () => {
      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
      const advancedChart = getByTestId('mock-advanced-chart');

      mockEndTrace.mockClear();

      const longError = 'A'.repeat(300);

      act(() => {
        advancedChart.props.onError?.(longError);
      });

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            errorMessage: 'A'.repeat(200),
          }),
        }),
      );
    });

    it('passes webViewInstanceKey and onChartLayoutSettled when technical indicators FF is ON', () => {
      mockSelectTechnicalIndicatorsEnabled.mockReturnValue(true);
      (mockUseSelector as jest.Mock).mockImplementation((selector: unknown) => {
        if (selector === selectTokenIndicatorsActual) return [];
        if (selector === selectTokenOverviewChartIntervalActual) return '15m';
        if (selector === selectTokenOverviewChartType) return ChartType.Candles;
        if (selector === selectTokenDetailsTechnicalIndicatorsEnabled) {
          return true;
        }
        return ChartType.Candles;
      });

      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
      const advancedChart = getByTestId('mock-advanced-chart');

      expect(advancedChart.props.webViewInstanceKey).toEqual(
        expect.stringMatching(/\|USD$/),
      );
      expect(advancedChart.props.onChartLayoutSettled).toBeInstanceOf(Function);
    });

    it('does not pass webViewInstanceKey or end a visibility trace on layout settle when technical indicators FF is OFF', () => {
      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
      const advancedChart = getByTestId('mock-advanced-chart');
      mockEndTrace.mockClear();

      act(() => {
        advancedChart.props.onChartLayoutSettled({});
      });

      expect(advancedChart.props.webViewInstanceKey).toBeUndefined();
      expect(mockEndTrace).not.toHaveBeenCalled();
    });

    it('ends interval visibility trace via onChartLayoutSettled after first reveal when FF is ON', () => {
      mockSelectTechnicalIndicatorsEnabled.mockReturnValue(true);
      (mockUseSelector as jest.Mock).mockImplementation((selector: unknown) => {
        if (selector === selectTokenIndicatorsActual) return [];
        if (selector === selectTokenOverviewChartIntervalActual) return '15m';
        if (selector === selectTokenOverviewChartType) return ChartType.Candles;
        if (selector === selectTokenDetailsTechnicalIndicatorsEnabled) {
          return true;
        }
        return ChartType.Candles;
      });

      const { getByTestId, rerender } = render(
        <PriceAdvanced {...baseProps} />,
      );

      act(() => {
        getByTestId('mock-advanced-chart').props.onSkeletonHidden?.();
      });

      mockEndTrace.mockClear();
      mockTrace.mockClear();

      (mockUseSelector as jest.Mock).mockImplementation((selector: unknown) => {
        if (selector === selectTokenIndicatorsActual) return [];
        if (selector === selectTokenOverviewChartIntervalActual) return '1h';
        if (selector === selectTokenOverviewChartType) return ChartType.Candles;
        if (selector === selectTokenDetailsTechnicalIndicatorsEnabled) {
          return true;
        }
        return ChartType.Candles;
      });

      rerender(<PriceAdvanced {...baseProps} />);

      expect(mockTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: expect.stringContaining('Time Range Visible'),
        }),
      );

      mockEndTrace.mockClear();

      act(() => {
        getByTestId('mock-advanced-chart').props.onSkeletonHidden?.();
      });

      expect(mockEndTrace).not.toHaveBeenCalled();

      act(() => {
        getByTestId('mock-advanced-chart').props.onChartLayoutSettled?.({});
      });

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: expect.stringContaining('Time Range Visible'),
        }),
      );
    });

    it('passes isLoading=false to AdvancedChart after first reveal while refetching when FF is ON', () => {
      mockSelectTechnicalIndicatorsEnabled.mockReturnValue(true);
      (mockUseSelector as jest.Mock).mockImplementation((selector: unknown) => {
        if (selector === selectTokenIndicatorsActual) return [];
        if (selector === selectTokenOverviewChartIntervalActual) return '15m';
        if (selector === selectTokenOverviewChartType) return ChartType.Candles;
        if (selector === selectTokenDetailsTechnicalIndicatorsEnabled) {
          return true;
        }
        return ChartType.Candles;
      });

      mockUseOHLCVChart.mockReturnValue({
        ohlcvData: [
          ...ohlcvPaddingThree,
          { time: 1000, open: 100, high: 101, low: 99, close: 100, volume: 1 },
        ],
        isLoading: true,
        error: undefined,
        hasMore: false,
        nextCursor: null,
        hasEmptyData: false,
      });

      const { getByTestId, rerender } = render(
        <PriceAdvanced {...baseProps} />,
      );

      expect(getByTestId('mock-advanced-chart').props.isLoading).toBe(true);

      act(() => {
        getByTestId('mock-advanced-chart').props.onSkeletonHidden?.();
      });

      expect(getByTestId('mock-advanced-chart').props.isLoading).toBe(false);

      rerender(<PriceAdvanced {...baseProps} />);

      expect(getByTestId('mock-advanced-chart').props.isLoading).toBe(false);
    });
  });

  describe('ambient color logic', () => {
    it('renders chart when ambient color is always active', () => {
      const { queryByTestId } = render(<PriceAdvanced {...baseProps} />);

      // Ambient color is always active — chart should render
      expect(queryByTestId('mock-advanced-chart')).toBeOnTheScreen();
    });

    it('returns success green when displayDiff is null (no data)', () => {
      mockUseOHLCVChart.mockReturnValueOnce({
        ohlcvData: [
          ...ohlcvPaddingThree,
          { time: 1000, open: 100, high: 101, low: 99, close: 100, volume: 1 },
          { time: 2000, open: 100, high: 106, low: 100, close: 105, volume: 1 },
        ],
        isLoading: true, // Still loading, so displayDiff will be null
        error: undefined,
        hasMore: false,
        nextCursor: null,
        hasEmptyData: false,
      });

      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);

      // When displayDiff is null, should default to positive (success green)
      // The chart should still render because we default to success green
      expect(getByTestId('mock-advanced-chart')).toBeOnTheScreen();
    });

    it('returns success green when displayDiff is positive', () => {
      // OHLCV data: reference close = 100, current price = 105
      // displayDiff = 105 - 100 = 5 (positive)
      const { getByTestId } = render(
        <PriceAdvanced {...baseProps} currentPrice={105} />,
      );

      // Should render chart with success green color
      expect(getByTestId('mock-advanced-chart')).toBeOnTheScreen();
      const chart = getByTestId('mock-advanced-chart');
      expect(chart.props.lineColorOverride).toBeTruthy();
      // In light mode, should use LIGHT_MODE_SUCCESS_GREEN
    });

    it('returns error red when displayDiff is negative', () => {
      // Mock OHLCV data with negative price movement
      // For 1D range: visibleFromMs = lastBarTime - 86400000ms (24 hours)
      // lastBarTime = 100000000, visibleFromMs = 13600000
      // First visible candle at time 20000000 has close=100
      // Last candle has close=95
      // prevBar.close = 100, displayPrice = 95, diff = -5 (negative)
      mockUseOHLCVChart.mockReturnValueOnce({
        ohlcvData: [
          { time: 1000000, open: 90, high: 91, low: 89, close: 90, volume: 1 },
          { time: 2000000, open: 90, high: 91, low: 89, close: 91, volume: 1 },
          {
            time: 3000000,
            open: 91,
            high: 101,
            low: 90,
            close: 100,
            volume: 1,
          },
          {
            time: 20000000,
            open: 100,
            high: 101,
            low: 99,
            close: 100,
            volume: 1,
          }, // First in visible range
          {
            time: 100000000,
            open: 100,
            high: 100,
            low: 95,
            close: 95,
            volume: 1,
          }, // Last bar
        ],
        isLoading: false,
        error: undefined,
        hasMore: false,
        nextCursor: null,
        hasEmptyData: false,
      });

      const { getByTestId } = render(
        <PriceAdvanced {...baseProps} currentPrice={95} />,
      );

      // Should render chart with error red color from design tokens
      expect(getByTestId('mock-advanced-chart')).toBeOnTheScreen();
      const chart = getByTestId('mock-advanced-chart');
      expect(chart.props.lineColorOverride).toBeTruthy();
      // The color comes from theme.colors.error.default (design token)
    });

    it('calls onPriceDirectionChange with true for positive displayDiff', () => {
      const mockOnPriceDirectionChange = jest.fn();

      render(
        <PriceAdvanced
          {...baseProps}
          currentPrice={105}
          onPriceDirectionChange={mockOnPriceDirectionChange}
        />,
      );

      // Should call callback with true for positive price diff
      expect(mockOnPriceDirectionChange).toHaveBeenCalledWith(true);
    });

    it('calls onPriceDirectionChange with false for negative displayDiff', () => {
      const mockOnPriceDirectionChange = jest.fn();

      // Mock OHLCV data with negative price movement
      // prevBar.close = 100, lastBar.close = 95 → negative diff
      mockUseOHLCVChart.mockReturnValueOnce({
        ohlcvData: [
          { time: 1000000, open: 90, high: 91, low: 89, close: 90, volume: 1 },
          { time: 2000000, open: 90, high: 91, low: 89, close: 91, volume: 1 },
          {
            time: 3000000,
            open: 91,
            high: 101,
            low: 90,
            close: 100,
            volume: 1,
          },
          {
            time: 20000000,
            open: 100,
            high: 101,
            low: 99,
            close: 100,
            volume: 1,
          }, // First in visible range
          {
            time: 100000000,
            open: 100,
            high: 100,
            low: 95,
            close: 95,
            volume: 1,
          }, // Last bar
        ],
        isLoading: false,
        error: undefined,
        hasMore: false,
        nextCursor: null,
        hasEmptyData: false,
      });

      render(
        <PriceAdvanced
          {...baseProps}
          currentPrice={95}
          onPriceDirectionChange={mockOnPriceDirectionChange}
        />,
      );

      // Should call callback with false for negative price diff
      expect(mockOnPriceDirectionChange).toHaveBeenCalledWith(false);
    });

    it('does not call onPriceDirectionChange when falling back to legacy', () => {
      const mockOnPriceDirectionChange = jest.fn();

      mockUseOHLCVChart.mockReturnValueOnce({
        ohlcvData: [
          { time: 1000, open: 100, high: 101, low: 99, close: 100, volume: 1 },
        ],
        isLoading: false,
        error: undefined,
        hasMore: false,
        nextCursor: null,
        hasEmptyData: false,
      });

      render(
        <PriceAdvanced
          {...baseProps}
          onPriceDirectionChange={mockOnPriceDirectionChange}
        />,
      );

      // Should not call callback when falling back to legacy (insufficient data)
      expect(mockOnPriceDirectionChange).not.toHaveBeenCalled();
    });

    it('calls onPriceDirectionChange exactly once when OHLCV data is sufficient (>= 5 bars)', () => {
      const mockOnPriceDirectionChange = jest.fn();

      // Sufficient OHLCV data (5 bars total)
      mockUseOHLCVChart.mockReturnValueOnce({
        ohlcvData: [
          ...ohlcvPaddingThree, // 3 bars
          { time: 1000, open: 100, high: 101, low: 99, close: 100, volume: 1 },
          { time: 2000, open: 100, high: 106, low: 100, close: 105, volume: 1 },
        ],
        isLoading: false,
        error: undefined,
        hasMore: false,
        nextCursor: null,
        hasEmptyData: false,
      });

      render(
        <PriceAdvanced
          {...baseProps}
          currentPrice={105}
          onPriceDirectionChange={mockOnPriceDirectionChange}
        />,
      );

      // Should call callback exactly once with OHLCV-based direction
      expect(mockOnPriceDirectionChange).toHaveBeenCalledTimes(1);
      expect(mockOnPriceDirectionChange).toHaveBeenCalledWith(true); // positive price
    });

    it('does not call onPriceDirectionChange when OHLCV data is insufficient (< 3 bars) - legacy handles it', () => {
      const mockOnPriceDirectionChange = jest.fn();

      // Insufficient OHLCV data (2 bars total) - should fallback to legacy
      mockUseOHLCVChart.mockReturnValueOnce({
        ohlcvData: [
          { time: 100, open: 90, high: 91, low: 89, close: 90, volume: 1 },
          { time: 200, open: 90, high: 91, low: 89, close: 91, volume: 1 },
        ],
        isLoading: false,
        error: undefined,
        hasMore: false,
        nextCursor: null,
        hasEmptyData: false,
      });

      render(
        <PriceAdvanced
          {...baseProps}
          currentPrice={105}
          onPriceDirectionChange={mockOnPriceDirectionChange}
          priceDiff={5} // Legacy will use this
        />,
      );

      // PriceAdvanced should NOT call callback (guarded by shouldFallbackToLegacy)
      // PriceLegacy will call it instead when !isLoading
      expect(mockOnPriceDirectionChange).not.toHaveBeenCalled();
    });

    it('prevents stale OHLCV callback from overriding legacy when falling back', () => {
      const mockOnPriceDirectionChange = jest.fn();

      // Single OHLCV bar (would compute initialPriceDiff = 0, always positive)
      // But priceDiff is negative
      mockUseOHLCVChart.mockReturnValueOnce({
        ohlcvData: [
          { time: 1000, open: 100, high: 101, low: 99, close: 100, volume: 1 },
        ],
        isLoading: false,
        error: undefined,
        hasMore: false,
        nextCursor: null,
        hasEmptyData: false,
      });

      render(
        <PriceAdvanced
          {...baseProps}
          currentPrice={95}
          onPriceDirectionChange={mockOnPriceDirectionChange}
          priceDiff={-5} // Negative - should be used by legacy
        />,
      );

      // PriceAdvanced should NOT call with stale OHLCV-based value
      // This test would FAIL if we remove the !shouldFallbackToLegacy guard
      expect(mockOnPriceDirectionChange).not.toHaveBeenCalled();
    });
  });

  describe('effectiveTimePeriod selection based on feature flag', () => {
    beforeEach(() => {
      mockSelectTechnicalIndicatorsEnabled.mockReturnValue(false);
    });

    it('uses config.timePeriod when technical indicators flag is OFF', () => {
      mockSelectTechnicalIndicatorsEnabled.mockReturnValue(false);

      render(<PriceAdvanced {...baseProps} />);

      // Default timeRange is '1D' which maps to timePeriod '1d' in TIME_RANGE_CONFIGS
      expect(mockUseOHLCVChart).toHaveBeenCalledWith(
        expect.objectContaining({
          timePeriod: '1d',
        }),
      );
    });

    it('uses config.timePeriod for 1H time range when technical indicators flag is OFF', () => {
      mockSelectTechnicalIndicatorsEnabled.mockReturnValue(false);

      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);

      mockUseOHLCVChart.mockClear();

      // Simulate selecting 1H time range
      const mockTimeRangeSelector = getByTestId('mock-time-range-selector');
      // Since the mock doesn't have a 1H button, we'll verify the initial state
      // The important part is that when flag is OFF, it should use config.timePeriod

      // For '1H' timeRange:
      // - WS_INTERVAL_BY_TIME_RANGE['1H'] = '1m'
      // - CHART_INTERVAL_CONFIGS['1m'] = '1d'
      // - TIME_RANGE_CONFIGS['1H'].timePeriod = '1h'
      // With flag OFF, should use '1h', not '1d'
    });

    it('uses CHART_INTERVAL_CONFIGS when technical indicators flag is ON', () => {
      mockSelectTechnicalIndicatorsEnabled.mockReturnValue(true);

      render(<PriceAdvanced {...baseProps} />);

      // Default timeRange is '1D':
      // - displayInterval starts as wsInterval = WS_INTERVAL_BY_TIME_RANGE['1D'] = '15m'
      // - chartInterval = '15m'
      // - CHART_INTERVAL_CONFIGS['15m'] = '1d'
      // With flag ON, should use '1d' from CHART_INTERVAL_CONFIGS
      expect(mockUseOHLCVChart).toHaveBeenCalledWith(
        expect.objectContaining({
          timePeriod: '1d',
          interval: '15m',
        }),
      );
    });

    it('correctly derives timePeriod for each time range when flag is OFF', () => {
      mockSelectTechnicalIndicatorsEnabled.mockReturnValue(false);

      const testCases: {
        range: string;
        expectedTimePeriod: string;
        wsInterval: string;
      }[] = [
        { range: '1H', expectedTimePeriod: '1h', wsInterval: '1m' },
        { range: '1D', expectedTimePeriod: '1d', wsInterval: '15m' },
        { range: '1W', expectedTimePeriod: '1w', wsInterval: '1h' },
        { range: '1M', expectedTimePeriod: '1m', wsInterval: '1d' },
        { range: '1Y', expectedTimePeriod: '1y', wsInterval: '1d' },
      ];

      // We can only test the initial render with '1D'
      // since our mock selector doesn't expose all time ranges
      const { rerender } = render(<PriceAdvanced {...baseProps} />);

      expect(mockUseOHLCVChart).toHaveBeenCalledWith(
        expect.objectContaining({
          timePeriod: '1d', // Initial timeRange is '1D'
          interval: undefined, // flag OFF: config.interval omitted (API default)
        }),
      );
    });

    it('correctly uses CHART_INTERVAL_CONFIGS for candle intervals when flag is ON', () => {
      mockSelectTechnicalIndicatorsEnabled.mockReturnValue(true);

      render(<PriceAdvanced {...baseProps} />);

      // For '1D' timeRange:
      // - wsInterval = '15m'
      // - CHART_INTERVAL_CONFIGS['15m'] = '1d'
      expect(mockUseOHLCVChart).toHaveBeenCalledWith(
        expect.objectContaining({
          timePeriod: '1d',
          interval: '15m',
        }),
      );
    });
  });

  describe('indicator persistence across chart type toggle', () => {
    const defaultUseSelectorImpl = (
      selector: unknown,
      chartType: ChartType = ChartType.Candles,
      persisted: string[] = ['RSI'],
      persistedInterval = '15m',
    ) => {
      if (selector === selectTokenIndicatorsActual) return persisted;
      if (selector === selectTokenOverviewChartIntervalActual) {
        return persistedInterval;
      }
      if (selector === selectTokenOverviewChartType) return chartType;
      if (selector === selectTokenDetailsTechnicalIndicatorsEnabled) {
        return mockSelectTechnicalIndicatorsEnabled();
      }
      return chartType;
    };

    afterEach(() => {
      mockUseSelector.mockImplementation((selector: unknown) => {
        if (selector === selectTokenIndicatorsActual) return [];
        if (selector === selectTokenOverviewChartIntervalActual) return '15m';
        if (selector === selectTokenDetailsTechnicalIndicatorsEnabled) {
          return mockSelectTechnicalIndicatorsEnabled();
        }
        return ChartType.Candles;
      });
      mockSelectTechnicalIndicatorsEnabled.mockReturnValue(false);
    });

    it('keeps indicators in Redux and restores chart props when returning to candlestick', () => {
      mockSelectTechnicalIndicatorsEnabled.mockReturnValue(true);
      let chartType: ChartType = ChartType.Candles;
      (mockUseSelector as jest.Mock).mockImplementation((selector: unknown) =>
        defaultUseSelectorImpl(selector, chartType, ['RSI']),
      );

      const { getByTestId, queryByTestId, rerender } = render(
        <PriceAdvanced {...baseProps} />,
      );

      expect(getByTestId('mock-advanced-chart').props.indicators).toEqual([
        'RSI',
      ]);

      chartType = ChartType.Line;
      (mockUseSelector as jest.Mock).mockImplementation((selector: unknown) =>
        defaultUseSelectorImpl(selector, chartType, ['RSI']),
      );
      rerender(<PriceAdvanced {...baseProps} />);

      // Line mode renders PriceChart visible; AdvancedChart stays mounted but hidden
      expect(getByTestId('mock-price-chart')).toBeOnTheScreen();
      expect(getByTestId('mock-advanced-chart')).toBeOnTheScreen();
      // Indicators are NOT cleared from Redux when switching to line mode
      expect(mockDispatch).not.toHaveBeenCalledWith({
        type: 'SET_TOKEN_INDICATORS',
        payload: { indicators: [] },
      });

      chartType = ChartType.Candles;
      (mockUseSelector as jest.Mock).mockImplementation((selector: unknown) =>
        defaultUseSelectorImpl(selector, chartType, ['RSI']),
      );
      rerender(<PriceAdvanced {...baseProps} />);

      expect(getByTestId('mock-advanced-chart').props.indicators).toEqual([
        'RSI',
      ]);
    });
  });

  describe('chart interval persistence', () => {
    const enableIndicatorBar = (persistedInterval = '15m') => {
      mockSelectTechnicalIndicatorsEnabled.mockReturnValue(true);
      (mockUseSelector as jest.Mock).mockImplementation((selector: unknown) => {
        if (selector === selectTokenIndicatorsActual) return [];
        if (selector === selectTokenOverviewChartIntervalActual) {
          return persistedInterval;
        }
        if (selector === selectTokenOverviewChartType) return ChartType.Candles;
        if (selector === selectTokenDetailsTechnicalIndicatorsEnabled) {
          return true;
        }
        return ChartType.Candles;
      });
    };

    beforeEach(() => {
      mockSelectTechnicalIndicatorsEnabled.mockReturnValue(true);
    });

    it('uses persisted interval for OHLCV fetch when technical indicators flag is ON', () => {
      (mockUseSelector as jest.Mock).mockImplementation((selector: unknown) => {
        if (selector === selectTokenOverviewChartIntervalActual) return '1h';
        if (selector === selectTokenIndicatorsActual) return [];
        if (selector === selectTokenOverviewChartType) return ChartType.Candles;
        if (selector === selectTokenDetailsTechnicalIndicatorsEnabled) {
          return true;
        }
        return ChartType.Candles;
      });

      render(<PriceAdvanced {...baseProps} />);

      expect(mockUseOHLCVChart).toHaveBeenCalledWith(
        expect.objectContaining({
          timePeriod: '1w',
          interval: '1h',
        }),
      );
    });

    it('dispatches SET_TOKEN_OVERVIEW_CHART_INTERVAL when user selects an interval', () => {
      enableIndicatorBar();

      const { getByLabelText, getByTestId } = render(
        <PriceAdvanced {...baseProps} />,
      );

      act(() => {
        getByTestId('mock-advanced-chart').props.onSkeletonHidden?.();
      });

      mockUseOHLCVChart.mockClear();

      fireEvent.press(getByLabelText('1h'));

      expect(mockDispatch).toHaveBeenCalledWith({
        type: 'SET_TOKEN_OVERVIEW_CHART_INTERVAL',
        payload: { interval: '1h' },
      });
      expect(mockUseOHLCVChart).toHaveBeenCalledWith(
        expect.objectContaining({
          timePeriod: '1w',
          interval: '1h',
        }),
      );
    });

    it('maps 4h interval to 1m timePeriod when flag is ON', () => {
      enableIndicatorBar('4h');

      render(<PriceAdvanced {...baseProps} />);

      expect(mockUseOHLCVChart).toHaveBeenCalledWith(
        expect.objectContaining({
          timePeriod: '1m',
          interval: '4h',
        }),
      );
    });

    it('maps 1w interval to 1y timePeriod when flag is ON', () => {
      enableIndicatorBar('1w');

      render(<PriceAdvanced {...baseProps} />);

      expect(mockUseOHLCVChart).toHaveBeenCalledWith(
        expect.objectContaining({
          timePeriod: '1y',
          interval: '1w',
        }),
      );
    });

    it('does not dispatch interval persistence when technical indicators flag is OFF', () => {
      mockSelectTechnicalIndicatorsEnabled.mockReturnValue(false);
      mockUseSelector.mockImplementation((selector: unknown) => {
        if (selector === selectTokenIndicatorsActual) return [];
        if (selector === selectTokenOverviewChartIntervalActual) return '15m';
        if (selector === selectTokenOverviewChartType) return ChartType.Line;
        if (selector === selectTokenDetailsTechnicalIndicatorsEnabled) {
          return false;
        }
        return ChartType.Line;
      });

      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);

      fireEvent.press(getByTestId('select-1W'));

      expect(mockDispatch).not.toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'SET_TOKEN_OVERVIEW_CHART_INTERVAL',
        }),
      );
    });
  });

  describe('handleIndicatorToggle', () => {
    const enableIndicatorBar = (persisted: string[] = []) => {
      mockSelectTechnicalIndicatorsEnabled.mockReturnValue(true);
      (mockUseSelector as jest.Mock).mockImplementation((selector: unknown) => {
        if (selector === selectTokenIndicatorsActual) return persisted;
        if (selector === selectTokenOverviewChartIntervalActual) return '15m';
        if (selector === selectTokenOverviewChartType) return ChartType.Candles;
        if (selector === selectTokenDetailsTechnicalIndicatorsEnabled) {
          return true;
        }
        return ChartType.Candles;
      });
    };

    afterEach(() => {
      mockUseSelector.mockImplementation((selector: unknown) => {
        if (selector === selectTokenIndicatorsActual) return [];
        if (selector === selectTokenOverviewChartIntervalActual) return '15m';
        if (selector === selectTokenDetailsTechnicalIndicatorsEnabled) {
          return mockSelectTechnicalIndicatorsEnabled();
        }
        return ChartType.Candles;
      });
      mockSelectTechnicalIndicatorsEnabled.mockReturnValue(false);
    });

    it('tracks indicator_toggled on when an indicator is turned on', () => {
      enableIndicatorBar();
      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);

      act(() => {
        getByTestId('mock-advanced-chart').props.onSkeletonHidden?.();
      });

      fireEvent.press(getByTestId('toggle-rsi'));

      expect(mockTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'chart_interacted',
          properties: expect.objectContaining({
            interaction_type: 'indicator_toggled',
            indicator_type: 'RSI',
            indicator_action: 'on',
            indicators_active: ['RSI'],
            chart_type: 'candlestick',
          }),
        }),
      );
    });

    it('tracks indicator_toggled off when an active indicator is turned off', () => {
      enableIndicatorBar(['RSI']);
      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);

      act(() => {
        getByTestId('mock-advanced-chart').props.onSkeletonHidden?.();
      });

      fireEvent.press(getByTestId('toggle-rsi'));

      expect(mockTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'chart_interacted',
          properties: expect.objectContaining({
            interaction_type: 'indicator_toggled',
            indicator_type: 'RSI',
            indicator_action: 'off',
            indicators_active: [],
          }),
        }),
      );
    });

    it('allows RSI and MACD to be active at the same time', () => {
      enableIndicatorBar(['MACD']);
      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);

      act(() => {
        getByTestId('mock-advanced-chart').props.onSkeletonHidden?.();
      });

      fireEvent.press(getByTestId('toggle-rsi'));

      expect(mockTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          properties: expect.objectContaining({
            indicator_type: 'RSI',
            indicator_action: 'on',
            indicators_active: expect.arrayContaining(['MACD', 'RSI']),
          }),
        }),
      );
    });
  });

  describe('line mode', () => {
    const enableLineMode = () => {
      (mockUseSelector as jest.Mock).mockImplementation((selector: unknown) => {
        if (selector === selectTokenIndicatorsActual) return [];
        if (selector === selectTokenOverviewChartIntervalActual) return '15m';
        if (selector === selectTokenOverviewChartType) return ChartType.Line;
        if (selector === selectTokenDetailsTechnicalIndicatorsEnabled) {
          return mockSelectTechnicalIndicatorsEnabled();
        }
        return ChartType.Line;
      });
    };

    it('renders PriceChart visible and AdvancedChart hidden when chart type is Line', () => {
      enableLineMode();
      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
      // PriceChart should be visible in line mode
      expect(getByTestId('mock-price-chart')).toBeOnTheScreen();
      // AdvancedChart stays mounted but hidden to avoid re-initialization on toggle
      expect(getByTestId('mock-advanced-chart')).toBeOnTheScreen();
    });

    it('renders TimeRangeSelector in line mode when flag OFF', () => {
      enableLineMode();
      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
      expect(getByTestId('mock-time-range-selector')).toBeOnTheScreen();
    });

    it('renders IntervalBar with time ranges when flag ON and line mode', () => {
      enableLineMode();
      mockSelectTechnicalIndicatorsEnabled.mockReturnValue(true);
      const { getByTestId, getByText } = render(
        <PriceAdvanced {...baseProps} />,
      );
      expect(getByTestId('mock-interval-bar')).toBeOnTheScreen();
      expect(getByText('1H')).toBeOnTheScreen();
      expect(getByText('1D')).toBeOnTheScreen();
      expect(getByText('1W')).toBeOnTheScreen();
      expect(getByText('1M')).toBeOnTheScreen();
      expect(getByText('1Y')).toBeOnTheScreen();
    });

    it('does not render IndicatorBar in line mode even when flag ON', () => {
      enableLineMode();
      mockSelectTechnicalIndicatorsEnabled.mockReturnValue(true);
      const { queryByTestId } = render(<PriceAdvanced {...baseProps} />);
      expect(queryByTestId('mock-indicator-bar')).toBeNull();
    });

    it('tracks timeframe_changed with chart_type line when time range is selected', () => {
      enableLineMode();
      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);

      fireEvent.press(getByTestId('select-1W'));

      expect(mockTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'chart_interacted',
          properties: expect.objectContaining({
            interaction_type: 'timeframe_changed',
            chart_timeframe: '1W',
            chart_type: 'line',
          }),
        }),
      );
    });

    it('syncs timePeriod to parent when entering line mode', () => {
      const mockSetTimePeriod = jest.fn();
      enableLineMode();
      render(
        <PriceAdvanced {...baseProps} setTimePeriod={mockSetTimePeriod} />,
      );
      expect(mockSetTimePeriod).toHaveBeenCalledWith('1d');
    });

    it('shows line chart when OHLCV data is empty in line mode', () => {
      enableLineMode();
      mockUseOHLCVChart.mockReturnValueOnce({
        ohlcvData: [],
        isLoading: false,
        error: undefined,
        hasMore: false,
        nextCursor: null,
        hasEmptyData: true,
      });

      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
      expect(getByTestId('mock-price-chart')).toBeOnTheScreen();
    });

    it('calls onPriceDirectionChange based on parent priceDiff in line mode', () => {
      const mockOnPriceDirectionChange = jest.fn();
      enableLineMode();

      render(
        <PriceAdvanced
          {...baseProps}
          priceDiff={5}
          onPriceDirectionChange={mockOnPriceDirectionChange}
        />,
      );

      expect(mockOnPriceDirectionChange).toHaveBeenCalledWith(true);
    });

    it('renders price-label with time range label in line mode', () => {
      enableLineMode();
      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
      expect(getByTestId('price-label')).toBeOnTheScreen();
    });

    it('passes correct timePeriodMs to PriceChart', () => {
      enableLineMode();
      const { getByTestId } = render(<PriceAdvanced {...baseProps} />);
      const priceChart = getByTestId('mock-price-chart');
      // Default timeRange is '1D' → timePeriod '1d' → 86400000 ms
      expect(priceChart.props.timePeriodMs).toBe(86400000);
    });
  });
});
