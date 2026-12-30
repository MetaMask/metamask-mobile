import React from 'react';
import { fireEvent, within } from '@testing-library/react-native';
import { Box, ButtonBase } from '@metamask/design-system-react-native';
import {
  CandlePeriod,
  PerpsMode,
  type Order,
  type PerpsProviderType,
  type Position,
} from '@metamask/perps-controller';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '@metamask/perps-controller/constants';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import PerpsProMarketView from './';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import {
  getPerpsProOrderRowSelector,
  getPerpsProPositionRowSelector,
  PerpsBalanceBottomSheetSelectorsIDs,
  PerpsProMarketViewSelectorsIDs,
} from '../../Perps.testIds';
import type { UsePerpsMarketsOptions } from '../../hooks/usePerpsMarkets';
import type { OrderBookData } from '../../hooks/stream/usePerpsLiveOrderBook';
import { playSelection } from '../../../../../util/haptics';
import { usePerpsLiveCandles } from '../../hooks/stream/usePerpsLiveCandles';
import { selectPerpsServiceInterruptionBannerEnabledFlag } from '../../selectors/featureFlags';

import { selectPerpsBrandRefreshEnabled } from '../../../../../selectors/featureFlagController/perpsBrandRefresh';

jest.mock(
  '../../../../../selectors/featureFlagController/perpsBrandRefresh',
  () => ({
    selectPerpsBrandRefreshEnabled: jest.fn(() => false),
  }),
);

jest.mock('../../../../../util/haptics');

const mockSetTitleSectionHeight = jest.fn();

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');

  return {
    ...actual,
    useHeaderStandardAnimated: () => {
      const animated = actual.useHeaderStandardAnimated();

      return {
        ...animated,
        setTitleSectionHeight: (height: number) => {
          mockSetTitleSectionHeight(height);
          animated.setTitleSectionHeight(height);
        },
      };
    },
  };
});

jest.mock('../../selectors/featureFlags', () => ({
  ...jest.requireActual('../../selectors/featureFlags'),
  selectPerpsServiceInterruptionBannerEnabledFlag: jest.fn(() => false),
}));

let mockIsMultiProviderEnabled = false;
jest.mock('../../hooks/usePerpsProvider', () => {
  const actual = jest.requireActual('../../hooks/usePerpsProvider');
  return {
    ...actual,
    usePerpsProvider: (...args: unknown[]) => ({
      ...actual.usePerpsProvider(...args),
      isMultiProviderEnabled: mockIsMultiProviderEnabled,
    }),
  };
});

interface MockLiveOrderBookResult {
  orderBook: OrderBookData | null;
  dataSymbol?: string | null;
  isLoading: boolean;
  error: null;
  connectionStatus: string;
  reconnect: () => void;
}

interface MockUsePerpsMarketsResult {
  markets: {
    symbol: string;
    maxLeverage: string;
    providerId?: PerpsProviderType;
  }[];
  isLoading: boolean;
  error: null;
  hasResolvedInitialData?: boolean;
  refresh: jest.Mock;
  isRefreshing: boolean;
}

interface MockRouteParams {
  market?: {
    symbol: string;
    price?: string;
    name?: string;
    maxLeverage?: string;
    providerId?: PerpsProviderType;
  };
  source?: string;
  source_section?: string;
  providerId?: PerpsProviderType;
  direction?: 'long' | 'short';
}

interface MockChartPanelProps {
  symbol: string;
  selectedCandlePeriod: CandlePeriod;
  onCandlePeriodChange: (period: CandlePeriod) => void;
  onMorePress: () => void;
  onSummaryLayout?: (event: {
    nativeEvent: { layout: { height: number } };
  }) => void;
}

interface MockCandlePeriodBottomSheetProps {
  isVisible: boolean;
  selectedPeriod: CandlePeriod;
  onClose: () => void;
  onPeriodChange: (period: CandlePeriod) => void;
  testID?: string;
}

interface MockBalanceBottomSheetProps {
  isVisible: boolean;
  onClose: () => void;
}

interface MockOrderFormPanelProps {
  isOrderBookCollapsed?: boolean;
  onExpandOrderBook?: () => void;
}

let mockRouteParams: MockRouteParams | undefined = {
  market: {
    symbol: 'BTC',
    price: '$90,000.00',
    name: 'Bitcoin',
    maxLeverage: '40x',
  },
};
const mockTrack = jest.fn();
const mockSetParams = jest.fn();
const mockUsePerpsEventTracking = jest.fn((_options?: unknown) => ({
  track: mockTrack,
}));

// The order-form provider and its business hooks are exercised by
// PerpsProOrderFormPanel.test.tsx / usePerpsProOrderForm.test.ts. Here the
// provider is a passthrough and the shared order-form setters are captured so
// the order-book → order-form wiring (TAT-3643) can be asserted directly.
const mockSetLimitPrice = jest.fn();
const mockCommitLimitPrice = jest.fn();
const mockCommitTriggerPrice = jest.fn();
const mockSetOrderType = jest.fn();
const mockSetTriggerPrice = jest.fn();
const mockCommitPriceToField = jest.fn(() => false);
let mockActivePriceField:
  | 'limit'
  | 'trigger'
  | 'scaleStart'
  | 'scaleEnd'
  | 'chaseMaxDistance'
  | null = null;
let mockOrderFormType:
  | 'market'
  | 'limit'
  | 'stop_market'
  | 'stop_limit'
  | 'scale'
  | 'chase' = 'market';
let mockOrderBookPosition: 'left' | 'right' = 'left';
let mockIsOrderBookExpanded = true;
const mockSetOrderBookExpanded = jest.fn();
const mockPerpsOrderProvider = jest.fn(
  ({ children }: { children: React.ReactNode; fallbackAmount?: string }) =>
    children,
);
const mockOrderProviderProps = jest.fn();

const mockHandleBackPress = jest.fn();
const mockHandleMarketListPress = jest.fn();
const mockHandleFavoritePress = jest.fn();
const mockHandlePerpsModeChange = jest.fn();
const mockHeaderPerpsMode = PerpsMode.Pro;
let mockMarketContextReady = true;
let mockConnectionInitialized = true;
const mockUsePerpsMarketDetailSession = jest.fn((_params?: unknown) => ({
  generationTrigger: 'initial',
  isActive: true,
  isLiveDeliveryFresh: true,
  liveResetKey: 'detail-session',
}));

const mockChartPrice = jest.fn();
const mockPerpsMarketChartSection = jest.fn(
  ({
    symbol,
    selectedCandlePeriod,
    onCandlePeriodChange,
    onMorePress,
    onSummaryLayout,
  }: MockChartPanelProps) => (
    <>
      <Box
        testID={PerpsProMarketViewSelectorsIDs.MARKET_SUMMARY}
        onLayout={onSummaryLayout}
      />
      <Box
        testID={PerpsProMarketViewSelectorsIDs.CHART_PANEL}
        accessibilityLabel={symbol}
      >
        <Box
          testID={PerpsProMarketViewSelectorsIDs.CHART_CONTENT}
          className="h-[344px]"
        />
        <ButtonBase testID="mock-pro-chart-more-button" onPress={onMorePress}>
          <Box />
        </ButtonBase>
        <ButtonBase
          testID="mock-pro-chart-period-option"
          onPress={() => onCandlePeriodChange(CandlePeriod.FiveMinutes)}
        >
          <Box />
        </ButtonBase>
        <ButtonBase
          testID="mock-pro-chart-current-period"
          onPress={() => onCandlePeriodChange(selectedCandlePeriod)}
        >
          <Box />
        </ButtonBase>
      </Box>
    </>
  ),
);

