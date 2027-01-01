import React from 'react';
import { strings } from '../../../../../../locales/i18n';
import { screen, fireEvent, act } from '@testing-library/react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import useSectionViewportVisible from '../../hooks/useSectionViewportVisible';
import PerpsSection from './PerpsSection';
import {
  hasOpenedPerpsSurface,
  startPerpsSurfaceSession,
} from '../../../../UI/Perps/services/PerpsSurfaceActivation';
import { TabSelectionContext } from '../../../../../contexts/TabSelectionContext';
import Routes from '../../../../../constants/navigation/Routes';
import { MetaMetricsEvents } from '../../../../../core/Analytics/MetaMetrics.events';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '@metamask/perps-controller';
import { selectIsFirstTimePerpsUser } from '../../../../UI/Perps/selectors/perpsController';
import { selectPerpsServiceInterruptionBannerEnabledFlag } from '../../../../UI/Perps/selectors/featureFlags';
import { HomepagePerpsSelectorsIDs } from '../../Homepage.testIds';
import { createPerpsCrossMarginSummaryMock } from '../../../../UI/Perps/__mocks__/perpsHooksMocks';
import { createActiveABTestAssignment } from '../../../../../util/analytics/activeABTestAssignments';
import type {
  PerpsLoadingLifecycle,
  PerpsLoadingSessionContext,
} from '../../../../UI/Perps/utils/perpsLoadingSession';

const mockNavigate = jest.fn();
const mockTrack = jest.fn();
const mockUseSectionPerformance = jest.fn((_config: unknown) => undefined);
const mockUseHomepagePerpsSurfaceMetrics = jest.fn((_config: unknown) => ({
  onLayout: jest.fn(),
}));
const mockFinishPerpsLoadingSession = jest.fn(
  (_data: unknown, _expectedSessionId?: string) => undefined,
);
const mockResolvePerpsMarketSource = jest.fn(() => 'provider');
const mockGetActivePerpsLoadingSessionContext = jest.fn<
  PerpsLoadingSessionContext | null,
  []
>(() => ({
  id: 'session-id-1',
  marketSource: 'provider',
  accountSource: 'memory_cache',
  lifecycle: 'cold_no_cache',
  accountGeneration: 1,
  contextGeneration: 1,
}));

jest.mock('../../hooks/useSectionPerformance', () => ({
  useSectionPerformance: (config: unknown) => mockUseSectionPerformance(config),
}));

jest.mock('../../hooks/useSectionViewportVisible', () => ({
  __esModule: true,
  default: jest.fn(() => ({ isVisible: true, onLayout: jest.fn() })),
}));

jest.mock('./hooks/useHomepagePerpsSurfaceMetrics', () => ({
  useHomepagePerpsSurfaceMetrics: (config: unknown) =>
    mockUseHomepagePerpsSurfaceMetrics(config),
}));

jest.mock('../../../../UI/Perps/utils/perpsLoadingSession', () => ({
  finishPerpsLoadingSession: (data: unknown, expectedSessionId?: string) =>
    mockFinishPerpsLoadingSession(data, expectedSessionId),
  resolvePerpsMarketSource: () => mockResolvePerpsMarketSource(),
}));

const mockUsePerpsHomepageLoadingSession = jest.fn<
  {
    proposedLifecycle: PerpsLoadingLifecycle;
    sessionContext: PerpsLoadingSessionContext | null;
    sessionReady: boolean;
  },
  []
>(() => ({
  proposedLifecycle: 'cold_no_cache',
  sessionContext: mockGetActivePerpsLoadingSessionContext(),
  sessionReady: true,
}));

jest.mock('./hooks/usePerpsHomepageLoadingSession', () => ({
  usePerpsHomepageLoadingSession: () => mockUsePerpsHomepageLoadingSession(),
}));

const mockUseHomepagePerpsPillsEmptyTransactionActiveAbTests = jest.fn<
  { key: string; value: string; key_value_pair?: string }[] | undefined,
  []
>(() => undefined);

const mockUseHomepagePerpsPillsEmptyTransactionActiveAbTestsHook = jest.fn(
  (isHomepagePerpsPillsEmptySurface: boolean) =>
    isHomepagePerpsPillsEmptySurface
      ? mockUseHomepagePerpsPillsEmptyTransactionActiveAbTests()
      : undefined,
);

jest.mock(
  '../../hooks/useHomepagePerpsPillsEmptyTransactionActiveAbTests',
  () => ({
    useHomepagePerpsPillsEmptyTransactionActiveAbTests: (
      isHomepagePerpsPillsEmptySurface: boolean,
    ) =>
      mockUseHomepagePerpsPillsEmptyTransactionActiveAbTestsHook(
        isHomepagePerpsPillsEmptySurface,
      ),
  }),
);

jest.mock('../../../../../selectors/preferencesController', () => ({
  ...jest.requireActual('../../../../../selectors/preferencesController'),
  selectPrivacyMode: () => false,
}));

jest.mock('../../../../UI/Perps/selectors/perpsController', () => ({
  ...jest.requireActual('../../../../UI/Perps/selectors/perpsController'),
  selectIsFirstTimePerpsUser: jest.fn(),
}));

jest.mock('../../../../UI/Perps/selectors/featureFlags', () => ({
  ...jest.requireActual('../../../../UI/Perps/selectors/featureFlags'),
  selectPerpsServiceInterruptionBannerEnabledFlag: jest.fn(() => false),
}));

jest.mock('../../../../UI/Perps/hooks/usePerpsEventTracking', () => ({
  usePerpsEventTracking: jest.fn(() => ({
    track: mockTrack,
  })),
}));

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      navigate: mockNavigate,
    }),
    useIsFocused: () => true,
  };
});

jest.mock('../../../../UI/Perps/hooks', () => ({
  usePerpsLivePositions: jest.fn(() => ({
    positions: [],
    isInitialLoading: false,
  })),
  usePerpsLiveOrders: jest.fn(() => ({
    orders: [],
    isInitialLoading: false,
  })),
  usePerpsLiveAccount: jest.fn(() => ({
    account: {
      unrealizedPnl: '95.39',
      returnOnEquity: '9.4',
    },
    isInitialLoading: false,
  })),
  usePerpsMarkets: jest.fn(() => ({
    markets: [],
    isLoading: false,
    error: null,
    refresh: jest.fn(),
    isRefreshing: false,
  })),
}));

const mockUsePerpsCrossMarginSummary = jest.fn();
jest.mock('../../../../UI/Perps/hooks/usePerpsCrossMarginSummary', () => ({
  usePerpsCrossMarginSummary: (...args: unknown[]) =>
    mockUsePerpsCrossMarginSummary(...args),
}));

const noCrossMarginSummary = createPerpsCrossMarginSummaryMock();

jest.mock('react-native-skeleton-placeholder', () => {
  const { View } = jest.requireActual('react-native');
  return function MockSkeletonPlaceholder({
    children,
  }: {
    children: React.ReactNode;
  }) {
    return <View testID="skeleton-placeholder">{children}</View>;
  };
});

jest.mock('../../../../UI/Perps/components/PerpsTokenLogo', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: () => <View testID="token-logo" />,
  };
});

jest.mock('../../../../UI/Perps/components/PerpsLeverage/PerpsLeverage', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ maxLeverage }: { maxLeverage: string }) => (
      <Text>{maxLeverage}</Text>
    ),
  };
});

jest.mock('../../../../UI/Perps/components/PerpsCard', () => {
  const { TouchableOpacity, Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({
      position,
      order,
      onPress,
      testID,
    }: {
      position?: { symbol: string; leverage?: { type: string; value: number } };
      order?: { symbol: string; side: string; orderId: string };
      onPress?: () => void;
      testID?: string;
    }) => (
      <TouchableOpacity testID={testID} onPress={onPress}>
        {position && (
          <Text>
            {position.symbol}{' '}
            {position.leverage ? `${position.leverage.value}X` : ''} position
          </Text>
        )}
        {order && (
          <Text>
            {order.symbol} {order.side === 'buy' ? 'long' : 'short'} order
          </Text>
        )}
      </TouchableOpacity>
    ),
  };
});

const mockReconnectWithNewContext = jest.fn().mockResolvedValue(undefined);

jest.mock('../../../../UI/Perps/hooks/usePerpsConnection', () => ({
  usePerpsConnection: jest.fn(() => ({
    isConnected: true,
    isConnecting: false,
    isInitialized: true,
    error: null,
    connect: jest.fn(),
    disconnect: jest.fn(),
    resetError: jest.fn(),
    reconnectWithNewContext: mockReconnectWithNewContext,
  })),
}));

const { usePerpsConnection } = jest.requireMock(
  '../../../../UI/Perps/hooks/usePerpsConnection',
);

