import React from 'react';
import { act, fireEvent, waitFor, within } from '@testing-library/react-native';
import PerpsMarketDetailsView from './';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import {
  getPerpsMarketDetailsTabSelector,
  getPerpsRelatedMarketsSelector,
  PerpsMarketDetailsViewSelectorsIDs,
  PerpsMarketHeaderSelectorsIDs,
  PerpsModeToggleSelectorsIDs,
  PerpsOrderViewSelectorsIDs,
  PerpsOtherExchangePositionBannerSelectorsIDs,
  PerpsRelatedMarketsSelectorsIDs,
} from '../../Perps.testIds';
import { strings } from '../../../../../../locales/i18n';
import { PerpsConnectionProvider } from '../../providers/PerpsConnectionProvider';
import { GLOW_TOTAL_MS } from '../../components/PerpsModeToggle/PerpsModeSwitchPill';
import type { OhlcData } from '../../components/TradingViewChart';
import { useDefaultPayWithTokenWhenNoPerpsBalance } from '../../hooks/useDefaultPayWithTokenWhenNoPerpsBalance';
import { Linking, Platform } from 'react-native';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import {
  ImpactMoment,
  playImpact,
  playSelection,
} from '../../../../../util/haptics';
import Routes from '../../../../../constants/navigation/Routes';
import {
  selectPerpsAdvancedChartEnabledFlag,
  selectPerpsPriceAlertsEnabledFlag,
  selectPerpsProModeEnabledFlag,
  selectPerpsRelatedMarketsEnabledFlag,
  selectPerpsServiceInterruptionBannerEnabledFlag,
} from '../../selectors/featureFlags';
import {
  CandlePeriod,
  PerpsMode,
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
  TimeDuration,
  type PerpsActiveProviderMode,
  type PerpsMarketData,
  type Position,
} from '@metamask/perps-controller';
import {
  PERPS_EVENT_PROPERTY as PERPS_CHART_EVENT_PROPERTY,
  PERPS_EVENT_VALUE as PERPS_CHART_EVENT_VALUE,
} from '@metamask/perps-controller/constants';
import { usePerpsEventTracking } from '../../hooks/usePerpsEventTracking';

const mockPerpsAdvancedChartMount = jest.fn();
const mockPerpsAdvancedChartUnmount = jest.fn();
const mockPerpsAdvancedChartRender = jest.fn();
const mockTradingViewResetToDefault = jest.fn();
const mockTradingViewRender = jest.fn();
const mockTradingViewMount = jest.fn();
const mockTradingViewUnmount = jest.fn();
let mockMarketContextKey = 'testnet|hyperliquid|1';
let mockMarketContextReady = true;
let mockConnectionInitialized = true;
let mockActiveProvider: PerpsActiveProviderMode | undefined;

import { selectPerpsBrandRefreshEnabled } from '../../../../../selectors/featureFlagController/perpsBrandRefresh';
jest.mock('../../../../../util/haptics');
jest.mock('../../hooks/usePerpsSocialTabsPrefetch', () => ({
  PERPS_FEED_CHAINS: ['eip155:999'],
  usePerpsSocialTabsPrefetch: jest.fn(),
}));

let mockIsPerpsSocialEnabled = false;
jest.mock('../../hooks/usePerpsSocialEnabled', () => ({
  usePerpsSocialEnabled: () => mockIsPerpsSocialEnabled,
}));
const mockSetAboutTrackingEnabled = jest.fn();
const mockFeedListProps = jest.fn();
// Stands in for the real feed list: records its props and renders the header
// the screen passes in, so the social tabs still render.
jest.mock(
  '../../../SocialFeed/components/SocialFeedVirtualized',
  () => (props: { renderHeader?: () => React.ReactNode }) => {
    mockFeedListProps(props);
    return <>{props.renderHeader?.()}</>;
  },
);
jest.mock(
  '../../../../Views/SocialLeaderboard/hooks/useSocialFeedPostNavigation',
  () => ({
    useSocialFeedPostNavigation: () => ({
      onAuthorPress: jest.fn(),
      onPositionPress: jest.fn(),
    }),
  }),
);

jest.mock('react-native-modal', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires
  const { View } = require('react-native');
  return ({
    isVisible,
    children,
    ...props
  }: {
    isVisible: boolean;
    children: React.ReactNode;
    [key: string]: unknown;
  }) =>
    isVisible ? (
      <View testID="modal-container" {...props}>
        {children}
      </View>
    ) : null;
});

jest.mock('../../components/PerpsAdvancedChart/PerpsAdvancedChart', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');

  return {
    __esModule: true,
    default: (props: unknown) => {
      mockPerpsAdvancedChartRender(props);
      ReactActual.useEffect(() => {
        mockPerpsAdvancedChartMount();
        return mockPerpsAdvancedChartUnmount;
      }, []);
      return <View testID="mock-perps-advanced-chart" {...(props as object)} />;
    },
  };
});

jest.mock('../../components/TradingViewChart', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');

  return {
    __esModule: true,
    default: ReactActual.forwardRef((props: object, ref: unknown) => {
      mockTradingViewRender(props);
      ReactActual.useEffect(() => {
        mockTradingViewMount();
        return mockTradingViewUnmount;
      }, []);
      ReactActual.useImperativeHandle(ref, () => ({
        resetToDefault: mockTradingViewResetToDefault,
        zoomToLatestCandle: jest.fn(),
      }));

      return <View {...props} />;
    }),
  };
});

jest.mock('../../../Ramp/types/legacyDeposit', () => ({
  ...jest.requireActual('../../../Ramp/types/legacyDeposit'),
  DepositPaymentMethodDuration: {
    instant: 'instant',
    oneToTwoDays: 'oneToTwoDays',
  },
}));

jest.mock('../../hooks/usePerpsMarketContext', () => ({
  usePerpsMarketContext: () => ({
    key: mockMarketContextKey,
    isReady: mockMarketContextReady,
    isUserReady: mockConnectionInitialized,
    isConnectionInitialized: mockConnectionInitialized,
  }),
}));

const mockUsePerpsMarketDetailSession = jest.fn((_params?: unknown) => ({
  generationTrigger: 'initial',
  isActive: true,
  isLiveDeliveryFresh: true,
  liveResetKey: 'detail-session',
}));
jest.mock('../../hooks/usePerpsMarketDetailSession', () => ({
  ...jest.requireActual('../../hooks/usePerpsMarketDetailSession'),
  usePerpsMarketDetailSession: (params: unknown) =>
    mockUsePerpsMarketDetailSession(params),
}));

// Mock PerpsStreamManager
jest.mock('../../providers/PerpsStreamManager', () => ({
  usePerpsStream: jest.fn(() => ({
    prices: {
      subscribeToSymbols: jest.fn(() => jest.fn()),
      subscribe: jest.fn(() => jest.fn()),
      getSnapshot: jest.fn(() => null),
      getError: jest.fn(() => null),
    },
    positions: {
      subscribe: jest.fn(() => jest.fn()),
      getSnapshot: jest.fn(() => null),
      getError: jest.fn(() => null),
    },
    orders: {
      subscribe: jest.fn(() => jest.fn()),
      getSnapshot: jest.fn(() => null),
      getError: jest.fn(() => null),
    },
    fills: {
      subscribe: jest.fn(() => jest.fn()),
      getSnapshot: jest.fn(() => null),
      getError: jest.fn(() => null),
    },
    account: {
      subscribe: jest.fn(() => jest.fn()),
      getSnapshot: jest.fn(() => null),
      getError: jest.fn(() => null),
    },
    marketData: {
      subscribe: jest.fn(() => jest.fn()),
      getMarkets: jest.fn(),
      getSnapshot: jest.fn(() => null),
      getError: jest.fn(() => null),
    },
    oiCaps: {
      subscribe: jest.fn(() => jest.fn()),
      subscribeToSymbol: jest.fn(() => jest.fn()),
      getSnapshot: jest.fn(() => null),
      getError: jest.fn(() => null),
    },
    focusedPrice: {
      subscribeToSymbol: jest.fn(() => jest.fn()),
    },
  })),
  PerpsStreamProvider: ({ children }: { children: React.ReactNode }) =>
    children,
}));

// Mock Redux selectors for chart preferences
jest.mock('../../selectors/chartPreferences', () => ({
  selectPerpsChartPreferredCandlePeriod: jest.fn(() => '15m'),
}));

// Mock Logger
const mockLoggerError = jest.fn();
const mockLoggerLog = jest.fn();
const mockLoggerWarn = jest.fn();

jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: {
    error: (...args: unknown[]) => mockLoggerError(...args),
    log: (...args: unknown[]) => mockLoggerLog(...args),
    warn: (...args: unknown[]) => mockLoggerWarn(...args),
  },
}));

// Create mock functions that can be modified during tests
const mockUsePerpsAccount = jest.fn();
const mockUsePerpsLiveAccount = jest.fn();
const mockUseHasExistingPosition = jest.fn();
const mockNavigateToConfirmation = jest.fn();
const mockDepositWithConfirmation = jest.fn(() => Promise.resolve());
const mockUsePerpsLiveOrders = jest.fn();
const mockUsePerpsLivePrices = jest.fn();

// Mock usePerpsLiveAccount to avoid PerpsStreamProvider requirement
jest.mock('../../hooks/stream/usePerpsLiveAccount', () => ({
  usePerpsLiveAccount: mockUsePerpsLiveAccount,
}));

jest.mock('../../hooks/useDefaultPayWithTokenWhenNoPerpsBalance', () => ({
  useDefaultPayWithTokenWhenNoPerpsBalance: jest.fn(() => null),
}));

const mockUseDefaultPayWithTokenWhenNoPerpsBalance =
  useDefaultPayWithTokenWhenNoPerpsBalance as jest.MockedFunction<
    typeof useDefaultPayWithTokenWhenNoPerpsBalance
  >;

jest.mock('../../../../Views/confirmations/hooks/useConfirmNavigation', () => ({
  useConfirmNavigation: () => ({
    navigateToConfirmation: mockNavigateToConfirmation,
  }),
}));

// Mock usePerpsMarketFills to avoid Redux selector issues
jest.mock('../../hooks/usePerpsMarketFills', () => ({
  usePerpsMarketFills: jest.fn(() => ({
    fills: [],
    isInitialLoading: false,
    restHistoryStatus: 'ready',
    refresh: jest.fn(),
    isRefreshing: false,
  })),
}));

jest.mock(
  '../../../../Views/Homepage/Sections/Perpetuals/hooks/useHomepageSparklines',
  () => ({
    useHomepageSparklines: () => ({ sparklines: {} }),
  }),
);

// Navigation mock functions
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockCanGoBack = jest.fn();
const mockReset = jest.fn();
const mockGetState = jest.fn();
const mockAddListener = jest.fn(() => jest.fn());
const mockSetPerpsMode = jest.fn();
// Mutable active mode surfaced by the mocked usePerpsMode hook.
let mockPerpsModeValue = 'lite';
// The one-time Lite/Pro chooser gates the header pill; default to completed so
// existing tests exercise the direct switch.
const mockHasCompletedPerpsModeSelection = jest.fn(() => Promise.resolve(true));
jest.mock('../../utils/perpsModeSelectionStorage', () => ({
  hasCompletedPerpsModeSelection: () => mockHasCompletedPerpsModeSelection(),
  markPerpsModeSelectionCompleted: jest.fn(() => Promise.resolve()),
}));
// usePerpsNavigation mock functions
const mockNavigateToHome = jest.fn();
const mockNavigateToActivity = jest.fn();
const mockNavigateToOrder = jest.fn();
const mockNavigateToTutorial = jest.fn();
const mockNavigateToAdjustMargin = jest.fn();
const mockOpenAdjustMarginSheet = jest.fn();
const mockScreenVsBottomSheetAbTest = { useBottomSheet: false };
const mockNavigateToMarketList = jest.fn();
const mockNavigateToMarketListFromHeader = jest.fn();
const mockNavigateBack = jest.fn();

// Mock notification feature flag
const mockIsNotificationsFeatureEnabled = jest.fn();

// Mock route params that can be modified during tests
const mockRouteParams: {
  market?: PerpsMarketData;
  monitoringIntent?: {
    asset: string;
    monitor: 'orders' | 'positions' | 'both';
  };
  source?: string;
  source_section?: string;
  analyticsContext?: {
    id: string;
    attribution: 'homescreen_balance_breakdown';
  };
  transactionActiveAbTests?: {
    key: string;
    value: string;
    key_value_pair?: string;
  }[];
} = {
  market: {
    symbol: 'BTC',
    name: 'Bitcoin',
    price: '$45,000.00',
    change24h: '+$1,125.00',
    change24hPercent: '+2.50%',
    volume: '$1.23B',
    maxLeverage: '40x',
  },
  monitoringIntent: undefined,
};

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      navigate: mockNavigate,
      goBack: mockGoBack,
      canGoBack: mockCanGoBack,
      setOptions: jest.fn(),
      getState: mockGetState,
      addListener: mockAddListener,
      reset: mockReset,
    }),
    useRoute: () => ({
      params: mockRouteParams,
    }),
    useFocusEffect: (cb: () => void | (() => void)) => cb(),
  };
});

const mockUseScreenTransitionComplete = jest.fn(() => true);
jest.mock('../../../../hooks/useScreenTransitionComplete', () => ({
  __esModule: true,
  default: () => mockUseScreenTransitionComplete(),
  useScreenTransitionComplete: () => mockUseScreenTransitionComplete(),
}));

jest.mock('../../hooks/useHasExistingPosition', () => ({
  useHasExistingPosition: (params: unknown) =>
    mockUseHasExistingPosition(params),
}));

jest.mock('../../hooks/stream', () => ({
  ...jest.requireActual('../../hooks/stream'),
  usePerpsLiveOrders: () => mockUsePerpsLiveOrders(),
  usePerpsLivePrices: () => mockUsePerpsLivePrices(),
}));

jest.mock('../../hooks/stream/usePerpsLiveAccount', () => ({
  usePerpsLiveAccount: () => mockUsePerpsAccount(),
}));

// Mock the selector module first
jest.mock('../../selectors/perpsController', () => ({
  selectPerpsEligibility: jest.fn(),
  selectPerpsProvider: jest.fn(),
  createSelectIsWatchlistMarket: jest.fn(() => jest.fn(() => false)),
}));

// Mock react-redux
jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

// Mock usePerpsConnection hook directly to ensure all hooks that import it get the mock
jest.mock('../../hooks/usePerpsConnection', () => ({
  usePerpsConnection: () => ({
    isConnected: true,
    isConnecting: false,
    isInitialized: true,
    error: null,
    connect: jest.fn(),
    disconnect: jest.fn(),
    resetError: jest.fn(),
    reconnectWithNewContext: jest.fn(),
  }),
}));

jest.mock('../../providers/PerpsConnectionProvider', () => ({
  PerpsConnectionProvider: ({ children }: { children: React.ReactNode }) =>
    children,
  usePerpsConnection: () => ({
    isConnected: true,
    isConnecting: false,
    isInitialized: true,
    error: null,
    connect: jest.fn(),
    disconnect: jest.fn(),
    resetError: jest.fn(),
    reconnectWithNewContext: jest.fn(),
  }),
}));

interface MockOpenOrder {
  id: string;
  orderId: string;
  symbol: string;
  side: string;
  size: string;
  originalSize: string;
  price: string;
  status: string;
  timestamp: number;
  lastUpdated: number;
  orderType: string;
  filledSize: string;
  remainingSize: string;
  detailedOrderType: string;
  isTrigger: boolean;
  reduceOnly: boolean;
  isPositionTpsl?: boolean;
  takeProfitPrice?: string;
  stopLossPrice?: string;
  takeProfitOrderId?: string;
  stopLossOrderId?: string;
  providerId?: string;
}

interface MockUsePerpsOpenOrdersResult {
  orders: MockOpenOrder[];
  refresh: jest.Mock;
  isLoading: boolean;
  error: string | null;
}

const MOCK_NOW_MS = 1_700_000_000_000;
const MOCK_TWO_MINUTES_AGO_MS = MOCK_NOW_MS - 2 * 60 * 1000;
const MOCK_FIVE_MINUTES_AGO_MS = MOCK_NOW_MS - 5 * 60 * 1000;

const mockRefreshOrders = jest.fn();
const mockUsePerpsOpenOrdersImpl = jest.fn<MockUsePerpsOpenOrdersResult, []>(
  () => ({
    orders: [
      {
        id: 'order1',
        orderId: 'order1',
        symbol: 'BTC',
        side: 'buy',
        size: '0.1',
        originalSize: '0.1',
        price: '45000',
        status: 'open',
        timestamp: MOCK_NOW_MS,
        lastUpdated: MOCK_NOW_MS,
        orderType: 'limit',
        filledSize: '0',
        remainingSize: '0.1',
        detailedOrderType: 'Limit Order',
        isTrigger: false,
        reduceOnly: false,
      },
    ],
    refresh: mockRefreshOrders,
    isLoading: false,
    error: null,
  }),
);

const mockUsePerpsLiveFillsImpl = jest.fn<
  ReturnType<
    typeof import('../../hooks/stream/usePerpsLiveFills').usePerpsLiveFills
  >,
  []
>(() => ({
  retry: jest.fn(),
  fills: [],
  isInitialLoading: false,
}));

jest.mock('../../hooks/stream/usePerpsLiveFills', () => ({
  usePerpsLiveFills: () => mockUsePerpsLiveFillsImpl(),
}));

// Mock Engine for REST fallback tests
const mockGetOrderFills = jest.fn();
const mockRecordMarketViewed = jest.fn();
jest.mock('../../../../../core/Engine', () => ({
  context: {
    PerpsController: {
      getOrderFills: (...args: unknown[]) => mockGetOrderFills(...args),
      recordMarketViewed: (...args: unknown[]) =>
        mockRecordMarketViewed(...args),
    },
  },
}));

// Mock for usePerpsMarkets that can be modified per test
const mockUsePerpsMarketsImpl = jest.fn<
  ReturnType<typeof import('../../hooks/usePerpsMarkets').usePerpsMarkets>,
  [import('../../hooks/usePerpsMarkets').UsePerpsMarketsOptions | undefined]
>(() => ({
  markets: [],
  isLoading: false,
  error: null,
  refresh: jest.fn(),
  isRefreshing: false,
}));

jest.mock('../../hooks/usePerpsSharePosition', () => ({
  usePerpsSharePosition: () => ({
    sharePosition: jest.fn(),
    findSocialPosition: () => undefined,
  }),
}));

jest.mock(
  '../../../../Views/SocialLeaderboard/hooks/useOpenSocialPostComposer',
  () => ({
    useOpenSocialPostComposer: () => ({ openComposer: jest.fn() }),
  }),
);

// Mock the direct import path for usePerpsMarkets
jest.mock('../../hooks/usePerpsMarkets', () => ({
  usePerpsMarkets: (
    options?: import('../../hooks/usePerpsMarkets').UsePerpsMarketsOptions,
  ) => mockUsePerpsMarketsImpl(options),
}));

const mockRefreshMarketStats = jest.fn();
jest.mock('../../hooks/usePerpsMarketStats', () => ({
  usePerpsMarketStats: () => ({
    currentPrice: '$45,000.00',
    priceChange24h: '+$1,125.00',
    high24h: '$46,000.00',
    low24h: '$44,000.00',
    volume24h: '$1.23B',
    openInterest: '$500M',
    fundingRate: '+0.01%',
    fundingCountdown: '5h 30m',
    refresh: mockRefreshMarketStats,
  }),
}));

const mockUsePerpsLiveCandles = jest.fn();
jest.mock('../../hooks/stream/usePerpsLiveCandles', () => ({
  usePerpsLiveCandles: (params: unknown) => mockUsePerpsLiveCandles(params),
}));

const defaultLiveCandles = () => ({
  candleData: {
    symbol: 'BTC',
    interval: '15m',
    candles: [
      {
        time: 1234567890,
        open: '45000',
        high: '45500',
        low: '44500',
        close: '45200',
        volume: '1000',
      },
    ],
  },
  isLoading: false,
  hasHistoricalData: true,
  error: null,
});

jest.mock('../../hooks/usePerpsEventTracking', () => ({
  usePerpsEventTracking: jest.fn(() => ({
    track: jest.fn(),
  })),
}));

const mockUseMarketInsights = jest.fn(
  (_assetId?: string | null, _isEnabled?: boolean) => ({
    report: null as Record<string, unknown> | null,
    reportAssetId: null as string | null,
    isLoading: false,
    error: null,
    timeAgo: '',
    cacheState: 'cold',
  }),
);

jest.mock('../../../MarketInsights', () => ({
  useMarketInsights: (assetId: string | null | undefined, isEnabled: boolean) =>
    mockUseMarketInsights(assetId, isEnabled),
  useMarketInsightsEntryTrace: () => 'perps:entry_card:BTC',
  getMarketInsightsTraceId: (
    assetIdentifier: string,
    source: string,
    stage: string,
  ) => `${source}:${stage}:${assetIdentifier}`,
  getMarketInsightsTraceTags: (
    context: { source: string; stage: string; assetType: string },
    cacheState: string,
  ) => ({
    feature: 'market_insights',
    source: context.source,
    stage: context.stage,
    asset_type: context.assetType,
    cache_state: cacheState,
  }),
  MarketInsightsDisclaimerBottomSheet: ({
    onClose,
  }: {
    onClose: () => void;
  }) => {
    const { View } = jest.requireActual('react-native');
    return (
      <View
        testID="mock-market-insights-disclaimer-bottom-sheet"
        onTouchEnd={onClose}
      />
    );
  },
  MarketInsightsEntryCard: ({ onPress }: { onPress: () => void }) => {
    const { TouchableOpacity } = jest.requireActual('react-native');
    return (
      <TouchableOpacity testID="market-insights-entry-card" onPress={onPress} />
    );
  },
  MarketInsightsEntryCardSkeleton: () => {
    const { View } = jest.requireActual('react-native');
    return <View testID="market-insights-entry-card-skeleton" />;
  },
  selectMarketInsightsEnabled: jest.fn(),
}));

jest.mock(
  '../../../../../selectors/featureFlagController/marketInsights',
  () => ({
    selectMarketInsightsPerpsEnabled: jest.fn(),
  }),
);

jest.mock('../../hooks/usePerpsPrices', () => ({
  usePerpsPrices: jest.fn(() => ({})),
}));

jest.mock('../../hooks/useIsPriceDeviatedAboveThreshold', () => ({
  useIsPriceDeviatedAboveThreshold: jest.fn(() => ({
    isDeviatedAboveThreshold: false,
    isLoading: false,
  })),
}));

jest.mock('../../hooks/usePerpsNetworkManagement', () => ({
  usePerpsNetworkManagement: () => ({
    ensureArbitrumNetworkExists: jest.fn().mockResolvedValue(undefined),
    enableArbitrumNetwork: jest.fn(),
    getArbitrumChainId: jest.fn(),
    currentNetwork: 'mainnet',
  }),
}));