const mockCandlePeriodBottomSheet = jest.fn(
  ({
    isVisible,
    onClose,
    onPeriodChange,
    testID,
  }: MockCandlePeriodBottomSheetProps) =>
    isVisible ? (
      <Box testID={testID}>
        <ButtonBase
          testID="mock-more-period-option"
          onPress={() => onPeriodChange(CandlePeriod.FourHours)}
        >
          <Box />
        </ButtonBase>
        <ButtonBase testID="mock-more-period-close" onPress={onClose}>
          <Box />
        </ButtonBase>
      </Box>
    ) : null,
);

const mockBalanceBottomSheet = jest.fn(
  ({ isVisible, onClose }: MockBalanceBottomSheetProps) =>
    isVisible ? (
      <Box testID={PerpsBalanceBottomSheetSelectorsIDs.CONTAINER}>
        <ButtonBase testID="mock-balance-sheet-close" onPress={onClose}>
          <Box />
        </ButtonBase>
      </Box>
    ) : null,
);

jest.mock('../../components/PerpsMarketChartSection', () => ({
  __esModule: true,
  default: function MockChartSection(props: MockChartPanelProps) {
    const { usePerpsMarketChartPrice } = jest.requireActual(
      '../../components/PerpsMarketChartPrice',
    );
    const chartPrice = usePerpsMarketChartPrice();
    mockChartPrice(chartPrice);
    return mockPerpsMarketChartSection(props);
  },
}));

jest.mock('../../components/PerpsBalanceBottomSheet', () => ({
  __esModule: true,
  default: (props: MockBalanceBottomSheetProps) =>
    mockBalanceBottomSheet(props),
}));
// The order-form panel now mounts its own provider + business hooks + sheets
// (order type, leverage, slippage). Its wiring is covered by
// PerpsProOrderFormPanel.test.tsx and usePerpsProOrderForm.test.ts; here we only
// need a lightweight placeholder so the layout scaffold assertions still pass.
jest.mock('./components/PerpsProOrderFormPanel', () => {
  const ReactActual = jest.requireActual('react');
  const { Box: MockBox, ButtonBase: MockButtonBase } = jest.requireActual(
    '@metamask/design-system-react-native',
  );
  const { PerpsProMarketViewSelectorsIDs: ids } = jest.requireActual(
    '../../Perps.testIds',
  );
  return {
    __esModule: true,
    default: ({
      isOrderBookCollapsed,
      onExpandOrderBook,
    }: MockOrderFormPanelProps) =>
      ReactActual.createElement(
        MockBox,
        { testID: ids.ORDER_FORM_PANEL },
        isOrderBookCollapsed
          ? ReactActual.createElement(
              MockButtonBase,
              {
                testID: ids.ORDER_BOOK_EXPAND_BUTTON,
                onPress: onExpandOrderBook,
              },
              ReactActual.createElement(MockBox, null),
            )
          : null,
      ),
  };
});

jest.mock('../../../Charts/CandlePeriodSelector', () => ({
  __esModule: true,
  CandlePeriodBottomSheet: (props: MockCandlePeriodBottomSheetProps) =>
    mockCandlePeriodBottomSheet(props),
}));

jest.mock('../../hooks/usePerpsEventTracking', () => ({
  usePerpsEventTracking: (options?: unknown) =>
    mockUsePerpsEventTracking(options),
}));

jest.mock('../../hooks/usePerpsProOrderBookExpanded', () => ({
  usePerpsProOrderBookExpanded: () => ({
    isOrderBookExpanded: mockIsOrderBookExpanded,
    setOrderBookExpanded: mockSetOrderBookExpanded,
  }),
}));

jest.mock('../../hooks/usePerpsProOrderBookPosition', () => ({
  usePerpsProOrderBookPosition: () => ({
    orderBookPosition: mockOrderBookPosition,
    setOrderBookPosition: jest.fn(),
  }),
}));

jest.mock('../../hooks/usePerpsMarketHeaderActions', () => ({
  usePerpsMarketHeaderActions: jest.fn(() => ({
    perpsMode: mockHeaderPerpsMode,
    isWatchlist: false,
    handleBackPress: mockHandleBackPress,
    handleMarketListPress: mockHandleMarketListPress,
    handleFavoritePress: mockHandleFavoritePress,
    handlePerpsModeChange: mockHandlePerpsModeChange,
  })),
}));

const mockRecordMarketViewed = jest.fn();

jest.mock('../../../../../core/Engine', () => ({
  context: {
    PerpsController: {
      recordMarketViewed: (...args: unknown[]) =>
        mockRecordMarketViewed(...args),
    },
  },
}));

jest.mock('../../hooks/usePerpsMarketContext', () => ({
  usePerpsMarketContext: () => ({
    key: 'testnet|hyperliquid|1',
    identityKey: 'testnet|hyperliquid|1',
    isReady: mockMarketContextReady,
    isUserReady: mockConnectionInitialized,
    isConnectionInitialized: mockConnectionInitialized,
  }),
}));

jest.mock('../../hooks/usePerpsTwapOrders', () => ({
  usePerpsTwapOrders: jest.fn(() => ({
    twapOrders: [],
    isLoading: false,
    error: null,
    refresh: jest.fn().mockResolvedValue(undefined),
    isRefreshing: false,
  })),
}));

jest.mock('../../hooks/usePerpsMarketDetailSession', () => ({
  ...jest.requireActual('../../hooks/usePerpsMarketDetailSession'),
  usePerpsMarketDetailSession: (params: unknown) =>
    mockUsePerpsMarketDetailSession(params),
}));

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useRoute: () => ({ params: mockRouteParams }),
    useNavigation: () => ({ setParams: mockSetParams }),
    useIsFocused: () => true,
    useFocusEffect: (cb: () => void | (() => void)) => cb(),
  };
});

// Live stream hooks used by the positions panel and stats bar; mock the barrel
// fully (no requireActual) so the view renders without a PerpsStreamProvider.
jest.mock('../../hooks/stream', () => ({
  usePerpsLiveAccount: jest.fn(() => ({
    account: null,
    isInitialLoading: false,
  })),
  usePerpsLiveOrders: jest.fn(() => ({
    orders: [],
    isInitialLoading: false,
  })),
  usePerpsLivePositions: jest.fn(() => ({
    positions: [],
    isInitialLoading: false,
  })),
  usePerpsLivePrices: jest.fn(() => ({})),
  usePerpsLiveFocusedPrice: jest.fn(() => undefined),
}));

jest.mock('../../hooks/stream/usePerpsLiveCandles', () => ({
  usePerpsLiveCandles: jest.fn(() => ({
    candleData: null,
    isLoading: false,
    hasHistoricalData: false,
    fetchMoreHistory: jest.fn(),
  })),
}));