jest.mock('./hooks/useHomepageSparklines', () => ({
  useHomepageSparklines: jest.fn(() => ({
    sparklines: {},
    refresh: jest.fn(),
  })),
}));

const mockPerpsMarketTileCard = jest.fn();
jest.mock('./components/PerpsMarketTileCard', () => {
  const { TouchableOpacity, Text, View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: (props: {
      market: { symbol: string };
      testID?: string;
      onPress?: (m: { symbol: string }) => void;
      showFavoriteTag?: boolean;
    }) => {
      mockPerpsMarketTileCard(props);
      const { market, testID, onPress, showFavoriteTag } = props;
      return (
        <TouchableOpacity
          testID={testID ?? `perps-market-tile-${market.symbol}`}
          onPress={() => onPress?.(market)}
        >
          <Text>{market.symbol}</Text>
          {showFavoriteTag && (
            <View testID={`favorite-badge-${market.symbol}`} />
          )}
        </TouchableOpacity>
      );
    },
  };
});

jest.mock('../../../../UI/Perps/components/PerpsPillItem', () => {
  const { TouchableOpacity, Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    PerpsPillItem: ({
      item,
      onNavigateToMarketDetails,
    }: {
      item: { market: { symbol: string } };
      onNavigateToMarketDetails?: (market: { symbol: string }) => void;
    }) => (
      <TouchableOpacity
        testID={`homepage-perps-pill-${item.market.symbol}`}
        onPress={() => onNavigateToMarketDetails?.(item.market)}
      >
        <Text>{`pill-${item.market.symbol}`}</Text>
      </TouchableOpacity>
    ),
  };
});

const {
  usePerpsLivePositions,
  usePerpsLiveOrders,
  usePerpsMarkets,
  usePerpsLiveAccount,
} = jest.requireMock('../../../../UI/Perps/hooks');

const mockUseHomepageSparklines = jest.requireMock(
  './hooks/useHomepageSparklines',
).useHomepageSparklines as jest.Mock;

const makePosition = (overrides: Record<string, unknown> = {}) => ({
  symbol: 'BTC',
  size: '-0.0015',
  entryPrice: '98500',
  positionValue: '100',
  unrealizedPnl: '9.4',
  marginUsed: '10',
  leverage: { type: 'isolated', value: 10 },
  liquidationPrice: '108000',
  maxLeverage: 50,
  returnOnEquity: '0.094',
  cumulativeFunding: { allTime: '0', sinceOpen: '0', sinceChange: '0' },
  takeProfitPrice: undefined,
  stopLossPrice: undefined,
  takeProfitCount: 0,
  stopLossCount: 0,
  ...overrides,
});

const makeOrder = (overrides: Record<string, unknown> = {}) => ({
  orderId: 'order-1',
  symbol: 'SOL',
  side: 'buy',
  orderType: 'limit',
  size: '10',
  originalSize: '10',
  price: '180',
  filledSize: '0',
  remainingSize: '10',
  status: 'open',
  timestamp: 1700000000,
  ...overrides,
});

const mockUseHomeViewedEvent = jest.requireMock(
  '../../hooks/useHomeViewedEvent',
).default as jest.Mock;

const makeTrendingMarket = (overrides: Record<string, unknown> = {}) => ({
  symbol: 'BTC',
  name: 'Bitcoin',
  maxLeverage: '50x',
  price: '$52,000',
  change24h: '+$2,000',
  change24hPercent: '+4.00%',
  volume: '$2.5B',
  openInterest: '$500M',
  volumeNumber: 2500000000,
  ...overrides,
});

jest.mock('../../hooks/useHomeViewedEvent', () => ({
  __esModule: true,
  default: jest.fn(() => ({ onLayout: jest.fn() })),
  HomeSectionNames: {
    TOKENS: 'tokens',
    PERPS: 'perps',
    DEFI: 'defi',
    PREDICT: 'predict',
    NFTS: 'nfts',
  },
}));

const spyOnUsePerpsFeed = () =>
  jest.spyOn(
    jest.requireActual(
      '../../../TrendingView/feeds/perps/usePerpsFeed',
    ) as typeof import('../../../TrendingView/feeds/perps/usePerpsFeed'),
    'usePerpsFeed',
  );