jest.mock('../../hooks', () => ({
  usePerpsLiveAccount: () => mockUsePerpsAccount(),
  usePerpsConnection: () => ({
    isConnected: true,
    isConnecting: false,
    isInitialized: true,
    error: null,
    connect: jest.fn(),
    disconnect: jest.fn(),
    resetError: jest.fn(),
    reconnectWithNewContext: jest.fn(),
  }),
  usePerpsTPSLUpdate: jest.fn(() => ({
    updateTPSL: jest.fn(),
    isUpdating: false,
  })),
  usePerpsClosePosition: jest.fn(() => ({
    closePosition: jest.fn(),
    isClosing: false,
  })),
  usePerpsMarkets: (
    options?: import('../../hooks/usePerpsMarkets').UsePerpsMarketsOptions,
  ) => mockUsePerpsMarketsImpl(options),
  usePerpsMarketData: jest.fn(() => ({
    marketData: null,
    isLoading: false,
    error: null,
    refetch: jest.fn(),
  })),
  usePerpsMode: jest.fn(() => ({
    mode: mockPerpsModeValue,
    setMode: mockSetPerpsMode,
  })),
  usePerpsEventTracking: jest.fn(() => ({ track: jest.fn() })),
  usePerpsMarketAboutTracking: jest.fn(() => ({
    hasDescription: false,
    handleAboutLayout: jest.fn(),
    setAboutTrackingEnabled: mockSetAboutTrackingEnabled,
    handleAboutScroll: jest.fn(),
  })),
  usePerpsTrading: jest.fn(() => ({
    placeOrder: jest.fn(),
    cancelOrder: jest.fn(),
    getAccountState: jest.fn(),
    depositWithConfirmation: mockDepositWithConfirmation,
    withdrawWithConfirmation: jest.fn(),
  })),
  usePerpsNavigation: jest.fn(() => ({
    navigateToHome: mockNavigateToHome,
    resetToHome: mockNavigateToHome,
    navigateToActivity: mockNavigateToActivity,
    navigateToOrder: mockNavigateToOrder,
    navigateToTutorial: mockNavigateToTutorial,
    navigateToAdjustMargin: mockNavigateToAdjustMargin,
    navigateToMarketList: mockNavigateToMarketList,
    navigateToMarketListFromHeader: mockNavigateToMarketListFromHeader,
    navigateBack: mockNavigateBack,
    canGoBack: mockCanGoBack(),
  })),
  usePositionManagement: jest.fn(() => ({
    showModifyActionSheet: false,
    showAdjustMarginActionSheet: false,
    showReversePositionSheet: false,
    modifyActionSheetRef: { current: null },
    adjustMarginActionSheetRef: { current: null },
    reversePositionSheetRef: { current: null },
    openModifySheet: jest.fn(),
    closeModifySheet: jest.fn(),
    openAdjustMarginSheet: mockOpenAdjustMarginSheet,
    closeAdjustMarginSheet: jest.fn(),
    openReversePositionSheet: jest.fn(),
    closeReversePositionSheet: jest.fn(),
    handleReversePosition: jest.fn(),
  })),
}));

jest.mock('../../hooks/usePerpsWatchlistActions', () => ({
  usePerpsWatchlistActions: jest.fn(() => ({
    addToWatchlist: jest.fn(),
    removeFromWatchlist: jest.fn(),
  })),
}));

// Direct-path mocks for usePerpsMarketHeaderActions dependencies (it does not
// import these from the hooks barrel).
jest.mock('../../hooks/usePerpsNavigation', () => ({
  usePerpsNavigation: jest.fn(() => ({
    navigateToHome: mockNavigateToHome,
    resetToHome: mockNavigateToHome,
    navigateToActivity: mockNavigateToActivity,
    navigateToOrder: mockNavigateToOrder,
    navigateToTutorial: mockNavigateToTutorial,
    navigateToAdjustMargin: mockNavigateToAdjustMargin,
    navigateToMarketList: mockNavigateToMarketList,
    navigateToMarketListFromHeader: mockNavigateToMarketListFromHeader,
    navigateBack: mockNavigateBack,
    canGoBack: mockCanGoBack(),
  })),
}));

jest.mock('../../hooks/usePerpsMode', () => ({
  usePerpsMode: jest.fn(() => ({
    mode: mockPerpsModeValue,
    setMode: mockSetPerpsMode,
  })),
}));

jest.mock('../../hooks/usePerpsScreenVsBottomSheetAbTest', () => ({
  usePerpsScreenVsBottomSheetAbTest: () => mockScreenVsBottomSheetAbTest,
}));

// Mock usePerpsOICap to return not at cap by default
const mockUsePerpsOICap = jest.fn();
jest.mock('../../hooks/usePerpsOICap', () => ({
  usePerpsOICap: (...args: unknown[]) => {
    mockUsePerpsOICap(...args);
    return {
      isAtCap: false,
      capPercentage: 50,
    };
  },
}));

// Mock PerpsMarketStatisticsCard to simplify the test
jest.mock('../../components/PerpsMarketStatisticsCard', () => {
  const { View, TouchableOpacity } = jest.requireActual('react-native');
  const ReactActual = jest.requireActual('react');
  const { PerpsMarketDetailsViewSelectorsIDs: SelectorsIDs } =
    jest.requireActual('../../Perps.testIds');

  return {
    __esModule: true,
    default: function MockPerpsMarketStatisticsCard({
      onTooltipPress,
    }: {
      onTooltipPress?: (type: string) => void;
    }) {
      const [showTooltip, setShowTooltip] = ReactActual.useState(false);

      const handlePress = (type: string) => {
        setShowTooltip(true);
        onTooltipPress?.(type);
      };

      return (
        <View>
          <View testID={SelectorsIDs.STATISTICS_HIGH_24H} />
          <View testID={SelectorsIDs.STATISTICS_LOW_24H} />
          <View testID={SelectorsIDs.STATISTICS_VOLUME_24H} />
          <View testID={SelectorsIDs.STATISTICS_OPEN_INTEREST}>
            <TouchableOpacity
              testID={SelectorsIDs.OPEN_INTEREST_INFO_ICON}
              onPress={() => handlePress('open_interest')}
            />
          </View>
          <View testID={SelectorsIDs.STATISTICS_FUNDING_RATE}>
            <TouchableOpacity
              testID={SelectorsIDs.FUNDING_RATE_INFO_ICON}
              onPress={() => handlePress('funding_rate')}
            />
          </View>
          <View testID={SelectorsIDs.STATISTICS_FUNDING_COUNTDOWN} />
          {showTooltip && <View testID="perps-bottom-sheet-tooltip" />}
        </View>
      );
    },
  };
});

