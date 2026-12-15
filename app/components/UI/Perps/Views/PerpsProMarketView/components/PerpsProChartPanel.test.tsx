import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import {
  Box,
  ButtonIcon,
  ButtonIconSize,
  FilterButtonVariant,
  TextVariant,
} from '@metamask/design-system-react-native';
import {
  CandlePeriod,
  type CandleData,
  type Position,
} from '@metamask/perps-controller';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '@metamask/perps-controller/constants';
import type { PerpsAdvancedChartProps } from '../../../components/PerpsAdvancedChart/PerpsAdvancedChart';
import { CandlePeriodSelector as PerpsCandlePeriodSelector } from '../../../../Charts/CandlePeriodSelector';
import type { PerpsChartFullscreenModalProps } from '../../../components/PerpsChartFullscreenModal/PerpsChartFullscreenModal';
import type { OhlcData } from '../../../components/TradingViewChart';
import { PerpsProMarketViewSelectorsIDs } from '../../../Perps.testIds';
import { playSelection } from '../../../../../../util/haptics';
import PerpsProChartPanel from './PerpsProChartPanel';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import Routes from '../../../../../../constants/navigation/Routes';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: jest.fn().mockReturnValue({
    navigate: jest.fn(),
    replace: jest.fn(),
    goBack: jest.fn(),
  }),
}));

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(() => false),
}));

jest.mock('../../../../../../util/haptics');

interface MockLivePriceHeaderProps {
  currentPrice: number;
  testIDPrice?: string;
  testIDChange?: string;
}

interface MockTradingViewChartProps {
  candleData?: CandleData | null;
  visibleCandleCount?: number;
  tpslLines?: {
    currentPrice?: string;
  };
  onOhlcDataChange?: (data: OhlcData | null) => void;
  testID?: string;
}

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

const MOCK_POSITION: Position = {
  symbol: 'BTC',
  size: '1',
  entryPrice: '50000',
  positionValue: '50000',
  unrealizedPnl: '500',
  marginUsed: '5000',
  leverage: { type: 'isolated', value: 10 },
  liquidationPrice: '45000',
  maxLeverage: 40,
  returnOnEquity: '10',
  cumulativeFunding: { allTime: '0', sinceChange: '0', sinceOpen: '0' },
  takeProfitPrice: '55000',
  stopLossPrice: '47000',
  takeProfitCount: 1,
  stopLossCount: 1,
};

const mockTrack = jest.fn();
const mockOnCandlePeriodChange = jest.fn();
const mockOnMorePress = jest.fn();
const mockOnChartError = jest.fn();
const mockFetchMoreHistory = jest.fn();
const mockAdvancedChartMounted = jest.fn();
const mockAdvancedChartUnmounted = jest.fn();
const mockLightweightChartMounted = jest.fn();
const mockLightweightChartUnmounted = jest.fn();
const mockPerpsAdvancedChart = jest.fn((_props: PerpsAdvancedChartProps) => (
  <Box testID="mock-perps-advanced-chart" />
));
const mockTradingViewChart = jest.fn((props: MockTradingViewChartProps) => (
  <Box testID={props.testID ?? 'mock-trading-view-chart'} />
));
const mockLivePriceHeader = jest.fn(
  ({ currentPrice, testIDPrice, testIDChange }: MockLivePriceHeaderProps) => (
    <>
      <Box testID={testIDPrice} accessibilityLabel={String(currentPrice)} />
      <Box testID={testIDChange} />
    </>
  ),
);
const mockFullscreenModal = jest.fn(
  ({ isVisible }: PerpsChartFullscreenModalProps) =>
    isVisible ? <Box testID="mock-perps-fullscreen-chart" /> : null,
);
const mockPerpsOHLCVBar = ({ testID }: { testID?: string }) => (
  <Box testID={testID} />
);
const mockPerpsPriceDeviationWarning = ({ testID }: { testID?: string }) => (
  <Box testID={testID} />
);
const mockUsePerpsLiveCandles = jest.fn();
const mockUsePerpsLiveOrders = jest.fn();
const mockUseHasExistingPosition = jest.fn();
const mockUsePerpsMarketData = jest.fn();
const mockUsePriceDeviation = jest.fn();
const mockSetChartExpanded = jest.fn();
const mockUsePerpsProChartExpanded = jest.fn();
let mockVisibleCandleCount = 30;
const mockOnVisibleCandleCountChange = jest.fn((count: number) => {
  mockVisibleCandleCount = count;
});

jest.mock('../../../hooks/usePerpsEventTracking', () => ({
  usePerpsEventTracking: () => ({ track: mockTrack }),
}));

jest.mock('../../../hooks/usePerpsProChartExpanded', () => ({
  usePerpsProChartExpanded: () => mockUsePerpsProChartExpanded(),
}));

jest.mock('../../../hooks/usePerpsVisibleCandleCount', () => ({
  usePerpsVisibleCandleCount: () => ({
    visibleCandleCount: mockVisibleCandleCount,
    onVisibleCandleCountChange: mockOnVisibleCandleCountChange,
  }),
}));

jest.mock('../../../hooks/stream/usePerpsLiveCandles', () => ({
  usePerpsLiveCandles: (params: unknown) => mockUsePerpsLiveCandles(params),
}));