describe('PerpsSection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUsePerpsCrossMarginSummary.mockReturnValue(noCrossMarginSummary);
    mockResolvePerpsMarketSource.mockReturnValue('provider');
    mockGetActivePerpsLoadingSessionContext.mockReturnValue({
      id: 'session-id-1',
      marketSource: 'provider',
      accountSource: 'memory_cache',
      lifecycle: 'cold_no_cache',
      accountGeneration: 1,
      contextGeneration: 1,
    });
    mockUsePerpsHomepageLoadingSession.mockImplementation(() => ({
      proposedLifecycle: 'cold_no_cache',
      sessionContext: mockGetActivePerpsLoadingSessionContext(),
      sessionReady: true,
    }));
    mockUseHomepageSparklines.mockReturnValue({
      refresh: jest.fn().mockResolvedValue(undefined),
      sparklines: {},
    });
    usePerpsConnection.mockReset();
    usePerpsConnection.mockImplementation(() => ({
      isConnected: true,
      isConnecting: false,
      isInitialized: true,
      error: null,
      connect: jest.fn(),
      disconnect: jest.fn(),
      resetError: jest.fn(),
      reconnectWithNewContext: mockReconnectWithNewContext,
    }));
    (
      selectIsFirstTimePerpsUser as jest.MockedFunction<
        typeof selectIsFirstTimePerpsUser
      >
    ).mockReturnValue(false);
    usePerpsLivePositions.mockReturnValue({
      positions: [],
      isInitialLoading: false,
    });
    usePerpsLiveOrders.mockReturnValue({
      orders: [],
      isInitialLoading: false,
    });
    usePerpsLiveAccount.mockReturnValue({
      account: {
        unrealizedPnl: '95.39',
        returnOnEquity: '9.4',
      },
      isInitialLoading: false,
    });
    usePerpsMarkets.mockReturnValue({
      markets: [],
      isLoading: false,
      error: null,
      refresh: jest.fn(),
      isRefreshing: false,
    });
    mockUseHomepagePerpsPillsEmptyTransactionActiveAbTests.mockReturnValue(
      undefined,
    );
    mockUseHomepagePerpsPillsEmptyTransactionActiveAbTestsHook.mockClear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders section title', () => {
    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(screen.getByText('Perps')).toBeOnTheScreen();
  });

  describe('service interruption banner', () => {
    afterEach(() => {
      jest
        .mocked(selectPerpsServiceInterruptionBannerEnabledFlag)
        .mockReturnValue(false);
    });

    it('does not render the outage banner when the flag is off', () => {
      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(
        screen.queryByTestId(
          HomepagePerpsSelectorsIDs.SERVICE_INTERRUPTION_BANNER,
        ),
      ).toBeNull();
    });

    it('renders the outage banner under the section header when the flag is on', () => {
      jest
        .mocked(selectPerpsServiceInterruptionBannerEnabledFlag)
        .mockReturnValue(true);

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(screen.getByText('Perps')).toBeOnTheScreen();
      expect(
        screen.getByTestId(
          HomepagePerpsSelectorsIDs.SERVICE_INTERRUPTION_BANNER,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.getByText("We're experiencing an outage"),
      ).toBeOnTheScreen();
    });
  });

  it('correlates the existing section trace with the loading session', () => {
    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(mockUseSectionPerformance).toHaveBeenCalledWith(
      expect.objectContaining({
        acceptReadyContentOnGenerationStart: true,
        cacheState: 'cold',
        tags: expect.objectContaining({
          lifecycle: 'cold_no_cache',
          surface: 'homepage',
          market_source: 'provider',
          account_source: 'memory_cache',
        }),
        data: { perps_session_id: 'session-id-1' },
      }),
    );
    expect(mockUseHomepagePerpsSurfaceMetrics).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: 'session-id-1',
        lifecycle: 'cold_no_cache',
        contentReady: true,
        contentVariant: 'trending',
        resolvedSource: 'provider',
      }),
    );
    expect(jest.mocked(useSectionViewportVisible)).toHaveBeenCalledWith(
      expect.any(Object),
    );
  });

  it.each([true, false])(
    'starts the Perps streams only when on screen (visible: %s)',
    (isVisible) => {
      startPerpsSurfaceSession();
      jest
        .mocked(useSectionViewportVisible)
        .mockReturnValue({ isVisible, onLayout: jest.fn() });

      const { unmount } = renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(hasOpenedPerpsSurface()).toBe(isVisible);
      unmount();
      startPerpsSurfaceSession();
      jest
        .mocked(useSectionViewportVisible)
        .mockReturnValue({ isVisible: true, onLayout: jest.fn() });
    },
  );

  it('uses the market source cache state for trending content', () => {
    mockResolvePerpsMarketSource.mockReturnValue('memory_cache');
    mockGetActivePerpsLoadingSessionContext.mockReturnValue({
      id: 'session-id-1',
      marketSource: 'memory_cache',
      accountSource: 'fresh_socket',
      lifecycle: 'cold_no_cache',
      accountGeneration: 1,
      contextGeneration: 1,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(mockUseSectionPerformance).toHaveBeenCalledWith(
      expect.objectContaining({ cacheState: 'warm' }),
    );
  });

  it('classifies unresolved cold-start sources as cold', () => {
    mockResolvePerpsMarketSource.mockReturnValue('unknown');
    mockGetActivePerpsLoadingSessionContext.mockReturnValue({
      id: 'session-id-1',
      marketSource: 'unknown',
      accountSource: 'unknown',
      lifecycle: 'cold_no_cache',
      accountGeneration: 1,
      contextGeneration: 1,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(mockUseSectionPerformance).toHaveBeenCalledWith(
      expect.objectContaining({ cacheState: 'cold' }),
    );
  });

  it('classifies unresolved sources as unknown for a non-fresh lifecycle', () => {
    mockResolvePerpsMarketSource.mockReturnValue('unknown');
    mockGetActivePerpsLoadingSessionContext.mockReturnValue({
      id: 'session-id-1',
      marketSource: 'unknown',
      accountSource: 'unknown',
      lifecycle: 'navigate_return',
      accountGeneration: 1,
      contextGeneration: 1,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(mockUseSectionPerformance).toHaveBeenCalledWith(
      expect.objectContaining({ cacheState: 'unknown' }),
    );
  });

  it('uses the account source cache state for account-backed content', () => {
    usePerpsLivePositions.mockReturnValue({
      positions: [makePosition()],
      isInitialLoading: false,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(mockUseSectionPerformance).toHaveBeenCalledWith(
      expect.objectContaining({ cacheState: 'warm' }),
    );
  });

  it('treats provider_snapshot as warm for account-backed content', () => {
    mockGetActivePerpsLoadingSessionContext.mockReturnValue({
      id: 'session-id-1',
      marketSource: 'provider',
      accountSource: 'provider_snapshot',
      lifecycle: 'cold_no_cache',
      accountGeneration: 1,
      contextGeneration: 1,
    });
    usePerpsLivePositions.mockReturnValue({
      positions: [makePosition()],
      isInitialLoading: false,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(mockUseSectionPerformance).toHaveBeenCalledWith(
      expect.objectContaining({ cacheState: 'warm' }),
    );
  });

  it('keeps account-backed content cold when only markets are cached', () => {
    mockResolvePerpsMarketSource.mockReturnValue('memory_cache');
    mockGetActivePerpsLoadingSessionContext.mockReturnValue({
      id: 'session-id-1',
      marketSource: 'memory_cache',
      accountSource: 'fresh_socket',
      lifecycle: 'cold_no_cache',
      accountGeneration: 1,
      contextGeneration: 1,
    });
    usePerpsLivePositions.mockReturnValue({
      positions: [makePosition()],
      isInitialLoading: false,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(mockUseSectionPerformance).toHaveBeenCalledWith(
      expect.objectContaining({ cacheState: 'cold' }),
    );
  });

  it('requires fresh readiness for a context-invalidating lifecycle', () => {
    mockGetActivePerpsLoadingSessionContext.mockReturnValue({
      id: 'session-id-1',
      marketSource: 'provider',
      accountSource: 'memory_cache',
      lifecycle: 'network_switch',
      accountGeneration: 1,
      contextGeneration: 2,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(mockUseSectionPerformance).toHaveBeenCalledWith(
      expect.objectContaining({
        acceptReadyContentOnGenerationStart: false,
      }),
    );
  });

  it('delays an immediately-ready TTC until session correlation exists', () => {
    mockUsePerpsHomepageLoadingSession.mockReturnValue({
      proposedLifecycle: 'cold_no_cache',
      sessionContext: null,
      sessionReady: false,
    });
    const view = renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(mockUseSectionPerformance.mock.calls[0][0]).toEqual(
      expect.objectContaining({ contentReady: false }),
    );
    mockUsePerpsHomepageLoadingSession.mockReturnValue({
      proposedLifecycle: 'cold_no_cache',
      sessionContext: mockGetActivePerpsLoadingSessionContext(),
      sessionReady: true,
    });
    view.rerender(<PerpsSection sectionIndex={0} totalSectionsLoaded={1} />);
    expect(mockUseSectionPerformance).toHaveBeenLastCalledWith(
      expect.objectContaining({
        contentReady: true,
        data: { perps_session_id: 'session-id-1' },
      }),
    );
  });

  it('does not start a new session when content changes in place', () => {
    const view = renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );
    expect(mockUsePerpsHomepageLoadingSession).toHaveBeenCalledTimes(1);

    usePerpsLivePositions.mockReturnValue({
      positions: [makePosition()],
      isInitialLoading: false,
    });
    view.rerender(<PerpsSection sectionIndex={0} totalSectionsLoaded={1} />);

    expect(mockUsePerpsHomepageLoadingSession).toHaveBeenCalledTimes(2);
  });

  it('uses the loading-session owner lifecycle after the session finishes', () => {
    const view = renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );
    mockUsePerpsHomepageLoadingSession.mockReturnValue({
      proposedLifecycle: 'background_short',
      sessionContext: null,
      sessionReady: true,
    });
    view.rerender(<PerpsSection sectionIndex={0} totalSectionsLoaded={1} />);

    expect(mockUseSectionPerformance).toHaveBeenLastCalledWith(
      expect.objectContaining({
        tags: expect.objectContaining({ lifecycle: 'background_short' }),
      }),
    );
  });

  it('finishes a visible error even while loading remains true', () => {
    usePerpsConnection.mockReturnValue({
      isConnected: false,
      isConnecting: false,
      isInitialized: false,
      error: new Error('offline'),
      connect: jest.fn(),
      disconnect: jest.fn(),
      resetError: jest.fn(),
      reconnectWithNewContext: mockReconnectWithNewContext,
    });
    usePerpsLivePositions.mockReturnValue({
      positions: [],
      isInitialLoading: true,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(mockFinishPerpsLoadingSession).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        content_state: 'error',
      }),
      'session-id-1',
    );
  });

  it('renders live positions with leverage info', () => {
    usePerpsLivePositions.mockReturnValue({
      positions: [
        makePosition({ symbol: 'BTC', size: '-0.0015' }),
        makePosition({
          symbol: 'ETH',
          size: '0.03',
          entryPrice: '3200',
          leverage: { type: 'isolated', value: 40 },
        }),
      ],
      isInitialLoading: false,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(screen.getByText('BTC 10X position')).toBeOnTheScreen();
    expect(screen.getByText('ETH 40X position')).toBeOnTheScreen();
  });

  describe('cross margin ratio banner', () => {
    it('shows the banner when the cross margin ratio is above 50%', () => {
      mockUsePerpsCrossMarginSummary.mockReturnValue({
        ...noCrossMarginSummary,
        isCrossMarginEnabled: true,
        hasCrossExposure: true,
        accountRatio: 0.63,
        tone: 'warning',
      });
      usePerpsLivePositions.mockReturnValue({
        positions: [makePosition()],
        isInitialLoading: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(
        screen.getByTestId(HomepagePerpsSelectorsIDs.CROSS_MARGIN_RATIO_BANNER),
      ).toBeOnTheScreen();
      expect(
        screen.getByText(
          strings('perps.crossMarginRatio.description', { ratio: '63%' }),
        ),
      ).toBeOnTheScreen();
    });

    it('shows the banner from the account ratio when the position list is empty', () => {
      mockUsePerpsCrossMarginSummary.mockReturnValue({
        ...noCrossMarginSummary,
        isCrossMarginEnabled: true,
        hasCrossExposure: true,
        accountRatio: 0.8,
        tone: 'danger',
      });
      usePerpsLivePositions.mockReturnValue({
        positions: [],
        isInitialLoading: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(
        screen.getByTestId(HomepagePerpsSelectorsIDs.CROSS_MARGIN_RATIO_BANNER),
      ).toBeOnTheScreen();
      expect(mockUsePerpsCrossMarginSummary).toHaveBeenCalledWith({
        throttleMs: expect.any(Number),
      });
    });

    it('hides the banner when the cross margin ratio is safe', () => {
      mockUsePerpsCrossMarginSummary.mockReturnValue({
        ...noCrossMarginSummary,
        isCrossMarginEnabled: true,
        hasCrossExposure: true,
        accountRatio: 0.2,
        tone: 'safe',
      });
      usePerpsLivePositions.mockReturnValue({
        positions: [makePosition()],
        isInitialLoading: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(
        screen.queryByTestId(
          HomepagePerpsSelectorsIDs.CROSS_MARGIN_RATIO_BANNER,
        ),
      ).not.toBeOnTheScreen();
    });
  });

  it('shows aggregate unrealized P&L row when user has filled positions', () => {
    usePerpsLivePositions.mockReturnValue({
      positions: [makePosition()],
      isInitialLoading: false,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(
      screen.getByTestId('homepage-perps-unrealized-pnl'),
    ).toBeOnTheScreen();
  });

  it('derives the aggregate unrealized P&L row from live positions, not the account snapshot', () => {
    // Position aggregate: +$9.40 / +9.4%. Account snapshot deliberately differs on
    // both halves so the assertion fails if the row reads the account again.
    usePerpsLivePositions.mockReturnValue({
      positions: [makePosition()],
      isInitialLoading: false,
    });
    usePerpsLiveAccount.mockReturnValue({
      account: {
        unrealizedPnl: '95.39',
        returnOnEquity: '42.0',
      },
      isInitialLoading: false,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(
      screen.getByTestId('homepage-perps-unrealized-pnl-value'),
    ).toHaveTextContent('+$9.40 (+9.4%)');
  });

  it('renders the aggregate unrealized P&L while the account channel is still loading', () => {
    // Positions and account are independent stream channels. The row's value comes
    // from positions, so a lagging account channel must not skeleton over it.
    usePerpsLivePositions.mockReturnValue({
      positions: [makePosition()],
      isInitialLoading: false,
    });
    usePerpsLiveAccount.mockReturnValue({
      account: undefined,
      isInitialLoading: true,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(
      screen.getByTestId('homepage-perps-unrealized-pnl-value'),
    ).toHaveTextContent('+$9.40 (+9.4%)');
  });

  it('does not show unrealized P&L row when user has only open orders', () => {
    usePerpsLivePositions.mockReturnValue({
      positions: [],
      isInitialLoading: false,
    });
    usePerpsLiveOrders.mockReturnValue({
      orders: [makeOrder()],
      isInitialLoading: false,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(screen.queryByTestId('homepage-perps-unrealized-pnl')).toBeNull();
  });

  it('renders multiple position rows', () => {
    usePerpsLivePositions.mockReturnValue({
      positions: [
        makePosition(),
        makePosition({ symbol: 'ETH', size: '0.03' }),
      ],
      isInitialLoading: false,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(screen.getByText('BTC 10X position')).toBeOnTheScreen();
    expect(screen.getByText('ETH 10X position')).toBeOnTheScreen();
  });

  it('navigates to perps home on title press with home_section source', () => {
    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    fireEvent.press(screen.getByText('Perps'));

    expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
      screen: Routes.PERPS.PERPS_HOME,
      params: {
        source: 'home_section',
        button_location: 'perps_section_header',
      },
    });
  });

  it('does not attach pills empty-state transaction AB tests on title press for tiles empty state', () => {
    const activeAbTests = [
      createActiveABTestAssignment(
        'homeTMCU725AbtestHomepagePerpsPillsEmptyState',
        'control',
      ),
    ];
    mockUseHomepagePerpsPillsEmptyTransactionActiveAbTests.mockReturnValue(
      activeAbTests,
    );

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(
      mockUseHomepagePerpsPillsEmptyTransactionActiveAbTestsHook,
    ).toHaveBeenCalledWith(false);

    fireEvent.press(screen.getByText('Perps'));

    expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
      screen: Routes.PERPS.PERPS_HOME,
      params: {
        source: 'home_section',
        button_location: 'perps_section_header',
      },
    });
  });

  it('navigates with full market data when market is available', () => {
    const fullMarket = {
      symbol: 'BTC',
      maxLeverage: 50,
      marketType: 'crypto',
      marketSource: 'HyperLiquid',
      volumeNumber: 1000000,
    };
    usePerpsLivePositions.mockReturnValue({
      positions: [makePosition()],
      isInitialLoading: false,
    });
    usePerpsMarkets.mockReturnValue({
      markets: [fullMarket],
      isLoading: false,
      error: null,
      refresh: jest.fn(),
      isRefreshing: false,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    fireEvent.press(screen.getByTestId('perps-position-row-BTC'));

    expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
      screen: Routes.PERPS.MARKET_DETAILS,
      params: {
        market: fullMarket,
        initialTab: 'position',
        source: 'section_position',
      },
    });
  });

  it('opens the market on the exchange that holds the position', () => {
    usePerpsLivePositions.mockReturnValue({
      positions: [makePosition({ providerId: 'lighter' })],
      isInitialLoading: false,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    fireEvent.press(screen.getByTestId('perps-position-row-BTC'));

    expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
      screen: Routes.PERPS.MARKET_DETAILS,
      params: expect.objectContaining({ providerId: 'lighter' }),
    });
  });

  it('falls back to partial market when market is unavailable', () => {
    usePerpsLivePositions.mockReturnValue({
      positions: [makePosition()],
      isInitialLoading: false,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    fireEvent.press(screen.getByTestId('perps-position-row-BTC'));

    expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
      screen: Routes.PERPS.MARKET_DETAILS,
      params: {
        market: { symbol: 'BTC', maxLeverage: 50 },
        initialTab: 'position',
        source: 'section_position',
      },
    });
  });

  it('fires PERPS_UI_INTERACTION event when a position is pressed', () => {
    usePerpsLivePositions.mockReturnValue({
      positions: [makePosition()],
      isInitialLoading: false,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    fireEvent.press(screen.getByTestId('perps-position-row-BTC'));

    expect(mockTrack).toHaveBeenCalledWith(
      MetaMetricsEvents.PERPS_UI_INTERACTION,
      {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
        [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
          PERPS_EVENT_VALUE.BUTTON_CLICKED.OPEN_POSITION,
        [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
          PERPS_EVENT_VALUE.BUTTON_LOCATION.WALLET_HOME,
      },
    );
  });

  it('limits items to max 5 (positions first, then orders)', () => {
    usePerpsLivePositions.mockReturnValue({
      positions: [
        makePosition({ symbol: 'BTC', size: '-1' }),
        makePosition({ symbol: 'ETH', size: '1' }),
        makePosition({ symbol: 'SOL', size: '10' }),
        makePosition({ symbol: 'DOGE', size: '-50000' }),
        makePosition({ symbol: 'AVAX', size: '5' }),
        makePosition({ symbol: 'LINK', size: '100' }),
      ],
      isInitialLoading: false,
    });
    usePerpsLiveOrders.mockReturnValue({
      orders: [makeOrder()],
      isInitialLoading: false,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(screen.getByText('BTC 10X position')).toBeOnTheScreen();
    expect(screen.getByText('ETH 10X position')).toBeOnTheScreen();
    expect(screen.getByText('SOL 10X position')).toBeOnTheScreen();
    expect(screen.getByText('DOGE 10X position')).toBeOnTheScreen();
    expect(screen.getByText('AVAX 10X position')).toBeOnTheScreen();
    expect(screen.queryByText('LINK 10X position')).toBeNull();
    expect(screen.queryByTestId('perps-order-row-order-1')).toBeNull();
  });

  it('renders orders in remaining slots after positions', () => {
    usePerpsLivePositions.mockReturnValue({
      positions: [
        makePosition({ symbol: 'BTC', size: '-1' }),
        makePosition({ symbol: 'ETH', size: '1' }),
      ],
      isInitialLoading: false,
    });
    usePerpsLiveOrders.mockReturnValue({
      orders: [
        makeOrder({ orderId: 'o1', symbol: 'SOL', side: 'buy' }),
        makeOrder({ orderId: 'o2', symbol: 'DOGE', side: 'sell' }),
      ],
      isInitialLoading: false,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(screen.getByText('BTC 10X position')).toBeOnTheScreen();
    expect(screen.getByText('ETH 10X position')).toBeOnTheScreen();
    expect(screen.getByTestId('perps-order-row-o1')).toBeOnTheScreen();
    expect(screen.getByTestId('perps-order-row-o2')).toBeOnTheScreen();
  });

  it('renders orders when there are no positions', () => {
    usePerpsLiveOrders.mockReturnValue({
      orders: [makeOrder({ orderId: 'o1', symbol: 'SOL', side: 'buy' })],
      isInitialLoading: false,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(screen.getByTestId('perps-order-row-o1')).toBeOnTheScreen();
  });

  it('shows skeleton placeholder while positions are loading', () => {
    usePerpsLivePositions.mockReturnValue({
      positions: [],
      isInitialLoading: true,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(screen.getByTestId('skeleton-placeholder')).toBeOnTheScreen();
    expect(
      screen.queryByTestId('homepage-perps-positions'),
    ).not.toBeOnTheScreen();
  });

  it('shows skeleton placeholder while orders are loading', () => {
    usePerpsLivePositions.mockReturnValue({
      positions: [],
      isInitialLoading: false,
    });
    usePerpsLiveOrders.mockReturnValue({
      orders: [],
      isInitialLoading: true,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(screen.getByTestId('skeleton-placeholder')).toBeOnTheScreen();
    expect(
      screen.queryByTestId('homepage-perps-positions'),
    ).not.toBeOnTheScreen();
  });

  it('shows skeleton while markets are loading and user has no positions', () => {
    usePerpsMarkets.mockReturnValue({
      markets: [],
      isLoading: true,
      error: null,
      refresh: jest.fn(),
      isRefreshing: false,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(screen.getByTestId('skeleton-placeholder')).toBeOnTheScreen();
    expect(screen.queryByTestId('homepage-trending-perps-carousel')).toBeNull();
  });

  it('hides skeleton and shows content after data loads', () => {
    usePerpsLivePositions.mockReturnValue({
      positions: [],
      isInitialLoading: false,
    });

    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(screen.queryByTestId('skeleton-placeholder')).not.toBeOnTheScreen();
  });

  it('subscribes to positions at the perps-screen live cadence and delivers orders immediately', () => {
    renderWithProvider(
      <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(usePerpsLivePositions).toHaveBeenCalledWith(
      expect.objectContaining({
        throttleMs: 1000,
        useLivePnl: true,
      }),
    );
    // The account value is not rendered, so its channel stays on the slower cadence.
    expect(usePerpsLiveAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        throttleMs: 5000,
      }),
    );
    expect(usePerpsLiveOrders).toHaveBeenCalledWith(
      expect.objectContaining({
        hideTpSl: true,
        throttleMs: 0,
      }),
    );
  });

  it('stops live mark-price PnL updates while another tab is selected', () => {
    const { rerender } = renderWithProvider(
      <TabSelectionContext.Provider value>
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />
      </TabSelectionContext.Provider>,
    );

    rerender(
      <TabSelectionContext.Provider value={false}>
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />
      </TabSelectionContext.Provider>,
    );

    expect(usePerpsLivePositions).toHaveBeenLastCalledWith(
      expect.objectContaining({ useLivePnl: false }),
    );

    rerender(
      <TabSelectionContext.Provider value>
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />
      </TabSelectionContext.Provider>,
    );

    expect(usePerpsLivePositions).toHaveBeenLastCalledWith(
      expect.objectContaining({ useLivePnl: true }),
    );
  });

  describe('Trending Perps Carousel', () => {
    it('shows trending carousel when user has no positions or orders', () => {
      usePerpsMarkets.mockReturnValue({
        markets: [
          makeTrendingMarket({ symbol: 'BTC', volumeNumber: 5000000000 }),
          makeTrendingMarket({ symbol: 'ETH', volumeNumber: 3000000000 }),
          makeTrendingMarket({ symbol: 'SOL', volumeNumber: 1000000000 }),
        ],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(
        screen.getByTestId('homepage-trending-perps-carousel'),
      ).toBeOnTheScreen();
      expect(screen.getByText('BTC')).toBeOnTheScreen();
      expect(screen.getByText('ETH')).toBeOnTheScreen();
      expect(screen.getByText('SOL')).toBeOnTheScreen();
    });

    it('passes the device tiers to each trending tile', () => {
      const deviceCapability = {
        hardwareTier: 'LOW' as const,
        networkTier: 'SLOW_CELLULAR' as const,
        networkTierResolved: true,
      };
      usePerpsMarkets.mockReturnValue({
        markets: [
          makeTrendingMarket({ symbol: 'BTC', volumeNumber: 5000000000 }),
          makeTrendingMarket({ symbol: 'ETH', volumeNumber: 3000000000 }),
        ],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection
          sectionIndex={0}
          totalSectionsLoaded={1}
          deviceCapability={deviceCapability}
        />,
      );

      for (const symbol of ['BTC', 'ETH']) {
        expect(mockPerpsMarketTileCard).toHaveBeenCalledWith(
          expect.objectContaining({
            market: expect.objectContaining({ symbol }),
            deviceCapability,
          }),
        );
      }
    });

    it('refreshes the market list on pull-to-refresh when the trending carousel is showing', async () => {
      const refresh = jest.fn().mockResolvedValue(undefined);
      const refreshSparklines = jest.fn().mockResolvedValue(undefined);
      mockUseHomepageSparklines.mockReturnValue({
        refresh: refreshSparklines,
        sparklines: {},
      });
      usePerpsMarkets.mockReturnValue({
        markets: [
          makeTrendingMarket({ symbol: 'BTC', volumeNumber: 5000000000 }),
        ],
        isLoading: false,
        error: null,
        refresh,
        isRefreshing: false,
      });
      const ref = React.createRef<{ refresh: () => Promise<void> }>();

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} ref={ref} />,
      );

      await act(async () => {
        await ref.current?.refresh();
      });

      expect(refresh).toHaveBeenCalledTimes(1);
      expect(refreshSparklines).toHaveBeenCalledTimes(1);
    });

    it('does not show trending carousel when user has positions', () => {
      usePerpsLivePositions.mockReturnValue({
        positions: [makePosition()],
        isInitialLoading: false,
      });
      usePerpsMarkets.mockReturnValue({
        markets: [makeTrendingMarket()],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(
        screen.queryByTestId('homepage-trending-perps-carousel'),
      ).toBeNull();
      expect(screen.getByTestId('homepage-perps-positions')).toBeOnTheScreen();
    });

    it('does not show trending carousel when user has orders', () => {
      usePerpsLiveOrders.mockReturnValue({
        orders: [makeOrder()],
        isInitialLoading: false,
      });
      usePerpsMarkets.mockReturnValue({
        markets: [makeTrendingMarket()],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(
        screen.queryByTestId('homepage-trending-perps-carousel'),
      ).toBeNull();
      expect(screen.getByTestId('homepage-perps-positions')).toBeOnTheScreen();
    });

    it('does not attach pills empty-state transaction AB tests when a carousel tile is pressed', () => {
      const market = makeTrendingMarket({ symbol: 'SOL' });
      const activeAbTests = [
        createActiveABTestAssignment(
          'homeTMCU725AbtestHomepagePerpsPillsEmptyState',
          'control',
        ),
      ];
      mockUseHomepagePerpsPillsEmptyTransactionActiveAbTests.mockReturnValue(
        activeAbTests,
      );
      usePerpsMarkets.mockReturnValue({
        markets: [market],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(
        mockUseHomepagePerpsPillsEmptyTransactionActiveAbTestsHook,
      ).toHaveBeenCalledWith(false);

      fireEvent.press(screen.getByTestId('perps-market-tile-SOL'));

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.PERPS_UI_INTERACTION,
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
          [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
            PERPS_EVENT_VALUE.BUTTON_CLICKED.OPEN_POSITION,
          [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
            PERPS_EVENT_VALUE.BUTTON_LOCATION.WALLET_HOME,
        }),
      );
      expect(mockTrack.mock.calls.at(-1)?.[1]).not.toHaveProperty(
        'active_ab_tests',
      );

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
        screen: Routes.PERPS.MARKET_DETAILS,
        params: {
          market,
          source: 'home_section',
        },
      });
    });

    it('limits trending markets to 5', () => {
      const markets = Array.from({ length: 8 }, (_, i) =>
        makeTrendingMarket({
          symbol: `MKT${i}`,
          volumeNumber: 10000000 - i * 1000000,
        }),
      );
      usePerpsMarkets.mockReturnValue({
        markets,
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(screen.getByText('MKT0')).toBeOnTheScreen();
      expect(screen.getByText('MKT4')).toBeOnTheScreen();
      expect(screen.queryByText('MKT5')).toBeNull();
    });

    it('renders "View more" card at the end of the carousel', () => {
      const markets = Array.from({ length: 4 }, (_, i) =>
        makeTrendingMarket({
          symbol: `MKT${i}`,
          volumeNumber: 10000000 - i * 1000000,
        }),
      );
      usePerpsMarkets.mockReturnValue({
        markets,
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(screen.getByTestId('perps-view-more-card')).toBeOnTheScreen();
      expect(screen.getByText('View more')).toBeOnTheScreen();
    });

    it('navigates to perps home with home_screen source when "View more" card is pressed', () => {
      usePerpsMarkets.mockReturnValue({
        markets: [
          makeTrendingMarket({ symbol: 'BTC', volumeNumber: 5000000000 }),
        ],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      fireEvent.press(screen.getByTestId('perps-view-more-card'));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
        screen: Routes.PERPS.MARKET_LIST,
        params: { source: 'home_section' },
      });
    });

    it('does not attach pills empty-state transaction AB tests when "View more" opens market list', () => {
      const activeAbTests = [
        createActiveABTestAssignment(
          'homeTMCU725AbtestHomepagePerpsPillsEmptyState',
          'control',
        ),
      ];
      mockUseHomepagePerpsPillsEmptyTransactionActiveAbTests.mockReturnValue(
        activeAbTests,
      );
      usePerpsMarkets.mockReturnValue({
        markets: [
          makeTrendingMarket({ symbol: 'BTC', volumeNumber: 5000000000 }),
        ],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      fireEvent.press(screen.getByTestId('perps-view-more-card'));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
        screen: Routes.PERPS.MARKET_LIST,
        params: { source: 'home_section' },
      });
    });

    it('renders nothing when no positions, orders, or markets', () => {
      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(
        screen.queryByTestId('homepage-perps-positions'),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId('homepage-trending-perps-carousel'),
      ).toBeNull();
    });
  });

  describe('pills empty state content', () => {
    it('keeps default title and defers pills empty state while positions load', () => {
      usePerpsLivePositions.mockReturnValue({
        positions: [],
        isInitialLoading: true,
      });
      usePerpsLiveOrders.mockReturnValue({
        orders: [],
        isInitialLoading: true,
      });

      renderWithProvider(
        <PerpsSection
          sectionIndex={0}
          totalSectionsLoaded={1}
          emptyStateContent="pills"
          emptyStateTitleOverride="Perps movers"
        />,
      );

      expect(screen.getByText('Perps')).toBeOnTheScreen();
      expect(screen.queryByText('Perps movers')).toBeNull();
      expect(usePerpsMarkets).toHaveBeenCalledWith(
        expect.objectContaining({ skipInitialFetch: false }),
      );
      expect(
        mockUseHomepagePerpsPillsEmptyTransactionActiveAbTestsHook,
      ).toHaveBeenCalledWith(false);
    });

    it('skips market fetch when the pills empty state is showing', () => {
      renderWithProvider(
        <PerpsSection
          sectionIndex={0}
          totalSectionsLoaded={1}
          emptyStateContent="pills"
        />,
      );

      expect(usePerpsMarkets).toHaveBeenCalledWith(
        expect.objectContaining({ skipInitialFetch: true }),
      );
    });

    it('fetches markets when pills variant user has positions', () => {
      usePerpsLivePositions.mockReturnValue({
        positions: [makePosition()],
        isInitialLoading: false,
      });

      renderWithProvider(
        <PerpsSection
          sectionIndex={0}
          totalSectionsLoaded={1}
          emptyStateContent="pills"
        />,
      );

      expect(usePerpsMarkets).toHaveBeenCalledWith(
        expect.objectContaining({ skipInitialFetch: false }),
      );
    });

    it('skips pills feed fetch when the user has positions', () => {
      const usePerpsFeedSpy = spyOnUsePerpsFeed();
      usePerpsLivePositions.mockReturnValue({
        positions: [makePosition()],
        isInitialLoading: false,
      });

      renderWithProvider(
        <PerpsSection
          sectionIndex={0}
          totalSectionsLoaded={1}
          emptyStateContent="pills"
        />,
      );

      expect(usePerpsFeedSpy).toHaveBeenCalledWith(
        expect.objectContaining({ skipInitialFetch: true }),
      );
      usePerpsFeedSpy.mockRestore();
    });

    it('fetches pills feed when the pills empty state is showing', () => {
      const usePerpsFeedSpy = spyOnUsePerpsFeed();

      renderWithProvider(
        <PerpsSection
          sectionIndex={0}
          totalSectionsLoaded={1}
          emptyStateContent="pills"
        />,
      );

      expect(usePerpsFeedSpy).toHaveBeenCalledWith(
        expect.objectContaining({ skipInitialFetch: false }),
      );
      usePerpsFeedSpy.mockRestore();
    });

    it('activates pills transaction AB hook only when pills empty state is showing', () => {
      renderWithProvider(
        <PerpsSection
          sectionIndex={0}
          totalSectionsLoaded={1}
          emptyStateContent="pills"
        />,
      );

      expect(
        mockUseHomepagePerpsPillsEmptyTransactionActiveAbTestsHook,
      ).toHaveBeenCalledWith(true);
    });

    it('carries pills empty-state transaction AB tests on title press', () => {
      const activeAbTests = [
        createActiveABTestAssignment(
          'homeTMCU725AbtestHomepagePerpsPillsEmptyState',
          'treatment',
        ),
      ];
      mockUseHomepagePerpsPillsEmptyTransactionActiveAbTests.mockReturnValue(
        activeAbTests,
      );
      usePerpsMarkets.mockReturnValue({
        markets: [
          makeTrendingMarket({ symbol: 'BTC', volumeNumber: 5000000000 }),
        ],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection
          sectionIndex={0}
          totalSectionsLoaded={1}
          emptyStateContent="pills"
          emptyStateTitleOverride="Perps movers"
        />,
      );

      fireEvent.press(screen.getByText('Perps movers'));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
        screen: Routes.PERPS.PERPS_HOME,
        params: {
          source: 'home_section',
          button_location: 'perps_section_header',
          transactionActiveAbTests: activeAbTests,
        },
      });
    });

    it('returns null when pills feed is not loading and has no markets', () => {
      usePerpsMarkets.mockReturnValue({
        markets: [],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection
          sectionIndex={0}
          totalSectionsLoaded={1}
          emptyStateContent="pills"
          emptyStateTitleOverride="Perps movers"
        />,
      );

      expect(screen.queryByText('Perps movers')).toBeNull();
      expect(screen.toJSON()).toBeNull();
      const sectionPerformanceConfig = mockUseSectionPerformance.mock.calls[
        mockUseSectionPerformance.mock.calls.length - 1
      ][0] as Record<string, unknown>;
      expect(sectionPerformanceConfig).toEqual(
        expect.objectContaining({
          contentReady: true,
          enabled: true,
          isEmpty: true,
        }),
      );
      expect(mockFinishPerpsLoadingSession).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          content_state: 'empty',
          content_variant: 'hidden',
        }),
        'session-id-1',
      );
      expect(mockFinishPerpsLoadingSession).not.toHaveBeenCalledWith(
        expect.objectContaining({ failure_stage: 'surface_not_rendered' }),
        expect.anything(),
      );
    });

    it('renders pills inside the shared section shell when configured', () => {
      usePerpsMarkets.mockReturnValue({
        markets: [
          makeTrendingMarket({ symbol: 'BTC', volumeNumber: 5000000000 }),
        ],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection
          sectionIndex={0}
          totalSectionsLoaded={1}
          emptyStateContent="pills"
          emptyStateTitleOverride="Perps movers"
        />,
      );

      expect(screen.getByText('Perps movers')).toBeOnTheScreen();
      expect(screen.getByTestId('homepage-perps-pills-list')).toBeOnTheScreen();
      expect(screen.getByText('pill-BTC')).toBeOnTheScreen();
      expect(
        screen.queryByTestId('homepage-trending-perps-carousel'),
      ).toBeNull();
    });

    it('keeps the shared header navigation for the pills section title', () => {
      usePerpsMarkets.mockReturnValue({
        markets: [
          makeTrendingMarket({ symbol: 'BTC', volumeNumber: 5000000000 }),
        ],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection
          sectionIndex={0}
          totalSectionsLoaded={1}
          emptyStateContent="pills"
          emptyStateTitleOverride="Perps movers"
        />,
      );

      expect(
        mockUseHomepagePerpsPillsEmptyTransactionActiveAbTestsHook,
      ).toHaveBeenCalledWith(true);

      fireEvent.press(screen.getByText('Perps movers'));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
        screen: Routes.PERPS.PERPS_HOME,
        params: {
          source: 'home_section',
          button_location: 'perps_section_header',
        },
      });
    });

    it('keeps the normal section title when positions are present', () => {
      usePerpsLivePositions.mockReturnValue({
        positions: [makePosition()],
        isInitialLoading: false,
      });

      renderWithProvider(
        <PerpsSection
          sectionIndex={0}
          totalSectionsLoaded={1}
          emptyStateContent="pills"
          emptyStateTitleOverride="Perps movers"
        />,
      );

      expect(screen.getByText('Perps')).toBeOnTheScreen();
      expect(screen.queryByText('Perps movers')).toBeNull();
      expect(screen.getByTestId('homepage-perps-positions')).toBeOnTheScreen();
    });

    it('uses the pills feed market data for position navigation when the tile feed is skipped', () => {
      const fullMarket = {
        symbol: 'BTC',
        maxLeverage: 50,
        marketType: 'crypto',
        marketSource: 'HyperLiquid',
        volumeNumber: 1000000,
      };
      usePerpsLivePositions.mockReturnValue({
        positions: [makePosition()],
        isInitialLoading: false,
      });
      usePerpsMarkets
        .mockReturnValueOnce({
          markets: [],
          isLoading: false,
          error: null,
          refresh: jest.fn(),
          isRefreshing: false,
        })
        .mockReturnValueOnce({
          markets: [fullMarket],
          isLoading: false,
          error: null,
          refresh: jest.fn(),
          isRefreshing: false,
        });

      renderWithProvider(
        <PerpsSection
          sectionIndex={0}
          totalSectionsLoaded={1}
          emptyStateContent="pills"
          emptyStateTitleOverride="Perps movers"
        />,
      );

      fireEvent.press(screen.getByTestId('perps-position-row-BTC'));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
        screen: Routes.PERPS.MARKET_DETAILS,
        params: {
          market: fullMarket,
          initialTab: 'position',
          source: 'section_position',
        },
      });
    });

    it('tracks and navigates through the shared market-details handler on pill press', () => {
      const market = makeTrendingMarket({
        symbol: 'SOL',
        volumeNumber: 5000000000,
      });
      const activeAbTests = [
        createActiveABTestAssignment(
          'homeTMCU725AbtestHomepagePerpsPillsEmptyState',
          'treatment',
        ),
      ];
      mockUseHomepagePerpsPillsEmptyTransactionActiveAbTests.mockReturnValue(
        activeAbTests,
      );
      usePerpsMarkets.mockReturnValue({
        markets: [market],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection
          sectionIndex={0}
          totalSectionsLoaded={1}
          emptyStateContent="pills"
          emptyStateTitleOverride="Perps movers"
        />,
      );

      fireEvent.press(screen.getByTestId('homepage-perps-pill-SOL'));

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.PERPS_UI_INTERACTION,
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
          [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
            PERPS_EVENT_VALUE.BUTTON_CLICKED.OPEN_POSITION,
          [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
            PERPS_EVENT_VALUE.BUTTON_LOCATION.WALLET_HOME,
          active_ab_tests: activeAbTests,
        }),
      );
      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
        screen: Routes.PERPS.MARKET_DETAILS,
        params: {
          market,
          source: 'home_section',
          transactionActiveAbTests: activeAbTests,
        },
      });
    });

    it('refreshes the pills feed while the pills empty state is showing', async () => {
      const refresh = jest.fn().mockResolvedValue(undefined);
      usePerpsMarkets.mockReturnValue({
        markets: [
          makeTrendingMarket({ symbol: 'BTC', volumeNumber: 5000000000 }),
        ],
        isLoading: false,
        error: null,
        refresh,
        isRefreshing: false,
      });
      const ref = React.createRef<{ refresh: () => Promise<void> }>();

      renderWithProvider(
        <PerpsSection
          ref={ref}
          sectionIndex={0}
          totalSectionsLoaded={1}
          emptyStateContent="pills"
          emptyStateTitleOverride="Perps movers"
        />,
      );

      await ref.current?.refresh();

      expect(refresh).toHaveBeenCalledTimes(1);
    });
  });

  describe('Watchlist Markets in Carousel', () => {
    const watchlistState = (symbols: string[]) => ({
      engine: {
        backgroundState: {
          PerpsController: {
            watchlistMarkets: { mainnet: symbols, testnet: [] },
          },
        },
      },
    });

    it('shows watchlist market first in carousel with favorite badge', () => {
      usePerpsMarkets.mockReturnValue({
        markets: [
          makeTrendingMarket({ symbol: 'BTC', volumeNumber: 5000000000 }),
          makeTrendingMarket({ symbol: 'ETH', volumeNumber: 3000000000 }),
          makeTrendingMarket({ symbol: 'SOL', volumeNumber: 1000000000 }),
        ],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
        {
          state: watchlistState(['SOL']),
        },
      );

      expect(
        screen.getByTestId('homepage-trending-perps-carousel'),
      ).toBeOnTheScreen();

      const allTiles = screen.getAllByTestId(/^perps-market-tile-/);
      expect(allTiles[0].props.testID).toBe('perps-market-tile-SOL');

      expect(screen.getByTestId('favorite-badge-SOL')).toBeOnTheScreen();
      expect(screen.queryByTestId('favorite-badge-BTC')).toBeNull();
      expect(screen.queryByTestId('favorite-badge-ETH')).toBeNull();
    });

    it('shows multiple watchlist markets before trending markets', () => {
      usePerpsMarkets.mockReturnValue({
        markets: [
          makeTrendingMarket({ symbol: 'BTC', volumeNumber: 5000000000 }),
          makeTrendingMarket({ symbol: 'ETH', volumeNumber: 3000000000 }),
          makeTrendingMarket({ symbol: 'SOL', volumeNumber: 1000000000 }),
          makeTrendingMarket({ symbol: 'DOGE', volumeNumber: 500000000 }),
        ],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
        {
          state: watchlistState(['SOL', 'DOGE']),
        },
      );

      const allTiles = screen.getAllByTestId(/^perps-market-tile-/);
      const symbols = allTiles.map((t) =>
        t.props.testID.replace('perps-market-tile-', ''),
      );

      expect(symbols.indexOf('SOL')).toBeLessThan(symbols.indexOf('BTC'));
      expect(symbols.indexOf('DOGE')).toBeLessThan(symbols.indexOf('BTC'));

      expect(screen.getByTestId('favorite-badge-SOL')).toBeOnTheScreen();
      expect(screen.getByTestId('favorite-badge-DOGE')).toBeOnTheScreen();
    });

    it('excludes watchlist markets from trending to avoid duplicates', () => {
      usePerpsMarkets.mockReturnValue({
        markets: [
          makeTrendingMarket({ symbol: 'BTC', volumeNumber: 5000000000 }),
          makeTrendingMarket({ symbol: 'ETH', volumeNumber: 3000000000 }),
        ],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
        {
          state: watchlistState(['BTC']),
        },
      );

      const allTiles = screen.getAllByTestId(/^perps-market-tile-/);
      const symbols = allTiles.map((t) =>
        t.props.testID.replace('perps-market-tile-', ''),
      );

      const btcOccurrences = symbols.filter((s) => s === 'BTC').length;
      expect(btcOccurrences).toBe(1);
    });

    it('respects max 5 total tiles including watchlist', () => {
      const markets = Array.from({ length: 8 }, (_, i) =>
        makeTrendingMarket({
          symbol: `MKT${i}`,
          volumeNumber: 10000000 - i * 1000000,
        }),
      );
      usePerpsMarkets.mockReturnValue({
        markets,
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
        {
          state: watchlistState(['MKT5', 'MKT6']),
        },
      );

      const allTiles = screen.getAllByTestId(/^perps-market-tile-/);
      expect(allTiles).toHaveLength(5);

      expect(screen.getByText('MKT5')).toBeOnTheScreen();
      expect(screen.getByText('MKT6')).toBeOnTheScreen();
    });

    it('renders only trending when watchlist is empty', () => {
      usePerpsMarkets.mockReturnValue({
        markets: [
          makeTrendingMarket({ symbol: 'BTC', volumeNumber: 5000000000 }),
          makeTrendingMarket({ symbol: 'ETH', volumeNumber: 3000000000 }),
        ],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
        {
          state: watchlistState([]),
        },
      );

      expect(screen.getByText('BTC')).toBeOnTheScreen();
      expect(screen.getByText('ETH')).toBeOnTheScreen();
      expect(screen.queryByTestId('favorite-badge-BTC')).toBeNull();
      expect(screen.queryByTestId('favorite-badge-ETH')).toBeNull();
    });

    it('caps at 5 tiles even when watchlist exceeds max carousel size', () => {
      const markets = Array.from({ length: 7 }, (_, i) =>
        makeTrendingMarket({
          symbol: `MKT${i}`,
          volumeNumber: 10000000 - i * 1000000,
        }),
      );
      usePerpsMarkets.mockReturnValue({
        markets,
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
        {
          state: watchlistState([
            'MKT0',
            'MKT1',
            'MKT2',
            'MKT3',
            'MKT4',
            'MKT5',
          ]),
        },
      );

      const allTiles = screen.getAllByTestId(/^perps-market-tile-/);
      expect(allTiles).toHaveLength(5);

      expect(screen.queryByTestId('favorite-badge-MKT6')).toBeNull();
      expect(screen.queryByText('MKT6')).toBeNull();
      // MKT5 is the 6th watchlist item, truncated by the cap
      expect(screen.queryByText('MKT5')).toBeNull();
    });

    it('ignores watchlist symbols not present in market data', () => {
      usePerpsMarkets.mockReturnValue({
        markets: [
          makeTrendingMarket({ symbol: 'BTC', volumeNumber: 5000000000 }),
        ],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
        {
          state: watchlistState(['NONEXISTENT']),
        },
      );

      expect(screen.getByText('BTC')).toBeOnTheScreen();
      expect(screen.queryByTestId('favorite-badge-BTC')).toBeNull();
      expect(screen.queryByTestId('favorite-badge-NONEXISTENT')).toBeNull();
    });
  });

  describe('connection error state', () => {
    it('renders ErrorState with section title when connection fails', () => {
      usePerpsConnection.mockReturnValue({
        isConnected: false,
        isConnecting: false,
        isInitialized: false,
        error: 'CONNECTION_TIMEOUT',
        connect: jest.fn(),
        disconnect: jest.fn(),
        resetError: jest.fn(),
        reconnectWithNewContext: mockReconnectWithNewContext,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(screen.getByText('Perps')).toBeOnTheScreen();
      expect(screen.getByText('Unable to load perps')).toBeOnTheScreen();
      expect(screen.getByText('Retry')).toBeOnTheScreen();
    });

    it('calls reconnectWithNewContext with force on retry', () => {
      usePerpsConnection.mockReturnValue({
        isConnected: false,
        isConnecting: false,
        isInitialized: false,
        error: 'CONNECTION_TIMEOUT',
        connect: jest.fn(),
        disconnect: jest.fn(),
        resetError: jest.fn(),
        reconnectWithNewContext: mockReconnectWithNewContext,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      fireEvent.press(screen.getByText('Retry'));

      expect(mockReconnectWithNewContext).toHaveBeenCalledWith({
        force: true,
      });
    });

    it('triggers reconnect on pull-to-refresh when connection error exists', async () => {
      usePerpsConnection.mockReturnValue({
        isConnected: false,
        isConnecting: false,
        isInitialized: false,
        error: 'CONNECTION_TIMEOUT',
        connect: jest.fn(),
        disconnect: jest.fn(),
        resetError: jest.fn(),
        reconnectWithNewContext: mockReconnectWithNewContext,
      });

      const ref = React.createRef<{ refresh: () => Promise<void> }>();
      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} ref={ref} />,
      );

      await ref.current?.refresh();

      expect(mockReconnectWithNewContext).toHaveBeenCalledWith({
        force: true,
      });
    });

    it('does not render positions or carousel when connection error exists', () => {
      usePerpsConnection.mockReturnValue({
        isConnected: false,
        isConnecting: false,
        isInitialized: false,
        error: 'NETWORK_ERROR',
        connect: jest.fn(),
        disconnect: jest.fn(),
        resetError: jest.fn(),
        reconnectWithNewContext: mockReconnectWithNewContext,
      });
      usePerpsLivePositions.mockReturnValue({
        positions: [makePosition()],
        isInitialLoading: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(
        screen.queryByTestId('homepage-perps-positions'),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId('homepage-trending-perps-carousel'),
      ).toBeNull();
    });
  });

  describe('first-time user tutorial', () => {
    beforeEach(() => {
      (
        selectIsFirstTimePerpsUser as jest.MockedFunction<
          typeof selectIsFirstTimePerpsUser
        >
      ).mockReturnValue(true);
      usePerpsConnection.mockReturnValue({
        isConnected: true,
        isConnecting: false,
        isInitialized: true,
        error: null,
        connect: jest.fn(),
        disconnect: jest.fn(),
        resetError: jest.fn(),
        reconnectWithNewContext: mockReconnectWithNewContext,
      });
    });

    it('navigates to tutorial with redirect to perps home on title press', () => {
      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      fireEvent.press(screen.getByText('Perps'));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.TUTORIAL, {
        source: 'home_section',
        redirectScreen: Routes.PERPS.PERPS_HOME,
        redirectParams: {
          source: 'home_section',
          button_location: 'perps_section_header',
        },
      });
    });

    it('navigates to tutorial with redirect to market details on tile press', () => {
      usePerpsMarkets.mockReturnValue({
        markets: [
          makeTrendingMarket({ symbol: 'SOL', volumeNumber: 5000000000 }),
        ],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      fireEvent.press(screen.getByTestId('perps-market-tile-SOL'));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.TUTORIAL, {
        source: 'home_section',
        redirectScreen: Routes.PERPS.MARKET_DETAILS,
        redirectParams: expect.objectContaining({
          market: expect.objectContaining({ symbol: 'SOL' }),
          source: 'home_section',
        }),
      });
    });

    it('navigates to tutorial with redirect to market details on position press', () => {
      usePerpsLivePositions.mockReturnValue({
        positions: [makePosition()],
        isInitialLoading: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      fireEvent.press(screen.getByTestId('perps-position-row-BTC'));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.TUTORIAL, {
        source: 'home_section',
        redirectScreen: Routes.PERPS.MARKET_DETAILS,
        redirectParams: {
          market: { symbol: 'BTC', maxLeverage: 50 },
          initialTab: 'position',
          source: 'section_position',
        },
      });
    });

    it('navigates to tutorial with redirect to market list on "View more" press', () => {
      usePerpsMarkets.mockReturnValue({
        markets: [
          makeTrendingMarket({ symbol: 'BTC', volumeNumber: 5000000000 }),
        ],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      fireEvent.press(screen.getByTestId('perps-view-more-card'));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.TUTORIAL, {
        source: 'home_section',
        redirectScreen: Routes.PERPS.MARKET_LIST,
        redirectParams: { source: 'home_section' },
      });
    });
  });

  describe('segment event integration', () => {
    it('passes sectionName, sectionIndex, and totalSectionsLoaded', () => {
      renderWithProvider(
        <PerpsSection sectionIndex={2} totalSectionsLoaded={4} />,
      );

      expect(mockUseHomeViewedEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          sectionName: 'perps',
          sectionIndex: 2,
          totalSectionsLoaded: 4,
        }),
      );
    });

    it('passes isLoading: true while positions are loading', () => {
      usePerpsLivePositions.mockReturnValue({
        positions: [],
        isInitialLoading: true,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={5} />,
      );

      expect(mockUseHomeViewedEvent).toHaveBeenLastCalledWith(
        expect.objectContaining({ isLoading: true }),
      );
    });

    it('passes isLoading: true while orders are loading', () => {
      usePerpsLiveOrders.mockReturnValue({
        orders: [],
        isInitialLoading: true,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={5} />,
      );

      expect(mockUseHomeViewedEvent).toHaveBeenLastCalledWith(
        expect.objectContaining({ isLoading: true }),
      );
    });

    it('passes isLoading: true while markets load when user has no positions or orders (pendingTrending)', () => {
      usePerpsMarkets.mockReturnValue({
        markets: [],
        isLoading: true,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={5} />,
      );

      expect(mockUseHomeViewedEvent).toHaveBeenLastCalledWith(
        expect.objectContaining({ isLoading: true }),
      );
    });

    it('passes isLoading: false once all data has settled', () => {
      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={5} />,
      );

      expect(mockUseHomeViewedEvent).toHaveBeenLastCalledWith(
        expect.objectContaining({ isLoading: false }),
      );
    });

    it('passes isEmpty: true and itemCount: 0 when no positions, orders, or markets', () => {
      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={5} />,
      );

      expect(mockUseHomeViewedEvent).toHaveBeenLastCalledWith(
        expect.objectContaining({ isEmpty: true, itemCount: 0 }),
      );
    });

    it('passes isEmpty: false and itemCount when user has positions', () => {
      usePerpsLivePositions.mockReturnValue({
        positions: [makePosition(), makePosition({ symbol: 'ETH', size: '1' })],
        isInitialLoading: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={5} />,
      );

      expect(mockUseHomeViewedEvent).toHaveBeenLastCalledWith(
        expect.objectContaining({ isEmpty: false, itemCount: 2 }),
      );
    });

    it('combines positions and orders in itemCount', () => {
      usePerpsLivePositions.mockReturnValue({
        positions: [makePosition()],
        isInitialLoading: false,
      });
      usePerpsLiveOrders.mockReturnValue({
        orders: [
          makeOrder({ orderId: 'o1' }),
          makeOrder({ orderId: 'o2', symbol: 'ETH' }),
        ],
        isInitialLoading: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={5} />,
      );

      expect(mockUseHomeViewedEvent).toHaveBeenLastCalledWith(
        expect.objectContaining({ isEmpty: false, itemCount: 3 }),
      );
    });

    it('passes isEmpty: true when trending markets are shown (no positions/orders = empty state)', () => {
      usePerpsMarkets.mockReturnValue({
        markets: [makeTrendingMarket()],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={5} />,
      );

      expect(mockUseHomeViewedEvent).toHaveBeenLastCalledWith(
        expect.objectContaining({ isEmpty: true }),
      );
    });

    it('passes itemCount: 0 when only trending markets are shown (positions/orders not counted)', () => {
      usePerpsMarkets.mockReturnValue({
        markets: [
          makeTrendingMarket({ symbol: 'BTC' }),
          makeTrendingMarket({ symbol: 'ETH' }),
        ],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      renderWithProvider(
        <PerpsSection sectionIndex={0} totalSectionsLoaded={5} />,
      );

      expect(mockUseHomeViewedEvent).toHaveBeenLastCalledWith(
        expect.objectContaining({ itemCount: 0 }),
      );
    });
  });
});