jest.mock('../../hooks/usePerpsProPositionsPanelActions', () => ({
  usePerpsProPositionsPanelActions: jest.fn(() => ({
    handleClosePosition: jest.fn(),
    handleReversePosition: jest.fn(),
    handleSharePosition: jest.fn(),
    handleEditPositionTpSl: jest.fn(),
    handleEditPositionMargin: jest.fn(),
    handleCancelOrder: jest.fn(),
    handleEditOrderPrice: jest.fn(),
    handleEditOrderSize: jest.fn(),
    handleCloseAllPress: jest.fn(),
    cancelingOrderId: null,
    editingOrderId: null,
    isOrderCancelable: () => true,
    isOrderEditable: () => true,
    isOrderSizeEditable: () => true,
    isPositionMarginEditable: () => true,
    renderActionSheets: () => null,
  })),
}));

const mockUsePerpsLiveOrderBook = jest.fn(
  (_params?: unknown): MockLiveOrderBookResult => ({
    orderBook: null,
    isLoading: true,
    error: null,
    connectionStatus: 'connecting',
    reconnect: jest.fn(),
  }),
);
jest.mock('../../hooks/stream/usePerpsLiveOrderBook', () => ({
  usePerpsLiveOrderBook: (params: { symbol: string }) => {
    const result = mockUsePerpsLiveOrderBook(params);
    return {
      ...result,
      dataSymbol: result.dataSymbol ?? params.symbol,
    };
  },
}));

const buildLiveBook = (bidPrice: string): OrderBookData => ({
  bids: [
    {
      price: bidPrice,
      size: '1.5',
      total: '1.5',
      notional: '134925',
      totalNotional: '134925',
    },
  ],
  asks: [],
  spread: '100',
  spreadPercentage: '0.11',
  midPrice: '90000',
  lastUpdated: 1700000000000,
  maxTotal: '1.5',
});

let mockSzDecimals: number | undefined;
jest.mock('../../hooks/usePerpsMarketData', () => ({
  usePerpsMarketData: () => ({
    marketData: { szDecimals: mockSzDecimals },
    isLoading: false,
    error: null,
  }),
}));

jest.mock('../../hooks/usePerpsOrderBookGrouping', () => ({
  usePerpsOrderBookGrouping: jest.fn(() => ({
    savedGrouping: undefined,
    saveGrouping: jest.fn(),
  })),
}));

jest.mock('../../contexts/PerpsOrderContext', () => ({
  PerpsOrderProvider: (props: {
    children: React.ReactNode;
    fallbackAmount?: string;
  }) => {
    const { children, ...providerProps } = props;
    mockPerpsOrderProvider(props);
    mockOrderProviderProps(providerProps);
    return children;
  },
  usePerpsOrderContext: () => ({
    orderForm: { type: mockOrderFormType },
    setLimitPrice: mockSetLimitPrice,
    commitLimitPrice: mockCommitLimitPrice,
    commitTriggerPrice: mockCommitTriggerPrice,
    setOrderType: mockSetOrderType,
    setTriggerPrice: mockSetTriggerPrice,
    activePriceField: mockActivePriceField,
    commitPriceToField: mockCommitPriceToField,
  }),
}));

// The default mock route already has a formatted `maxLeverage` ("40x"), so
// this enrichment hook's markets list is never actually consulted in most
// tests — mocked (rather than requireActual) to avoid needing a real
// PerpsStreamProvider in the tree, and overridable per-test via
// `mockUsePerpsMarketsImpl` for the enrichment test below.
const mockUsePerpsMarketsImpl = jest.fn(
  (_options?: UsePerpsMarketsOptions): MockUsePerpsMarketsResult => ({
    markets: [] as {
      symbol: string;
      maxLeverage: string;
      providerId?: PerpsProviderType;
    }[],
    isLoading: false,
    error: null,
    refresh: jest.fn(),
    isRefreshing: false,
  }),
);
jest.mock('../../hooks/usePerpsMarkets', () => ({
  usePerpsMarkets: (options?: UsePerpsMarketsOptions) =>
    mockUsePerpsMarketsImpl(options),
}));

jest.mock('../../hooks/usePerpsMarketStats', () => ({
  usePerpsMarketStats: jest.fn(() => ({
    high24h: '$50,000.00',
    low24h: '$45,000.00',
    volume24h: '$1,234,567.89',
    openInterest: '$987,654.32',
    fundingRate: '0.0125%',
    currentPrice: 90000,
    isLoading: false,
    refresh: jest.fn(),
  })),
}));

const mockUsePerpsLivePositions = jest.requireMock('../../hooks/stream')
  .usePerpsLivePositions as jest.Mock;
const mockUsePerpsLiveOrders = jest.requireMock('../../hooks/stream')
  .usePerpsLiveOrders as jest.Mock;

const ethPosition: Position = {
  symbol: 'ETH',
  size: '1.5',
  entryPrice: '2900',
  positionValue: '4350',
  unrealizedPnl: '150',
  marginUsed: '1450',
  leverage: { type: 'cross', value: 3 },
  liquidationPrice: '2500',
  maxLeverage: 50,
  returnOnEquity: '0.103',
  cumulativeFunding: { allTime: '0', sinceOpen: '0', sinceChange: '0' },
  takeProfitCount: 0,
  stopLossCount: 0,
};

const ethOrder: Order = {
  orderId: 'eth-order-1',
  symbol: 'ETH',
  side: 'buy',
  size: '1',
  originalSize: '1',
  filledSize: '0',
  remainingSize: '1',
  price: '3000',
  orderType: 'limit',
  status: 'open',
  timestamp: 1_711_756_800_000,
  reduceOnly: false,
  isTrigger: false,
  detailedOrderType: 'Limit',
};

const renderView = () =>
  renderWithProvider(<PerpsProMarketView />, {
    state: { engine: { backgroundState } },
  });