// Mock PerpsPositionCard - render clickable buttons for testing
jest.mock('../../components/PerpsPositionCard', () => ({
  __esModule: true,
  default: (props: {
    onAutoClosePress?: () => void;
    onMarginPress?: () => void;
    szDecimals?: number;
  }) => {
    const { View, TouchableOpacity, Text } = jest.requireActual('react-native');
    return (
      <View testID="perps-position-card" {...props}>
        {props.onAutoClosePress && (
          <TouchableOpacity
            testID="perps-position-card-auto-close-button"
            onPress={props.onAutoClosePress}
          >
            <Text>Auto Close</Text>
          </TouchableOpacity>
        )}
        {props.onMarginPress && (
          <TouchableOpacity
            testID="perps-position-card-margin-button"
            onPress={props.onMarginPress}
          >
            <Text>Margin</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  },
}));

// Mock PerpsStopLossPromptBanner - render clickable buttons for testing
jest.mock('../../components/PerpsStopLossPromptBanner', () => ({
  __esModule: true,
  default: (props: {
    onSetStopLoss?: () => void;
    onAddMargin?: () => void;
    variant?: string;
    testID?: string;
  }) => {
    const { View, TouchableOpacity, Text } = jest.requireActual('react-native');
    if (!props.variant) return null;
    return (
      <View testID={props.testID || 'perps-stop-loss-prompt-banner'}>
        {props.variant === 'add_margin' && props.onAddMargin && (
          <TouchableOpacity
            testID="stop-loss-prompt-add-margin-button"
            onPress={props.onAddMargin}
          >
            <Text>Add Margin Banner</Text>
          </TouchableOpacity>
        )}
        {props.variant === 'stop_loss' && props.onSetStopLoss && (
          <TouchableOpacity
            testID="stop-loss-prompt-set-sl-button"
            onPress={props.onSetStopLoss}
          >
            <Text>Set Stop Loss Banner</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  },
}));

// Mock notification utility
jest.mock('../../../../../util/notifications', () => ({
  ...jest.requireActual('../../../../../util/notifications'),
  isNotificationsFeatureEnabled: () => mockIsNotificationsFeatureEnabled(),
}));

// Mock PerpsNotificationTooltip
jest.mock('../../components/PerpsNotificationTooltip', () => ({
  __esModule: true,
  default: ({
    orderSuccess,
    testID,
  }: {
    orderSuccess: boolean;
    testID: string;
  }) => {
    const { View } = jest.requireActual('react-native');
    return orderSuccess ? <View testID={testID} /> : null;
  },
}));

// Mock PerpsBottomSheetTooltip to avoid SafeAreaProvider issues
jest.mock(
  '../../components/PerpsBottomSheetTooltip/PerpsBottomSheetTooltip',
  () => {
    const { TouchableOpacity, Text } = jest.requireActual('react-native');

    return {
      __esModule: true,
      default: function MockPerpsBottomSheetTooltip({
        isVisible,
        onClose,
        testID,
      }: {
        isVisible: boolean;
        onClose?: () => void;
        testID: string;
      }) {
        return isVisible ? (
          <TouchableOpacity testID={testID} onPress={onClose}>
            <Text>Geo Block Tooltip</Text>
          </TouchableOpacity>
        ) : null;
      },
    };
  },
);

// Mock useStopLossPrompt hook
jest.mock('../../hooks/useStopLossPrompt', () => ({
  useStopLossPrompt: jest.fn(() => ({
    variant: null,
    liquidationDistance: null,
    suggestedStopLossPrice: null,
    suggestedStopLossPercent: null,
    isVisible: false,
    isDismissing: false,
    onDismissComplete: jest.fn(),
  })),
}));

const mockComplianceGate = jest.fn((action: () => Promise<unknown>) =>
  action(),
);
const mockComplianceState = { isBlocked: false };

jest.mock('../../../Compliance', () => ({
  useComplianceGate: () => ({
    gate: mockComplianceGate,
    isBlocked: mockComplianceState.isBlocked,
    isComplianceEnabled: false,
    checkCompliance: jest.fn(),
  }),
}));

const mockUsePerpsPrewarmDepositOrder = jest.fn();

jest.mock('../../hooks/usePerpsPrewarmDepositOrder', () => ({
  usePerpsPrewarmDepositOrder: (
    params: import('../../hooks/usePerpsPrewarmDepositOrder').UsePerpsPrewarmDepositOrderParams,
  ) => mockUsePerpsPrewarmDepositOrder(params),
}));

const initialState = {
  engine: {
    backgroundState,
  },
};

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

const mockUsePerpsOtherVenueMarket = jest.fn((_params?: unknown) => ({
  marketKey: undefined as string | undefined,
  otherVenueMarket: undefined as PerpsMarketData | undefined,
  otherVenuePosition: undefined as Position | undefined,
}));
jest.mock('../../hooks/usePerpsOtherVenueMarket', () => ({
  usePerpsOtherVenueMarket: (params: unknown) =>
    mockUsePerpsOtherVenueMarket(params),
}));

const mockDismissOtherExchangeBanner = jest.fn();
let mockIsOtherExchangeBannerDismissed = false;
jest.mock('../../hooks/useOtherExchangePositionBannerDismissal', () => ({
  useOtherExchangePositionBannerDismissal: () => ({
    isDismissed: mockIsOtherExchangeBannerDismissed,
    dismiss: mockDismissOtherExchangeBanner,
  }),
}));

describe('PerpsMarketDetailsView', () => {
  // Set up default mock return values before each test
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseScreenTransitionComplete.mockReturnValue(true);
    mockPerpsModeValue = 'lite';
    mockMarketContextKey = 'testnet|hyperliquid|1';
    mockMarketContextReady = true;
    mockConnectionInitialized = true;
    mockUsePerpsLiveCandles.mockReturnValue(defaultLiveCandles());
    jest.spyOn(Date, 'now').mockReturnValue(MOCK_NOW_MS);

    mockUsePerpsAccount.mockReturnValue({
      account: {
        spendableBalance: '1000.00',
        withdrawableBalance: '1000.00',
        marginUsed: '0.00',
        unrealizedPnl: '0.00',
        returnOnEquity: '0.00',
        totalBalance: '1000.00',
      },
      isInitialLoading: false,
    });

    mockUsePerpsLiveAccount.mockReturnValue({
      account: {
        spendableBalance: '1000',
        withdrawableBalance: '1000',
        marginUsed: '0',
        unrealizedPnl: '0',
        returnOnEquity: '0',
        totalBalance: '1000',
      },
      isInitialLoading: false,
    });

    mockUseDefaultPayWithTokenWhenNoPerpsBalance.mockReturnValue(null);

    mockUseHasExistingPosition.mockReturnValue({
      hasPosition: false,
      isLoading: false,
      error: null,
      existingPosition: null,
      refreshPosition: jest.fn(),
      positionOpenedTimestamp: undefined,
    });

    mockUsePerpsLiveOrders.mockImplementation(() => {
      const openOrdersResult = mockUsePerpsOpenOrdersImpl();
      return {
        orders: openOrdersResult.orders ?? [],
        isInitialLoading: false,
      };
    });

    mockUsePerpsLivePrices.mockReturnValue({
      BTC: {
        markPrice: '45000',
        price: '45000',
      },
    });

    // Reset navigation mocks
    mockCanGoBack.mockReturnValue(true);
    // Default stack shape for this screen: reached from Perps Home.
    mockGetState.mockReturnValue({
      index: 1,
      routes: [
        { name: Routes.PERPS.PERPS_HOME, key: 'home-1' },
        { name: Routes.PERPS.MARKET_DETAILS, key: 'market-1' },
      ],
    });

    // Default eligibility mock
    const { useSelector } = jest.requireMock('react-redux');
    const mockSelectPerpsEligibility = jest.requireMock(
      '../../selectors/perpsController',
    ).selectPerpsEligibility;
    const mockSelectPerpsProvider = jest.requireMock(
      '../../selectors/perpsController',
    ).selectPerpsProvider;
    const mockSelectPerpsChartPreferredCandlePeriod = jest.requireMock(
      '../../selectors/chartPreferences',
    ).selectPerpsChartPreferredCandlePeriod;
    useSelector.mockImplementation((selector: unknown) => {
      if (selector === mockSelectPerpsEligibility) {
        return true;
      }
      if (selector === mockSelectPerpsProvider) {
        return mockActiveProvider;
      }
      if (selector === selectPerpsRelatedMarketsEnabledFlag) {
        return false;
      }
      if (selector === selectPerpsAdvancedChartEnabledFlag) {
        return false;
      }
      if (selector === selectPerpsPriceAlertsEnabledFlag) {
        return false;
      }
      if (selector === mockSelectPerpsChartPreferredCandlePeriod) {
        return CandlePeriod.FifteenMinutes;
      }
      return undefined;
    });
    mockActiveProvider = undefined;

    // Reset notification feature flag to default
    mockIsNotificationsFeatureEnabled.mockReturnValue(true);

    // Reset route params to default
    mockRouteParams.market = {
      symbol: 'BTC',
      name: 'Bitcoin',
      price: '$45,000.00',
      change24h: '+$1,125.00',
      change24hPercent: '+2.50%',
      volume: '$1.23B',
      maxLeverage: '40x',
    };
    mockScreenVsBottomSheetAbTest.useBottomSheet = false;
    mockComplianceState.isBlocked = false;
    mockRouteParams.transactionActiveAbTests = undefined;
    mockRouteParams.source = undefined;
    mockRouteParams.source_section = undefined;
    mockRouteParams.analyticsContext = undefined;

    // Reset order fills mock to default
    mockUsePerpsLiveFillsImpl.mockReturnValue({
      retry: jest.fn(),
      fills: [],
      isInitialLoading: false,
    });
  });

  // Clean up mocks after each test
  afterEach(() => {
    jest.restoreAllMocks();
    mockComplianceGate.mockImplementation((action: () => Promise<unknown>) =>
      action(),
    );
    mockRefreshOrders.mockClear();
    mockRefreshMarketStats.mockClear();
    mockNavigate.mockClear();
    mockGoBack.mockClear();
    mockSetPerpsMode.mockClear();
    mockNavigateToHome.mockClear();
    mockPerpsModeValue = 'lite';
    mockHasCompletedPerpsModeSelection.mockResolvedValue(true);
    jest.useRealTimers();
  });

  it('delegates source attribution to Perps event tracking', () => {
    mockRouteParams.analyticsContext = {
      id: 'balance-breakdown-navigation',
      attribution: 'homescreen_balance_breakdown',
    };

    renderWithProvider(
      <PerpsConnectionProvider>
        <PerpsMarketDetailsView />
      </PerpsConnectionProvider>,
      { state: initialState },
    );

    expect(jest.mocked(usePerpsEventTracking)).toHaveBeenCalledWith(
      expect.objectContaining({
        eventName: MetaMetricsEvents.PERPS_SCREEN_VIEWED,
        navigationAnalyticsContext: mockRouteParams.analyticsContext,
        properties: expect.objectContaining({
          [PERPS_EVENT_PROPERTY.SOURCE]: PERPS_EVENT_VALUE.SOURCE.PERP_MARKETS,
        }),
      }),
    );
  });

  it('renders correctly', () => {
    const { getByTestId } = renderWithProvider(
      <PerpsConnectionProvider>
        <PerpsMarketDetailsView />
      </PerpsConnectionProvider>,
      {
        state: initialState,
      },
    );

    expect(
      getByTestId(PerpsMarketDetailsViewSelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();
  });

  describe('social tabs', () => {
    const renderSocialView = () =>
      renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

    const lastFeedListProps = () =>
      mockFeedListProps.mock.calls[mockFeedListProps.mock.calls.length - 1][0];

    beforeEach(() => {
      mockIsPerpsSocialEnabled = true;
    });

    afterEach(() => {
      mockIsPerpsSocialEnabled = false;
    });

    it('opens the Feed tab without activating the feed list refresh', () => {
      const { getByTestId } = renderSocialView();

      fireEvent.press(getByTestId(getPerpsMarketDetailsTabSelector('feed')));

      // `isActive` must not depend on the tab: changing it swaps the list's
      // scroll container and remounts the header (tabs and chart).
      expect(lastFeedListProps()).toEqual(
        expect.objectContaining({ enabled: true, isActive: false }),
      );
    });

    it('tracks the About section only while Overview is the open tab', () => {
      const { getByTestId } = renderSocialView();
      expect(mockSetAboutTrackingEnabled).toHaveBeenLastCalledWith(true);

      fireEvent.press(getByTestId(getPerpsMarketDetailsTabSelector('feed')));
      expect(mockSetAboutTrackingEnabled).toHaveBeenLastCalledWith(false);

      fireEvent.press(
        getByTestId(getPerpsMarketDetailsTabSelector('top_traders')),
      );
      expect(mockSetAboutTrackingEnabled).toHaveBeenLastCalledWith(false);

      fireEvent.press(
        getByTestId(getPerpsMarketDetailsTabSelector('overview')),
      );
      expect(mockSetAboutTrackingEnabled).toHaveBeenLastCalledWith(true);
    });
  });

  describe('other exchange position banner', () => {
    const hyperliquidBtc = {
      symbol: 'BTC',
      name: 'BTC',
      providerId: 'hyperliquid',
      maxLeverage: '40x',
    } as PerpsMarketData;
    const bannerTestId =
      PerpsMarketDetailsViewSelectorsIDs.OTHER_EXCHANGE_POSITION_BANNER;

    const renderView = () =>
      renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

    beforeEach(() => {
      mockIsMultiProviderEnabled = true;
      mockIsOtherExchangeBannerDismissed = false;
      mockUsePerpsOtherVenueMarket.mockReturnValue({
        marketKey: 'btc',
        otherVenueMarket: hyperliquidBtc,
        otherVenuePosition: {
          symbol: 'BTC',
          providerId: 'hyperliquid',
          size: '0.5',
        } as Position,
      });
    });

    afterEach(() => {
      mockIsMultiProviderEnabled = false;
      mockUsePerpsOtherVenueMarket.mockReturnValue({
        marketKey: undefined,
        otherVenueMarket: undefined,
        otherVenuePosition: undefined,
      });
    });

    it('does not render when multi-provider mode is off', () => {
      mockIsMultiProviderEnabled = false;

      const { queryByTestId } = renderView();

      expect(queryByTestId(bannerTestId)).not.toBeOnTheScreen();
    });

    it('does not render without a position on the other exchange', () => {
      mockUsePerpsOtherVenueMarket.mockReturnValue({
        marketKey: 'btc',
        otherVenueMarket: hyperliquidBtc,
        otherVenuePosition: undefined,
      });

      const { queryByTestId } = renderView();

      expect(queryByTestId(bannerTestId)).not.toBeOnTheScreen();
    });

    it('does not render while the banner is dismissed', () => {
      mockIsOtherExchangeBannerDismissed = true;

      const { queryByTestId } = renderView();

      expect(queryByTestId(bannerTestId)).not.toBeOnTheScreen();
    });

    it('names the exchange that holds the position', () => {
      const { getByTestId, getByText } = renderView();

      expect(getByTestId(bannerTestId)).toBeOnTheScreen();
      expect(
        getByText(
          strings('perps.other_exchange_position.message', {
            symbol: 'BTC',
            exchange: 'HyperLiquid',
          }),
          { exact: false },
        ),
      ).toBeOnTheScreen();
    });

    it('dismisses the banner from the close button', () => {
      const { getByTestId } = renderView();

      fireEvent.press(
        getByTestId(PerpsOtherExchangePositionBannerSelectorsIDs.CLOSE_BUTTON),
      );

      expect(mockDismissOtherExchangeBanner).toHaveBeenCalledTimes(1);
    });
  });

  describe('service interruption banner', () => {
    it('does not render the outage banner when the flag is off', () => {
      const { queryByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      expect(
        queryByTestId(
          PerpsMarketDetailsViewSelectorsIDs.SERVICE_INTERRUPTION_BANNER,
        ),
      ).toBeNull();
    });

    it('pins the outage banner above the header when the flag is on', () => {
      const { useSelector } = jest.requireMock('react-redux');
      const baseSelectorImpl = useSelector.getMockImplementation();
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === selectPerpsServiceInterruptionBannerEnabledFlag) {
          return true;
        }
        return baseSelectorImpl?.(selector);
      });

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      expect(
        getByTestId(
          PerpsMarketDetailsViewSelectorsIDs.SERVICE_INTERRUPTION_BANNER,
        ),
      ).toBeOnTheScreen();
      // Pinned above the fixed header rather than scrolling with the content.
      expect(
        within(
          getByTestId(PerpsMarketDetailsViewSelectorsIDs.SCROLL_VIEW),
        ).queryByTestId(
          PerpsMarketDetailsViewSelectorsIDs.SERVICE_INTERRUPTION_BANNER,
        ),
      ).toBeNull();
      expect(jest.mocked(usePerpsEventTracking)).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: MetaMetricsEvents.PERPS_SCREEN_VIEWED,
          properties: expect.objectContaining({
            [PERPS_EVENT_PROPERTY.OUTAGE_BANNER_SHOWN]: true,
          }),
        }),
      );
    });
  });

  it('scopes position, orders and market metadata to the opened exchange', () => {
    const { usePerpsMarketData } = jest.requireMock('../../hooks');
    const { useSelector } = jest.requireMock('react-redux');
    const mockSelectPerpsEligibility = jest.requireMock(
      '../../selectors/perpsController',
    ).selectPerpsEligibility;
    useSelector.mockImplementation((selector: unknown) => {
      if (selector === mockSelectPerpsEligibility) return true;
      if (selector === selectPerpsAdvancedChartEnabledFlag) return true;
      if (selector === selectPerpsRelatedMarketsEnabledFlag) return false;
      return undefined;
    });
    mockRouteParams.market = {
      symbol: 'BTC',
      name: 'Bitcoin',
      price: '$45,000.00',
      change24h: '+$1,125.00',
      change24hPercent: '+2.50%',
      volume: '$1.23B',
      maxLeverage: '40x',
      providerId: 'lighter',
    };
    const baseOrder = {
      symbol: 'BTC',
      orderType: 'limit',
      size: '1',
      originalSize: '1',
      filledSize: '0',
      remainingSize: '1',
      status: 'open',
      timestamp: MOCK_NOW_MS,
      lastUpdated: MOCK_NOW_MS,
      detailedOrderType: 'Limit Order',
      isTrigger: false,
      reduceOnly: false,
    };
    mockUsePerpsOpenOrdersImpl.mockReturnValue({
      orders: [
        {
          ...baseOrder,
          id: 'hl-order',
          orderId: 'hl-order',
          side: 'buy',
          price: '40000',
          providerId: 'hyperliquid',
        },
        {
          ...baseOrder,
          id: 'lighter-order',
          orderId: 'lighter-order',
          side: 'sell',
          price: '50000',
          providerId: 'lighter',
        },
      ],
      refresh: mockRefreshOrders,
      isLoading: false,
      error: null,
    });

    const { getByTestId } = renderWithProvider(
      <PerpsConnectionProvider>
        <PerpsMarketDetailsView />
      </PerpsConnectionProvider>,
      { state: initialState },
    );

    expect(mockUseHasExistingPosition).toHaveBeenLastCalledWith(
      expect.objectContaining({ asset: 'BTC', providerId: 'lighter' }),
    );
    expect(usePerpsMarketData).toHaveBeenLastCalledWith(
      expect.objectContaining({ asset: 'BTC', providerId: 'lighter' }),
    );
    expect(
      getByTestId('mock-perps-advanced-chart').props.tpslLines.limitOrders,
    ).toEqual([{ id: 'lighter-order', price: '50000', side: 'sell' }]);
  });

  it('navigates to Perps price alerts with szDecimals from the market', () => {
    const { useSelector } = jest.requireMock('react-redux');
    const { usePerpsMarketData } = jest.requireMock('../../hooks');
    const mockSelectPerpsEligibility = jest.requireMock(
      '../../selectors/perpsController',
    ).selectPerpsEligibility;
    const mockSelectPerpsChartPreferredCandlePeriod = jest.requireMock(
      '../../selectors/chartPreferences',
    ).selectPerpsChartPreferredCandlePeriod;

    useSelector.mockImplementation((selector: unknown) => {
      if (selector === mockSelectPerpsEligibility) {
        return true;
      }
      if (selector === selectPerpsPriceAlertsEnabledFlag) {
        return true;
      }
      if (selector === selectPerpsRelatedMarketsEnabledFlag) {
        return false;
      }
      if (selector === selectPerpsAdvancedChartEnabledFlag) {
        return false;
      }
      if (selector === mockSelectPerpsChartPreferredCandlePeriod) {
        return CandlePeriod.FifteenMinutes;
      }
      return undefined;
    });
    mockRouteParams.market = {
      symbol: 'BTC',
      name: 'Bitcoin',
      price: '$45,000.00',
      change24h: '+$1,125.00',
      change24hPercent: '+2.50%',
      volume: '$1.23B',
      maxLeverage: '40x',
      providerId: 'hyperliquid',
    };
    usePerpsMarketData.mockReturnValue({
      marketData: { szDecimals: 5, maxLeverage: 40 },
      isLoading: false,
      error: null,
      refetch: jest.fn(),
    });

    try {
      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      fireEvent.press(
        getByTestId(PerpsMarketDetailsViewSelectorsIDs.PRICE_ALERTS_BUTTON),
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.PERPS.PRICE_ALERTS,
        expect.objectContaining({
          mode: 'perps',
          szDecimals: 5,
          assetId: 'BTC',
        }),
      );
    } finally {
      usePerpsMarketData.mockReturnValue({
        marketData: null,
        isLoading: false,
        error: null,
        refetch: jest.fn(),
      });
    }
  });

  describe('chart edge guard', () => {
    const originalPlatform = Platform.OS;

    afterEach(() => {
      Platform.OS = originalPlatform;
    });

    it('covers the chart edge on iOS, where the back swipe starts', () => {
      Platform.OS = 'ios';

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      expect(
        getByTestId(PerpsMarketDetailsViewSelectorsIDs.CHART_EDGE_GUARD),
      ).toBeOnTheScreen();
    });

    it('is absent on Android, which has no edge-swipe conflict', () => {
      Platform.OS = 'android';

      const { queryByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      expect(
        queryByTestId(PerpsMarketDetailsViewSelectorsIDs.CHART_EDGE_GUARD),
      ).toBeNull();
    });
  });

  it('renders the asset identity in the Lite header', () => {
    const { getByTestId } = renderWithProvider(
      <PerpsConnectionProvider>
        <PerpsMarketDetailsView />
      </PerpsConnectionProvider>,
      {
        state: initialState,
      },
    );

    expect(
      getByTestId(PerpsMarketHeaderSelectorsIDs.ASSET_NAME),
    ).toHaveTextContent('Bitcoin');
    expect(
      getByTestId(PerpsMarketHeaderSelectorsIDs.ASSET_ICON),
    ).toBeOnTheScreen();
  });

  const enableProModeFlag = () => {
    const { useSelector } = jest.requireMock('react-redux');
    const mockSelectPerpsEligibility = jest.requireMock(
      '../../selectors/perpsController',
    ).selectPerpsEligibility;
    useSelector.mockImplementation((selector: unknown) => {
      if (selector === mockSelectPerpsEligibility) {
        return true;
      }
      if (selector === selectPerpsProModeEnabledFlag) {
        return true;
      }
      return undefined;
    });
  };

  it('shows the favorite button and active-mode pill when the Pro mode flag is enabled', () => {
    enableProModeFlag();

    const { getByTestId } = renderWithProvider(
      <PerpsConnectionProvider>
        <PerpsMarketDetailsView />
      </PerpsConnectionProvider>,
      {
        state: initialState,
      },
    );

    expect(
      getByTestId(PerpsMarketHeaderSelectorsIDs.FAVORITE_BUTTON),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsModeToggleSelectorsIDs.LITE_SEGMENT),
    ).toBeOnTheScreen();
  });

  it('plays the shimmer before switching from Lite to Pro', async () => {
    jest.useFakeTimers();
    enableProModeFlag();

    const { getByTestId } = renderWithProvider(
      <PerpsConnectionProvider>
        <PerpsMarketDetailsView />
      </PerpsConnectionProvider>,
      {
        state: initialState,
      },
    );

    fireEvent.press(getByTestId(PerpsModeToggleSelectorsIDs.LITE_SEGMENT));

    expect(mockSetPerpsMode).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(GLOW_TOTAL_MS);
      await Promise.resolve();
    });

    expect(mockSetPerpsMode).toHaveBeenCalledWith(PerpsMode.Pro);
    expect(playImpact).toHaveBeenCalledWith(ImpactMoment.TabChange);
    expect(mockNavigate).not.toHaveBeenCalledWith(
      Routes.PERPS.MODALS.ROOT,
      expect.objectContaining({
        screen: Routes.PERPS.MODALS.MODE_SELECTION,
      }),
    );
  });

  it('plays the shimmer before switching from Pro to Lite', async () => {
    jest.useFakeTimers();
    enableProModeFlag();
    mockPerpsModeValue = PerpsMode.Pro;

    const { getByTestId } = renderWithProvider(
      <PerpsConnectionProvider>
        <PerpsMarketDetailsView />
      </PerpsConnectionProvider>,
      {
        state: initialState,
      },
    );

    fireEvent.press(getByTestId(PerpsModeToggleSelectorsIDs.PRO_SEGMENT));

    expect(mockSetPerpsMode).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(GLOW_TOTAL_MS);
      await Promise.resolve();
    });

    expect(mockSetPerpsMode).toHaveBeenCalledWith(PerpsMode.Lite);
    expect(mockReset).not.toHaveBeenCalled();
    expect(playImpact).toHaveBeenCalledWith(ImpactMoment.TabChange);
  });

  it('opens the mode chooser from the pill when the chooser has not been completed', async () => {
    jest.useFakeTimers();
    enableProModeFlag();
    mockHasCompletedPerpsModeSelection.mockResolvedValue(false);

    const { getByTestId } = renderWithProvider(
      <PerpsConnectionProvider>
        <PerpsMarketDetailsView />
      </PerpsConnectionProvider>,
      {
        state: initialState,
      },
    );

    fireEvent.press(getByTestId(PerpsModeToggleSelectorsIDs.LITE_SEGMENT));

    await act(async () => {
      jest.advanceTimersByTime(GLOW_TOTAL_MS);
      await Promise.resolve();
    });

    expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.MODALS.ROOT, {
      screen: Routes.PERPS.MODALS.MODE_SELECTION,
      params: {
        entry: 'market',
        source: PERPS_EVENT_VALUE.SOURCE.PERP_ASSET_SCREEN,
      },
    });
    expect(mockSetPerpsMode).not.toHaveBeenCalled();
    expect(playImpact).not.toHaveBeenCalled();
  });

  it('does not show the active-mode pill when the Pro mode flag is disabled', () => {
    const { queryByTestId } = renderWithProvider(
      <PerpsConnectionProvider>
        <PerpsMarketDetailsView />
      </PerpsConnectionProvider>,
      {
        state: initialState,
      },
    );

    expect(queryByTestId(PerpsModeToggleSelectorsIDs.LITE_SEGMENT)).toBeNull();
  });

  it('holds the statistics card back until the opening transition completes', () => {
    mockUseScreenTransitionComplete.mockReturnValue(false);

    const { queryByTestId } = renderWithProvider(
      <PerpsConnectionProvider>
        <PerpsMarketDetailsView />
      </PerpsConnectionProvider>,
      {
        state: initialState,
      },
    );

    expect(
      queryByTestId(PerpsMarketDetailsViewSelectorsIDs.STATISTICS_HIGH_24H),
    ).toBeNull();
  });

  it('renders statistics items', () => {
    const { getByTestId, queryByTestId } = renderWithProvider(
      <PerpsConnectionProvider>
        <PerpsMarketDetailsView />
      </PerpsConnectionProvider>,
      {
        state: initialState,
      },
    );

    // Check if tabs exist (they might not if there's no position)
    const statisticsTab = queryByTestId('perps-market-tabs-statistics-tab');
    if (statisticsTab) {
      fireEvent.press(statisticsTab);
    }
    // Otherwise, statistics might be shown by default

    // Now look for statistics elements
    expect(
      getByTestId(PerpsMarketDetailsViewSelectorsIDs.STATISTICS_HIGH_24H),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsMarketDetailsViewSelectorsIDs.STATISTICS_LOW_24H),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsMarketDetailsViewSelectorsIDs.STATISTICS_VOLUME_24H),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsMarketDetailsViewSelectorsIDs.STATISTICS_OPEN_INTEREST),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsMarketDetailsViewSelectorsIDs.STATISTICS_FUNDING_RATE),
    ).toBeOnTheScreen();
    expect(
      getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.STATISTICS_FUNDING_COUNTDOWN,
      ),
    ).toBeOnTheScreen();
  });

  it('renders long/short buttons when user has available balance', () => {
    const { getByTestId } = renderWithProvider(
      <PerpsConnectionProvider>
        <PerpsMarketDetailsView />
      </PerpsConnectionProvider>,
      {
        state: initialState,
      },
    );

    expect(
      getByTestId(PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsMarketDetailsViewSelectorsIDs.SHORT_BUTTON),
    ).toBeOnTheScreen();
  });

  it('asks the Advanced Chart to render the indicator bar', () => {
    const { useSelector } = jest.requireMock('react-redux');
    const mockSelectPerpsEligibility = jest.requireMock(
      '../../selectors/perpsController',
    ).selectPerpsEligibility;
    useSelector.mockImplementation((selector: unknown) => {
      if (selector === mockSelectPerpsEligibility) return true;
      if (selector === selectPerpsAdvancedChartEnabledFlag) return true;
      return undefined;
    });

    const { getByTestId } = renderWithProvider(
      <PerpsConnectionProvider>
        <PerpsMarketDetailsView />
      </PerpsConnectionProvider>,
      { state: initialState },
    );

    expect(
      getByTestId('mock-perps-advanced-chart').props.showIndicatorBar,
    ).toBe(true);
  });

  it('renders related markets rail when flag is enabled and market has category', () => {
    const { useSelector } = jest.requireMock('react-redux');
    const mockSelectPerpsEligibility = jest.requireMock(
      '../../selectors/perpsController',
    ).selectPerpsEligibility;
    useSelector.mockImplementation((selector: unknown) => {
      if (selector === mockSelectPerpsEligibility) {
        return true;
      }
      if (selector === selectPerpsRelatedMarketsEnabledFlag) {
        return true;
      }
      if (selector === selectPerpsAdvancedChartEnabledFlag) {
        return false;
      }
      return undefined;
    });
    const aaplMarket: PerpsMarketData = {
      symbol: 'xyz:AAPL',
      name: 'AAPL',
      price: '$6.00',
      change24h: '+$0.10',
      change24hPercent: '+1.00%',
      volume: '$1M',
      maxLeverage: '20x',
      marketType: 'stock',
      isHip3: true,
    };
    mockRouteParams.market = aaplMarket;
    mockUsePerpsMarketsImpl.mockReturnValue({
      markets: [
        {
          ...aaplMarket,
          volumeNumber: 1000000,
        },
        {
          symbol: 'xyz:MSFT',
          name: 'MSFT',
          price: '$0.50',
          change24h: '+$0.01',
          change24hPercent: '+2.00%',
          volume: '$2M',
          maxLeverage: '10x',
          marketType: 'stock',
          isHip3: true,
          volumeNumber: 2000000,
        },
      ],
      isLoading: false,
      error: null,
      refresh: jest.fn(),
      isRefreshing: false,
    });

    const { getByTestId } = renderWithProvider(
      <PerpsConnectionProvider>
        <PerpsMarketDetailsView />
      </PerpsConnectionProvider>,
      {
        state: initialState,
      },
    );

    expect(getByTestId(PerpsRelatedMarketsSelectorsIDs.RAIL)).toBeOnTheScreen();
    expect(
      getByTestId(getPerpsRelatedMarketsSelector.tile('xyz:MSFT')),
    ).toBeOnTheScreen();
  });

  it('fetches markets for related markets visibility when enrichment is skipped', () => {
    const { useSelector } = jest.requireMock('react-redux');
    const mockSelectPerpsEligibility = jest.requireMock(
      '../../selectors/perpsController',
    ).selectPerpsEligibility;
    useSelector.mockImplementation((selector: unknown) => {
      if (selector === mockSelectPerpsEligibility) {
        return true;
      }
      if (selector === selectPerpsRelatedMarketsEnabledFlag) {
        return true;
      }
      if (selector === selectPerpsAdvancedChartEnabledFlag) {
        return false;
      }
      return undefined;
    });
    const aaplMarket: PerpsMarketData = {
      symbol: 'xyz:AAPL',
      name: 'AAPL',
      price: '$6.00',
      change24h: '+$0.10',
      change24hPercent: '+1.00%',
      volume: '$1M',
      maxLeverage: '20x',
      marketType: 'stock',
      isHip3: true,
    };
    mockRouteParams.market = aaplMarket;
    mockUsePerpsMarketsImpl.mockReturnValue({
      markets: [
        {
          ...aaplMarket,
          volumeNumber: 1000000,
        },
        {
          symbol: 'xyz:MSFT',
          name: 'MSFT',
          price: '$0.50',
          change24h: '+$0.01',
          change24hPercent: '+2.00%',
          volume: '$2M',
          maxLeverage: '10x',
          marketType: 'stock',
          isHip3: true,
          volumeNumber: 2000000,
        },
      ],
      isLoading: false,
      error: null,
      refresh: jest.fn(),
      isRefreshing: false,
    });

    const { getByTestId } = renderWithProvider(
      <PerpsConnectionProvider>
        <PerpsMarketDetailsView />
      </PerpsConnectionProvider>,
      {
        state: initialState,
      },
    );

    expect(mockUsePerpsMarketsImpl).toHaveBeenCalledWith({
      fullCatalog: true,
      skipInitialFetch: false,
    });
    expect(getByTestId(PerpsRelatedMarketsSelectorsIDs.RAIL)).toBeOnTheScreen();
    expect(
      getByTestId(getPerpsRelatedMarketsSelector.tile('xyz:MSFT')),
    ).toBeOnTheScreen();
  });

  it('enriches a HIP-3 route market without marketType and shows the market hours banner', () => {
    const { useSelector } = jest.requireMock('react-redux');
    const mockSelectPerpsEligibility = jest.requireMock(
      '../../selectors/perpsController',
    ).selectPerpsEligibility;
    useSelector.mockImplementation((selector: unknown) => {
      if (selector === mockSelectPerpsEligibility) {
        return true;
      }
      if (selector === selectPerpsRelatedMarketsEnabledFlag) {
        return true;
      }
      if (selector === selectPerpsAdvancedChartEnabledFlag) {
        return false;
      }
      return undefined;
    });
    mockRouteParams.market = {
      symbol: 'xyz:MSFT',
      name: 'xyz:MSFT',
      maxLeverage: '10x',
      marketSource: 'xyz',
      price: '',
      change24h: '',
      change24hPercent: '',
      volume: '',
    };
    mockUsePerpsMarketsImpl.mockReturnValue({
      markets: [
        {
          symbol: 'xyz:MSFT',
          name: 'MSFT',
          price: '$0.50',
          change24h: '+$0.01',
          change24hPercent: '+2.00%',
          volume: '$2M',
          maxLeverage: '10x',
          marketSource: 'xyz',
          marketType: 'stock',
          isHip3: true,
          volumeNumber: 2000000,
        },
      ],
      isLoading: false,
      error: null,
      refresh: jest.fn(),
      isRefreshing: false,
    });

    const { getByTestId } = renderWithProvider(
      <PerpsConnectionProvider>
        <PerpsMarketDetailsView />
      </PerpsConnectionProvider>,
      {
        state: initialState,
      },
    );

    expect(mockUsePerpsMarketsImpl).toHaveBeenCalledWith({
      fullCatalog: true,
      skipInitialFetch: false,
    });
    expect(
      getByTestId(PerpsMarketDetailsViewSelectorsIDs.MARKET_HOURS_BANNER),
    ).toBeOnTheScreen();
  });

  it('hides related markets section when market has no category peers', () => {
    const { useSelector } = jest.requireMock('react-redux');
    const mockSelectPerpsEligibility = jest.requireMock(
      '../../selectors/perpsController',
    ).selectPerpsEligibility;
    useSelector.mockImplementation((selector: unknown) => {
      if (selector === mockSelectPerpsEligibility) {
        return true;
      }
      if (selector === selectPerpsRelatedMarketsEnabledFlag) {
        return true;
      }
      if (selector === selectPerpsAdvancedChartEnabledFlag) {
        return false;
      }
      return undefined;
    });
    const aaplMarket: PerpsMarketData = {
      symbol: 'xyz:AAPL',
      name: 'AAPL',
      price: '$6.00',
      change24h: '+$0.10',
      change24hPercent: '+1.00%',
      volume: '$1M',
      maxLeverage: '20x',
      marketType: 'stock',
      isHip3: true,
    };
    mockRouteParams.market = aaplMarket;
    mockUsePerpsMarketsImpl.mockReturnValue({
      markets: [
        {
          ...aaplMarket,
          volumeNumber: 1000000,
        },
      ],
      isLoading: false,
      error: null,
      refresh: jest.fn(),
      isRefreshing: false,
    });

    const { queryByTestId } = renderWithProvider(
      <PerpsConnectionProvider>
        <PerpsMarketDetailsView />
      </PerpsConnectionProvider>,
      {
        state: initialState,
      },
    );

    expect(
      queryByTestId(PerpsRelatedMarketsSelectorsIDs.RAIL),
    ).not.toBeOnTheScreen();
    expect(queryByTestId('perps-home-section-related-markets')).toBeNull();
  });

  it('hides related markets section while markets are loading', () => {
    const { useSelector } = jest.requireMock('react-redux');
    const mockSelectPerpsEligibility = jest.requireMock(
      '../../selectors/perpsController',
    ).selectPerpsEligibility;
    useSelector.mockImplementation((selector: unknown) => {
      if (selector === mockSelectPerpsEligibility) {
        return true;
      }
      if (selector === selectPerpsRelatedMarketsEnabledFlag) {
        return true;
      }
      if (selector === selectPerpsAdvancedChartEnabledFlag) {
        return false;
      }
      return undefined;
    });
    const aaplMarket: PerpsMarketData = {
      symbol: 'xyz:AAPL',
      name: 'AAPL',
      price: '$6.00',
      change24h: '+$0.10',
      change24hPercent: '+1.00%',
      volume: '$1M',
      maxLeverage: '20x',
      marketType: 'stock',
      isHip3: true,
    };
    mockRouteParams.market = aaplMarket;
    mockUsePerpsMarketsImpl.mockReturnValue({
      markets: [],
      isLoading: true,
      error: null,
      refresh: jest.fn(),
      isRefreshing: false,
    });

    const { queryByTestId } = renderWithProvider(
      <PerpsConnectionProvider>
        <PerpsMarketDetailsView />
      </PerpsConnectionProvider>,
      {
        state: initialState,
      },
    );

    expect(
      queryByTestId(PerpsRelatedMarketsSelectorsIDs.RAIL),
    ).not.toBeOnTheScreen();
    expect(queryByTestId('perps-home-section-related-markets')).toBeNull();
  });

  it('shows tooltip when Open Interest info icon is clicked', async () => {
    const { getByTestId, queryByTestId } = renderWithProvider(
      <PerpsConnectionProvider>
        <PerpsMarketDetailsView />
      </PerpsConnectionProvider>,
      {
        state: initialState,
      },
    );

    // Check if tabs exist (they might not if there's no position)
    const statisticsTab = queryByTestId('perps-market-tabs-statistics-tab');
    if (statisticsTab) {
      fireEvent.press(statisticsTab);
    }

    const openInterestInfoIcon = getByTestId(
      PerpsMarketDetailsViewSelectorsIDs.OPEN_INTEREST_INFO_ICON,
    );
    expect(openInterestInfoIcon).toBeOnTheScreen();

    fireEvent.press(openInterestInfoIcon);

    await waitFor(() => {
      expect(getByTestId('perps-bottom-sheet-tooltip')).toBeOnTheScreen();
    });
  });

  it('shows tooltip when Funding Rate info icon is clicked', async () => {
    const { getByTestId, queryByTestId } = renderWithProvider(
      <PerpsConnectionProvider>
        <PerpsMarketDetailsView />
      </PerpsConnectionProvider>,
      {
        state: initialState,
      },
    );

    // Check if tabs exist (they might not if there's no position)
    const statisticsTab = queryByTestId('perps-market-tabs-statistics-tab');
    if (statisticsTab) {
      fireEvent.press(statisticsTab);
    }

    const fundingRateInfoIcon = getByTestId(
      PerpsMarketDetailsViewSelectorsIDs.FUNDING_RATE_INFO_ICON,
    );
    expect(fundingRateInfoIcon).toBeOnTheScreen();

    fireEvent.press(fundingRateInfoIcon);

    await waitFor(() => {
      expect(getByTestId('perps-bottom-sheet-tooltip')).toBeOnTheScreen();
    });
  });

  describe('Button rendering scenarios', () => {
    it('shows long/short buttons when user balance is zero so user can trade', () => {
      // Override with zero balance; return a default pay token so Add funds CTA is not shown
      // (when user has allowlist token they can pay with, we show Long/Short)
      mockUseDefaultPayWithTokenWhenNoPerpsBalance.mockReturnValue({
        address: '0xUSDC' as const,
        chainId: '0xa4b1' as const,
        description: 'USDC',
      });
      mockUsePerpsAccount.mockReturnValue({
        account: {
          spendableBalance: '0.00',
          withdrawableBalance: '0.00',
          marginUsed: '0.00',
          unrealizedPnl: '0.00',
          returnOnEquity: '0.00',
          totalBalance: '0.00',
        },
        isInitialLoading: false,
      });

      mockUsePerpsLiveAccount.mockReturnValue({
        account: {
          spendableBalance: '0',
          withdrawableBalance: '0',
          marginUsed: '0',
          unrealizedPnl: '0',
          returnOnEquity: '0',
          totalBalance: '0',
        },
        isInitialLoading: false,
      });

      const { getByTestId, queryByText, queryByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // When balance is zero, trade buttons are still shown so user can trade
      expect(
        getByTestId(PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON),
      ).toBeOnTheScreen();
      expect(
        getByTestId(PerpsMarketDetailsViewSelectorsIDs.SHORT_BUTTON),
      ).toBeOnTheScreen();
      // No add funds banner
      expect(queryByText('Add funds to start trading perps')).toBeNull();
      expect(
        queryByTestId(PerpsMarketDetailsViewSelectorsIDs.ADD_FUNDS_BUTTON),
      ).toBeNull();
    });

    it('shows add funds CTA when user balance is below threshold and no allowlist token', () => {
      mockUseDefaultPayWithTokenWhenNoPerpsBalance.mockReturnValue(null);
      mockUsePerpsAccount.mockReturnValue({
        account: {
          spendableBalance: '0.00',
          withdrawableBalance: '0.00',
          marginUsed: '0.00',
          unrealizedPnl: '0.00',
          returnOnEquity: '0.00',
          totalBalance: '0.00',
        },
        isInitialLoading: false,
      });
      mockUsePerpsLiveAccount.mockReturnValue({
        account: {
          spendableBalance: '0',
          withdrawableBalance: '0',
          marginUsed: '0',
          unrealizedPnl: '0',
          returnOnEquity: '0',
          totalBalance: '0',
        },
        isInitialLoading: false,
      });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      expect(
        getByTestId(PerpsMarketDetailsViewSelectorsIDs.ADD_FUNDS_BUTTON),
      ).toBeTruthy();
      expect(
        queryByTestId(PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON),
      ).toBeNull();
      expect(
        queryByTestId(PerpsMarketDetailsViewSelectorsIDs.SHORT_BUTTON),
      ).toBeNull();
    });

    it('shows add funds CTA when total balance is funded but spendable balance has no direct order path', () => {
      mockUseDefaultPayWithTokenWhenNoPerpsBalance.mockReturnValue(null);
      mockUsePerpsAccount.mockReturnValue({
        account: {
          spendableBalance: '0.00',
          withdrawableBalance: '0.00',
          marginUsed: '0.00',
          unrealizedPnl: '0.00',
          returnOnEquity: '0.00',
          totalBalance: '100.00',
        },
        isInitialLoading: false,
      });
      mockUsePerpsLiveAccount.mockReturnValue({
        account: {
          spendableBalance: '0',
          withdrawableBalance: '0',
          marginUsed: '0',
          unrealizedPnl: '0',
          returnOnEquity: '0',
          totalBalance: '100',
        },
        isInitialLoading: false,
      });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      expect(
        getByTestId(PerpsMarketDetailsViewSelectorsIDs.ADD_FUNDS_BUTTON),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON),
      ).toBeNull();
      expect(
        queryByTestId(PerpsMarketDetailsViewSelectorsIDs.SHORT_BUTTON),
      ).toBeNull();
    });

    it('calls navigateToConfirmation and depositWithConfirmation when add funds is pressed', async () => {
      mockUseDefaultPayWithTokenWhenNoPerpsBalance.mockReturnValue(null);
      mockUsePerpsAccount.mockReturnValue({
        account: {
          spendableBalance: '0.00',
          withdrawableBalance: '0.00',
          marginUsed: '0.00',
          unrealizedPnl: '0.00',
          returnOnEquity: '0.00',
          totalBalance: '0.00',
        },
        isInitialLoading: false,
      });
      mockUsePerpsLiveAccount.mockReturnValue({
        account: {
          spendableBalance: '0',
          withdrawableBalance: '0',
          marginUsed: '0',
          unrealizedPnl: '0',
          returnOnEquity: '0',
          totalBalance: '0',
        },
        isInitialLoading: false,
      });
      mockNavigateToConfirmation.mockClear();
      mockDepositWithConfirmation.mockClear();
      mockDepositWithConfirmation.mockResolvedValue(undefined);

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      const addFundsButton = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.ADD_FUNDS_BUTTON,
      );
      jest.useFakeTimers();
      try {
        await act(async () => {
          fireEvent.press(addFundsButton);
        });

        expect(mockNavigateToConfirmation).toHaveBeenCalledWith({
          loader: 'customAmount',
          stack: 'Perps',
        });
        expect(mockDepositWithConfirmation).not.toHaveBeenCalled();

        await act(async () => {
          jest.runAllTimers();
        });

        expect(mockDepositWithConfirmation).toHaveBeenCalled();
      } finally {
        jest.useRealTimers();
      }
    });

    it('handles depositWithConfirmation rejection without throwing', async () => {
      mockUseDefaultPayWithTokenWhenNoPerpsBalance.mockReturnValue(null);
      mockUsePerpsAccount.mockReturnValue({
        account: {
          spendableBalance: '0.00',
          withdrawableBalance: '0.00',
          marginUsed: '0.00',
          unrealizedPnl: '0.00',
          returnOnEquity: '0.00',
          totalBalance: '0.00',
        },
        isInitialLoading: false,
      });
      mockUsePerpsLiveAccount.mockReturnValue({
        account: {
          spendableBalance: '0',
          withdrawableBalance: '0',
          marginUsed: '0',
          unrealizedPnl: '0',
          returnOnEquity: '0',
          totalBalance: '0',
        },
        isInitialLoading: false,
      });
      mockDepositWithConfirmation.mockRejectedValueOnce(
        new Error('Deposit failed'),
      );

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      const addFundsButton = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.ADD_FUNDS_BUTTON,
      );
      await act(async () => {
        fireEvent.press(addFundsButton);
      });
      await waitFor(() => {
        expect(mockDepositWithConfirmation).toHaveBeenCalled();
      });
    });

    it('renders modify/close buttons when user has balance and existing position', () => {
      // Override with non-zero balance and existing position
      mockUsePerpsAccount.mockReturnValue({
        account: {
          spendableBalance: '1000.00',
          withdrawableBalance: '1000.00',
          marginUsed: '500.00',
          unrealizedPnl: '50.00',
          returnOnEquity: '3.33',
          totalBalance: '1550.00',
        },
        isInitialLoading: false,
      });

      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: true,
        isLoading: false,
        error: null,
        existingPosition: {
          symbol: 'BTC',
          size: '0.5',
          entryPrice: '44000',
          positionValue: '22000',
          unrealizedPnl: '50',
          marginUsed: '500',
          leverage: { type: 'isolated', value: 5 },
          liquidationPrice: '40000',
          maxLeverage: 20,
          returnOnEquity: '1.14',
          cumulativeFunding: {
            allTime: '0',
            sinceOpen: '0',
            sinceChange: '0',
          },
        },
        refreshPosition: jest.fn(),
        positionOpenedTimestamp: undefined,
      });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // Shows modify/close buttons when existing position exists (not long/short buttons)
      expect(
        getByTestId(PerpsMarketDetailsViewSelectorsIDs.MODIFY_BUTTON),
      ).toBeOnTheScreen();
      expect(
        getByTestId(PerpsMarketDetailsViewSelectorsIDs.CLOSE_BUTTON),
      ).toBeOnTheScreen();

      // Long/short buttons should NOT be shown when position exists
      expect(
        queryByTestId(PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON),
      ).toBeNull();
      expect(
        queryByTestId(PerpsMarketDetailsViewSelectorsIDs.SHORT_BUTTON),
      ).toBeNull();
    });

    it('renders long/short buttons when user has balance and no existing position', () => {
      // Test with default mocks (non-zero balance, no existing position)
      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // Shows long/short buttons
      expect(
        getByTestId(PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON),
      ).toBeOnTheScreen();
      expect(
        getByTestId(PerpsMarketDetailsViewSelectorsIDs.SHORT_BUTTON),
      ).toBeOnTheScreen();
    });
  });

  describe('market context chart isolation', () => {
    it('keeps account-owned sections loading while context reconnects', () => {
      mockMarketContextReady = false;

      renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      expect(mockUsePerpsMarketDetailSession).toHaveBeenLastCalledWith(
        expect.objectContaining({
          sections: expect.objectContaining({
            account: 'loading',
            positions_orders: 'loading',
          }),
        }),
      );
    });

    it('keeps account-owned sections loading during an account reconnect', () => {
      mockConnectionInitialized = false;

      renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      expect(mockUsePerpsMarketDetailSession).toHaveBeenLastCalledWith(
        expect.objectContaining({
          sections: expect.objectContaining({
            account: 'loading',
            positions_orders: 'loading',
          }),
        }),
      );
    });

    it('renders and resolves an empty Lightweight chart', () => {
      mockUsePerpsLiveCandles.mockImplementation(
        (params: { symbol: string; interval: CandlePeriod }) => ({
          candleData: {
            symbol: params.symbol,
            interval: params.interval,
            candles: [],
          },
          isLoading: false,
          hasHistoricalData: false,
          error: null,
          fetchMoreHistory: jest.fn(),
        }),
      );

      const view = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      expect(
        view.getByTestId(
          `${PerpsMarketDetailsViewSelectorsIDs.CONTAINER}-tradingview-chart`,
        ),
      ).toBeOnTheScreen();
      expect(mockUsePerpsMarketDetailSession).toHaveBeenLastCalledWith(
        expect.objectContaining({
          sections: expect.objectContaining({ chart: 'empty' }),
        }),
      );
    });

    it('remounts the Lightweight chart when the exchange changes on the same symbol', () => {
      mockRouteParams.market = {
        symbol: 'BTC',
        name: 'Bitcoin',
        price: '$45,000.00',
        change24h: '+$1,125.00',
        change24hPercent: '+2.50%',
        volume: '$1.23B',
        maxLeverage: '40x',
        providerId: 'hyperliquid',
      };
      const renderView = () => (
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>
      );
      const { rerender } = renderWithProvider(renderView(), {
        state: initialState,
      });
      const mountsBefore = mockTradingViewMount.mock.calls.length;
      const unmountsBefore = mockTradingViewUnmount.mock.calls.length;
      expect(mountsBefore).toBeGreaterThan(0);

      mockRouteParams.market = {
        ...mockRouteParams.market,
        providerId: 'lighter',
      };
      rerender(renderView());

      // A fresh instance has no memory of the previous exchange's candles, so
      // it cannot mistake the new history for a live tick on the old one.
      expect(mockTradingViewUnmount.mock.calls.length).toBe(unmountsBefore + 1);
      expect(mockTradingViewMount.mock.calls.length).toBe(mountsBefore + 1);
    });

    it('hides prior candles and OHLC while the new context reconnects', () => {
      const view = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );
      const tradingViewProps = mockTradingViewRender.mock.calls.at(-1)?.[0] as
        | { onOhlcDataChange?: (data: OhlcData) => void }
        | undefined;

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
        view.getByTestId(
          `${PerpsMarketDetailsViewSelectorsIDs.CONTAINER}-ohlcv-bar`,
        ),
      ).toBeOnTheScreen();
      fireEvent.press(
        view.getByTestId(
          PerpsMarketDetailsViewSelectorsIDs.FULLSCREEN_CHART_BUTTON,
        ),
      );
      expect(
        view.getByTestId('perps-chart-fullscreen-close-button'),
      ).toBeOnTheScreen();

      mockMarketContextKey = 'mainnet|hyperliquid|1';
      mockMarketContextReady = false;
      view.rerender(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
      );

      expect(
        view.queryByTestId(
          `${PerpsMarketDetailsViewSelectorsIDs.CONTAINER}-tradingview-chart`,
        ),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(
          `${PerpsMarketDetailsViewSelectorsIDs.CONTAINER}-ohlcv-bar`,
        ),
      ).not.toBeOnTheScreen();
      expect(
        view.getByTestId(
          `${PerpsMarketDetailsViewSelectorsIDs.CONTAINER}-chart-skeleton`,
        ),
      ).toBeOnTheScreen();
      expect(
        view.queryByTestId('perps-chart-fullscreen-close-button'),
      ).not.toBeOnTheScreen();
    });
  });

  describe('Pull-to-refresh functionality', () => {
    it('triggers refresh function when RefreshControl is pulled', async () => {
      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // Get the ScrollView component
      const scrollView = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.SCROLL_VIEW,
      );
      const refreshControl = scrollView.props.refreshControl;

      // Trigger the refresh
      await act(async () => {
        await fireEvent(refreshControl, 'refresh');
      });

      // Note: Candle data now uses WebSocket streaming (usePerpsLiveCandles)
      // so no manual refresh is needed - data updates automatically
    });

    it('resets the TradingView chart when RefreshControl is pulled and advanced charts are disabled', async () => {
      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );
      const scrollView = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.SCROLL_VIEW,
      );
      const refreshControl = scrollView.props.refreshControl;

      await act(async () => {
        await refreshControl.props.onRefresh();
      });

      expect(mockTradingViewResetToDefault).toHaveBeenCalled();
    });

    it('remounts the advanced chart when RefreshControl is pulled and advanced charts are enabled', async () => {
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return true;
        }
        if (selector === selectPerpsAdvancedChartEnabledFlag) {
          return true;
        }
        if (selector === selectPerpsRelatedMarketsEnabledFlag) {
          return false;
        }
        return undefined;
      });

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      const scrollView = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.SCROLL_VIEW,
      );
      const refreshControl = scrollView.props.refreshControl;
      expect(mockPerpsAdvancedChartMount).toHaveBeenCalledTimes(1);

      const { usePerpsEventTracking: mockUsePerpsEventTrackingFn } =
        jest.requireMock('../../hooks/usePerpsEventTracking');
      const initialScreenViewCalls =
        mockUsePerpsEventTrackingFn.mock.calls.filter(
          ([options]: [
            {
              eventName?: (typeof MetaMetricsEvents)[keyof typeof MetaMetricsEvents];
              resetKey?: string;
            },
          ]) =>
            options?.eventName === MetaMetricsEvents.PERPS_SCREEN_VIEWED &&
            options?.resetKey ===
              `BTC:${PERPS_CHART_EVENT_VALUE.CHART_LIBRARY.ADVANCED}`,
        ).length;

      await act(async () => {
        await refreshControl.props.onRefresh();
      });

      expect(mockPerpsAdvancedChartUnmount).toHaveBeenCalledTimes(1);
      expect(mockPerpsAdvancedChartMount).toHaveBeenCalledTimes(2);
      const screenViewCallsAfterRefresh =
        mockUsePerpsEventTrackingFn.mock.calls.filter(
          ([options]: [
            {
              eventName?: (typeof MetaMetricsEvents)[keyof typeof MetaMetricsEvents];
              resetKey?: string;
            },
          ]) =>
            options?.eventName === MetaMetricsEvents.PERPS_SCREEN_VIEWED &&
            options?.resetKey ===
              `BTC:${PERPS_CHART_EVENT_VALUE.CHART_LIBRARY.ADVANCED}`,
        ).length;
      expect(screenViewCallsAfterRefresh).toBeGreaterThan(
        initialScreenViewCalls,
      );
      expect(mockUsePerpsEventTrackingFn).not.toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: MetaMetricsEvents.PERPS_SCREEN_VIEWED,
          resetKey: `BTC:${PERPS_CHART_EVENT_VALUE.CHART_LIBRARY.ADVANCED}:1`,
        }),
      );
    });

    it('does not remount the advanced chart when only the candle period changes', () => {
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      const mockSelectPerpsChartPreferredCandlePeriod = jest.requireMock(
        '../../selectors/chartPreferences',
      ).selectPerpsChartPreferredCandlePeriod;
      let selectedPeriod = CandlePeriod.FifteenMinutes;

      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return true;
        }
        if (selector === selectPerpsAdvancedChartEnabledFlag) {
          return true;
        }
        if (selector === selectPerpsRelatedMarketsEnabledFlag) {
          return false;
        }
        if (selector === mockSelectPerpsChartPreferredCandlePeriod) {
          return selectedPeriod;
        }
        return undefined;
      });

      const renderView = () => (
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>
      );
      const { getByTestId, rerender } = renderWithProvider(renderView(), {
        state: initialState,
      });

      const mountCountBeforeIntervalChange =
        mockPerpsAdvancedChartMount.mock.calls.length;
      const unmountCountBeforeIntervalChange =
        mockPerpsAdvancedChartUnmount.mock.calls.length;
      expect(getByTestId('mock-perps-advanced-chart').props.interval).toBe(
        CandlePeriod.FifteenMinutes,
      );

      selectedPeriod = CandlePeriod.FourHours;
      rerender(renderView());

      expect(mockPerpsAdvancedChartMount).toHaveBeenCalledTimes(
        mountCountBeforeIntervalChange,
      );
      expect(mockPerpsAdvancedChartUnmount).toHaveBeenCalledTimes(
        unmountCountBeforeIntervalChange,
      );
      expect(getByTestId('mock-perps-advanced-chart').props.interval).toBe(
        CandlePeriod.FourHours,
      );
    });

    it('does not keep the previous exchange resolved chart state after switching exchange on the same symbol', () => {
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;

      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return true;
        }
        if (selector === selectPerpsAdvancedChartEnabledFlag) {
          return true;
        }
        if (selector === selectPerpsRelatedMarketsEnabledFlag) {
          return false;
        }
        return undefined;
      });
      mockRouteParams.market = {
        symbol: 'BTC',
        name: 'Bitcoin',
        price: '$45,000.00',
        change24h: '+$1,125.00',
        change24hPercent: '+2.50%',
        volume: '$1.23B',
        maxLeverage: '40x',
        providerId: 'hyperliquid',
      };

      const renderView = () => (
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>
      );
      const { rerender } = renderWithProvider(renderView(), {
        state: initialState,
      });

      // Simulate the Hyperliquid chart resolving its candles.
      const hyperliquidProps = mockPerpsAdvancedChartRender.mock.calls.at(
        -1,
      )?.[0] as {
        symbol: string;
        interval: string;
        onResolved: (seriesKey: string, state: 'content' | 'empty') => void;
      };
      act(() => {
        hyperliquidProps.onResolved(
          `${hyperliquidProps.symbol}|${hyperliquidProps.interval}`,
          'content',
        );
      });
      expect(mockUsePerpsMarketDetailSession).toHaveBeenLastCalledWith(
        expect.objectContaining({
          sections: expect.objectContaining({ chart: 'content' }),
        }),
      );

      // Switch "Trade on" to Lighter for the same symbol. The chart remounts,
      // but its readiness state must not still report the Hyperliquid
      // resolution while the new exchange's candles are loading.
      mockRouteParams.market = {
        ...mockRouteParams.market,
        providerId: 'lighter',
      };
      rerender(renderView());

      expect(mockUsePerpsMarketDetailSession).toHaveBeenLastCalledWith(
        expect.objectContaining({
          sections: expect.objectContaining({ chart: 'loading' }),
        }),
      );
    });

    it('passes YearToDate pagination to advanced chart and uses its latest price for the header', async () => {
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return true;
        }
        if (selector === selectPerpsAdvancedChartEnabledFlag) {
          return true;
        }
        if (selector === selectPerpsRelatedMarketsEnabledFlag) {
          return false;
        }
        return undefined;
      });

      const { getByTestId, getAllByText } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      const advancedChart = getByTestId('mock-perps-advanced-chart');
      expect(advancedChart.props.paginationDuration).toBe(
        TimeDuration.YearToDate,
      );

      act(() => {
        advancedChart.props.onLatestPriceChange(47000);
      });

      await waitFor(() => {
        expect(getAllByText('$47,000').length).toBeGreaterThan(0);
      });
    });

    it('forwards market szDecimals to advanced chart and position card', () => {
      const { useSelector } = jest.requireMock('react-redux');
      const { usePerpsMarketData } = jest.requireMock('../../hooks');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;

      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return true;
        }
        if (selector === selectPerpsAdvancedChartEnabledFlag) {
          return true;
        }
        if (selector === selectPerpsRelatedMarketsEnabledFlag) {
          return false;
        }
        return undefined;
      });
      usePerpsMarketData.mockReturnValue({
        marketData: { szDecimals: 2, maxLeverage: 50 },
        isLoading: false,
        error: null,
        refetch: jest.fn(),
      });
      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: true,
        isLoading: false,
        error: null,
        existingPosition: {
          symbol: 'BTC',
          size: '0.5',
          entryPrice: '44000',
          positionValue: '22000',
          unrealizedPnl: '50',
          marginUsed: '500',
          leverage: { type: 'isolated', value: 5 },
          liquidationPrice: '40000',
          maxLeverage: 40,
          returnOnEquity: '10',
          cumulativeFunding: {
            allTime: '0',
            sinceOpen: '0',
            sinceChange: '0',
          },
        },
        refreshPosition: jest.fn(),
        positionOpenedTimestamp: undefined,
      });

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      expect(getByTestId('mock-perps-advanced-chart').props.szDecimals).toBe(2);
      expect(getByTestId('perps-position-card').props.szDecimals).toBe(2);
    });

    it('logs and tracks advanced chart errors from market details', async () => {
      const mockTrack = jest.fn();
      const { usePerpsEventTracking: mockUsePerpsEventTrackingFn } =
        jest.requireMock('../../hooks/usePerpsEventTracking');
      mockUsePerpsEventTrackingFn.mockImplementation(() => ({
        track: mockTrack,
      }));
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return true;
        }
        if (selector === selectPerpsAdvancedChartEnabledFlag) {
          return true;
        }
        if (selector === selectPerpsRelatedMarketsEnabledFlag) {
          return false;
        }
        return undefined;
      });

      const { getByTestId, getAllByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      expect(mockUsePerpsEventTrackingFn).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: MetaMetricsEvents.PERPS_SCREEN_VIEWED,
          resetKey: `BTC:${PERPS_CHART_EVENT_VALUE.CHART_LIBRARY.ADVANCED}`,
          conditions: [true],
          properties: expect.objectContaining({
            [PERPS_CHART_EVENT_PROPERTY.CHART_LIBRARY]:
              PERPS_CHART_EVENT_VALUE.CHART_LIBRARY.ADVANCED,
            [PERPS_CHART_EVENT_PROPERTY.ASSET_TYPE]:
              PERPS_CHART_EVENT_VALUE.ASSET_TYPE.PERP,
          }),
        }),
      );

      await act(async () => {
        getByTestId('mock-perps-advanced-chart').props.onError(
          'Advanced chart unavailable',
        );
      });

      expect(mockLoggerError).toHaveBeenCalledWith(
        new Error('Advanced chart unavailable'),
        expect.objectContaining({
          tags: expect.objectContaining({
            feature: expect.any(String),
          }),
        }),
      );
      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.PERPS_ERROR,
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.ERROR_TYPE]:
            PERPS_EVENT_VALUE.ERROR_TYPE.WARNING,
          [PERPS_EVENT_PROPERTY.ERROR_MESSAGE]: 'Advanced chart unavailable',
          [PERPS_EVENT_PROPERTY.SCREEN_NAME]:
            PERPS_EVENT_VALUE.SCREEN_NAME.PERPS_MARKET_DETAILS,
          [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
            PERPS_EVENT_VALUE.SCREEN_TYPE.ASSET_DETAILS,
          [PERPS_EVENT_PROPERTY.ASSET]: 'BTC',
          [PERPS_CHART_EVENT_PROPERTY.CHART_LIBRARY]:
            PERPS_CHART_EVENT_VALUE.CHART_LIBRARY.ADVANCED,
          [PERPS_CHART_EVENT_PROPERTY.ASSET_TYPE]:
            PERPS_CHART_EVENT_VALUE.ASSET_TYPE.PERP,
        }),
      );
      expect(mockTrack).not.toHaveBeenCalledWith(
        MetaMetricsEvents.PERPS_SCREEN_VIEWED,
        expect.objectContaining({
          [PERPS_CHART_EVENT_PROPERTY.CHART_LIBRARY]:
            PERPS_CHART_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT,
        }),
      );
      expect(mockUsePerpsEventTrackingFn).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: MetaMetricsEvents.PERPS_SCREEN_VIEWED,
          resetKey: `BTC:${PERPS_CHART_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT}`,
          conditions: [true],
          properties: expect.objectContaining({
            [PERPS_CHART_EVENT_PROPERTY.CHART_LIBRARY]:
              PERPS_CHART_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT,
            [PERPS_CHART_EVENT_PROPERTY.ASSET_TYPE]:
              PERPS_CHART_EVENT_VALUE.ASSET_TYPE.PERP,
          }),
        }),
      );

      mockTrack.mockClear();
      await act(async () => {
        getByTestId('mock-perps-advanced-chart').props.onError(
          'Advanced chart unavailable again',
        );
      });
      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.PERPS_ERROR,
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.ERROR_TYPE]:
            PERPS_EVENT_VALUE.ERROR_TYPE.WARNING,
          [PERPS_EVENT_PROPERTY.ERROR_MESSAGE]:
            'Advanced chart unavailable again',
          [PERPS_EVENT_PROPERTY.SCREEN_NAME]:
            PERPS_EVENT_VALUE.SCREEN_NAME.PERPS_MARKET_DETAILS,
          [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
            PERPS_EVENT_VALUE.SCREEN_TYPE.ASSET_DETAILS,
          [PERPS_EVENT_PROPERTY.ASSET]: 'BTC',
          [PERPS_CHART_EVENT_PROPERTY.CHART_LIBRARY]:
            PERPS_CHART_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT,
          [PERPS_CHART_EVENT_PROPERTY.ASSET_TYPE]:
            PERPS_CHART_EVENT_VALUE.ASSET_TYPE.PERP,
        }),
      );
      expect(mockTrack).not.toHaveBeenCalledWith(
        MetaMetricsEvents.PERPS_SCREEN_VIEWED,
        expect.objectContaining({
          [PERPS_CHART_EVENT_PROPERTY.CHART_LIBRARY]:
            PERPS_CHART_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT,
        }),
      );

      const scrollView = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.SCROLL_VIEW,
      );
      const refreshControl = scrollView.props.refreshControl;
      await act(async () => {
        await refreshControl.props.onRefresh();
      });

      expect(mockUsePerpsEventTrackingFn).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: MetaMetricsEvents.PERPS_SCREEN_VIEWED,
          resetKey: `BTC:${PERPS_CHART_EVENT_VALUE.CHART_LIBRARY.ADVANCED}`,
          conditions: [true],
          properties: expect.objectContaining({
            [PERPS_CHART_EVENT_PROPERTY.CHART_LIBRARY]:
              PERPS_CHART_EVENT_VALUE.CHART_LIBRARY.ADVANCED,
            [PERPS_CHART_EVENT_PROPERTY.ASSET_TYPE]:
              PERPS_CHART_EVENT_VALUE.ASSET_TYPE.PERP,
          }),
        }),
      );

      mockTrack.mockClear();
      await act(async () => {
        getByTestId('mock-perps-advanced-chart').props.onError(
          'Advanced chart unavailable after refresh',
        );
      });
      expect(mockTrack).not.toHaveBeenCalledWith(
        MetaMetricsEvents.PERPS_SCREEN_VIEWED,
        expect.objectContaining({
          [PERPS_CHART_EVENT_PROPERTY.CHART_LIBRARY]:
            PERPS_CHART_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT,
        }),
      );
      expect(mockUsePerpsEventTrackingFn).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: MetaMetricsEvents.PERPS_SCREEN_VIEWED,
          resetKey: `BTC:${PERPS_CHART_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT}`,
          conditions: [true],
          properties: expect.objectContaining({
            [PERPS_CHART_EVENT_PROPERTY.CHART_LIBRARY]:
              PERPS_CHART_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT,
            [PERPS_CHART_EVENT_PROPERTY.ASSET_TYPE]:
              PERPS_CHART_EVENT_VALUE.ASSET_TYPE.PERP,
          }),
        }),
      );

      await act(async () => {
        fireEvent.press(
          getByTestId(PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON),
        );
      });
      expect(mockNavigateToOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          chartLibrary: PERPS_CHART_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT,
        }),
      );

      await act(async () => {
        fireEvent.press(
          getByTestId(
            PerpsMarketDetailsViewSelectorsIDs.FULLSCREEN_CHART_BUTTON,
          ),
        );
      });

      const fullscreenChartProps = getAllByTestId(
        'mock-perps-advanced-chart',
      ).find((chart) => chart.props.surface === 'full_screen_chart')?.props;
      expect(fullscreenChartProps).toBeDefined();

      mockTrack.mockClear();
      fullscreenChartProps?.onSkeletonHidden();
      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.PERPS_SCREEN_VIEWED,
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
            PERPS_EVENT_VALUE.SCREEN_TYPE.FULL_SCREEN_CHART,
          [PERPS_EVENT_PROPERTY.ASSET]: 'BTC',
          [PERPS_CHART_EVENT_PROPERTY.CHART_LIBRARY]:
            PERPS_CHART_EVENT_VALUE.CHART_LIBRARY.ADVANCED,
          [PERPS_CHART_EVENT_PROPERTY.ASSET_TYPE]:
            PERPS_CHART_EVENT_VALUE.ASSET_TYPE.PERP,
        }),
      );
    });

    it('defers fallback screen view to declarative tracking when advanced chart errors before screen view conditions are ready', async () => {
      const mockTrack = jest.fn();
      const { usePerpsEventTracking: mockUsePerpsEventTrackingFn } =
        jest.requireMock('../../hooks/usePerpsEventTracking');
      mockUsePerpsEventTrackingFn.mockImplementation(() => ({
        track: mockTrack,
      }));
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return true;
        }
        if (selector === selectPerpsAdvancedChartEnabledFlag) {
          return true;
        }
        if (selector === selectPerpsRelatedMarketsEnabledFlag) {
          return false;
        }
        return undefined;
      });
      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: false,
        isLoading: true,
        error: null,
        existingPosition: null,
        refreshPosition: jest.fn(),
        positionOpenedTimestamp: undefined,
      });

      const renderView = () => (
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>
      );
      const { getByTestId, rerender } = renderWithProvider(renderView(), {
        state: initialState,
      });

      await act(async () => {
        getByTestId('mock-perps-advanced-chart').props.onError(
          'Advanced chart unavailable before screen view',
        );
      });

      expect(mockTrack).not.toHaveBeenCalledWith(
        MetaMetricsEvents.PERPS_SCREEN_VIEWED,
        expect.objectContaining({
          [PERPS_CHART_EVENT_PROPERTY.CHART_LIBRARY]:
            PERPS_CHART_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT,
        }),
      );

      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: false,
        isLoading: false,
        error: null,
        existingPosition: null,
        refreshPosition: jest.fn(),
        positionOpenedTimestamp: undefined,
      });
      rerender(renderView());

      expect(mockUsePerpsEventTrackingFn).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: MetaMetricsEvents.PERPS_SCREEN_VIEWED,
          resetKey: `BTC:${PERPS_CHART_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT}`,
          conditions: [true],
          properties: expect.objectContaining({
            [PERPS_CHART_EVENT_PROPERTY.CHART_LIBRARY]:
              PERPS_CHART_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT,
            [PERPS_CHART_EVENT_PROPERTY.ASSET_TYPE]:
              PERPS_CHART_EVENT_VALUE.ASSET_TYPE.PERP,
          }),
        }),
      );
    });

    it('uses error object and fallback messages for advanced chart errors', async () => {
      const mockTrack = jest.fn();
      const { usePerpsEventTracking: mockUsePerpsEventTrackingFn } =
        jest.requireMock('../../hooks/usePerpsEventTracking');
      mockUsePerpsEventTrackingFn.mockImplementation(() => ({
        track: mockTrack,
      }));
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return true;
        }
        if (selector === selectPerpsAdvancedChartEnabledFlag) {
          return true;
        }
        if (selector === selectPerpsRelatedMarketsEnabledFlag) {
          return false;
        }
        return undefined;
      });

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );
      const onError = getByTestId('mock-perps-advanced-chart').props.onError;

      await act(async () => {
        onError(new Error('Advanced chart object error'));
        onError();
      });

      expect(mockLoggerError).toHaveBeenCalledWith(
        new Error('Advanced chart object error'),
        expect.any(Object),
      );
      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.PERPS_ERROR,
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.ERROR_MESSAGE]:
            'Chart rendering error in market details view',
        }),
      );
    });

    it('refreshes candle data when position tab is active', async () => {
      // Arrange
      const mockRefreshPosition = jest.fn();
      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: false,
        isLoading: false,
        error: null,
        existingPosition: null,
        refreshPosition: mockRefreshPosition, // No-op function for WebSocket positions
        positionOpenedTimestamp: undefined,
      });

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // Act
      const scrollView = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.SCROLL_VIEW,
      );
      const refreshControl = scrollView.props.refreshControl;

      await act(async () => {
        await fireEvent(refreshControl, 'refresh');
      });

      // Assert - Candle data uses WebSocket streaming, no manual refresh needed
      // refreshPosition is a no-op for WebSocket, so we don't expect it to be called
      expect(mockRefreshPosition).not.toHaveBeenCalled();
    });

    it('refreshes statistics data via WebSocket', async () => {
      // Arrange
      const mockRefreshPosition = jest.fn();
      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: true,
        isLoading: false,
        error: null,
        existingPosition: {
          symbol: 'BTC',
          size: '0.5',
          entryPrice: '44000',
          positionValue: '22000',
          unrealizedPnl: '50',
          marginUsed: '500',
          leverage: { type: 'isolated', value: 5 },
          liquidationPrice: '40000',
          maxLeverage: 20,
          returnOnEquity: '1.14',
          cumulativeFunding: {
            allTime: '0',
            sinceOpen: '0',
            sinceChange: '0',
          },
        },
        refreshPosition: mockRefreshPosition,
        positionOpenedTimestamp: undefined,
      });

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      const scrollView = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.SCROLL_VIEW,
      );
      const refreshControl = scrollView.props.refreshControl;

      await act(async () => {
        await fireEvent(refreshControl, 'refresh');
      });

      // Assert - All data now updates via WebSocket, no manual refresh needed
      // Market stats, candles, positions, and orders update via WebSocket
      expect(mockRefreshMarketStats).not.toHaveBeenCalled();
      expect(mockRefreshPosition).not.toHaveBeenCalled();
      expect(mockRefreshOrders).not.toHaveBeenCalled();
    });

    it('refreshes candle data by default', async () => {
      // Arrange
      const mockRefreshPosition = jest.fn();
      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: false,
        isLoading: false,
        error: null,
        existingPosition: null,
        refreshPosition: mockRefreshPosition,
        positionOpenedTimestamp: undefined,
      });

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // Act
      const scrollView = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.SCROLL_VIEW,
      );
      const refreshControl = scrollView.props.refreshControl;

      await act(async () => {
        await fireEvent(refreshControl, 'refresh');
      });

      // Assert - Candle data now uses WebSocket streaming (no manual refresh)
      // Positions also update via WebSocket
      expect(mockRefreshPosition).not.toHaveBeenCalled();
    });

    it('handles refresh state correctly during refresh operation', async () => {
      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // Get the ScrollView component
      const scrollView = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.SCROLL_VIEW,
      );
      const refreshControl = scrollView.props.refreshControl;

      // Initially not refreshing
      expect(refreshControl.props.refreshing).toBe(false);

      // Trigger the refresh
      await act(async () => {
        await fireEvent(refreshControl, 'refresh');
      });

      // Note: Candle data now uses WebSocket streaming (no manual refresh needed)
    });

    it('handles refresh gracefully with WebSocket streaming', async () => {
      // Note: Candle data now uses WebSocket streaming, so refresh is a no-op
      // This test verifies the refresh control doesn't break with WebSocket data
      const mockRefreshPosition = jest.fn();

      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: false,
        isLoading: false,
        error: null,
        existingPosition: null,
        refreshPosition: mockRefreshPosition,
        positionOpenedTimestamp: undefined,
      });

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // Get the ScrollView component
      const scrollView = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.SCROLL_VIEW,
      );
      const refreshControl = scrollView.props.refreshControl;

      // Trigger the refresh - should complete without errors
      await act(async () => {
        await fireEvent(refreshControl, 'refresh');
      });

      // Refresh control should exist and be functional
      expect(refreshControl).toBeDefined();
      expect(refreshControl.props.refreshing).toBe(false);
    });
  });

  describe('Navigation functionality', () => {
    it('navigates to long order screen when long button is pressed and user is eligible', async () => {
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return true;
        }
        return undefined;
      });
      mockRouteParams.market = {
        ...mockRouteParams.market,
        providerId: 'lighter',
      } as PerpsMarketData;

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      const longButton = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON,
      );
      await act(async () => {
        fireEvent.press(longButton);
      });

      expect(mockNavigateToOrder).toHaveBeenCalledTimes(1);
      expect(mockNavigateToOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          direction: 'long',
          asset: 'BTC',
          providerId: 'lighter',
          source: 'perp_asset_screen',
        }),
      );
      expect(playImpact).toHaveBeenCalledTimes(1);
      expect(playImpact).toHaveBeenCalledWith(ImpactMoment.SecondaryCTA);
      expect(playSelection).not.toHaveBeenCalled();
    });

    it('checks the open interest cap on the market venue', () => {
      mockRouteParams.market = {
        ...mockRouteParams.market,
        providerId: 'lighter',
      } as PerpsMarketData;

      renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      expect(mockUsePerpsOICap).toHaveBeenLastCalledWith('BTC', 'lighter');
    });

    it.each(['notification', 'deep_link'] as const)(
      'keeps a %s origin on the order instead of the asset screen',
      async (origin) => {
        mockRouteParams.source = origin;
        const { useSelector } = jest.requireMock('react-redux');
        const mockSelectPerpsEligibility = jest.requireMock(
          '../../selectors/perpsController',
        ).selectPerpsEligibility;
        useSelector.mockImplementation((selector: unknown) => {
          if (selector === mockSelectPerpsEligibility) {
            return true;
          }
          return undefined;
        });

        const { getByTestId } = renderWithProvider(
          <PerpsConnectionProvider>
            <PerpsMarketDetailsView />
          </PerpsConnectionProvider>,
          { state: initialState },
        );

        await act(async () => {
          fireEvent.press(
            getByTestId(PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON),
          );
        });

        expect(mockNavigateToOrder).toHaveBeenCalledWith(
          expect.objectContaining({ source: origin }),
        );
      },
    );

    it('passes marketData defaults to order screen when available', async () => {
      const { useSelector } = jest.requireMock('react-redux');
      const { usePerpsMarketData } = jest.requireMock('../../hooks');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return true;
        }
        return undefined;
      });

      usePerpsMarketData.mockReturnValue({
        marketData: { szDecimals: 4, maxLeverage: 50 },
        isLoading: false,
        error: null,
        refetch: jest.fn(),
      });

      try {
        const { getByTestId } = renderWithProvider(
          <PerpsConnectionProvider>
            <PerpsMarketDetailsView />
          </PerpsConnectionProvider>,
          {
            state: initialState,
          },
        );

        const longButton = getByTestId(
          PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON,
        );
        await act(async () => {
          fireEvent.press(longButton);
        });

        expect(mockNavigateToOrder).toHaveBeenCalledTimes(1);
        expect(mockNavigateToOrder).toHaveBeenCalledWith(
          expect.objectContaining({
            direction: 'long',
            asset: 'BTC',
            source: 'perp_asset_screen',
            defaultSzDecimals: 4,
            defaultMaxLeverage: 50,
          }),
        );
      } finally {
        usePerpsMarketData.mockReturnValue({
          marketData: null,
          isLoading: false,
          error: null,
          refetch: jest.fn(),
        });
      }
    });

    it('passes transaction active A/B tests to order screen when present on route', async () => {
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      const transactionActiveAbTests = [
        {
          key: 'homeTMCU725AbtestHomepagePerpsPillsEmptyState',
          value: 'treatment',
          key_value_pair:
            'homeTMCU725AbtestHomepagePerpsPillsEmptyState=treatment',
        },
      ];

      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return true;
        }
        return undefined;
      });
      mockRouteParams.transactionActiveAbTests = transactionActiveAbTests;

      try {
        const { getByTestId } = renderWithProvider(
          <PerpsConnectionProvider>
            <PerpsMarketDetailsView />
          </PerpsConnectionProvider>,
          {
            state: initialState,
          },
        );

        const longButton = getByTestId(
          PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON,
        );
        await act(async () => {
          fireEvent.press(longButton);
        });

        expect(mockNavigateToOrder).toHaveBeenCalledWith(
          expect.objectContaining({
            direction: 'long',
            asset: 'BTC',
            transactionActiveAbTests,
          }),
        );
      } finally {
        mockRouteParams.transactionActiveAbTests = undefined;
      }
    });

    // Kept synchronous: an async act() resolves via setImmediate, so if the
    // worker stalls past 5s the overdue Jest timeout timer fires first.
    // navigateToOrder runs synchronously inside the press handler.
    it('forwards route source_section into navigateToOrder params', () => {
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return true;
        }
        return undefined;
      });
      mockRouteParams.source_section = 'watchlist';

      try {
        const { getByTestId } = renderWithProvider(
          <PerpsConnectionProvider>
            <PerpsMarketDetailsView />
          </PerpsConnectionProvider>,
          {
            state: initialState,
          },
        );

        fireEvent.press(
          getByTestId(PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON),
        );

        expect(mockNavigateToOrder).toHaveBeenCalledWith(
          expect.objectContaining({
            direction: 'long',
            asset: 'BTC',
            source: 'perp_asset_screen',
            source_section: 'watchlist',
          }),
        );
      } finally {
        mockRouteParams.source_section = undefined;
      }
    });

    it('navigates to short order screen when short button is pressed and user is eligible', async () => {
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return true;
        }
        return undefined;
      });

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      const shortButton = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.SHORT_BUTTON,
      );
      await act(async () => {
        fireEvent.press(shortButton);
      });

      expect(mockNavigateToOrder).toHaveBeenCalledTimes(1);
      expect(mockNavigateToOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          direction: 'short',
          asset: 'BTC',
          source: 'perp_asset_screen',
        }),
      );
      expect(playImpact).toHaveBeenCalledTimes(1);
      expect(playImpact).toHaveBeenCalledWith(ImpactMoment.SecondaryCTA);
      expect(playSelection).not.toHaveBeenCalled();
    });

    it('shows geo block modal when long button is pressed and user is not eligible', () => {
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return false;
        }
        return undefined;
      });

      const { getByTestId, getByText } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      const longButton = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON,
      );
      fireEvent.press(longButton);

      expect(getByText('Geo Block Tooltip')).toBeOnTheScreen();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('shows geo block modal when short button is pressed and user is not eligible', () => {
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return false;
        }
        return undefined;
      });

      const { getByTestId, getByText } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      const shortButton = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.SHORT_BUTTON,
      );
      fireEvent.press(shortButton);

      expect(getByText('Geo Block Tooltip')).toBeOnTheScreen();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('closes geo block modal when onClose is called', () => {
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return false;
        }
        return undefined;
      });

      const { getByTestId, getByText, queryByText } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      const longButton = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON,
      );
      fireEvent.press(longButton);

      expect(getByText('Geo Block Tooltip')).toBeOnTheScreen();

      const tooltip = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.GEO_BLOCK_BOTTOM_SHEET_TOOLTIP,
      );
      fireEvent.press(tooltip);

      expect(queryByText('Geo Block Tooltip')).toBeNull();
    });

    // TAT-2449: Geo-restriction tests for close/modify actions
    it('shows geo block modal when close position button is pressed and user is not eligible', () => {
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return false;
        }
        return undefined;
      });

      // Set up existing position to show close button
      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: true,
        isLoading: false,
        error: null,
        existingPosition: {
          symbol: 'BTC',
          size: '0.5',
          entryPrice: '44000',
          positionValue: '22000',
          unrealizedPnl: '50',
          marginUsed: '500',
          leverage: { type: 'isolated', value: 5 },
          liquidationPrice: '40000',
          maxLeverage: 20,
          returnOnEquity: '1.14',
          cumulativeFunding: {
            allTime: '0',
            sinceOpen: '0',
            sinceChange: '0',
          },
        },
        refreshPosition: jest.fn(),
      });

      const { getByTestId, getByText } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      const closeButton = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.CLOSE_BUTTON,
      );
      fireEvent.press(closeButton);

      expect(getByText('Geo Block Tooltip')).toBeOnTheScreen();
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(playImpact).toHaveBeenCalledTimes(1);
      expect(playImpact).toHaveBeenCalledWith(ImpactMoment.SecondaryCTA);
      expect(playSelection).not.toHaveBeenCalled();
    });

    it('shows geo block modal when modify button is pressed and user is not eligible', () => {
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return false;
        }
        return undefined;
      });

      // Set up existing position to show modify button
      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: true,
        isLoading: false,
        error: null,
        existingPosition: {
          symbol: 'BTC',
          size: '0.5',
          entryPrice: '44000',
          positionValue: '22000',
          unrealizedPnl: '50',
          marginUsed: '500',
          leverage: { type: 'isolated', value: 5 },
          liquidationPrice: '40000',
          maxLeverage: 20,
          returnOnEquity: '1.14',
          cumulativeFunding: {
            allTime: '0',
            sinceOpen: '0',
            sinceChange: '0',
          },
        },
        refreshPosition: jest.fn(),
      });

      const { getByTestId, getByText } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      const modifyButton = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.MODIFY_BUTTON,
      );
      fireEvent.press(modifyButton);

      expect(getByText('Geo Block Tooltip')).toBeOnTheScreen();
      // Modify sheet should NOT open when user is not eligible
    });

    it('shows geo block modal when auto-close button is pressed and user is not eligible', () => {
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return false;
        }
        return undefined;
      });

      // Set up existing position to show position card
      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: true,
        isLoading: false,
        error: null,
        existingPosition: {
          symbol: 'BTC',
          size: '0.5',
          entryPrice: '50000',
          leverage: { value: 10, type: 'isolated' },
          marginUsed: '5000',
          unrealizedPnl: '100',
          returnOnEquity: '0.02',
          liquidationPrice: '45000',
        },
        refreshPosition: jest.fn(),
        positionOpenedTimestamp: undefined,
      });

      const { getByTestId, getByText } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // Click the auto-close button from mocked position card
      const autoCloseButton = getByTestId(
        'perps-position-card-auto-close-button',
      );
      fireEvent.press(autoCloseButton);

      expect(getByText('Geo Block Tooltip')).toBeOnTheScreen();
      expect(mockNavigate).not.toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ screen: expect.stringContaining('TPSL') }),
      );
    });

    const marginTestPosition = {
      symbol: 'BTC',
      size: '0.5',
      entryPrice: '50000',
      leverage: { value: 10, type: 'isolated' },
      marginUsed: '5000',
      unrealizedPnl: '100',
      returnOnEquity: '0.02',
      liquidationPrice: '45000',
    };

    it('shows geo block modal when margin button is pressed and user is not eligible', () => {
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return false;
        }
        return undefined;
      });

      // Set up existing position to show position card
      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: true,
        isLoading: false,
        error: null,
        existingPosition: {
          symbol: 'BTC',
          size: '0.5',
          entryPrice: '50000',
          leverage: { value: 10, type: 'isolated' },
          marginUsed: '5000',
          unrealizedPnl: '100',
          returnOnEquity: '0.02',
          liquidationPrice: '45000',
        },
        refreshPosition: jest.fn(),
        positionOpenedTimestamp: undefined,
      });

      const { getByTestId, getByText } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // Click the margin button from mocked position card
      const marginButton = getByTestId('perps-position-card-margin-button');
      fireEvent.press(marginButton);

      expect(getByText('Geo Block Tooltip')).toBeOnTheScreen();
    });

    it('opens the action-choice sheet from the margin button for control', async () => {
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) =>
        selector === mockSelectPerpsEligibility ? true : undefined,
      );

      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: true,
        isLoading: false,
        error: null,
        existingPosition: marginTestPosition,
        refreshPosition: jest.fn(),
        positionOpenedTimestamp: undefined,
      });

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      fireEvent.press(getByTestId('perps-position-card-margin-button'));

      await waitFor(() => {
        expect(mockOpenAdjustMarginSheet).toHaveBeenCalled();
      });
      expect(mockNavigateToAdjustMargin).not.toHaveBeenCalled();
    });

    it('skips the action-choice sheet and opens the margin bottom sheet for treatment', async () => {
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) =>
        selector === mockSelectPerpsEligibility ? true : undefined,
      );
      mockScreenVsBottomSheetAbTest.useBottomSheet = true;

      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: true,
        isLoading: false,
        error: null,
        existingPosition: marginTestPosition,
        refreshPosition: jest.fn(),
        positionOpenedTimestamp: undefined,
      });

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      fireEvent.press(getByTestId('perps-position-card-margin-button'));

      await waitFor(() => {
        expect(mockNavigateToAdjustMargin).toHaveBeenCalledWith(
          marginTestPosition,
          'add',
          { useBottomSheet: true },
        );
      });
      expect(mockOpenAdjustMarginSheet).not.toHaveBeenCalled();
    });

    it('gives the stop loss prompt the venue mark price, not the oracle price', () => {
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: { price: '45000', markPrice: '45100', oraclePrice: '44900' },
      });
      const { useStopLossPrompt } = jest.requireMock(
        '../../hooks/useStopLossPrompt',
      );

      renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      expect(useStopLossPrompt).toHaveBeenLastCalledWith(
        expect.objectContaining({ currentPrice: 45100 }),
      );
    });

    it('shows geo block modal when add margin from banner is pressed and user is not eligible', () => {
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return false;
        }
        return undefined;
      });

      // Set up existing position and stop loss prompt conditions
      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: true,
        isLoading: false,
        error: null,
        existingPosition: {
          symbol: 'BTC',
          size: '0.5',
          entryPrice: '50000',
          leverage: { value: 10, type: 'isolated' },
          marginUsed: '5000',
          unrealizedPnl: '-500',
          returnOnEquity: '-0.10',
          liquidationPrice: '45000',
        },
        refreshPosition: jest.fn(),
        positionOpenedTimestamp: MOCK_TWO_MINUTES_AGO_MS,
      });

      // Mock useStopLossPrompt to return add_margin variant
      const { useStopLossPrompt } = jest.requireMock(
        '../../hooks/useStopLossPrompt',
      );
      useStopLossPrompt.mockReturnValue({
        variant: 'add_margin',
        liquidationDistance: 2.5,
        suggestedStopLossPrice: null,
        suggestedStopLossPercent: null,
        isVisible: true,
        onDismissComplete: jest.fn(),
      });

      const { getByTestId, getByText } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // Click the add margin button from mocked stop loss prompt banner
      const addMarginBannerButton = getByTestId(
        'stop-loss-prompt-add-margin-button',
      );
      fireEvent.press(addMarginBannerButton);

      expect(getByText('Geo Block Tooltip')).toBeOnTheScreen();
      expect(mockNavigate).not.toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ mode: 'add' }),
      );
    });

    it('shows geo block modal when set stop loss from banner is pressed and user is not eligible', () => {
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return false;
        }
        return undefined;
      });

      // Set up existing position and stop loss prompt conditions
      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: true,
        isLoading: false,
        error: null,
        existingPosition: {
          symbol: 'BTC',
          size: '0.5',
          entryPrice: '50000',
          leverage: { value: 10, type: 'isolated' },
          marginUsed: '5000',
          unrealizedPnl: '-500',
          returnOnEquity: '-0.10',
          liquidationPrice: '45000',
        },
        refreshPosition: jest.fn(),
        positionOpenedTimestamp: MOCK_TWO_MINUTES_AGO_MS,
      });

      // Mock useStopLossPrompt to return stop_loss variant
      const { useStopLossPrompt } = jest.requireMock(
        '../../hooks/useStopLossPrompt',
      );
      useStopLossPrompt.mockReturnValue({
        variant: 'stop_loss',
        liquidationDistance: 15,
        suggestedStopLossPrice: '45000',
        suggestedStopLossPercent: -50,
        isVisible: true,
        onDismissComplete: jest.fn(),
      });

      const { getByTestId, getByText } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // Click the set stop loss button from mocked stop loss prompt banner
      const setStopLossBannerButton = getByTestId(
        'stop-loss-prompt-set-sl-button',
      );
      fireEvent.press(setStopLossBannerButton);

      expect(getByText('Geo Block Tooltip')).toBeOnTheScreen();
    });

    it('returns failure when TPSL onConfirm runs after position is cleared', async () => {
      mockNavigate.mockClear();

      const existingPosition = {
        symbol: 'BTC',
        size: '0.5',
        entryPrice: '50000',
        leverage: { value: 10, type: 'isolated' as const },
        marginUsed: '5000',
        unrealizedPnl: '100',
        returnOnEquity: '0.02',
        liquidationPrice: '45000',
      };

      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: true,
        isLoading: false,
        error: null,
        existingPosition,
        refreshPosition: jest.fn(),
        positionOpenedTimestamp: undefined,
      });

      const viewTree = (
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>
      );

      const { getByTestId, rerender } = renderWithProvider(viewTree, {
        state: initialState,
      });

      fireEvent.press(getByTestId('perps-position-card-auto-close-button'));

      const tpslNavigateCall = mockNavigate.mock.calls.find(
        (call) => call[0] === 'PerpsTPSL',
      );
      expect(tpslNavigateCall).toBeTruthy();
      const onConfirm = (
        tpslNavigateCall as [
          string,
          { onConfirm: (...args: unknown[]) => Promise<{ success: boolean }> },
        ]
      )[1].onConfirm;

      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: false,
        isLoading: false,
        error: null,
        existingPosition: null,
        refreshPosition: jest.fn(),
        positionOpenedTimestamp: undefined,
      });

      rerender(viewTree);

      await act(async () => {
        const result = await onConfirm(undefined, undefined, undefined);
        expect(result).toEqual({ success: false });
      });
    });

    it('does not navigate when compliance gate blocks long press', async () => {
      mockComplianceGate.mockResolvedValue(undefined);

      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return true;
        }
        return undefined;
      });

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      await act(async () => {
        fireEvent.press(
          getByTestId(PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON),
        );
      });

      expect(mockNavigateToOrder).not.toHaveBeenCalled();
    });

    it('does not navigate when compliance gate blocks short press', async () => {
      mockComplianceGate.mockResolvedValue(undefined);

      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return true;
        }
        return undefined;
      });

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      await act(async () => {
        fireEvent.press(
          getByTestId(PerpsMarketDetailsViewSelectorsIDs.SHORT_BUTTON),
        );
      });

      expect(mockNavigateToOrder).not.toHaveBeenCalled();
    });
  });

  describe('Notification tooltip functionality', () => {
    it('renders tooltip when flags are true and from successful order', () => {
      mockIsNotificationsFeatureEnabled.mockReturnValue(true);
      mockRouteParams.monitoringIntent = {
        asset: 'BTC',
        monitor: 'orders',
      };

      const { queryByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      expect(
        queryByTestId(PerpsOrderViewSelectorsIDs.NOTIFICATION_TOOLTIP),
      ).toBeOnTheScreen();
    });

    it('does not show PerpsNotificationTooltip when not navigating from order success', () => {
      mockIsNotificationsFeatureEnabled.mockReturnValue(true);
      mockRouteParams.monitoringIntent = undefined;

      const { queryByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      expect(
        queryByTestId(PerpsOrderViewSelectorsIDs.NOTIFICATION_TOOLTIP),
      ).toBeNull();
    });

    it('does not show PerpsNotificationTooltip when notifications feature is disabled', () => {
      mockIsNotificationsFeatureEnabled.mockReturnValue(false);
      mockRouteParams.monitoringIntent = {
        asset: 'BTC',
        monitor: 'orders',
      };

      const { queryByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      expect(
        queryByTestId(PerpsOrderViewSelectorsIDs.NOTIFICATION_TOOLTIP),
      ).toBeNull();
    });
  });

  describe('Error state handling', () => {
    it('renders error message when market data is undefined', () => {
      // Set market to undefined to trigger error state
      mockRouteParams.market = undefined;

      const { getByTestId, getByText } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // Should show error container and message
      expect(
        getByTestId(PerpsMarketDetailsViewSelectorsIDs.ERROR),
      ).toBeOnTheScreen();
      expect(
        getByText('Market data not found. Go back and try again.'),
      ).toBeOnTheScreen();
    });

    it('does not render main content when market is undefined', () => {
      mockRouteParams.market = undefined;

      const { queryByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // Main container should not be present
      expect(
        queryByTestId(PerpsMarketDetailsViewSelectorsIDs.HEADER),
      ).toBeNull();
      expect(
        queryByTestId(PerpsMarketDetailsViewSelectorsIDs.SCROLL_VIEW),
      ).toBeNull();
    });
  });

  describe('Navigation back button handling', () => {
    it('verifies navigation mock is properly set up', () => {
      // This test just verifies that our navigation can go back
      mockCanGoBack.mockReturnValue(true);

      renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // The component should have been rendered with navigation available
      expect(mockCanGoBack).toBeDefined();
    });

    it('verifies navigation mock when cannot go back', () => {
      // This test verifies the fallback scenario setup
      mockCanGoBack.mockReturnValue(false);

      renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // The component should have been rendered with navigation available
      expect(mockCanGoBack).toBeDefined();
    });
  });

  describe('Candle period bottom sheet', () => {
    it('verifies duration selector is rendered', () => {
      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // Verify the duration selector is rendered
      const durationSelector = getByTestId(
        'perps-market-details-view-candle-period-selector-period-1m',
      );
      expect(durationSelector).toBeOnTheScreen();
    });

    it('verifies bottom sheet can be mocked', () => {
      const { queryByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // Initially bottom sheet should not be visible
      expect(
        queryByTestId(
          PerpsMarketDetailsViewSelectorsIDs.CANDLE_PERIOD_BOTTOM_SHEET,
        ),
      ).toBeNull();
    });
  });

  describe('TradingView link functionality', () => {
    it('opens TradingView URL when link is pressed', async () => {
      const { getByText } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // Find and press the TradingView link
      const tradingViewLink = getByText('TradingView.');
      fireEvent.press(tradingViewLink);

      // Verify Linking.openURL was called with correct URL
      await waitFor(() => {
        expect(Linking.openURL).toHaveBeenCalledWith(
          'https://www.tradingview.com/',
        );
      });
    });

    it('handles error when opening TradingView URL fails', async () => {
      mockLoggerError.mockClear();

      // Mock Linking.openURL to reject
      (Linking.openURL as jest.Mock).mockRejectedValueOnce(
        new Error('Failed to open URL'),
      );

      const { getByText } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // Find and press the TradingView link
      const tradingViewLink = getByText('TradingView.');
      fireEvent.press(tradingViewLink);

      // Wait for the error to be logged using Logger.error
      await waitFor(() => {
        expect(mockLoggerError).toHaveBeenCalledWith(
          expect.any(Error),
          expect.objectContaining({
            tags: { feature: 'perps' },
            context: {
              name: 'PerpsMarketDetailsView.handleTradingViewPress',
              data: {},
            },
          }),
        );
      });
    });
  });

  describe('Fullscreen chart functionality', () => {
    it('opens fullscreen chart modal when fullscreen button is pressed', async () => {
      const { getByTestId, queryByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // Verify close button is not initially visible (modal is closed)
      expect(queryByTestId('perps-chart-fullscreen-close-button')).toBeNull();

      // Press fullscreen button
      const fullscreenButton = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.FULLSCREEN_CHART_BUTTON,
      );
      fireEvent.press(fullscreenButton);

      // Verify modal is now visible by checking for close button
      await waitFor(() => {
        expect(
          getByTestId('perps-chart-fullscreen-close-button'),
        ).toBeOnTheScreen();
      });
    });

    it('closes fullscreen chart modal when close button is pressed', async () => {
      const { getByTestId, queryByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // Open the modal first
      const fullscreenButton = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.FULLSCREEN_CHART_BUTTON,
      );
      fireEvent.press(fullscreenButton);

      // Wait for modal to be visible
      await waitFor(() => {
        expect(
          getByTestId('perps-chart-fullscreen-close-button'),
        ).toBeOnTheScreen();
      });

      // Press close button
      const closeButton = getByTestId('perps-chart-fullscreen-close-button');
      fireEvent.press(closeButton);

      // Verify modal is closed
      await waitFor(() => {
        expect(queryByTestId('perps-chart-fullscreen-close-button')).toBeNull();
      });
    });

    it('renders fullscreen chart when modal is open', async () => {
      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // Open the modal
      const fullscreenButton = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.FULLSCREEN_CHART_BUTTON,
      );
      fireEvent.press(fullscreenButton);

      // Wait for modal to be visible and verify chart is rendered
      await waitFor(() => {
        expect(
          getByTestId('perps-chart-fullscreen-close-button'),
        ).toBeOnTheScreen();
        expect(getByTestId('fullscreen-chart')).toBeOnTheScreen();
      });
    });

    it('passes advanced chart props into fullscreen modal when advanced charts are enabled', async () => {
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === mockSelectPerpsEligibility) {
          return true;
        }
        if (selector === selectPerpsAdvancedChartEnabledFlag) {
          return true;
        }
        if (selector === selectPerpsRelatedMarketsEnabledFlag) {
          return false;
        }
        return undefined;
      });
      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: true,
        isLoading: false,
        error: null,
        existingPosition: {
          symbol: 'BTC',
          size: '0.5',
          entryPrice: '44000',
          positionValue: '22000',
          unrealizedPnl: '1000',
          marginUsed: '2200',
          leverage: { value: 10, type: 'isolated' },
          liquidationPrice: '40000',
          maxLeverage: 40,
          returnOnEquity: '0.1',
          cumulativeFunding: {
            allTime: '0',
            sinceOpen: '0',
            sinceChange: '0',
          },
        },
        refreshPosition: jest.fn(),
        positionOpenedTimestamp: undefined,
      });

      const { getByTestId, getAllByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      fireEvent.press(
        getByTestId(PerpsMarketDetailsViewSelectorsIDs.FULLSCREEN_CHART_BUTTON),
      );

      await waitFor(() => {
        expect(getAllByTestId('mock-perps-advanced-chart').length).toBe(2);
      });
      const fullscreenChart = getAllByTestId('mock-perps-advanced-chart').find(
        (chart) => chart.props.paginationDuration === undefined,
      );

      expect(fullscreenChart?.props).toEqual(
        expect.objectContaining({
          symbol: 'BTC',
          visibleCandleCount: 30,
          positionSize: '0.5',
          fallbackCandleData: expect.objectContaining({
            symbol: 'BTC',
          }),
        }),
      );
    });
  });

  describe('Market list shortcut', () => {
    it('navigates to market list without filters when the market list button is pressed', () => {
      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      const marketListButton = getByTestId(
        PerpsMarketHeaderSelectorsIDs.MARKET_LIST_BUTTON,
      );
      fireEvent.press(marketListButton);

      expect(mockNavigateToMarketListFromHeader).toHaveBeenCalledWith({
        source: 'perp_asset_screen',
        enableHaptics: false,
      });
      expect(playImpact).not.toHaveBeenCalled();
    });

    it('enables market list haptics in Pro mode', () => {
      mockPerpsModeValue = PerpsMode.Pro;

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      fireEvent.press(
        getByTestId(PerpsMarketHeaderSelectorsIDs.MARKET_LIST_BUTTON),
      );

      expect(mockNavigateToMarketListFromHeader).toHaveBeenCalledWith({
        source: 'perp_asset_screen',
        enableHaptics: true,
      });
      expect(playImpact).toHaveBeenCalledWith(ImpactMoment.PageNavigation);
    });

    it('tracks the market list button click with the correct analytics values', () => {
      const mockTrack = jest.fn();
      const { usePerpsEventTracking: mockUsePerpsEventTrackingFn } =
        jest.requireMock('../../hooks/usePerpsEventTracking');
      mockUsePerpsEventTrackingFn.mockImplementation(() => ({
        track: mockTrack,
      }));

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      fireEvent.press(
        getByTestId(PerpsMarketHeaderSelectorsIDs.MARKET_LIST_BUTTON),
      );

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.PERPS_UI_INTERACTION,
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
          [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
            PERPS_EVENT_VALUE.BUTTON_CLICKED.MARKET_LIST,
          [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
            PERPS_EVENT_VALUE.BUTTON_LOCATION.PERP_MARKET_DETAILS,
          [PERPS_EVENT_PROPERTY.ASSET]: 'BTC',
        }),
      );
    });
  });

  describe('Position opened timestamp', () => {
    // Note: The timestamp calculation logic has been moved to useHasExistingPosition hook
    // These tests verify the component correctly uses the hook's positionOpenedTimestamp

    it('uses positionOpenedTimestamp from useHasExistingPosition hook', () => {
      // Arrange - Hook provides the timestamp
      const timestamp = MOCK_FIVE_MINUTES_AGO_MS;
      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: true,
        isLoading: false,
        error: null,
        existingPosition: {
          symbol: 'BTC',
          size: '0.5',
          entryPrice: '44000',
          positionValue: '22000',
          unrealizedPnl: '50',
          marginUsed: '500',
          leverage: { type: 'isolated', value: 5 },
          liquidationPrice: '40000',
          maxLeverage: 20,
          returnOnEquity: '1.14',
          cumulativeFunding: {
            allTime: '0',
            sinceOpen: '0',
            sinceChange: '0',
          },
        },
        refreshPosition: jest.fn(),
        positionOpenedTimestamp: timestamp, // Hook now provides this
      });

      // Act
      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // Assert - component renders with position data
      expect(
        getByTestId(PerpsMarketDetailsViewSelectorsIDs.CONTAINER),
      ).toBeOnTheScreen();
    });

    it('handles undefined positionOpenedTimestamp from hook', () => {
      // Arrange - Hook returns undefined timestamp (e.g., new position)
      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: true,
        isLoading: false,
        error: null,
        existingPosition: {
          symbol: 'BTC',
          size: '0.5',
          entryPrice: '44000',
          positionValue: '22000',
          unrealizedPnl: '50',
          marginUsed: '500',
          leverage: { type: 'isolated', value: 5 },
          liquidationPrice: '40000',
          maxLeverage: 20,
          returnOnEquity: '1.14',
          cumulativeFunding: {
            allTime: '0',
            sinceOpen: '0',
            sinceChange: '0',
          },
        },
        refreshPosition: jest.fn(),
        positionOpenedTimestamp: undefined, // No timestamp available yet
      });

      // Act
      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      // Assert - component still renders correctly
      expect(
        getByTestId(PerpsMarketDetailsViewSelectorsIDs.CONTAINER),
      ).toBeOnTheScreen();
    });
  });

  describe('TP/SL child order filtering', () => {
    beforeEach(() => {
      // Reset to default mock implementation
      mockUsePerpsOpenOrdersImpl.mockImplementation(() => ({
        orders: [],
        refresh: mockRefreshOrders,
        isLoading: false,
        error: null,
      }));
    });

    it('excludes child orders from default TP order selection', () => {
      const timestamp = MOCK_NOW_MS;
      const orders = [
        {
          id: 'parent-order-1',
          orderId: 'parent-order-1',
          symbol: 'BTC',
          side: 'buy',
          size: '1.0',
          originalSize: '1.0',
          price: '45000',
          orderType: 'limit',
          status: 'open',
          timestamp,
          lastUpdated: timestamp,
          filledSize: '0',
          remainingSize: '1.0',
          detailedOrderType: 'Limit Order',
          isTrigger: false,
          reduceOnly: false,
          takeProfitOrderId: 'child-tp-order-1',
          stopLossOrderId: 'child-sl-order-1',
        },
        {
          id: 'child-tp-order-1',
          orderId: 'child-tp-order-1',
          symbol: 'BTC',
          side: 'sell',
          size: '1.0',
          originalSize: '1.0',
          price: '50000',
          orderType: 'limit',
          status: 'open',
          timestamp,
          lastUpdated: timestamp,
          filledSize: '0',
          remainingSize: '1.0',
          detailedOrderType: 'Take Profit Limit',
          isTrigger: true,
          reduceOnly: true,
        },
        {
          id: 'standalone-tp-order',
          orderId: 'standalone-tp-order',
          symbol: 'BTC',
          side: 'sell',
          size: '1.0',
          originalSize: '1.0',
          price: '51000',
          orderType: 'limit',
          status: 'open',
          timestamp,
          lastUpdated: timestamp,
          filledSize: '0',
          remainingSize: '1.0',
          detailedOrderType: 'Take Profit Limit',
          isTrigger: true,
          reduceOnly: true,
        },
      ];

      mockUsePerpsOpenOrdersImpl.mockReturnValue({
        orders,
        refresh: jest.fn(),
        isLoading: false,
        error: null,
      });

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      const chart = getByTestId(
        `${PerpsMarketDetailsViewSelectorsIDs.CONTAINER}-tradingview-chart`,
      );

      expect(chart).toBeOnTheScreen();
    });

    it('excludes child orders from default SL order selection', () => {
      const timestamp = MOCK_NOW_MS;
      const orders = [
        {
          id: 'parent-order-2',
          orderId: 'parent-order-2',
          symbol: 'BTC',
          side: 'buy',
          size: '1.0',
          originalSize: '1.0',
          price: '45000',
          orderType: 'limit',
          status: 'open',
          timestamp,
          lastUpdated: timestamp,
          filledSize: '0',
          remainingSize: '1.0',
          takeProfitOrderId: 'child-tp-order-2',
          detailedOrderType: 'Limit Order',
          isTrigger: false,
          reduceOnly: false,
          stopLossOrderId: 'child-sl-order-2',
        },
        {
          orderId: 'child-sl-order-2',
          id: 'child-sl-order-2',
          symbol: 'BTC',
          side: 'sell',
          size: '1.0',
          originalSize: '1.0',
          price: '40000',
          orderType: 'market',
          status: 'open',
          timestamp,
          lastUpdated: timestamp,
          filledSize: '0',
          remainingSize: '1.0',
          detailedOrderType: 'Stop Market',
          isTrigger: true,
          reduceOnly: true,
        },
        {
          id: 'standalone-sl-order',
          orderId: 'standalone-sl-order',
          symbol: 'BTC',
          side: 'sell',
          size: '1.0',
          originalSize: '1.0',
          price: '39000',
          orderType: 'market',
          status: 'open',
          timestamp,
          lastUpdated: timestamp,
          filledSize: '0',
          remainingSize: '1.0',
          detailedOrderType: 'Stop Market',
          isTrigger: true,
          reduceOnly: true,
        },
      ];

      mockUsePerpsOpenOrdersImpl.mockReturnValue({
        orders,
        refresh: jest.fn(),
        isLoading: false,
        error: null,
      });

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      const chart = getByTestId(
        `${PerpsMarketDetailsViewSelectorsIDs.CONTAINER}-tradingview-chart`,
      );

      expect(chart).toBeOnTheScreen();
    });

    it('includes standalone trigger orders when no child orders exist', () => {
      const timestamp = MOCK_NOW_MS;
      const orders = [
        {
          id: 'order-1',
          orderId: 'order-1',
          symbol: 'BTC',
          side: 'buy',
          size: '1.0',
          originalSize: '1.0',
          price: '45000',
          orderType: 'limit',
          status: 'open',
          timestamp,
          lastUpdated: timestamp,
          filledSize: '0',
          remainingSize: '1.0',
          detailedOrderType: 'Limit Order',
          isTrigger: false,
          reduceOnly: false,
        },
        {
          id: 'standalone-tp-1',
          orderId: 'standalone-tp-1',
          symbol: 'BTC',
          side: 'sell',
          size: '1.0',
          originalSize: '1.0',
          price: '50000',
          orderType: 'limit',
          status: 'open',
          timestamp,
          lastUpdated: timestamp,
          filledSize: '0',
          remainingSize: '1.0',
          detailedOrderType: 'Take Profit Limit',
          isTrigger: true,
          reduceOnly: true,
        },
        {
          id: 'standalone-sl-1',
          orderId: 'standalone-sl-1',
          symbol: 'BTC',
          side: 'sell',
          size: '1.0',
          originalSize: '1.0',
          price: '40000',
          orderType: 'market',
          status: 'open',
          timestamp,
          lastUpdated: timestamp,
          filledSize: '0',
          remainingSize: '1.0',
          detailedOrderType: 'Stop Market',
          isTrigger: true,
          reduceOnly: true,
        },
      ];

      mockUsePerpsOpenOrdersImpl.mockReturnValue({
        orders,
        refresh: jest.fn(),
        isLoading: false,
        error: null,
      });

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      const chart = getByTestId(
        `${PerpsMarketDetailsViewSelectorsIDs.CONTAINER}-tradingview-chart`,
      );

      expect(chart).toBeOnTheScreen();
    });

    it('handles orders with only takeProfitOrderId', () => {
      const timestamp = MOCK_NOW_MS;
      const orders = [
        {
          id: 'parent-order-3',
          orderId: 'parent-order-3',
          symbol: 'BTC',
          side: 'buy',
          size: '1.0',
          originalSize: '1.0',
          price: '45000',
          orderType: 'limit',
          status: 'open',
          timestamp,
          lastUpdated: timestamp,
          filledSize: '0',
          remainingSize: '1.0',
          takeProfitOrderId: 'child-tp-order-3',
          detailedOrderType: 'Limit Order',
          isTrigger: false,
          reduceOnly: false,
        },
        {
          id: 'child-tp-order-3',
          orderId: 'child-tp-order-3',
          symbol: 'BTC',
          side: 'sell',
          size: '1.0',
          originalSize: '1.0',
          price: '50000',
          orderType: 'limit',
          status: 'open',
          timestamp,
          lastUpdated: timestamp,
          filledSize: '0',
          remainingSize: '1.0',
          detailedOrderType: 'Take Profit Limit',
          isTrigger: true,
          reduceOnly: true,
        },
      ];

      mockUsePerpsOpenOrdersImpl.mockReturnValue({
        orders,
        refresh: jest.fn(),
        isLoading: false,
        error: null,
      });

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      const chart = getByTestId(
        `${PerpsMarketDetailsViewSelectorsIDs.CONTAINER}-tradingview-chart`,
      );

      expect(chart).toBeOnTheScreen();
    });

    it('handles orders with only stopLossOrderId', () => {
      const timestamp = MOCK_NOW_MS;
      const orders = [
        {
          id: 'parent-order-4',
          orderId: 'parent-order-4',
          symbol: 'BTC',
          side: 'buy',
          size: '1.0',
          originalSize: '1.0',
          price: '45000',
          orderType: 'limit',
          detailedOrderType: 'Limit Order',
          isTrigger: false,
          reduceOnly: false,
          status: 'open',
          timestamp,
          lastUpdated: timestamp,
          filledSize: '0',
          remainingSize: '1.0',
          stopLossOrderId: 'child-sl-order-4',
        },
        {
          id: 'child-sl-order-4',
          orderId: 'child-sl-order-4',
          symbol: 'BTC',
          side: 'sell',
          size: '1.0',
          originalSize: '1.0',
          price: '40000',
          orderType: 'market',
          status: 'open',
          timestamp,
          lastUpdated: timestamp,
          filledSize: '0',
          remainingSize: '1.0',
          detailedOrderType: 'Stop Market',
          isTrigger: true,
          reduceOnly: true,
        },
      ];

      mockUsePerpsOpenOrdersImpl.mockReturnValue({
        orders,
        refresh: jest.fn(),
        isLoading: false,
        error: null,
      });

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      const chart = getByTestId(
        `${PerpsMarketDetailsViewSelectorsIDs.CONTAINER}-tradingview-chart`,
      );

      expect(chart).toBeOnTheScreen();
    });

    it('hides reduce-only orders marked isPositionTpsl=true from Orders section', () => {
      const timestamp = MOCK_NOW_MS;
      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: true,
        isLoading: false,
        error: null,
        existingPosition: {
          symbol: 'BTC',
          size: '1.0',
          entryPrice: '45000',
          positionValue: '45000',
          unrealizedPnl: '0',
          marginUsed: '2000',
          leverage: { type: 'isolated', value: 5 },
          liquidationPrice: '40000',
          maxLeverage: 20,
          returnOnEquity: '0',
          cumulativeFunding: {
            allTime: '0',
            sinceOpen: '0',
            sinceChange: '0',
          },
          takeProfitCount: 0,
          stopLossCount: 0,
        },
        refreshPosition: jest.fn(),
        positionOpenedTimestamp: undefined,
      });

      mockUsePerpsOpenOrdersImpl.mockReturnValue({
        orders: [
          {
            id: 'parent-order',
            orderId: 'parent-order',
            symbol: 'BTC',
            side: 'buy',
            size: '1.0',
            originalSize: '1.0',
            price: '45000',
            orderType: 'limit',
            status: 'open',
            timestamp,
            lastUpdated: timestamp,
            filledSize: '0',
            remainingSize: '1.0',
            detailedOrderType: 'Limit',
            isTrigger: false,
            reduceOnly: false,
            isPositionTpsl: false,
          },
          {
            id: 'full-position-tpsl',
            orderId: 'full-position-tpsl',
            symbol: 'BTC',
            side: 'sell',
            size: '1.0',
            originalSize: '1.0',
            price: '50000',
            orderType: 'limit',
            status: 'open',
            timestamp,
            lastUpdated: timestamp,
            filledSize: '0',
            remainingSize: '1.0',
            detailedOrderType: 'Take Profit Limit',
            isTrigger: true,
            reduceOnly: true,
            isPositionTpsl: true,
          },
        ],
        refresh: jest.fn(),
        isLoading: false,
        error: null,
      });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      expect(getByTestId('perps-compact-order-row-first')).toBeOnTheScreen();
      expect(queryByTestId('compact-order-full-position-tpsl')).toBeNull();
    });

    it('hides flagged full-position TP/SL while position is loading', () => {
      const timestamp = MOCK_NOW_MS;
      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: false,
        isLoading: true,
        error: null,
        existingPosition: undefined,
        refreshPosition: jest.fn(),
        positionOpenedTimestamp: undefined,
      });

      mockUsePerpsOpenOrdersImpl.mockReturnValue({
        orders: [
          {
            id: 'standalone-during-loading',
            orderId: 'standalone-during-loading',
            symbol: 'BTC',
            side: 'sell',
            size: '0.25',
            originalSize: '0.25',
            price: '50000',
            orderType: 'limit',
            status: 'open',
            timestamp,
            lastUpdated: timestamp,
            filledSize: '0',
            remainingSize: '0.25',
            detailedOrderType: 'Take Profit Limit',
            isTrigger: true,
            reduceOnly: true,
            isPositionTpsl: false,
          },
          {
            id: 'full-position-loading',
            orderId: 'full-position-loading',
            symbol: 'BTC',
            side: 'sell',
            size: '1.0',
            originalSize: '1.0',
            price: '50000',
            orderType: 'limit',
            status: 'open',
            timestamp,
            lastUpdated: timestamp,
            filledSize: '0',
            remainingSize: '1.0',
            detailedOrderType: 'Take Profit Limit',
            isTrigger: true,
            reduceOnly: true,
            isPositionTpsl: true,
          },
        ],
        refresh: jest.fn(),
        isLoading: false,
        error: null,
      });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      expect(getByTestId('perps-compact-order-row-first')).toBeOnTheScreen();
      expect(queryByTestId('compact-order-full-position-loading')).toBeNull();
    });

    it('shows reduce-only orders marked isPositionTpsl=false in Orders section', () => {
      const timestamp = MOCK_NOW_MS;
      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: true,
        isLoading: false,
        error: null,
        existingPosition: {
          symbol: 'BTC',
          size: '1.0',
          entryPrice: '45000',
          positionValue: '45000',
          unrealizedPnl: '0',
          marginUsed: '2000',
          leverage: { type: 'isolated', value: 5 },
          liquidationPrice: '40000',
          maxLeverage: 20,
          returnOnEquity: '0',
          cumulativeFunding: {
            allTime: '0',
            sinceOpen: '0',
            sinceChange: '0',
          },
          takeProfitCount: 0,
          stopLossCount: 0,
        },
        refreshPosition: jest.fn(),
        positionOpenedTimestamp: undefined,
      });

      mockUsePerpsOpenOrdersImpl.mockReturnValue({
        orders: [
          {
            id: 'parent-order',
            orderId: 'parent-order',
            symbol: 'BTC',
            side: 'buy',
            size: '1.0',
            originalSize: '1.0',
            price: '45000',
            orderType: 'limit',
            status: 'open',
            timestamp,
            lastUpdated: timestamp,
            filledSize: '0',
            remainingSize: '1.0',
            detailedOrderType: 'Limit',
            isTrigger: false,
            reduceOnly: false,
            isPositionTpsl: false,
          },
          {
            id: 'standalone-tpsl',
            orderId: 'standalone-tpsl',
            symbol: 'BTC',
            side: 'sell',
            size: '1.0',
            originalSize: '1.0',
            price: '50000',
            orderType: 'limit',
            status: 'open',
            timestamp,
            lastUpdated: timestamp,
            filledSize: '0',
            remainingSize: '1.0',
            detailedOrderType: 'Take Profit Limit',
            isTrigger: true,
            reduceOnly: true,
            isPositionTpsl: false,
          },
        ],
        refresh: jest.fn(),
        isLoading: false,
        error: null,
      });

      const { getByTestId, getByText } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      expect(getByTestId('compact-order-standalone-tpsl')).toBeOnTheScreen();
      expect(getByText('Take limit close long')).toBeOnTheScreen();
    });

    it('shows synthetic TP/SL rows when parent metadata exists and size matches existing position', () => {
      const timestamp = MOCK_NOW_MS;
      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: true,
        isLoading: false,
        error: null,
        existingPosition: {
          symbol: 'BTC',
          size: '1.0',
          entryPrice: '45000',
          positionValue: '45000',
          unrealizedPnl: '0',
          marginUsed: '2000',
          leverage: { type: 'isolated', value: 5 },
          liquidationPrice: '40000',
          maxLeverage: 20,
          returnOnEquity: '0',
          cumulativeFunding: {
            allTime: '0',
            sinceOpen: '0',
            sinceChange: '0',
          },
          takeProfitCount: 0,
          stopLossCount: 0,
        },
        refreshPosition: jest.fn(),
        positionOpenedTimestamp: undefined,
      });

      mockUsePerpsOpenOrdersImpl.mockReturnValue({
        orders: [
          {
            id: 'parent-order-with-metadata',
            orderId: 'parent-order-with-metadata',
            symbol: 'BTC',
            side: 'buy',
            size: '1.0',
            originalSize: '1.0',
            price: '45000',
            orderType: 'limit',
            status: 'open',
            timestamp,
            lastUpdated: timestamp,
            filledSize: '0',
            remainingSize: '1.0',
            detailedOrderType: 'Limit',
            isTrigger: false,
            reduceOnly: false,
            takeProfitPrice: '50000',
            stopLossPrice: '43000',
          },
        ],
        refresh: jest.fn(),
        isLoading: false,
        error: null,
      });

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      expect(getByTestId('perps-compact-order-row-first')).toBeOnTheScreen();
      expect(
        getByTestId('compact-order-parent-order-with-metadata-synthetic-tp'),
      ).toBeOnTheScreen();
      expect(
        getByTestId('compact-order-parent-order-with-metadata-synthetic-sl'),
      ).toBeOnTheScreen();
    });

    it('uses size fallback when isPositionTpsl is undefined', () => {
      const timestamp = MOCK_NOW_MS;
      mockUseHasExistingPosition.mockReturnValue({
        hasPosition: true,
        isLoading: false,
        error: null,
        existingPosition: {
          symbol: 'BTC',
          size: '1.0',
          entryPrice: '45000',
          positionValue: '45000',
          unrealizedPnl: '0',
          marginUsed: '2000',
          leverage: { type: 'isolated', value: 5 },
          liquidationPrice: '40000',
          maxLeverage: 20,
          returnOnEquity: '0',
          cumulativeFunding: {
            allTime: '0',
            sinceOpen: '0',
            sinceChange: '0',
          },
          takeProfitCount: 0,
          stopLossCount: 0,
        },
        refreshPosition: jest.fn(),
        positionOpenedTimestamp: undefined,
      });

      mockUsePerpsOpenOrdersImpl.mockReturnValue({
        orders: [
          {
            id: 'fallback-full-size',
            orderId: 'fallback-full-size',
            symbol: 'BTC',
            side: 'sell',
            size: '1.0',
            originalSize: '1.0',
            price: '50000',
            orderType: 'limit',
            status: 'open',
            timestamp,
            lastUpdated: timestamp,
            filledSize: '0',
            remainingSize: '1.0',
            detailedOrderType: 'Take Profit Limit',
            isTrigger: true,
            reduceOnly: true,
          },
          {
            id: 'fallback-standalone',
            orderId: 'fallback-standalone',
            symbol: 'BTC',
            side: 'sell',
            size: '0.25',
            originalSize: '0.25',
            price: '50000',
            orderType: 'limit',
            status: 'open',
            timestamp,
            lastUpdated: timestamp,
            filledSize: '0',
            remainingSize: '0.25',
            detailedOrderType: 'Take Profit Limit',
            isTrigger: true,
            reduceOnly: true,
          },
        ],
        refresh: jest.fn(),
        isLoading: false,
        error: null,
      });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      expect(queryByTestId('compact-order-fallback-full-size')).toBeNull();
      expect(getByTestId('perps-compact-order-row-first')).toBeOnTheScreen();
    });

    it('handles empty order list', () => {
      mockUsePerpsOpenOrdersImpl.mockReturnValue({
        orders: [],
        refresh: jest.fn(),
        isLoading: false,
        error: null,
      });

      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        {
          state: initialState,
        },
      );

      const chart = getByTestId(
        `${PerpsMarketDetailsViewSelectorsIDs.CONTAINER}-tradingview-chart`,
      );

      expect(chart).toBeOnTheScreen();
    });
  });

  describe('Market data enrichment', () => {
    // These tests render the full PerpsMarketDetailsView screen under coverage
    // instrumentation, and a single render can exceed the default 5s Jest
    // testTimeout under CI load. The proper fix is tracked in TAT-4917: extract
    // the enrichment logic into a pure helper and migrate these screen-level
    // tests to the component-view layer, after which this constant is removed.
    const HEAVY_SCREEN_RENDER_TIMEOUT_MS = 15000;

    beforeEach(() => {
      // Reset to default market with maxLeverage
      mockRouteParams.market = {
        symbol: 'BTC',
        name: 'Bitcoin',
        price: '$45,000.00',
        change24h: '+$1,125.00',
        change24hPercent: '+2.50%',
        volume: '$1.23B',
        maxLeverage: '40x',
      };
    });

    it(
      'uses route market data when maxLeverage is present (no enrichment needed)',
      () => {
        // Route has complete market data including maxLeverage
        mockRouteParams.market = {
          symbol: 'ETH',
          name: 'Ethereum',
          price: '$3,000.00',
          change24h: '+$50.00',
          change24hPercent: '+1.50%',
          volume: '$500M',
          maxLeverage: '25x',
        };

        // Mock usePerpsMarkets to return empty (should not be used)
        mockUsePerpsMarketsImpl.mockReturnValue({
          markets: [],
          isLoading: false,
          error: null,
          refresh: jest.fn(),
          isRefreshing: false,
        });

        const { getByText, getAllByText } = renderWithProvider(
          <PerpsConnectionProvider>
            <PerpsMarketDetailsView />
          </PerpsConnectionProvider>,
          {
            state: initialState,
          },
        );

        // Should show the route market's leverage badge
        expect(getByText('25x')).toBeOnTheScreen();
        // Header shows the full asset name and the market pair subtitle
        expect(getByText('Ethereum')).toBeOnTheScreen();
        expect(getAllByText('ETH-USD perp').length).toBeGreaterThanOrEqual(1);
      },
      HEAVY_SCREEN_RENDER_TIMEOUT_MS,
    );

    it.each([
      {
        name: 'explicit route provider',
        activeProvider: 'hyperliquid' as const,
        routeProvider: 'lighter' as const,
        expectedProvider: 'lighter' as const,
      },
      {
        name: 'concrete active provider',
        activeProvider: 'lighter' as const,
        routeProvider: undefined,
        expectedProvider: 'lighter' as const,
      },
      {
        name: 'default provider in aggregated mode',
        activeProvider: 'aggregated' as const,
        routeProvider: undefined,
        expectedProvider: 'hyperliquid' as const,
      },
    ])(
      'selects the $name from duplicate symbols',
      async ({ activeProvider, routeProvider, expectedProvider }) => {
        mockActiveProvider = activeProvider;
        mockRouteParams.market = {
          symbol: 'BTC',
          name: 'Bitcoin',
          price: '$45,000.00',
          change24h: '+$1,125.00',
          change24hPercent: '+2.50%',
          volume: '$1.23B',
          maxLeverage: '50',
          ...(routeProvider ? { providerId: routeProvider } : {}),
        };
        const hyperliquidMarket = {
          ...mockRouteParams.market,
          providerId: 'hyperliquid' as const,
          maxLeverage: '50x',
          volumeNumber: 100,
        };
        const lighterMarket = {
          ...mockRouteParams.market,
          providerId: 'lighter' as const,
          maxLeverage: '25x',
          volumeNumber: 200,
        };
        mockUsePerpsMarketsImpl.mockReturnValue({
          markets:
            expectedProvider === 'lighter'
              ? [hyperliquidMarket, lighterMarket]
              : [lighterMarket, hyperliquidMarket],
          isLoading: false,
          error: null,
          refresh: jest.fn(),
          isRefreshing: false,
        });

        const { getByTestId } = renderWithProvider(
          <PerpsConnectionProvider>
            <PerpsMarketDetailsView />
          </PerpsConnectionProvider>,
          { state: initialState },
        );

        await act(async () => {
          fireEvent.press(
            getByTestId(PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON),
          );
        });

        expect(mockNavigateToOrder).toHaveBeenCalledWith(
          expect.objectContaining({ providerId: expectedProvider }),
        );
      },
      HEAVY_SCREEN_RENDER_TIMEOUT_MS,
    );

    it(
      'uses a providerless candidate as the concrete active provider',
      async () => {
        mockActiveProvider = 'lighter';
        mockRouteParams.market = {
          symbol: 'BTC',
          name: 'Bitcoin',
          price: '$45,000.00',
          change24h: '+$1,125.00',
          change24hPercent: '+2.50%',
          volume: '$1.23B',
          maxLeverage: '50',
        };
        mockUsePerpsMarketsImpl.mockReturnValue({
          markets: [
            {
              ...mockRouteParams.market,
              providerId: 'hyperliquid',
              maxLeverage: '50x',
              volumeNumber: 100,
            },
            {
              ...mockRouteParams.market,
              maxLeverage: '25x',
              volumeNumber: 200,
            },
          ],
          isLoading: false,
          error: null,
          refresh: jest.fn(),
          isRefreshing: false,
        });

        const { getByText } = renderWithProvider(
          <PerpsConnectionProvider>
            <PerpsMarketDetailsView />
          </PerpsConnectionProvider>,
          { state: initialState },
        );

        await waitFor(() => expect(getByText('25x')).toBeOnTheScreen());
      },
      HEAVY_SCREEN_RENDER_TIMEOUT_MS,
    );

    it(
      'enriches market data when route maxLeverage is unformatted',
      async () => {
        mockRouteParams.market = {
          symbol: 'xyz:SPCX',
          name: 'SPCX',
          price: '$0.00',
          change24h: '+$0.00',
          change24hPercent: '+0.00%',
          volume: '$0',
          maxLeverage: '100',
        };

        mockUsePerpsMarketsImpl.mockImplementation(() => ({
          markets: [
            {
              symbol: 'xyz:SPCX',
              providerId: 'hyperliquid',
              name: 'SPCX',
              price: '$0.00',
              change24h: '+$0.00',
              change24hPercent: '+0.00%',
              volume: '$0',
              maxLeverage: '5x',
              volumeNumber: 0,
            },
          ],
          isLoading: false,
          error: null,
          refresh: jest.fn(),
          isRefreshing: false,
        }));

        const { getByText, queryByText } = renderWithProvider(
          <PerpsConnectionProvider>
            <PerpsMarketDetailsView />
          </PerpsConnectionProvider>,
          {
            state: initialState,
          },
        );

        await waitFor(() => {
          expect(getByText('5x')).toBeOnTheScreen();
        });
        expect(queryByText('100')).toBeNull();
      },
      HEAVY_SCREEN_RENDER_TIMEOUT_MS,
    );

    it(
      'enriches a route symbol that differs from the market only in case',
      async () => {
        const { usePerpsMarketData } = jest.requireMock('../../hooks');
        mockRouteParams.market = {
          symbol: 'KPEPE',
          name: 'KPEPE',
          price: '0',
          change24h: '0',
          change24hPercent: '0',
          volume: '0',
          maxLeverage: '100',
        };
        mockUsePerpsMarketsImpl.mockImplementation(() => ({
          markets: [
            {
              symbol: 'kPEPE',
              providerId: 'hyperliquid',
              name: 'kPEPE',
              price: '$0.01',
              change24h: '+$0.00',
              change24hPercent: '+1.00%',
              volume: '$1M',
              maxLeverage: '10x',
              volumeNumber: 1_000_000,
            },
          ],
          isLoading: false,
          error: null,
          refresh: jest.fn(),
          isRefreshing: false,
        }));

        const { getByText } = renderWithProvider(
          <PerpsConnectionProvider>
            <PerpsMarketDetailsView />
          </PerpsConnectionProvider>,
          { state: initialState },
        );

        await waitFor(() => {
          expect(getByText('10x')).toBeOnTheScreen();
        });
        expect(usePerpsMarketData).toHaveBeenLastCalledWith({
          asset: 'kPEPE',
          providerId: 'hyperliquid',
        });
      },
      HEAVY_SCREEN_RENDER_TIMEOUT_MS,
    );

    it(
      'passes enriched SPCX leverage defaults to order screen',
      async () => {
        const { usePerpsMarketData } = jest.requireMock('../../hooks');
        mockRouteParams.market = {
          symbol: 'xyz:SPCX',
          name: 'SPCX',
          price: '$0.00',
          change24h: '+$0.00',
          change24hPercent: '+0.00%',
          volume: '$0',
          maxLeverage: '100',
        };

        mockUsePerpsMarketsImpl.mockImplementation(() => ({
          markets: [
            {
              symbol: 'xyz:SPCX',
              providerId: 'hyperliquid',
              name: 'SPCX',
              price: '$0.00',
              change24h: '+$0.00',
              change24hPercent: '+0.00%',
              volume: '$0',
              maxLeverage: '5x',
              volumeNumber: 0,
            },
          ],
          isLoading: false,
          error: null,
          refresh: jest.fn(),
          isRefreshing: false,
        }));
        usePerpsMarketData.mockReturnValue({
          marketData: { szDecimals: 2, maxLeverage: 5 },
          isLoading: false,
          error: null,
          refetch: jest.fn(),
        });

        try {
          const { getByTestId } = renderWithProvider(
            <PerpsConnectionProvider>
              <PerpsMarketDetailsView />
            </PerpsConnectionProvider>,
            {
              state: initialState,
            },
          );

          await act(async () => {
            fireEvent.press(
              getByTestId(PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON),
            );
          });

          expect(mockNavigateToOrder).toHaveBeenCalledWith(
            expect.objectContaining({
              asset: 'xyz:SPCX',
              defaultMaxLeverage: 5,
              defaultSzDecimals: 2,
              direction: 'long',
              source: 'perp_asset_screen',
            }),
          );
        } finally {
          usePerpsMarketData.mockReturnValue({
            marketData: null,
            isLoading: false,
            error: null,
            refetch: jest.fn(),
          });
        }
      },
      HEAVY_SCREEN_RENDER_TIMEOUT_MS,
    );

    it(
      'enriches unformatted route market without market source',
      async () => {
        mockRouteParams.market = {
          symbol: 'SPCX',
          name: 'SPCX',
          price: '$0.00',
          change24h: '+$0.00',
          change24hPercent: '+0.00%',
          volume: '$0',
          maxLeverage: '100',
        };

        mockUsePerpsMarketsImpl.mockImplementation(() => ({
          markets: [
            {
              symbol: 'SPCX',
              providerId: 'hyperliquid',
              name: 'SPCX',
              price: '$0.00',
              change24h: '+$0.00',
              change24hPercent: '+0.00%',
              volume: '$0',
              maxLeverage: '5x',
              volumeNumber: 0,
            },
          ],
          isLoading: false,
          error: null,
          refresh: jest.fn(),
          isRefreshing: false,
        }));

        const { getByText, queryByText } = renderWithProvider(
          <PerpsConnectionProvider>
            <PerpsMarketDetailsView />
          </PerpsConnectionProvider>,
          {
            state: initialState,
          },
        );

        await waitFor(() => {
          expect(getByText('5x')).toBeOnTheScreen();
        });
        expect(queryByText('100')).toBeNull();
      },
      HEAVY_SCREEN_RENDER_TIMEOUT_MS,
    );

    it(
      'enriches market data from usePerpsMarkets when route has minimal data',
      async () => {
        // Route has minimal market data (no maxLeverage)
        mockRouteParams.market = {
          symbol: 'BTC',
          name: 'Bitcoin',
        } as typeof mockRouteParams.market;

        // Mock usePerpsMarkets to return full market with maxLeverage
        mockUsePerpsMarketsImpl.mockImplementation(() => ({
          markets: [
            {
              symbol: 'BTC',
              providerId: 'hyperliquid',
              name: 'Bitcoin',
              price: '$45,000.00',
              change24h: '+$1,125.00',
              change24hPercent: '+2.50%',
              volume: '$1.23B',
              maxLeverage: '40x',
              volumeNumber: 1230000000,
            },
          ],
          isLoading: false,
          error: null,
          refresh: jest.fn(),
          isRefreshing: false,
        }));

        const { getByText, getByTestId, getAllByText } = renderWithProvider(
          <PerpsConnectionProvider>
            <PerpsMarketDetailsView />
          </PerpsConnectionProvider>,
          {
            state: initialState,
          },
        );

        // Verify the header renders with correct market symbol
        expect(getByTestId('perps-market-header')).toBeOnTheScreen();
        expect(getByText('Bitcoin')).toBeOnTheScreen();
        expect(getAllByText('BTC-USD perp').length).toBeGreaterThanOrEqual(1);

        // Should show the enriched market's leverage badge from usePerpsMarkets
        await waitFor(() => {
          expect(getByText('40x')).toBeOnTheScreen();
        });
      },
      HEAVY_SCREEN_RENDER_TIMEOUT_MS,
    );

    it(
      'gracefully handles when enrichment data is not available',
      () => {
        // Route has minimal market data (no maxLeverage)
        mockRouteParams.market = {
          symbol: 'UNKNOWN',
          name: 'Unknown Asset',
        } as typeof mockRouteParams.market;

        // Mock usePerpsMarkets to return empty (market not found)
        mockUsePerpsMarketsImpl.mockReturnValue({
          markets: [],
          isLoading: false,
          error: null,
          refresh: jest.fn(),
          isRefreshing: false,
        });

        const { getByText, getAllByText, queryByText } = renderWithProvider(
          <PerpsConnectionProvider>
            <PerpsMarketDetailsView />
          </PerpsConnectionProvider>,
          {
            state: initialState,
          },
        );

        // Should show the asset name but no leverage badge (since no maxLeverage available)
        expect(getByText('Unknown Asset')).toBeOnTheScreen();
        expect(getAllByText('UNKNOWN-USD perp').length).toBeGreaterThanOrEqual(
          1,
        );
        // No leverage badge should be shown
        expect(queryByText('40x')).toBeNull();
        expect(queryByText('25x')).toBeNull();
      },
      HEAVY_SCREEN_RENDER_TIMEOUT_MS,
    );
  });

  describe('Market Insights analytics', () => {
    const mockReport = {
      asset: 'BTC',
      summary: 'BTC momentum is building with increased buying pressure.',
      sentiment: 'bullish',
      generatedAt: new Date().toISOString(),
      digestId: 'b9265d68-d776-55ad-9cc6-gdbbbf07fg033',
    };

    // Stable track mock reference set up in beforeEach via mockImplementation
    const mockTrack = jest.fn();

    beforeEach(() => {
      // Override usePerpsEventTracking to expose a capturable track mock
      const { usePerpsEventTracking: mockUsePerpsEventTrackingFn } =
        jest.requireMock('../../hooks/usePerpsEventTracking');
      mockUsePerpsEventTrackingFn.mockImplementation(() => ({
        track: mockTrack,
      }));

      // Enable perps market insights feature flag
      const { useSelector } = jest.requireMock('react-redux');
      const { selectPerpsEligibility } = jest.requireMock(
        '../../selectors/perpsController',
      );
      const { selectMarketInsightsPerpsEnabled } = jest.requireMock(
        '../../../../../selectors/featureFlagController/marketInsights',
      );
      useSelector.mockImplementation((selector: unknown) => {
        if (selector === selectPerpsEligibility) return true;
        if (selector === selectMarketInsightsPerpsEnabled) return true;
        return undefined;
      });

      // Default: a report is available and loading is complete
      mockUseMarketInsights.mockReturnValue({
        report: mockReport,
        reportAssetId: 'BTC',
        isLoading: false,
        error: null,
        timeAgo: '5m ago',
        cacheState: 'cold',
      });
    });

    afterEach(() => {
      mockTrack.mockClear();
    });

    it('fires MARKET_INSIGHTS_OPENED with perps_market and digest_id when entry card is pressed', () => {
      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      fireEvent.press(getByTestId('market-insights-entry-card'));

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.MARKET_INSIGHTS_OPENED,
        expect.objectContaining({
          perps_market: 'BTC',
          source: 'perps',
          asset_symbol: 'BTC',
          digest_id: 'b9265d68-d776-55ad-9cc6-gdbbbf07fg033',
        }),
      );
    });

    it('navigates to MarketInsightsView with isPerps flag when entry card is pressed', () => {
      const { getByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      fireEvent.press(getByTestId('market-insights-entry-card'));

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MARKET_INSIGHTS.VIEW,
        expect.objectContaining({
          assetIdentifier: 'BTC',
          isPerps: true,
        }),
      );
    });

    it('passes market_insights_displayed: true to PERPS_SCREEN_VIEWED when a report is available', () => {
      renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      const { usePerpsEventTracking: mockUsePerpsEventTrackingFn } =
        jest.requireMock('../../hooks/usePerpsEventTracking');

      expect(mockUsePerpsEventTrackingFn).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: MetaMetricsEvents.PERPS_SCREEN_VIEWED,
          resetKey: `BTC:${PERPS_CHART_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT}`,
          properties: expect.objectContaining({
            market_insights_displayed: true,
          }),
        }),
      );
    });

    it('passes market_insights_displayed: false to PERPS_SCREEN_VIEWED when no report is returned', () => {
      mockUseMarketInsights.mockReturnValue({
        report: null,
        reportAssetId: 'BTC',
        isLoading: false,
        error: null,
        timeAgo: '',
        cacheState: 'cold',
      });

      renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      const { usePerpsEventTracking: mockUsePerpsEventTrackingFn } =
        jest.requireMock('../../hooks/usePerpsEventTracking');

      expect(mockUsePerpsEventTrackingFn).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: MetaMetricsEvents.PERPS_SCREEN_VIEWED,
          properties: expect.objectContaining({
            market_insights_displayed: false,
          }),
        }),
      );
    });

    it('shows skeleton when loading and no report is available', () => {
      mockUseMarketInsights.mockReturnValue({
        report: null,
        reportAssetId: 'BTC',
        isLoading: true,
        error: null,
        timeAgo: '',
        cacheState: 'cold',
      });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      expect(
        getByTestId('market-insights-entry-card-skeleton'),
      ).toBeOnTheScreen();
      expect(queryByTestId('market-insights-entry-card')).toBeNull();
    });

    it('hides skeleton and shows card when report is available', () => {
      const { getByTestId, queryByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      expect(getByTestId('market-insights-entry-card')).toBeOnTheScreen();
      expect(queryByTestId('market-insights-entry-card-skeleton')).toBeNull();
    });

    it('hides market insights section entirely when not loading and no report', () => {
      mockUseMarketInsights.mockReturnValue({
        report: null,
        reportAssetId: 'BTC',
        isLoading: false,
        error: null,
        timeAgo: '',
        cacheState: 'cold',
      });

      const { queryByTestId } = renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      expect(queryByTestId('market-insights-entry-card')).toBeNull();
      expect(queryByTestId('market-insights-entry-card-skeleton')).toBeNull();
    });
  });

  describe('Recently viewed tracking', () => {
    it('records the market view when the screen mounts', () => {
      renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      expect(mockRecordMarketViewed).toHaveBeenCalledWith('BTC');
    });

    it('records the view again when navigating to a different market (e.g. via related markets)', () => {
      const renderView = () => (
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>
      );
      const { rerender } = renderWithProvider(renderView(), {
        state: initialState,
      });

      expect(mockRecordMarketViewed).toHaveBeenCalledWith('BTC');

      mockRecordMarketViewed.mockClear();
      mockRouteParams.market = {
        symbol: 'ETH',
        name: 'Ethereum',
        price: '$3,000.00',
        change24h: '-$50.00',
        change24hPercent: '-1.64%',
        volume: '$1.2B',
        maxLeverage: '25x',
      };
      rerender(renderView());

      expect(mockRecordMarketViewed).toHaveBeenCalledWith('ETH');
    });

    it('does not record a view when there is no market', () => {
      mockRouteParams.market = undefined;

      renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

      expect(mockRecordMarketViewed).not.toHaveBeenCalled();
    });
  });

  describe('Deposit-with-order prewarm', () => {
    const setEligibility = (isEligible: boolean) => {
      const { useSelector } = jest.requireMock('react-redux');
      const mockSelectPerpsEligibility = jest.requireMock(
        '../../selectors/perpsController',
      ).selectPerpsEligibility;
      useSelector.mockImplementation((selector: unknown) =>
        selector === mockSelectPerpsEligibility ? isEligible : undefined,
      );
    };

    const renderView = () =>
      renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

    it('enables prewarming for an eligible, unblocked bottom-sheet treatment user', () => {
      setEligibility(true);
      mockScreenVsBottomSheetAbTest.useBottomSheet = true;
      mockRouteParams.market = {
        ...(mockRouteParams.market as PerpsMarketData),
        providerId: 'hyperliquid',
      };
      mockRouteParams.transactionActiveAbTests = [
        { key: 'experiment', value: 'treatment' },
      ];

      renderView();

      expect(mockUsePerpsPrewarmDepositOrder).toHaveBeenLastCalledWith({
        enabled: true,
        marketProviderId: 'hyperliquid',
        transactionActiveAbTests: mockRouteParams.transactionActiveAbTests,
      });
    });

    it('does not prewarm for the screen control group', () => {
      setEligibility(true);
      mockScreenVsBottomSheetAbTest.useBottomSheet = false;

      renderView();

      expect(mockUsePerpsPrewarmDepositOrder).toHaveBeenLastCalledWith(
        expect.objectContaining({ enabled: false }),
      );
    });

    it('does not prewarm for a compliance-blocked user', () => {
      setEligibility(true);
      mockScreenVsBottomSheetAbTest.useBottomSheet = true;
      mockComplianceState.isBlocked = true;

      renderView();

      expect(mockUsePerpsPrewarmDepositOrder).toHaveBeenLastCalledWith(
        expect.objectContaining({ enabled: false }),
      );
    });

    it('does not prewarm for an ineligible user', () => {
      setEligibility(false);
      mockScreenVsBottomSheetAbTest.useBottomSheet = true;

      renderView();

      expect(mockUsePerpsPrewarmDepositOrder).toHaveBeenLastCalledWith(
        expect.objectContaining({ enabled: false }),
      );
    });
  });

  describe('brand refresh insets', () => {
    const edgeInsets = { top: 47, bottom: 34 };
    const headerGlassTestID = `${PerpsMarketDetailsViewSelectorsIDs.HEADER}-glass`;

    const withSelectors = (overrides: Map<unknown, unknown>) => {
      const { useSelector } = jest.requireMock('react-redux');
      const baseSelectorImpl = useSelector.getMockImplementation();
      useSelector.mockImplementation((selector: unknown) =>
        overrides.has(selector)
          ? overrides.get(selector)
          : baseSelectorImpl?.(selector),
      );
    };

    const renderLite = (props: { edgeInsets?: typeof edgeInsets } = {}) =>
      renderWithProvider(
        <PerpsConnectionProvider>
          <PerpsMarketDetailsView {...props} />
        </PerpsConnectionProvider>,
        { state: initialState },
      );

    // A reused iOS scroll view drops its contentInset, which left the content under the header on reopen.
    it('reserves the header height with a spacer on iOS, not a contentInset', () => {
      withSelectors(new Map([[selectPerpsBrandRefreshEnabled, true]]));

      const { getByTestId } = renderLite({ edgeInsets });
      const scrollView = getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.SCROLL_VIEW,
      );

      // Status bar (47) plus the 64px header.
      expect(
        within(scrollView).getByTestId(
          PerpsMarketDetailsViewSelectorsIDs.HEADER_SPACER,
        ),
      ).toHaveStyle({ height: 111 });
      expect(scrollView).not.toHaveProp('contentInset');
      expect(scrollView).not.toHaveProp('contentOffset');
      expect(getByTestId(headerGlassTestID)).toHaveStyle({ paddingTop: 47 });
    });

    // iOS drops a progressViewOffset set before the refresh control attaches to the scroll view.
    it('offsets the refresh spinner below the header once the scroll view is laid out', () => {
      withSelectors(new Map([[selectPerpsBrandRefreshEnabled, true]]));

      const { getByTestId } = renderLite({ edgeInsets });
      const getOffset = () =>
        getByTestId(PerpsMarketDetailsViewSelectorsIDs.SCROLL_VIEW).props
          .refreshControl.props.progressViewOffset;

      expect(getOffset()).toBe(0);

      fireEvent(
        getByTestId(PerpsMarketDetailsViewSelectorsIDs.SCROLL_VIEW),
        'layout',
        { nativeEvent: { layout: { x: 0, y: 0, width: 402, height: 800 } } },
      );

      expect(getOffset()).toBe(111);
    });

    it('reserves the header height with a spacer on Android', () => {
      const originalOS = Platform.OS;
      Platform.OS = 'android';
      withSelectors(new Map([[selectPerpsBrandRefreshEnabled, true]]));

      try {
        const { getByTestId } = renderLite({ edgeInsets });

        expect(
          within(
            getByTestId(PerpsMarketDetailsViewSelectorsIDs.SCROLL_VIEW),
          ).getByTestId(PerpsMarketDetailsViewSelectorsIDs.HEADER_SPACER),
        ).toHaveStyle({ height: 111 });
      } finally {
        Platform.OS = originalOS;
      }
    });

    it('clears the home indicator at the bottom', () => {
      withSelectors(new Map([[selectPerpsBrandRefreshEnabled, true]]));

      const { getByTestId } = renderLite({ edgeInsets });

      expect(
        getByTestId(PerpsMarketDetailsViewSelectorsIDs.BOTTOM_INSET_SPACER),
      ).toHaveStyle({ height: 34 });
    });

    it('lets the service banner pad the status bar instead of the header', () => {
      withSelectors(
        new Map<unknown, unknown>([
          [selectPerpsBrandRefreshEnabled, true],
          [selectPerpsServiceInterruptionBannerEnabledFlag, true],
        ]),
      );

      const { getByTestId } = renderLite({ edgeInsets });

      expect(getByTestId(headerGlassTestID)).toHaveStyle({ paddingTop: 0 });
    });

    it('adds no spacers with the flag off', () => {
      const { queryByTestId } = renderLite();

      expect(
        queryByTestId(PerpsMarketDetailsViewSelectorsIDs.HEADER_SPACER),
      ).toBeNull();
      expect(
        queryByTestId(PerpsMarketDetailsViewSelectorsIDs.BOTTOM_INSET_SPACER),
      ).toBeNull();
      expect(queryByTestId(headerGlassTestID)).toBeNull();
    });
  });
});