jest.mock('../../../hooks/stream/usePerpsLiveOrders', () => ({
  usePerpsLiveOrders: (params: unknown) => mockUsePerpsLiveOrders(params),
}));

jest.mock('../../../hooks/useHasExistingPosition', () => ({
  useHasExistingPosition: (params: unknown) =>
    mockUseHasExistingPosition(params),
}));

jest.mock('../../../hooks/useIsPriceDeviatedAboveThreshold', () => ({
  useIsPriceDeviatedAboveThreshold: (symbol: string) =>
    mockUsePriceDeviation(symbol),
}));

jest.mock('../../../hooks', () => ({
  usePerpsMarketData: (params: unknown) => mockUsePerpsMarketData(params),
}));

jest.mock('../../../components/PerpsAdvancedChart/PerpsAdvancedChart', () => ({
  __esModule: true,
  default: (props: PerpsAdvancedChartProps) => {
    const ReactActual = jest.requireActual('react');
    ReactActual.useEffect(() => {
      mockAdvancedChartMounted();
      return mockAdvancedChartUnmounted;
    }, []);
    return mockPerpsAdvancedChart(props);
  },
}));

jest.mock('../../../components/TradingViewChart', () => ({
  __esModule: true,
  default: (props: MockTradingViewChartProps) => {
    const ReactActual = jest.requireActual('react');
    ReactActual.useEffect(() => {
      mockLightweightChartMounted();
      return mockLightweightChartUnmounted;
    }, []);
    return mockTradingViewChart(props);
  },
}));

jest.mock('../../../components/LivePriceDisplay/LivePriceHeader', () => ({
  __esModule: true,
  default: (props: MockLivePriceHeaderProps) => mockLivePriceHeader(props),
}));

jest.mock(
  '../../../components/PerpsChartFullscreenModal/PerpsChartFullscreenModal',
  () => ({
    __esModule: true,
    default: (props: PerpsChartFullscreenModalProps) =>
      mockFullscreenModal(props),
  }),
);

jest.mock('../../../components/PerpsOHLCVBar', () => ({
  __esModule: true,
  default: (props: { testID?: string }) => mockPerpsOHLCVBar(props),
}));

jest.mock('../../../components/PerpsPriceDeviationWarning', () => ({
  __esModule: true,
  default: (props: { testID?: string }) =>
    mockPerpsPriceDeviationWarning(props),
}));

const getLastAdvancedChartProps = () => {
  const lastCall = mockPerpsAdvancedChart.mock.calls.at(-1);
  if (!lastCall) {
    throw new Error('PerpsAdvancedChart was not rendered');
  }
  return lastCall[0];
};

const getLastLightweightChartProps = () => {
  const lastCall = mockTradingViewChart.mock.calls.at(-1);
  if (!lastCall) {
    throw new Error('TradingViewChart was not rendered');
  }
  return lastCall[0];
};

const getLastFullscreenModalProps = () => {
  const lastCall = mockFullscreenModal.mock.calls.at(-1);
  if (!lastCall) {
    throw new Error('PerpsChartFullscreenModal was not rendered');
  }
  return lastCall[0];
};

type PerpsProChartPanelProps = React.ComponentProps<typeof PerpsProChartPanel>;

const renderChartPanel = (overrides: Partial<PerpsProChartPanelProps> = {}) =>
  render(
    <PerpsProChartPanel
      symbol="BTC"
      selectedCandlePeriod={CandlePeriod.FifteenMinutes}
      isAdvancedChartEnabled
      configuredChartLibrary={PERPS_EVENT_VALUE.CHART_LIBRARY.ADVANCED}
      effectiveChartLibrary={PERPS_EVENT_VALUE.CHART_LIBRARY.ADVANCED}
      marketContextKey="testnet|hyperliquid|1"
      chartContextKey="chart-key"
      isMarketContextReady
      onCandlePeriodChange={mockOnCandlePeriodChange}
      onMorePress={mockOnMorePress}
      onChartError={mockOnChartError}
      currentPrice={50500}
      {...overrides}
    />,
  );