describe('PerpsProMarketView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockConnectionInitialized = true;
    mockOrderFormType = 'market';
    mockActivePriceField = null;
    mockCommitPriceToField.mockReset().mockReturnValue(false);
    mockSzDecimals = undefined;
    mockOrderBookPosition = 'left';
    mockIsOrderBookExpanded = true;
    mockSetOrderBookExpanded.mockClear();
    jest.mocked(playSelection).mockClear();
    mockMarketContextReady = true;
    mockRouteParams = {
      market: {
        symbol: 'BTC',
        price: '$90,000.00',
        name: 'Bitcoin',
        maxLeverage: '40x',
      },
    };
    mockUsePerpsMarketsImpl.mockReturnValue({
      markets: [],
      isLoading: false,
      error: null,
      refresh: jest.fn(),
      isRefreshing: false,
    });
    // Restore the default "connecting" order book so tests that set a live
    // book via mockImplementation don't leak into later tests (clearAllMocks
    // resets call history but not implementations).
    mockUsePerpsLiveOrderBook.mockImplementation(() => ({
      orderBook: null,
      isLoading: true,
      error: null,
      connectionStatus: 'connecting',
      reconnect: jest.fn(),
    }));
    mockUsePerpsLivePositions.mockReturnValue({
      positions: [],
      isInitialLoading: false,
    });
    mockUsePerpsLiveOrders.mockReturnValue({
      orders: [],
      isInitialLoading: false,
    });
  });

  it('keeps account readiness loading while market context reconnects', () => {
    mockMarketContextReady = false;

    renderView();

    expect(mockUsePerpsMarketDetailSession).toHaveBeenLastCalledWith(
      expect.objectContaining({
        sections: expect.objectContaining({ account: 'loading' }),
      }),
    );
  });

  it('keeps account-owned readiness loading during an account reconnect', () => {
    mockConnectionInitialized = false;

    renderView();

    expect(mockUsePerpsMarketDetailSession).toHaveBeenLastCalledWith(
      expect.objectContaining({
        sections: expect.objectContaining({
          account: 'loading',
          positions_orders: 'loading',
        }),
      }),
    );
  });

  it('configures an empty fallback amount for the Pro order form', () => {
    renderView();

    expect(mockPerpsOrderProvider.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        fallbackAmount: '',
      }),
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
    mockIsMultiProviderEnabled = false;
  });

  it('swaps the route market in place when a positions-panel row is tapped', () => {
    mockUsePerpsLivePositions.mockReturnValue({
      positions: [ethPosition],
      isInitialLoading: false,
    });

    const { getByTestId } = renderView();

    fireEvent.press(getByTestId(getPerpsProPositionRowSelector('ETH')));

    expect(mockSetParams).toHaveBeenCalledWith({
      market: { symbol: 'ETH' },
      source: PERPS_EVENT_VALUE.SOURCE.POSITION_TAB,
      source_section: PERPS_EVENT_VALUE.SOURCE_SECTION.POSITIONS,
      direction: undefined,
    });
    expect(playSelection).toHaveBeenCalledTimes(1);
  });

  it('attributes order-row market switches with the orders source section', () => {
    mockUsePerpsLiveOrders.mockReturnValue({
      orders: [ethOrder],
      isInitialLoading: false,
    });

    const { getByTestId } = renderView();

    fireEvent.press(
      getByTestId(PerpsProMarketViewSelectorsIDs.POSITIONS_PANEL_TAB_ORDERS),
    );
    fireEvent.press(getByTestId(getPerpsProOrderRowSelector('ETH', 0)));

    expect(mockSetParams).toHaveBeenCalledWith({
      market: { symbol: 'ETH' },
      source: PERPS_EVENT_VALUE.SOURCE.POSITION_TAB,
      source_section: PERPS_EVENT_VALUE.SOURCE_SECTION.ORDERS,
      direction: undefined,
    });
  });

  it('seeds the order form with the direction carried by the route', () => {
    mockRouteParams = {
      market: {
        symbol: 'BTC',
        price: '$90,000.00',
        name: 'Bitcoin',
        maxLeverage: '40x',
      },
      direction: 'short',
    };

    renderView();

    expect(mockOrderProviderProps).toHaveBeenCalledWith(
      expect.objectContaining({
        initialAsset: 'BTC',
        initialDirection: 'short',
      }),
    );
  });

  it('drops the entry-point direction when switching markets so the form does not reopen on the previous side', () => {
    // `setParams` merges, so a `direction` left over from a token-details
    // Long/Short would reseed the remounted order form for the new market.
    mockRouteParams = {
      market: {
        symbol: 'BTC',
        price: '$90,000.00',
        name: 'Bitcoin',
        maxLeverage: '40x',
      },
      direction: 'long',
    };
    mockUsePerpsLivePositions.mockReturnValue({
      positions: [ethPosition],
      isInitialLoading: false,
    });

    const { getByTestId } = renderView();

    fireEvent.press(getByTestId(getPerpsProPositionRowSelector('ETH')));

    // `direction` must be present and undefined: omitting the key would leave
    // the previous side in place, since setParams merges rather than replaces.
    const nextParams = mockSetParams.mock.calls[0][0];
    expect(nextParams).toHaveProperty('market', { symbol: 'ETH' });
    expect(nextParams).toHaveProperty('direction', undefined);
  });

  it('shows the exchange the entry point asked for instead of the routed row', () => {
    mockRouteParams = {
      market: {
        symbol: 'BTC',
        providerId: 'hyperliquid',
        maxLeverage: '40x',
      },
      providerId: 'lighter',
    };
    mockUsePerpsMarketsImpl.mockImplementation(() => ({
      markets: [
        { symbol: 'BTC', providerId: 'hyperliquid', maxLeverage: '40x' },
        { symbol: 'BTC', providerId: 'lighter', maxLeverage: '10x' },
      ],
      isLoading: false,
      error: null,
      hasResolvedInitialData: true,
      refresh: jest.fn(),
      isRefreshing: false,
    }));

    renderView();

    expect(mockPerpsMarketChartSection).toHaveBeenLastCalledWith(
      expect.objectContaining({ providerId: 'lighter' }),
    );
  });

  it('streams every chart candle subscription for the market exchange', () => {
    mockRouteParams = {
      market: { symbol: 'BTC', providerId: 'lighter', maxLeverage: '40x' },
    };

    renderView();

    const calls = jest.mocked(usePerpsLiveCandles).mock.calls;
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.map(([params]) => params.providerId)).toEqual(
      calls.map(() => 'lighter'),
    );
  });

  it('scrolls to the top when the active market symbol changes', () => {
    const scrollToSpy = jest.spyOn(
      jest.requireActual('react-native').ScrollView.prototype,
      'scrollTo',
    );

    const { rerender } = renderView();
    scrollToSpy.mockClear();

    mockRouteParams = {
      market: {
        symbol: 'ETH',
        price: '$3,000.00',
        name: 'Ethereum',
        maxLeverage: '25x',
      },
    };
    rerender(<PerpsProMarketView />);

    expect(scrollToSpy).toHaveBeenCalledWith({ y: 0, animated: false });
  });

  it.each([
    ['params', undefined],
    ['market', {}],
    ['symbol', { market: { symbol: '' } }],
  ] as const)(
    'renders the error state when route %s are invalid',
    (_missingField, params) => {
      mockRouteParams = params;

      const { getByTestId, queryByTestId, getByText } = renderView();

      expect(
        getByTestId(PerpsProMarketViewSelectorsIDs.ERROR),
      ).toBeOnTheScreen();
      expect(
        getByText('Market data not found. Go back and try again.'),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(PerpsProMarketViewSelectorsIDs.CONTAINER),
      ).not.toBeOnTheScreen();
    },
  );

  it('tracks an attributed Pro market screen view', () => {
    renderView();

    expect(mockUsePerpsEventTracking).toHaveBeenCalledWith({
      eventName: MetaMetricsEvents.PERPS_SCREEN_VIEWED,
      resetKey: expect.stringMatching(/^BTC\|hyperliquid:/),
      conditions: [true],
      properties: expect.objectContaining({
        [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
          PERPS_EVENT_VALUE.SCREEN_TYPE.ASSET_DETAILS,
        [PERPS_EVENT_PROPERTY.ASSET]: 'BTC',
        [PERPS_EVENT_PROPERTY.SOURCE]: PERPS_EVENT_VALUE.SOURCE.PERP_MARKETS,
        [PERPS_EVENT_PROPERTY.OUTAGE_BANNER_SHOWN]: false,
        [PERPS_EVENT_PROPERTY.CHART_LIBRARY]: expect.any(String),
        [PERPS_EVENT_PROPERTY.ASSET_TYPE]: PERPS_EVENT_VALUE.ASSET_TYPE.PERP,
      }),
    });
  });

  describe('service interruption banner', () => {
    afterEach(() => {
      jest
        .mocked(selectPerpsServiceInterruptionBannerEnabledFlag)
        .mockReturnValue(false);
    });

    it('does not render the banner when the outage flag is off', () => {
      const { queryByTestId } = renderView();

      expect(
        queryByTestId(
          PerpsProMarketViewSelectorsIDs.SERVICE_INTERRUPTION_BANNER,
        ),
      ).toBeNull();
    });

    it('renders the banner above the header and reports it on the screen view when the outage flag is on', () => {
      jest
        .mocked(selectPerpsServiceInterruptionBannerEnabledFlag)
        .mockReturnValue(true);

      const { getByTestId } = renderView();

      expect(
        getByTestId(PerpsProMarketViewSelectorsIDs.SERVICE_INTERRUPTION_BANNER),
      ).toBeOnTheScreen();
      // Pinned above the fixed header rather than scrolling with the content.
      expect(
        within(
          getByTestId(PerpsProMarketViewSelectorsIDs.SCROLL_VIEW),
        ).queryByTestId(
          PerpsProMarketViewSelectorsIDs.SERVICE_INTERRUPTION_BANNER,
        ),
      ).toBeNull();

      expect(mockUsePerpsEventTracking).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: MetaMetricsEvents.PERPS_SCREEN_VIEWED,
          properties: expect.objectContaining({
            [PERPS_EVENT_PROPERTY.OUTAGE_BANNER_SHOWN]: true,
          }),
        }),
      );
    });
  });

  it('renders every top-level scaffold slot', () => {
    const { getByTestId } = renderView();

    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.MARKET_SUMMARY),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.CHART_PANEL),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.STATS_BAR),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.STATS_BAR_SCROLL),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.LAYOUT),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.ORDER_FORM_PANEL),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.ORDER_BOOK_PANEL),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.POSITIONS_PANEL),
    ).toBeOnTheScreen();
  });

  it('dismisses the native keyboard interactively without swallowing taps', () => {
    const { getByTestId } = renderView();

    expect(getByTestId(PerpsProMarketViewSelectorsIDs.SCROLL_VIEW)).toHaveProp(
      'keyboardDismissMode',
      'interactive',
    );
    expect(getByTestId(PerpsProMarketViewSelectorsIDs.SCROLL_VIEW)).toHaveProp(
      'keyboardShouldPersistTaps',
      'handled',
    );
  });

  it('opens the More candle periods sheet from the chart', () => {
    const { getByTestId } = renderView();

    fireEvent.press(getByTestId('mock-pro-chart-more-button'));

    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.CHART_MORE_PERIODS_SHEET),
    ).toBeOnTheScreen();
  });

  it('mounts the More candle periods sheet outside the scroll view', () => {
    const { getByTestId } = renderView();
    fireEvent.press(getByTestId('mock-pro-chart-more-button'));
    const scrollView = getByTestId(PerpsProMarketViewSelectorsIDs.SCROLL_VIEW);

    const nestedSheet = within(scrollView).queryByTestId(
      PerpsProMarketViewSelectorsIDs.CHART_MORE_PERIODS_SHEET,
    );

    expect(nestedSheet).not.toBeOnTheScreen();
  });

  it('updates the chart period from the More candle periods sheet', () => {
    const { getByTestId } = renderView();
    fireEvent.press(getByTestId('mock-pro-chart-more-button'));

    fireEvent.press(getByTestId('mock-more-period-option'));

    expect(mockPerpsMarketChartSection).toHaveBeenLastCalledWith(
      expect.objectContaining({
        selectedCandlePeriod: CandlePeriod.FourHours,
      }),
    );
    expect(playSelection).toHaveBeenCalledTimes(1);
  });

  it('plays selection when a visible candle period changes', () => {
    const { getByTestId } = renderView();

    fireEvent.press(getByTestId('mock-pro-chart-period-option'));

    expect(playSelection).toHaveBeenCalledTimes(1);
  });

  it('keeps haptics silent when the current candle period is selected', () => {
    const { getByTestId } = renderView();

    fireEvent.press(getByTestId('mock-pro-chart-current-period'));

    expect(playSelection).not.toHaveBeenCalled();
  });

  it('closes the More candle periods sheet', () => {
    const { getByTestId, queryByTestId } = renderView();
    fireEvent.press(getByTestId('mock-pro-chart-more-button'));

    fireEvent.press(getByTestId('mock-more-period-close'));

    expect(
      queryByTestId(PerpsProMarketViewSelectorsIDs.CHART_MORE_PERIODS_SHEET),
    ).not.toBeOnTheScreen();
  });

  it('keeps the header fixed while the market summary scrolls', () => {
    const { getByTestId } = renderView();

    const scrollView = getByTestId(PerpsProMarketViewSelectorsIDs.SCROLL_VIEW);

    expect(
      within(scrollView).queryByTestId(PerpsProMarketViewSelectorsIDs.HEADER),
    ).not.toBeOnTheScreen();
    expect(
      within(scrollView).getByTestId(
        PerpsProMarketViewSelectorsIDs.MARKET_SUMMARY,
      ),
    ).toBeOnTheScreen();
  });

  it('provides the synced price and price setter to the chart', () => {
    renderView();

    expect(mockChartPrice).toHaveBeenLastCalledWith(
      expect.objectContaining({
        syncedChartCurrentPrice: expect.any(Number),
        setAdvancedChartCurrentPrice: expect.any(Function),
      }),
    );
  });

  it('shows the live price before candles have loaded', () => {
    const mockFocusedPrice = jest.requireMock('../../hooks/stream')
      .usePerpsLiveFocusedPrice as jest.Mock;
    mockFocusedPrice.mockReturnValue({ markPrice: '101', price: '100' });
    mockPerpsMarketChartSection.mockClear();

    try {
      renderView();

      expect(mockChartPrice).toHaveBeenLastCalledWith(
        expect.objectContaining({ syncedChartCurrentPrice: 101 }),
      );
    } finally {
      mockFocusedPrice.mockReturnValue(undefined);
    }
  });

  it('shows the asset name from route params in the header', () => {
    const { getByTestId } = renderView();

    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_SYMBOL),
    ).toHaveTextContent(/^Bitcoin$/);
  });

  it('falls back to the display symbol when the market has no name', () => {
    mockRouteParams = { market: { symbol: 'xyz:TSLA' } };

    const { getByTestId } = renderView();

    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_SYMBOL),
    ).toHaveTextContent(/^TSLA$/);
  });

  it('enriches minimal route data from the matching provider when symbols collide', () => {
    // Some navigation sources (e.g. Recent Activity, deep links) pass
    // minimal market data without a formatted `maxLeverage`.
    mockRouteParams = {
      market: {
        symbol: 'BTC',
        name: 'Bitcoin',
        providerId: 'hyperliquid',
      },
    };
    mockUsePerpsMarketsImpl.mockReturnValue({
      markets: [
        { symbol: 'BTC', maxLeverage: '75x', providerId: 'lighter' },
        { symbol: 'BTC', maxLeverage: '40x', providerId: 'hyperliquid' },
      ],
      isLoading: false,
      error: null,
      refresh: jest.fn(),
      isRefreshing: false,
    });

    const { getByText } = renderView();

    expect(getByText('40x')).toBeOnTheScreen();
  });

  it('reports the market ready when the route symbol differs in case from the catalog', () => {
    mockRouteParams = {
      market: { symbol: 'KPEPE', name: 'kPEPE', providerId: 'hyperliquid' },
    };
    mockUsePerpsMarketsImpl.mockReturnValue({
      markets: [
        { symbol: 'kPEPE', maxLeverage: '10x', providerId: 'hyperliquid' },
      ],
      isLoading: false,
      error: null,
      hasResolvedInitialData: true,
      refresh: jest.fn(),
      isRefreshing: false,
    });

    renderView();

    expect(mockUsePerpsMarketDetailSession).toHaveBeenLastCalledWith(
      expect.objectContaining({
        marketSource: expect.not.stringMatching(/^unknown$/),
        sections: expect.objectContaining({ market: 'content' }),
      }),
    );
  });

  it('keeps market readiness loading until the current stream resolves', () => {
    mockRouteParams = { market: { symbol: 'BTC', name: 'Bitcoin' } };
    mockUsePerpsMarketsImpl.mockReturnValue({
      markets: [],
      isLoading: false,
      error: null,
      hasResolvedInitialData: false,
      refresh: jest.fn(),
      isRefreshing: false,
    });

    const view = renderView();

    expect(mockUsePerpsMarketDetailSession).toHaveBeenLastCalledWith(
      expect.objectContaining({
        sections: expect.objectContaining({ market: 'loading' }),
      }),
    );

    mockUsePerpsMarketsImpl.mockReturnValue({
      markets: [],
      isLoading: false,
      error: null,
      hasResolvedInitialData: true,
      refresh: jest.fn(),
      isRefreshing: false,
    });
    view.rerender(<PerpsProMarketView />);

    expect(mockUsePerpsMarketDetailSession).toHaveBeenLastCalledWith(
      expect.objectContaining({
        sections: expect.objectContaining({ market: 'empty' }),
      }),
    );
  });

  it('does not re-fetch markets when route data already has a formatted maxLeverage', () => {
    renderView();

    expect(mockUsePerpsMarketsImpl).toHaveBeenCalledWith(
      expect.objectContaining({ skipInitialFetch: true }),
    );
  });

  it('renders the redesigned header controls from Figma', () => {
    const { getByTestId } = renderView();

    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_BACK_BUTTON),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_ASSET_ICON),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_MARKET_LIST_BUTTON),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_WALLET_BUTTON),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_FAVORITE_BUTTON),
    ).toBeOnTheScreen();
  });

  it('shows the venue badge on the header token when multi-provider is on', () => {
    mockIsMultiProviderEnabled = true;

    const { getByTestId } = renderView();

    expect(
      getByTestId(
        `${PerpsProMarketViewSelectorsIDs.HEADER_ASSET_ICON}-venue-badge`,
      ),
    ).toBeOnTheScreen();
  });

  it('renders the perp pair subtitle beneath the asset name', () => {
    const { getByTestId } = renderView();

    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_SUBTITLE),
    ).toHaveTextContent('BTC-USD perp');
  });

  it('wires header actions from usePerpsProMarketHeaderActions', () => {
    const { getByTestId } = renderView();

    fireEvent.press(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_BACK_BUTTON),
    );
    fireEvent.press(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_MARKET_LIST_BUTTON),
    );
    fireEvent.press(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_FAVORITE_BUTTON),
    );

    expect(mockHandleBackPress).toHaveBeenCalledTimes(1);
    expect(mockHandleMarketListPress).toHaveBeenCalledTimes(1);
    expect(mockHandleFavoritePress).toHaveBeenCalledTimes(1);
  });

  it('opens and closes the balance bottom sheet from the wallet button', () => {
    const { getByTestId, queryByTestId } = renderView();

    expect(
      queryByTestId(PerpsBalanceBottomSheetSelectorsIDs.CONTAINER),
    ).not.toBeOnTheScreen();

    fireEvent.press(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_WALLET_BUTTON),
    );

    expect(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();

    fireEvent.press(getByTestId('mock-balance-sheet-close'));

    expect(
      queryByTestId(PerpsBalanceBottomSheetSelectorsIDs.CONTAINER),
    ).not.toBeOnTheScreen();
  });

  it('sets the header crossfade threshold from the measured summary height', () => {
    mockSetTitleSectionHeight.mockClear();
    const { getByTestId } = renderView();
    const summary = getByTestId(PerpsProMarketViewSelectorsIDs.MARKET_SUMMARY);

    fireEvent(summary, 'layout', {
      nativeEvent: { layout: { height: 0, width: 390, x: 0, y: 0 } },
    });

    expect(mockSetTitleSectionHeight).not.toHaveBeenCalled();

    fireEvent(summary, 'layout', {
      nativeEvent: { layout: { height: 96, width: 390, x: 0, y: 0 } },
    });

    expect(mockSetTitleSectionHeight).toHaveBeenCalledTimes(1);
    expect(mockSetTitleSectionHeight).toHaveBeenCalledWith(96);
  });

  it('uses the Figma shell heights', () => {
    const { getByTestId } = renderView();

    expect(getByTestId(PerpsProMarketViewSelectorsIDs.HEADER)).toHaveStyle({
      height: 64,
    });
    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.CHART_CONTENT),
    ).toHaveStyle({ height: 344 });
  });

  it.each([
    [
      'left' as const,
      [
        PerpsProMarketViewSelectorsIDs.ORDER_BOOK_COLUMN,
        PerpsProMarketViewSelectorsIDs.ORDER_FORM_COLUMN,
      ],
    ],
    [
      'right' as const,
      [
        PerpsProMarketViewSelectorsIDs.ORDER_FORM_COLUMN,
        PerpsProMarketViewSelectorsIDs.ORDER_BOOK_COLUMN,
      ],
    ],
  ])(
    'orders the trading columns from the persisted %s order book side',
    (orderBookPosition, expectedOrder) => {
      mockOrderBookPosition = orderBookPosition;

      const { getByTestId } = renderView();

      const renderedOrder = within(
        getByTestId(PerpsProMarketViewSelectorsIDs.LAYOUT),
      )
        .getAllByTestId(/-column$/)
        .map((column) => column.props.testID);

      expect(renderedOrder).toEqual(expectedOrder);
    },
  );

  it('persists collapsing and expanding the order book', () => {
    const { getByTestId } = renderView();

    fireEvent.press(
      getByTestId(PerpsProMarketViewSelectorsIDs.ORDER_BOOK_COLLAPSE_BUTTON),
    );

    expect(mockSetOrderBookExpanded).toHaveBeenCalledWith(false);

    mockIsOrderBookExpanded = false;
    const { getByTestId: getByTestIdCollapsed } = renderView();

    fireEvent.press(
      getByTestIdCollapsed(
        PerpsProMarketViewSelectorsIDs.ORDER_BOOK_EXPAND_BUTTON,
      ),
    );

    expect(mockSetOrderBookExpanded).toHaveBeenCalledWith(true);
  });

  it('hides the order book column when the persisted state is collapsed', () => {
    mockIsOrderBookExpanded = false;

    const { getByTestId, queryByTestId } = renderView();

    expect(
      queryByTestId(PerpsProMarketViewSelectorsIDs.ORDER_BOOK_PANEL),
    ).not.toBeOnTheScreen();
    expect(
      queryByTestId(PerpsProMarketViewSelectorsIDs.ORDER_BOOK_COLUMN),
    ).not.toBeOnTheScreen();
    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.ORDER_FORM_PANEL),
    ).toBeOnTheScreen();
  });

  it('shows the order book column when the persisted state is expanded', () => {
    const { getByTestId } = renderView();

    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.ORDER_BOOK_PANEL),
    ).toBeOnTheScreen();
  });

  it('fills the order form with a limit order when an order-book row is tapped', () => {
    // Both panels sit inside a single PerpsOrderProvider so a bid/ask row tap
    // can reach the order form's shared setters (TAT-3643).
    const liveBook: OrderBookData = {
      bids: [
        {
          price: '89950',
          size: '1.5',
          total: '1.5',
          notional: '134925',
          totalNotional: '134925',
        },
      ],
      asks: [
        {
          price: '90050',
          size: '1.2',
          total: '1.2',
          notional: '108060',
          totalNotional: '108060',
        },
      ],
      spread: '100',
      spreadPercentage: '0.11',
      midPrice: '90000',
      lastUpdated: 1700000000000,
      maxTotal: '1.5',
    };
    mockUsePerpsLiveOrderBook.mockImplementation(() => ({
      orderBook: liveBook,
      isLoading: false,
      error: null,
      connectionStatus: 'connected',
      reconnect: jest.fn(),
    }));

    const { getByTestId } = renderView();

    fireEvent.press(
      getByTestId(
        `${PerpsProMarketViewSelectorsIDs.ORDER_BOOK_PANEL}-bid-row-0`,
      ),
    );

    expect(mockSetOrderType).toHaveBeenCalledWith('limit');
    expect(mockCommitLimitPrice).toHaveBeenCalledWith('89950');
    expect(mockSetLimitPrice).not.toHaveBeenCalled();
    expect(mockSetTriggerPrice).not.toHaveBeenCalled();
  });

  it('fills the limit price without changing a stop-limit order type', () => {
    mockOrderFormType = 'stop_limit';
    const liveBook: OrderBookData = {
      bids: [
        {
          price: '89950',
          size: '1.5',
          total: '1.5',
          notional: '134925',
          totalNotional: '134925',
        },
      ],
      asks: [],
      spread: '100',
      spreadPercentage: '0.11',
      midPrice: '90000',
      lastUpdated: 1700000000000,
      maxTotal: '1.5',
    };
    mockUsePerpsLiveOrderBook.mockImplementation(() => ({
      orderBook: liveBook,
      isLoading: false,
      error: null,
      connectionStatus: 'connected',
      reconnect: jest.fn(),
    }));

    const { getByTestId } = renderView();

    fireEvent.press(
      getByTestId(
        `${PerpsProMarketViewSelectorsIDs.ORDER_BOOK_PANEL}-bid-row-0`,
      ),
    );

    expect(mockSetOrderType).not.toHaveBeenCalled();
    expect(mockCommitLimitPrice).toHaveBeenCalledWith('89950');
    expect(mockSetLimitPrice).not.toHaveBeenCalled();
    expect(mockSetTriggerPrice).not.toHaveBeenCalled();
  });

  it('fills the trigger price for a stop-market order without changing type', () => {
    mockOrderFormType = 'stop_market';
    const liveBook: OrderBookData = {
      bids: [
        {
          price: '89950',
          size: '1.5',
          total: '1.5',
          notional: '134925',
          totalNotional: '134925',
        },
      ],
      asks: [],
      spread: '100',
      spreadPercentage: '0.11',
      midPrice: '90000',
      lastUpdated: 1700000000000,
      maxTotal: '1.5',
    };
    mockUsePerpsLiveOrderBook.mockImplementation(() => ({
      orderBook: liveBook,
      isLoading: false,
      error: null,
      connectionStatus: 'connected',
      reconnect: jest.fn(),
    }));

    const { getByTestId } = renderView();

    fireEvent.press(
      getByTestId(
        `${PerpsProMarketViewSelectorsIDs.ORDER_BOOK_PANEL}-bid-row-0`,
      ),
    );

    expect(mockSetOrderType).not.toHaveBeenCalled();
    expect(mockCommitTriggerPrice).toHaveBeenCalledWith('89950');
    expect(mockSetTriggerPrice).not.toHaveBeenCalled();
    expect(mockCommitLimitPrice).not.toHaveBeenCalled();
  });

  describe('focused price field routing', () => {
    const singleBidBook: OrderBookData = {
      bids: [
        {
          price: '89950',
          size: '1.5',
          total: '1.5',
          notional: '134925',
          totalNotional: '134925',
        },
      ],
      asks: [],
      spread: '100',
      spreadPercentage: '0.11',
      midPrice: '90000',
      lastUpdated: 1700000000000,
      maxTotal: '1.5',
    };

    beforeEach(() => {
      mockUsePerpsLiveOrderBook.mockImplementation(() => ({
        orderBook: singleBidBook,
        isLoading: false,
        error: null,
        connectionStatus: 'connected',
        reconnect: jest.fn(),
      }));
    });

    it('fills a focused Scale field in place instead of switching order type', () => {
      mockOrderFormType = 'scale';
      mockActivePriceField = 'scaleStart';
      mockCommitPriceToField.mockReturnValue(true);

      const { getByTestId } = renderView();

      fireEvent.press(
        getByTestId(
          `${PerpsProMarketViewSelectorsIDs.ORDER_BOOK_PANEL}-bid-row-0`,
        ),
      );

      expect(mockCommitPriceToField).toHaveBeenCalledWith(
        'scaleStart',
        '89950',
      );
      expect(mockSetOrderType).not.toHaveBeenCalled();
      expect(mockCommitLimitPrice).not.toHaveBeenCalled();
      expect(mockCommitTriggerPrice).not.toHaveBeenCalled();
    });

    it('falls back to switching to limit when Scale has no field focused', () => {
      // With nothing focused, a Scale order-book tap still falls back to Limit.
      mockOrderFormType = 'scale';
      mockActivePriceField = null;

      const { getByTestId } = renderView();

      fireEvent.press(
        getByTestId(
          `${PerpsProMarketViewSelectorsIDs.ORDER_BOOK_PANEL}-bid-row-0`,
        ),
      );

      expect(mockCommitPriceToField).not.toHaveBeenCalled();
      expect(mockSetOrderType).toHaveBeenCalledWith('limit');
      expect(mockCommitLimitPrice).toHaveBeenCalledWith('89950');
    });

    it('falls back to the order-type default when the focused field has no registered handler', () => {
      // A stale selection (e.g. left over after a type switch outside this
      // hook's reset) must not silently swallow the tap.
      mockOrderFormType = 'stop_market';
      mockActivePriceField = 'scaleStart';
      mockCommitPriceToField.mockReturnValue(false);

      const { getByTestId } = renderView();

      fireEvent.press(
        getByTestId(
          `${PerpsProMarketViewSelectorsIDs.ORDER_BOOK_PANEL}-bid-row-0`,
        ),
      );

      expect(mockCommitPriceToField).toHaveBeenCalledWith(
        'scaleStart',
        '89950',
      );
      expect(mockCommitTriggerPrice).toHaveBeenCalledWith('89950');
      expect(mockSetOrderType).not.toHaveBeenCalled();
    });
  });

  it('commits a book price unchanged while the asset precision is unknown', () => {
    // szDecimals arrives asynchronously. Canonicalizing against the fallback
    // precision rounds a sub-dollar book price to 0, which would then be
    // committed as the limit price.
    mockSzDecimals = undefined;
    mockUsePerpsLiveOrderBook.mockImplementation(() => ({
      orderBook: buildLiveBook('0.0682341'),
      isLoading: false,
      error: null,
      connectionStatus: 'connected',
      reconnect: jest.fn(),
    }));

    const { getByTestId } = renderView();

    fireEvent.press(
      getByTestId(
        `${PerpsProMarketViewSelectorsIDs.ORDER_BOOK_PANEL}-bid-row-0`,
      ),
    );

    expect(mockCommitLimitPrice).toHaveBeenCalledWith('0.0682341');
  });

  it('canonicalizes a book price once the asset precision is known', () => {
    mockSzDecimals = 2;
    mockUsePerpsLiveOrderBook.mockImplementation(() => ({
      orderBook: buildLiveBook('0.0682341'),
      isLoading: false,
      error: null,
      connectionStatus: 'connected',
      reconnect: jest.fn(),
    }));

    const { getByTestId } = renderView();

    fireEvent.press(
      getByTestId(
        `${PerpsProMarketViewSelectorsIDs.ORDER_BOOK_PANEL}-bid-row-0`,
      ),
    );

    expect(mockCommitLimitPrice).toHaveBeenCalledWith('0.0682');
  });

  it('keeps a decimal the BTC ladder never displayed out of the limit price', () => {
    // Hyperliquid returns BTC levels as "64120.0", and BTC's market price shows
    // no decimal at all, so the filled limit price must not carry one either —
    // including while the asset precision is still unknown.
    mockSzDecimals = undefined;
    mockUsePerpsLiveOrderBook.mockImplementation(() => ({
      orderBook: { ...buildLiveBook('64120.0'), midPrice: '64125.0' },
      isLoading: false,
      error: null,
      connectionStatus: 'connected',
      reconnect: jest.fn(),
    }));

    const { getByTestId } = renderView();

    fireEvent.press(
      getByTestId(
        `${PerpsProMarketViewSelectorsIDs.ORDER_BOOK_PANEL}-bid-row-0`,
      ),
    );

    expect(mockCommitLimitPrice).toHaveBeenCalledWith('64120');
  });

  describe('Recently viewed tracking', () => {
    it('records the market view when the screen is focused', () => {
      renderView();

      expect(mockRecordMarketViewed).toHaveBeenCalledWith('BTC');
    });

    it('records the market symbol from route params', () => {
      mockRouteParams = {
        market: {
          symbol: 'ETH',
          price: '$3,000.00',
          name: 'Ethereum',
          maxLeverage: '25x',
        },
      };

      renderView();

      expect(mockRecordMarketViewed).toHaveBeenCalledWith('ETH');
    });

    it('records the routed grouped market when a Lite pick carries another exchange', () => {
      const venues = [
        { symbol: 'BTC', providerId: 'hyperliquid' },
        { symbol: 'BTC', providerId: 'lighter' },
      ];
      mockRouteParams = {
        market: {
          symbol: 'BTC',
          price: '$90,000.00',
          name: 'Bitcoin',
          maxLeverage: '40x',
          providerId: 'hyperliquid',
          marketKey: 'btc',
          venues,
        } as MockRouteParams['market'],
        providerId: 'lighter',
      };
      mockUsePerpsMarketsImpl.mockImplementation(() => ({
        markets: [{ symbol: 'BTC', providerId: 'lighter', maxLeverage: '10x' }],
        isLoading: false,
        error: null,
        hasResolvedInitialData: true,
        refresh: jest.fn(),
        isRefreshing: false,
      }));

      renderView();

      expect(mockRecordMarketViewed).toHaveBeenCalledWith('BTC', 'btc', venues);
    });

    it('does not record a view when there is no market', () => {
      mockRouteParams = {};

      renderView();

      expect(mockRecordMarketViewed).not.toHaveBeenCalled();
    });
  });

  describe('brand refresh insets', () => {
    const edgeInsets = { top: 47, bottom: 34 };
    const headerGlassTestID = `${PerpsProMarketViewSelectorsIDs.HEADER}-glass`;

    const renderWithInsets = () =>
      renderWithProvider(<PerpsProMarketView edgeInsets={edgeInsets} />, {
        state: { engine: { backgroundState } },
      });

    afterEach(() => {
      jest.mocked(selectPerpsBrandRefreshEnabled).mockReturnValue(false);
      jest
        .mocked(selectPerpsServiceInterruptionBannerEnabledFlag)
        .mockReturnValue(false);
    });

    it('reserves the floating header height and clears the home indicator', () => {
      jest.mocked(selectPerpsBrandRefreshEnabled).mockReturnValue(true);

      const { getByTestId } = renderWithInsets();
      const scrollView = getByTestId(
        PerpsProMarketViewSelectorsIDs.SCROLL_VIEW,
      );

      expect(
        within(scrollView).getByTestId(
          PerpsProMarketViewSelectorsIDs.HEADER_SPACER,
        ),
      ).toBeOnTheScreen();
      expect(
        within(scrollView).getByTestId(
          PerpsProMarketViewSelectorsIDs.BOTTOM_INSET_SPACER,
        ),
      ).toHaveStyle({ height: 34 });
      expect(getByTestId(headerGlassTestID)).toHaveStyle({ paddingTop: 47 });
    });

    it('lets the service banner pad the status bar instead of the header', () => {
      jest.mocked(selectPerpsBrandRefreshEnabled).mockReturnValue(true);
      jest
        .mocked(selectPerpsServiceInterruptionBannerEnabledFlag)
        .mockReturnValue(true);

      const { getByTestId } = renderWithInsets();

      expect(getByTestId(headerGlassTestID)).toHaveStyle({ paddingTop: 0 });
    });

    it('adds no spacers with the flag off', () => {
      const { queryByTestId } = renderView();

      expect(
        queryByTestId(PerpsProMarketViewSelectorsIDs.HEADER_SPACER),
      ).toBeNull();
      expect(
        queryByTestId(PerpsProMarketViewSelectorsIDs.BOTTOM_INSET_SPACER),
      ).toBeNull();
      expect(queryByTestId(headerGlassTestID)).toBeNull();
    });
  });
});