describe('PerpsProChartPanel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockVisibleCandleCount = 30;
    jest.mocked(playSelection).mockClear();
    mockUsePerpsLiveCandles.mockReturnValue({
      candleData: MOCK_CANDLE_DATA,
      isLoading: false,
      hasHistoricalData: true,
      fetchMoreHistory: mockFetchMoreHistory,
      deliveryRevision: 0,
    });
    mockUsePerpsLiveOrders.mockReturnValue({
      orders: [],
      isInitialLoading: false,
    });
    mockUseHasExistingPosition.mockReturnValue({
      existingPosition: null,
    });
    mockUsePerpsMarketData.mockReturnValue({
      marketData: { name: 'BTC', szDecimals: 2 },
    });
    mockUsePriceDeviation.mockReturnValue({
      isDeviatedAboveThreshold: false,
      isLoading: false,
    });
    mockUsePerpsProChartExpanded.mockReturnValue({
      isChartExpanded: true,
      setChartExpanded: mockSetChartExpanded,
    });
  });

  it('forwards fresh Lightweight delivery revisions', () => {
    const onFreshDelivery = jest.fn();
    const props = {
      isAdvancedChartEnabled: false,
      configuredChartLibrary: PERPS_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT,
      effectiveChartLibrary: PERPS_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT,
      onFreshDelivery,
    };
    const { rerender } = renderChartPanel(props);

    mockUsePerpsLiveCandles.mockReturnValue({
      candleData: MOCK_CANDLE_DATA,
      isLoading: false,
      hasHistoricalData: true,
      fetchMoreHistory: mockFetchMoreHistory,
      deliveryRevision: 1,
    });
    rerender(
      <PerpsProChartPanel
        symbol="BTC"
        selectedCandlePeriod={CandlePeriod.FifteenMinutes}
        marketContextKey="testnet|hyperliquid|1"
        chartContextKey="chart-key"
        isMarketContextReady
        onCandlePeriodChange={mockOnCandlePeriodChange}
        onMorePress={mockOnMorePress}
        onChartError={mockOnChartError}
        currentPrice={50500}
        {...props}
      />,
    );

    expect(onFreshDelivery).toHaveBeenCalledTimes(1);
  });

  it('passes resting BTC limit orders to the Advanced Chart', () => {
    mockUsePerpsLiveOrders.mockReturnValue({
      orders: [
        {
          orderId: 'btc-limit',
          symbol: 'BTC',
          side: 'buy',
          orderType: 'limit',
          size: '0.001',
          originalSize: '0.001',
          price: '50000',
          filledSize: '0',
          remainingSize: '0.001',
          status: 'open',
          timestamp: 1,
          reduceOnly: false,
          isTrigger: false,
        },
      ],
      isInitialLoading: false,
    });

    renderChartPanel();

    expect(mockPerpsAdvancedChart).toHaveBeenCalledWith(
      expect.objectContaining({
        tpslLines: expect.objectContaining({
          limitOrders: [{ id: 'btc-limit', price: '50000', side: 'buy' }],
        }),
      }),
    );
  });

  it('scopes the position, orders and fullscreen chart to the market exchange', () => {
    mockUsePerpsLiveOrders.mockReturnValue({
      orders: [
        {
          orderId: 'hl-limit',
          symbol: 'BTC',
          providerId: 'hyperliquid',
          side: 'buy',
          orderType: 'limit',
          size: '0.001',
          originalSize: '0.001',
          price: '50000',
          filledSize: '0',
          remainingSize: '0.001',
          status: 'open',
          timestamp: 1,
          reduceOnly: false,
          isTrigger: false,
        },
        {
          orderId: 'lighter-limit',
          symbol: 'BTC',
          providerId: 'lighter',
          side: 'sell',
          orderType: 'limit',
          size: '0.001',
          originalSize: '0.001',
          price: '60000',
          filledSize: '0',
          remainingSize: '0.001',
          status: 'open',
          timestamp: 2,
          reduceOnly: false,
          isTrigger: false,
        },
      ],
      isInitialLoading: false,
    });

    renderChartPanel({ providerId: 'lighter' });

    expect(mockUseHasExistingPosition).toHaveBeenLastCalledWith(
      expect.objectContaining({ asset: 'BTC', providerId: 'lighter' }),
    );
    expect(mockPerpsAdvancedChart).toHaveBeenLastCalledWith(
      expect.objectContaining({
        tpslLines: expect.objectContaining({
          limitOrders: [{ id: 'lighter-limit', price: '60000', side: 'sell' }],
        }),
      }),
    );
    expect(getLastFullscreenModalProps().providerId).toBe('lighter');
  });

  it('asks the Advanced Chart to render the indicator bar', () => {
    renderChartPanel();

    expect(mockPerpsAdvancedChart).toHaveBeenCalledWith(
      expect.objectContaining({ showIndicatorBar: true }),
    );
  });

  it('omits limitOrders on the Advanced Chart when live orders are empty', () => {
    renderChartPanel();

    expect(getLastAdvancedChartProps().tpslLines?.limitOrders).toBeUndefined();
  });

  it('keeps the same limitOrders array when only currentPrice changes', () => {
    mockUsePerpsLiveOrders.mockReturnValue({
      orders: [
        {
          orderId: 'btc-limit',
          symbol: 'BTC',
          side: 'buy',
          orderType: 'limit',
          size: '0.001',
          originalSize: '0.001',
          price: '50000',
          filledSize: '0',
          remainingSize: '0.001',
          status: 'open',
          timestamp: 1,
          reduceOnly: false,
          isTrigger: false,
        },
      ],
      isInitialLoading: false,
    });

    const view = renderChartPanel({ currentPrice: 50500 });
    const initialLimitOrders =
      getLastAdvancedChartProps().tpslLines?.limitOrders;

    view.rerender(
      <PerpsProChartPanel
        symbol="BTC"
        selectedCandlePeriod={CandlePeriod.FifteenMinutes}
        isAdvancedChartEnabled
        configuredChartLibrary={PERPS_EVENT_VALUE.CHART_LIBRARY.ADVANCED}
        effectiveChartLibrary={PERPS_EVENT_VALUE.CHART_LIBRARY.ADVANCED}
        marketContextKey="testnet|hyperliquid|1"
        chartContextKey="chart-key"
        isMarketContextReady
        onCandlePeriodChange={mockOnCandlePeriodChange}
        onMorePress={mockOnMorePress}
        onChartError={mockOnChartError}
        currentPrice={51000}
      />,
    );

    expect(getLastAdvancedChartProps().tpslLines?.limitOrders).toBe(
      initialLimitOrders,
    );
  });

  it('renders the Advanced Chart path when its feature flag is enabled', () => {
    renderChartPanel();

    expect(screen.getByTestId('mock-perps-advanced-chart')).toBeOnTheScreen();
    expect(mockPerpsAdvancedChart).toHaveBeenCalledWith(
      expect.objectContaining({
        symbol: 'BTC',
        interval: CandlePeriod.FifteenMinutes,
        fallbackCandleData: MOCK_CANDLE_DATA,
      }),
    );
  });

  it('keeps the 288px chart height so the panel sizes to its content', () => {
    renderChartPanel();

    expect(mockPerpsAdvancedChart).toHaveBeenCalledWith(
      expect.objectContaining({ height: 288 }),
    );
  });

  it('reports the market summary height for the header crossfade', () => {
    const onSummaryLayout = jest.fn();

    renderChartPanel({ onSummaryLayout });

    fireEvent(
      screen.getByTestId(PerpsProMarketViewSelectorsIDs.MARKET_SUMMARY),
      'layout',
      {
        nativeEvent: { layout: { height: 96, width: 390, x: 0, y: 0 } },
      },
    );

    expect(onSummaryLayout).toHaveBeenCalledWith(
      expect.objectContaining({
        nativeEvent: expect.objectContaining({
          layout: expect.objectContaining({ height: 96 }),
        }),
      }),
    );
  });

  it('renders the Lightweight Chart path when its feature flag is disabled', () => {
    renderChartPanel({ isAdvancedChartEnabled: false });

    expect(
      screen.getByTestId(PerpsProMarketViewSelectorsIDs.CHART_LIGHTWEIGHT),
    ).toBeOnTheScreen();
  });

  it('renders a skeleton while Lightweight candle history is unavailable', () => {
    mockUsePerpsLiveCandles.mockReturnValue({
      candleData: null,
      isLoading: true,
      hasHistoricalData: false,
      fetchMoreHistory: mockFetchMoreHistory,
    });

    renderChartPanel({ isAdvancedChartEnabled: false });

    const skeleton = screen.getByTestId(
      PerpsProMarketViewSelectorsIDs.CHART_SKELETON,
    );

    expect(skeleton).toBeOnTheScreen();
    expect(skeleton.props.width).toBeUndefined();
    expect(StyleSheet.flatten(skeleton.props.style).height).toBe(288);
    expect(
      screen.getByTestId(
        `${PerpsProMarketViewSelectorsIDs.CHART_SKELETON}-candle-0`,
      ),
    ).toBeOnTheScreen();
  });

  it('renders the configured Pro candle periods', () => {
    renderChartPanel();

    expect(screen.getByText('1m')).toBeOnTheScreen();
    expect(screen.getByText('5m')).toBeOnTheScreen();
    expect(screen.getByText('15m')).toBeOnTheScreen();
    expect(screen.getByText('1h')).toBeOnTheScreen();
    expect(screen.getByText('1d')).toBeOnTheScreen();
  });

  it('spreads the configured Pro candle periods across the chart nav width', () => {
    renderChartPanel();

    const selector = screen.UNSAFE_getByType(PerpsCandlePeriodSelector);

    expect(selector.props.fillWidth).toBe(true);
    expect(selector.props.groupClassName).toBe('gap-2');
  });

  it('separates the candle periods from the fullscreen button by 24px', () => {
    renderChartPanel();

    const chartNavRow = screen.getByTestId(
      PerpsProMarketViewSelectorsIDs.CHART_NAV,
    );

    expect(StyleSheet.flatten(chartNavRow?.props.style)).toMatchObject({
      flexDirection: 'row',
      gap: 24,
    });
  });

  it('uses the Figma candle-period appearance', () => {
    renderChartPanel();

    const selector = screen.UNSAFE_getByType(PerpsCandlePeriodSelector);

    const fullscreenButton = screen
      .UNSAFE_getAllByType(ButtonIcon)
      .find(
        (button) =>
          button.props.testID ===
          PerpsProMarketViewSelectorsIDs.CHART_FULLSCREEN_BUTTON,
      );

    expect(selector.props.filterVariant).toBe(FilterButtonVariant.Secondary);
    expect(selector.props.periodButtonClassName).toBe('h-8 rounded-lg px-1');
    expect(selector.props.moreButtonClassName).toBe('h-8 rounded-lg px-1');
    expect(selector.props.textVariant).toBe(TextVariant.BodySm);
    expect(fullscreenButton?.props.size).toBe(ButtonIconSize.Sm);
  });

  it('forwards a selected Pro candle period', () => {
    renderChartPanel();

    fireEvent.press(screen.getByText('1h'));

    expect(mockOnCandlePeriodChange).toHaveBeenCalledWith(CandlePeriod.OneHour);
  });

  it('requests the More candle periods sheet', () => {
    renderChartPanel();

    fireEvent.press(
      screen.getByTestId(
        `${PerpsProMarketViewSelectorsIDs.CHART_PERIOD_SELECTOR}-more-button`,
      ),
    );

    expect(mockOnMorePress).toHaveBeenCalledTimes(1);
  });

  it('opens the existing fullscreen chart modal', () => {
    renderChartPanel();

    fireEvent.press(
      screen.getByTestId(
        PerpsProMarketViewSelectorsIDs.CHART_FULLSCREEN_BUTTON,
      ),
    );

    expect(screen.getByTestId('mock-perps-fullscreen-chart')).toBeOnTheScreen();
  });

  it('closes the existing fullscreen chart modal', () => {
    renderChartPanel();
    fireEvent.press(
      screen.getByTestId(
        PerpsProMarketViewSelectorsIDs.CHART_FULLSCREEN_BUTTON,
      ),
    );
    const fullscreenModalProps = getLastFullscreenModalProps();

    act(() => {
      fullscreenModalProps.onClose();
    });

    expect(
      screen.queryByTestId('mock-perps-fullscreen-chart'),
    ).not.toBeOnTheScreen();
  });

  it('passes szDecimals to the Advanced Chart when market data matches the symbol', () => {
    renderChartPanel();

    expect(getLastAdvancedChartProps().szDecimals).toBe(2);
  });

  it('omits szDecimals when market data belongs to a different symbol', () => {
    mockUsePerpsMarketData.mockReturnValue({
      marketData: { name: 'ETH', szDecimals: 4 },
    });

    renderChartPanel();

    expect(getLastAdvancedChartProps().szDecimals).toBeUndefined();
  });

  it('remounts the inline Advanced Chart with the fullscreen viewport on close', () => {
    renderChartPanel();
    expect(mockAdvancedChartMounted).toHaveBeenCalledTimes(1);

    fireEvent.press(
      screen.getByTestId(
        PerpsProMarketViewSelectorsIDs.CHART_FULLSCREEN_BUTTON,
      ),
    );
    act(() => {
      getLastFullscreenModalProps().onVisibleCandleCountChange?.(80);
      getLastFullscreenModalProps().onClose();
    });

    expect(mockAdvancedChartUnmounted).toHaveBeenCalledTimes(1);
    expect(mockAdvancedChartMounted).toHaveBeenCalledTimes(2);
    expect(getLastAdvancedChartProps().visibleCandleCount).toBe(80);
  });

  it('remounts the inline Lightweight Chart with the fullscreen viewport on close', () => {
    renderChartPanel({
      isAdvancedChartEnabled: false,
      configuredChartLibrary: PERPS_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT,
      effectiveChartLibrary: PERPS_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT,
    });
    expect(mockLightweightChartMounted).toHaveBeenCalledTimes(1);

    fireEvent.press(
      screen.getByTestId(
        PerpsProMarketViewSelectorsIDs.CHART_FULLSCREEN_BUTTON,
      ),
    );
    act(() => {
      getLastFullscreenModalProps().onVisibleCandleCountChange?.(80);
      getLastFullscreenModalProps().onClose();
    });

    expect(mockLightweightChartUnmounted).toHaveBeenCalledTimes(1);
    expect(mockLightweightChartMounted).toHaveBeenCalledTimes(2);
    expect(getLastLightweightChartProps().visibleCandleCount).toBe(80);
  });

  it('renders the provided currentPrice in the market summary', () => {
    renderChartPanel({ currentPrice: 50500 });

    expect(mockLivePriceHeader).toHaveBeenLastCalledWith(
      expect.objectContaining({ currentPrice: 50500 }),
    );
  });

  it('updates the market summary when the parent currentPrice changes', () => {
    const view = renderChartPanel({ currentPrice: 50500 });

    view.rerender(
      <PerpsProChartPanel
        symbol="BTC"
        selectedCandlePeriod={CandlePeriod.FifteenMinutes}
        isAdvancedChartEnabled
        configuredChartLibrary={PERPS_EVENT_VALUE.CHART_LIBRARY.ADVANCED}
        effectiveChartLibrary={PERPS_EVENT_VALUE.CHART_LIBRARY.ADVANCED}
        marketContextKey="testnet|hyperliquid|1"
        chartContextKey="chart-key"
        isMarketContextReady
        onCandlePeriodChange={mockOnCandlePeriodChange}
        onMorePress={mockOnMorePress}
        onChartError={mockOnChartError}
        currentPrice={51000}
      />,
    );

    expect(mockLivePriceHeader).toHaveBeenLastCalledWith(
      expect.objectContaining({ currentPrice: 51000 }),
    );
  });

  it('reports Advanced Chart resolution with the configured chart context', () => {
    const onResolvedStateChange = jest.fn();
    renderChartPanel({ onResolvedStateChange });
    onResolvedStateChange.mockClear();

    act(() => {
      getLastAdvancedChartProps().onResolved?.(
        `BTC|${CandlePeriod.FifteenMinutes}`,
        'empty',
      );
    });

    expect(onResolvedStateChange).toHaveBeenCalledWith(
      'BTC',
      'empty',
      'chart-key',
    );
  });

  it('renders and resolves an empty Lightweight chart', () => {
    mockUsePerpsLiveCandles.mockReturnValue({
      candleData: {
        symbol: 'BTC',
        interval: CandlePeriod.FifteenMinutes,
        candles: [],
      },
      isLoading: false,
      hasHistoricalData: false,
      fetchMoreHistory: mockFetchMoreHistory,
    });
    const onResolvedStateChange = jest.fn();

    renderChartPanel({
      isAdvancedChartEnabled: false,
      configuredChartLibrary: PERPS_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT,
      effectiveChartLibrary: PERPS_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT,
      onResolvedStateChange,
    });

    expect(
      screen.getByTestId(PerpsProMarketViewSelectorsIDs.CHART_LIGHTWEIGHT),
    ).toBeOnTheScreen();
    expect(onResolvedStateChange).toHaveBeenCalledWith(
      'BTC',
      'empty',
      'chart-key',
    );
  });

  it('streams candles and the chart for the market exchange', () => {
    renderChartPanel({ providerId: 'lighter' });

    expect(mockUsePerpsLiveCandles).toHaveBeenLastCalledWith(
      expect.objectContaining({ symbol: 'BTC', providerId: 'lighter' }),
    );
    expect(mockPerpsAdvancedChart).toHaveBeenLastCalledWith(
      expect.objectContaining({ providerId: 'lighter' }),
    );
  });

  it('remounts the Advanced Chart when the exchange changes', () => {
    const view = renderChartPanel({ providerId: 'hyperliquid' });
    expect(mockAdvancedChartMounted).toHaveBeenCalledTimes(1);

    view.rerender(
      <PerpsProChartPanel
        symbol="BTC"
        providerId="lighter"
        selectedCandlePeriod={CandlePeriod.FifteenMinutes}
        isAdvancedChartEnabled
        configuredChartLibrary={PERPS_EVENT_VALUE.CHART_LIBRARY.ADVANCED}
        effectiveChartLibrary={PERPS_EVENT_VALUE.CHART_LIBRARY.ADVANCED}
        marketContextKey="testnet|hyperliquid|1"
        chartContextKey="chart-key"
        isMarketContextReady
        onCandlePeriodChange={mockOnCandlePeriodChange}
        onMorePress={mockOnMorePress}
        onChartError={mockOnChartError}
        currentPrice={50500}
      />,
    );

    expect(mockAdvancedChartUnmounted).toHaveBeenCalledTimes(1);
    expect(mockAdvancedChartMounted).toHaveBeenCalledTimes(2);
  });

  it('mounts Advanced Chart only after the market context is ready', () => {
    const view = renderChartPanel({ isMarketContextReady: false });

    expect(mockPerpsAdvancedChart).not.toHaveBeenCalled();
    expect(mockUsePerpsLiveCandles).toHaveBeenLastCalledWith(
      expect.objectContaining({ enabled: false }),
    );

    view.rerender(
      <PerpsProChartPanel
        symbol="BTC"
        selectedCandlePeriod={CandlePeriod.FifteenMinutes}
        isAdvancedChartEnabled
        configuredChartLibrary={PERPS_EVENT_VALUE.CHART_LIBRARY.ADVANCED}
        effectiveChartLibrary={PERPS_EVENT_VALUE.CHART_LIBRARY.ADVANCED}
        marketContextKey="testnet|hyperliquid|1"
        chartContextKey="chart-key"
        isMarketContextReady
        onCandlePeriodChange={mockOnCandlePeriodChange}
        onMorePress={mockOnMorePress}
        onChartError={mockOnChartError}
        currentPrice={50500}
      />,
    );

    expect(mockUsePerpsLiveCandles).toHaveBeenLastCalledWith(
      expect.objectContaining({ enabled: true }),
    );
    expect(mockPerpsAdvancedChart).toHaveBeenCalledTimes(1);
  });

  it('hides prior Lightweight candles and OHLC while context reconnects', () => {
    const view = renderChartPanel({
      isAdvancedChartEnabled: false,
      configuredChartLibrary: PERPS_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT,
      effectiveChartLibrary: PERPS_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT,
    });
    const tradingViewProps = mockTradingViewChart.mock.calls.at(-1)?.[0];

    act(() => {
      tradingViewProps?.onOhlcDataChange?.({
        open: '1',
        high: '2',
        low: '0.5',
        close: '1.5',
        volume: '10',
        time: 1,
      });
    });
    expect(
      screen.getByTestId(PerpsProMarketViewSelectorsIDs.CHART_OHLCV),
    ).toBeOnTheScreen();
    fireEvent.press(
      screen.getByTestId(
        PerpsProMarketViewSelectorsIDs.CHART_FULLSCREEN_BUTTON,
      ),
    );
    expect(screen.getByTestId('mock-perps-fullscreen-chart')).toBeOnTheScreen();

    view.rerender(
      <PerpsProChartPanel
        symbol="BTC"
        selectedCandlePeriod={CandlePeriod.FifteenMinutes}
        isAdvancedChartEnabled={false}
        configuredChartLibrary={PERPS_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT}
        effectiveChartLibrary={PERPS_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT}
        marketContextKey="mainnet|hyperliquid|1"
        chartContextKey="chart-key"
        isMarketContextReady={false}
        onCandlePeriodChange={mockOnCandlePeriodChange}
        onMorePress={mockOnMorePress}
        onChartError={mockOnChartError}
        currentPrice={50500}
      />,
    );

    expect(
      screen.queryByTestId(PerpsProMarketViewSelectorsIDs.CHART_LIGHTWEIGHT),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId(PerpsProMarketViewSelectorsIDs.CHART_OHLCV),
    ).not.toBeOnTheScreen();
    expect(
      screen.getByTestId(
        `${PerpsProMarketViewSelectorsIDs.CHART_SKELETON}-candle-0`,
      ),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId('mock-perps-fullscreen-chart'),
    ).not.toBeOnTheScreen();
  });

  it('resets chart readiness when the configured strategy changes', () => {
    const onResolvedStateChange = jest.fn();
    const view = renderChartPanel({ onResolvedStateChange });

    act(() => {
      getLastAdvancedChartProps().onResolved?.(
        `BTC|${CandlePeriod.FifteenMinutes}`,
        'content',
      );
    });
    onResolvedStateChange.mockClear();

    view.rerender(
      <PerpsProChartPanel
        symbol="BTC"
        selectedCandlePeriod={CandlePeriod.FifteenMinutes}
        isAdvancedChartEnabled={false}
        configuredChartLibrary={PERPS_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT}
        effectiveChartLibrary={PERPS_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT}
        marketContextKey="testnet|hyperliquid|1"
        chartContextKey="chart-key"
        isMarketContextReady
        onCandlePeriodChange={mockOnCandlePeriodChange}
        onMorePress={mockOnMorePress}
        onChartError={mockOnChartError}
        currentPrice={50500}
        onResolvedStateChange={onResolvedStateChange}
      />,
    );

    expect(onResolvedStateChange).toHaveBeenCalledWith(
      'BTC',
      'loading',
      'chart-key',
    );
  });

  it('reports loading again under the new key when the parent key changes', () => {
    const onResolvedStateChange = jest.fn();
    const view = renderChartPanel({
      onResolvedStateChange,
      providerId: 'hyperliquid',
      chartContextKey: 'BTC|hyperliquid',
    });
    onResolvedStateChange.mockClear();

    view.rerender(
      <PerpsProChartPanel
        symbol="BTC"
        providerId="lighter"
        selectedCandlePeriod={CandlePeriod.FifteenMinutes}
        isAdvancedChartEnabled
        configuredChartLibrary={PERPS_EVENT_VALUE.CHART_LIBRARY.ADVANCED}
        effectiveChartLibrary={PERPS_EVENT_VALUE.CHART_LIBRARY.ADVANCED}
        marketContextKey="testnet|hyperliquid|1"
        chartContextKey="BTC|lighter"
        isMarketContextReady
        onCandlePeriodChange={mockOnCandlePeriodChange}
        onMorePress={mockOnMorePress}
        onChartError={mockOnChartError}
        currentPrice={50500}
        onResolvedStateChange={onResolvedStateChange}
      />,
    );

    expect(onResolvedStateChange).toHaveBeenCalledWith(
      'BTC',
      'loading',
      'BTC|lighter',
    );
  });

  it('forwards Advanced Chart latest-bar close to the parent', () => {
    const onLatestPriceChange = jest.fn();
    renderChartPanel({ onLatestPriceChange });

    act(() => {
      getLastAdvancedChartProps().onLatestPriceChange?.(51000);
    });

    expect(onLatestPriceChange).toHaveBeenCalledWith(51000);
  });

  it('renders OHLCV values reported by the active chart', () => {
    const ohlcData: OhlcData = {
      time: 1700000000000,
      open: '50000',
      high: '51000',
      low: '49000',
      close: '50500',
      volume: '100',
    };
    renderChartPanel();

    act(() => {
      getLastAdvancedChartProps().onCrosshairDataChange?.(ohlcData);
    });

    expect(
      screen.getByTestId(PerpsProMarketViewSelectorsIDs.CHART_OHLCV),
    ).toBeOnTheScreen();
  });

  it('passes position overlays to the active chart', () => {
    mockUseHasExistingPosition.mockReturnValue({
      existingPosition: MOCK_POSITION,
    });

    renderChartPanel();

    expect(mockPerpsAdvancedChart).toHaveBeenCalledWith(
      expect.objectContaining({
        positionSize: '1',
        tpslLines: expect.objectContaining({
          entryPrice: '50000',
          takeProfitPrice: '55000',
          stopLossPrice: '47000',
          liquidationPrice: '45000',
        }),
      }),
    );
  });

  it('renders the price-deviation warning for a halted market', () => {
    mockUsePriceDeviation.mockReturnValue({
      isDeviatedAboveThreshold: true,
      isLoading: false,
    });

    renderChartPanel();

    expect(
      screen.getByTestId(
        PerpsProMarketViewSelectorsIDs.CHART_PRICE_DEVIATION_WARNING,
      ),
    ).toBeOnTheScreen();
  });

  it('forwards an Advanced Chart rendering error', () => {
    renderChartPanel();

    act(() => {
      getLastAdvancedChartProps().onError?.('WebView failed');
    });

    expect(mockOnChartError).toHaveBeenCalledWith('WebView failed');
  });

  describe('collapse and expand', () => {
    const renderCollapsed = (
      overrides: Partial<PerpsProChartPanelProps> = {},
    ) => {
      mockUsePerpsProChartExpanded.mockReturnValue({
        isChartExpanded: false,
        setChartExpanded: mockSetChartExpanded,
      });
      return renderChartPanel(overrides);
    };

    it('keeps the market summary visible while collapsed', () => {
      renderCollapsed();

      expect(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.MARKET_SUMMARY),
      ).toBeOnTheScreen();
    });

    it('unmounts the inline chart and its controls while collapsed', () => {
      renderCollapsed();

      expect(
        screen.queryByTestId(PerpsProMarketViewSelectorsIDs.CHART_PANEL),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId('mock-perps-advanced-chart'),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          PerpsProMarketViewSelectorsIDs.CHART_PERIOD_SELECTOR,
        ),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          PerpsProMarketViewSelectorsIDs.CHART_FULLSCREEN_BUTTON,
        ),
      ).not.toBeOnTheScreen();
    });

    it('unmounts the Lightweight chart WebView while collapsed', () => {
      renderCollapsed({ isAdvancedChartEnabled: false });

      expect(
        screen.queryByTestId(PerpsProMarketViewSelectorsIDs.CHART_LIGHTWEIGHT),
      ).not.toBeOnTheScreen();
    });

    it('shows the toggle action in the collapsed state', () => {
      renderCollapsed();

      const toggleButton = screen.getByTestId(
        PerpsProMarketViewSelectorsIDs.CHART_TOGGLE_BUTTON,
      );
      expect(toggleButton).toBeOnTheScreen();
      expect(toggleButton.props.accessibilityState).toEqual(
        expect.objectContaining({ expanded: false }),
      );
    });

    it('keeps the toggle action visible in the expanded state', () => {
      renderChartPanel();

      const toggleButton = screen.getByTestId(
        PerpsProMarketViewSelectorsIDs.CHART_TOGGLE_BUTTON,
      );
      expect(toggleButton).toBeOnTheScreen();
      expect(toggleButton.props.accessibilityState).toEqual(
        expect.objectContaining({ expanded: true }),
      );
    });

    it('persists chartExpanded=true and tracks analytics when expanding', () => {
      renderCollapsed();

      fireEvent.press(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.CHART_TOGGLE_BUTTON),
      );

      expect(mockSetChartExpanded).toHaveBeenCalledWith(true);
      expect(playSelection).toHaveBeenCalledTimes(1);
      expect(mockTrack).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
          [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]: 'expand_chart',
          [PERPS_EVENT_PROPERTY.ASSET]: 'BTC',
          [PERPS_EVENT_PROPERTY.CHART_LIBRARY]:
            PERPS_EVENT_VALUE.CHART_LIBRARY.ADVANCED,
        }),
      );
    });

    it('persists chartExpanded=false and tracks analytics when collapsing', () => {
      renderChartPanel();

      fireEvent.press(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.CHART_TOGGLE_BUTTON),
      );

      expect(mockSetChartExpanded).toHaveBeenCalledWith(false);
      expect(playSelection).toHaveBeenCalledTimes(1);
      expect(mockTrack).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
          [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]: 'collapse_chart',
          [PERPS_EVENT_PROPERTY.ASSET]: 'BTC',
        }),
      );
    });

    it('does not open the fullscreen modal while collapsed', () => {
      renderCollapsed();

      expect(
        screen.queryByTestId('mock-perps-fullscreen-chart'),
      ).not.toBeOnTheScreen();
    });

    it('clears the Advanced Chart price when the chart collapses', () => {
      const onLatestPriceChange = jest.fn();
      const view = renderChartPanel({ onLatestPriceChange });

      mockUsePerpsProChartExpanded.mockReturnValue({
        isChartExpanded: false,
        setChartExpanded: mockSetChartExpanded,
      });
      view.rerender(
        <PerpsProChartPanel
          symbol="BTC"
          selectedCandlePeriod={CandlePeriod.FifteenMinutes}
          isAdvancedChartEnabled
          configuredChartLibrary={PERPS_EVENT_VALUE.CHART_LIBRARY.ADVANCED}
          effectiveChartLibrary={PERPS_EVENT_VALUE.CHART_LIBRARY.ADVANCED}
          marketContextKey="testnet|hyperliquid|1"
          chartContextKey="chart-key"
          isMarketContextReady
          onCandlePeriodChange={mockOnCandlePeriodChange}
          onMorePress={mockOnMorePress}
          onChartError={mockOnChartError}
          currentPrice={50500}
          onLatestPriceChange={onLatestPriceChange}
        />,
      );

      expect(onLatestPriceChange).toHaveBeenCalledWith(undefined);
    });

    it('keeps showing the parent-provided price while collapsed', () => {
      renderCollapsed({ currentPrice: 50500 });

      expect(mockLivePriceHeader).toHaveBeenLastCalledWith(
        expect.objectContaining({ currentPrice: 50500 }),
      );
    });
  });

  it('navigates to price alerts with szDecimals from market data', () => {
    jest.mocked(useSelector).mockReturnValue(true);

    renderChartPanel();

    fireEvent.press(
      screen.getByTestId(
        PerpsProMarketViewSelectorsIDs.CHART_PRICE_ALERTS_BUTTON,
      ),
    );

    expect(useNavigation().navigate).toHaveBeenCalledWith(
      Routes.PERPS.PRICE_ALERTS,
      expect.objectContaining({
        mode: 'perps',
        szDecimals: 2,
        assetId: 'BTC',
      }),
    );
  });
});
