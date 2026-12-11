import { act, fireEvent, screen } from '@testing-library/react-native';
import React from 'react';
import { FlatList, Text } from 'react-native';
import { DEFAULT_SOCIAL_AI_PREFERENCES } from '@metamask/notification-services-controller/notification-services';
import Logger from '../../../../util/Logger';
import { loadingSet } from '../../../../actions/user';
import Routes from '../../../../constants/navigation/Routes';
import renderWithProvider from '../../../../util/test/renderWithProvider';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import type { UseTopTradersResult } from '../../Homepage/Sections/TopTraders/hooks/useTopTraders';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
/* eslint-disable import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog */
import type {
  TopTrader,
  TraderRowProps,
} from '../../Homepage/Sections/TopTraders/types';
/* eslint-enable import-x/no-restricted-paths */
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { ImpactMoment } from '../../../../util/haptics';
import TopTradersView from './TopTradersView';
import { SocialV1TraderRow } from './components';
import { readSnapshot } from './leaderboardSnapshot';
import { REVEAL_DWELL_MS } from './components/useLeaderboardReveal';
import { TopTradersViewSelectorsIDs } from './TopTradersView.testIds';
import {
  getRankingFilterOptionTestId,
  getSortFilterOptionTestId,
  getTimeframeFilterOptionTestId,
  getTypeFilterOptionTestId,
  type LeaderboardSort,
  type SocialTimeframe,
} from '../components/Filters';

/**
 * Opens the type-filter dropdown and picks an option, mirroring the real user
 * flow (the leaderboard no longer renders inline pills).
 */
const selectTypeFilter = (type: 'all' | 'tokens' | 'perps') => {
  fireEvent.press(screen.getByTestId(TopTradersViewSelectorsIDs.TYPE_SELECTOR));
  fireEvent.press(screen.getByTestId(getTypeFilterOptionTestId(type)));
};

const selectTimeframe = (timeframe: SocialTimeframe) => {
  fireEvent.press(
    screen.getByTestId(TopTradersViewSelectorsIDs.TIMEFRAME_SELECTOR),
  );
  fireEvent.press(
    screen.getByTestId(getTimeframeFilterOptionTestId(timeframe)),
  );
};

const selectSort = (sort: LeaderboardSort) => {
  fireEvent.press(screen.getByTestId(TopTradersViewSelectorsIDs.SORT_SELECTOR));
  fireEvent.press(screen.getByTestId(getSortFilterOptionTestId(sort)));
};

jest.mock('../terms/socialTermsAcceptance');
jest.mock('../../../../util/Logger', () => ({
  error: jest.fn(),
}));

jest.mock('./leaderboardSnapshot', () => ({
  ...jest.requireActual('./leaderboardSnapshot'),
  readSnapshot: jest.fn(() => null),
  writeSnapshot: jest.fn(),
}));

const mockReadSnapshot = jest.mocked(readSnapshot);

const mockPlayErrorNotification = jest.fn(() => Promise.resolve());
const mockPlayImpact = jest.fn();
const mockPlaySelection = jest.fn().mockResolvedValue(undefined);

jest.mock('../../../../util/haptics', () => ({
  ...jest.requireActual('../../../../util/haptics'),
  playErrorNotification: () => mockPlayErrorNotification(),
  playImpact: (...args: unknown[]) => mockPlayImpact(...args),
  playSelection: (...args: unknown[]) => mockPlaySelection(...args),
  fireSwitchHaptic: jest.fn(),
}));

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const MockBottomSheet = ReactActual.forwardRef(
    (
      props: {
        children?: React.ReactNode;
        testID?: string;
        onClose?: () => void;
      },
      ref: React.Ref<{
        onCloseBottomSheet: (callback?: () => void) => void;
        onOpenBottomSheet: (callback?: () => void) => void;
      }>,
    ) => {
      ReactActual.useImperativeHandle(ref, () => ({
        onCloseBottomSheet: (cb?: () => void) => {
          props.onClose?.();
          cb?.();
        },
        onOpenBottomSheet: (cb?: () => void) => {
          cb?.();
        },
      }));
      return ReactActual.createElement(
        View,
        { testID: props.testID ?? 'bottom-sheet' },
        props.children,
      );
    },
  );
  return { ...actual, BottomSheet: MockBottomSheet };
});

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
const mockToggleFollow = jest.fn();
const mockRefresh = jest.fn();
const mockHasNotificationPreferences = jest.fn(() => true);
let mockRouteParams: {
  source?: string;
} = {};

const mockToggleTraderNotification = jest.fn();
const mockIsTraderNotificationEnabled = jest.fn((_traderId: string) => true);

const defaultNotificationPreferences = {
  ...DEFAULT_SOCIAL_AI_PREFERENCES,
  mutedTraderProfileIds: [
    ...DEFAULT_SOCIAL_AI_PREFERENCES.mutedTraderProfileIds,
  ],
};

let mockNotificationPreferences = { ...defaultNotificationPreferences };

const channelsDisabledPreferences = {
  ...DEFAULT_SOCIAL_AI_PREFERENCES,
  pushNotificationsEnabled: false,
  inAppNotificationsEnabled: false,
  mutedTraderProfileIds: [
    ...DEFAULT_SOCIAL_AI_PREFERENCES.mutedTraderProfileIds,
  ],
};

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  // Real React Navigation returns a stable `navigation` reference across
  // renders. Mirror that here (lazily, to respect const TDZ at mock-init time)
  // so hooks depending on `navigation` stay referentially stable.
  let navigation: { goBack: jest.Mock; navigate: jest.Mock } | undefined;
  return {
    ...actual,
    useNavigation: () => {
      if (!navigation) {
        navigation = { goBack: mockGoBack, navigate: mockNavigate };
      }
      return navigation;
    },
    useRoute: () => ({ params: mockRouteParams }),
  };
});

const fixtureTraders: TopTrader[] = [
  {
    id: 'trader-1',
    address: '0x0000000000000000000000000000000000000001',
    rank: 1,
    overallRank: 1,
    username: 'alpha.eth',
    avatarUri: 'https://example.com/avatar1.png',
    percentageChange: 43,
    pnlValue: 963146.8,
    pnl30d: 220_000,
    winRatePercent: 92,
    pnlPerChain: { base: 500000, ethereum: 463146.8 },
    followerCount: 48707,
    isFollowing: false,
  },
  {
    id: 'trader-2',
    address: '0x0000000000000000000000000000000000000002',
    rank: 2,
    overallRank: 2,
    username: 'beta.eth',
    avatarUri: 'https://example.com/avatar2.png',
    percentageChange: 359,
    pnlValue: 474751.45,
    pnl30d: 50_000,
    winRatePercent: 61,
    pnlPerChain: { base: 474751.45 },
    followerCount: 21999,
    isFollowing: false,
  },
  {
    id: 'trader-3',
    address: '0x0000000000000000000000000000000000000003',
    rank: 3,
    overallRank: 3,
    username: 'gamma.eth',
    avatarUri: 'https://example.com/avatar3.png',
    percentageChange: 617,
    pnlValue: 374735.16,
    pnl30d: 2_500,
    winRatePercent: 48,
    pnlPerChain: { solana: 374735.16 },
    followerCount: 11772,
    isFollowing: false,
  },
];

type TabKey = 'all' | 'tokens' | 'perps';

/** Tab the leaderboard lands on — mirrors `DEFAULT_TYPE_TAB` in the view. */
const LANDING_TAB: TabKey = 'tokens';
interface UseTopTradersHookOptions {
  chains?: string[];
  enabled?: boolean;
}

// Queries default to in-flight (`isFetching`), which is the state a tab is in
// on arrival and which holds back the secondary-tab prefetch. Tests that care
// about the prefetch settle the visible tab explicitly.
const buildResult = (
  overrides: Partial<UseTopTradersResult> = {},
): UseTopTradersResult => ({
  traders: fixtureTraders,
  isLoading: false,
  isFetching: true,
  hasFetched: false,
  error: null,
  leaderboardFetchedAt: 0,
  refresh: mockRefresh as () => Promise<void>,
  toggleFollow: mockToggleFollow,
  ...overrides,
  cacheState: overrides.cacheState ?? 'cold',
});

const mockResultsByTab: Record<TabKey, UseTopTradersResult> = {
  all: buildResult(),
  tokens: buildResult(),
  perps: buildResult(),
};

const setTabResult = (tab: TabKey, overrides: Partial<UseTopTradersResult>) => {
  mockResultsByTab[tab] = buildResult(overrides);
};

const resetTabResults = () => {
  (Object.keys(mockResultsByTab) as TabKey[]).forEach((key) => {
    mockResultsByTab[key] = buildResult();
  });
};

const resolveTabKey = (chains?: string[]): TabKey => {
  if (!chains) return 'all';
  if (chains.length === 1 && chains[0] === 'hyperliquid') return 'perps';
  return chains.includes('hyperliquid') ? 'all' : 'tokens';
};

const mockUseTopTradersHook = jest.fn(
  (options?: UseTopTradersHookOptions): UseTopTradersResult =>
    mockResultsByTab[resolveTabKey(options?.chains)],
);

const mockSelectSocialLeaderboardEnabled = jest.fn((): boolean => true);
const mockSelectSocialLeaderboardPerpsEnabled = jest.fn((): boolean => true);
jest.mock(
  '../../../../selectors/featureFlagController/socialLeaderboard',
  () => ({
    selectSocialLeaderboardEnabled: () => mockSelectSocialLeaderboardEnabled(),
    selectSocialLeaderboardPerpsEnabled: () =>
      mockSelectSocialLeaderboardPerpsEnabled(),
  }),
);

let mockIsMasterNotificationsEnabled = true;
jest.mock('../../../../selectors/notifications', () => ({
  ...jest.requireActual('../../../../selectors/notifications'),
  selectIsMetamaskNotificationsEnabled: () => mockIsMasterNotificationsEnabled,
}));

jest.mock('../../Homepage/Sections/TopTraders/hooks', () => ({
  useTopTraders: (options?: UseTopTradersHookOptions) =>
    mockUseTopTradersHook(options),
}));

const expectLatestQueryEnabledStates = (expected: Record<TabKey, boolean>) => {
  const latestCalls = mockUseTopTradersHook.mock.calls.slice(-3);

  expect(latestCalls).toEqual([
    [
      expect.objectContaining({
        chains: [
          'base',
          'solana',
          'ethereum',
          'bsc',
          'robinhood',
          'hyperliquid',
        ],
        enabled: expected.all,
      }),
    ],
    [
      expect.objectContaining({
        chains: ['base', 'solana', 'ethereum', 'bsc', 'robinhood'],
        enabled: expected.tokens,
      }),
    ],
    [
      expect.objectContaining({
        chains: ['hyperliquid'],
        enabled: expected.perps,
      }),
    ],
  ]);
};

jest.mock(
  '../../Settings/NotificationsSettings/hooks/useNotificationStoragePreferences',
  () => ({
    useNotificationStoragePreferences: () => ({
      hasNotificationPreferences: mockHasNotificationPreferences(),
      isLoading: false,
    }),
  }),
);

jest.mock('../NotificationPreferences/hooks', () => ({
  ...jest.requireActual('../NotificationPreferences/hooks'),
  useNotificationPreferences: () => ({
    preferences: mockNotificationPreferences,
    hasNotificationPreferences: mockHasNotificationPreferences(),
    isLoading: false,
    error: null,
    setPushNotificationsEnabled: jest.fn(),
    setInAppNotificationsEnabled: jest.fn(),
    setTxAmountLimit: jest.fn(),
    toggleTraderNotification: mockToggleTraderNotification,
    isTraderNotificationEnabled: mockIsTraderNotificationEnabled,
  }),
}));

const mockTrack = jest.fn();
jest.mock('../analytics', () => {
  const actual = jest.requireActual('../analytics');
  return {
    ...actual,
    useSocialLeaderboardAnalytics: () => ({ track: mockTrack }),
  };
});

const mockUseMyProfile = jest.fn();
jest.mock('../MyProfileView/hooks', () => ({
  useMyProfile: () => mockUseMyProfile(),
}));

describe('TopTradersView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockReadSnapshot.mockReturnValue(null);
    resetTabResults();
    mockUseTopTradersHook.mockImplementation(
      (options?: UseTopTradersHookOptions) =>
        mockResultsByTab[resolveTabKey(options?.chains)],
    );
    mockSelectSocialLeaderboardEnabled.mockReturnValue(true);
    mockSelectSocialLeaderboardPerpsEnabled.mockReturnValue(true);
    mockIsMasterNotificationsEnabled = true;
    mockHasNotificationPreferences.mockReturnValue(true);
    mockRouteParams = {};
    mockNotificationPreferences = { ...defaultNotificationPreferences };
    mockIsTraderNotificationEnabled.mockReturnValue(true);
    mockUseMyProfile.mockReturnValue({
      profile: {
        profileId: 'current-user',
        displayName: 'Giga Whale',
        handle: 'giga-whale',
        pnlUsd: 7100,
      },
      isLoading: false,
      error: null,
      refresh: jest.fn(),
    });
  });

  it('renders all traders', () => {
    renderWithProvider(<TopTradersView />);
    fixtureTraders.forEach((trader) => {
      expect(screen.getByText(trader.username)).toBeOnTheScreen();
    });
  });

  it('renders a podium medal for the top trader', () => {
    renderWithProvider(<TopTradersView />);
    expect(screen.getByTestId('rank-medal-1')).toBeOnTheScreen();
  });

  it('renders the full PnL for the first trader', () => {
    renderWithProvider(<TopTradersView />);
    expect(screen.getByText('+$963,146.80')).toBeOnTheScreen();
  });

  it('calls toggleFollow with analytics context when Follow button is pressed', () => {
    renderWithProvider(<TopTradersView />);
    const followButtons = screen.getAllByText('Follow');
    fireEvent.press(followButtons[0]);
    expect(mockToggleFollow).toHaveBeenCalledWith(
      fixtureTraders[0].id,
      expect.objectContaining({
        source: 'leaderboard',
        traderAddress: fixtureTraders[0].address,
        traderUsername: fixtureTraders[0].username,
        traderRank: 1,
        traderAvatarUri: fixtureTraders[0].avatarUri,
      }),
    );
  });

  it('renders a RefreshControl with the correct props on the trader list', () => {
    renderWithProvider(<TopTradersView />);

    const list = screen.getByTestId(TopTradersViewSelectorsIDs.TRADER_LIST);
    const { refreshControl } = list.props;

    expect(typeof refreshControl.props.onRefresh).toBe('function');
    expect(typeof refreshControl.props.refreshing).toBe('boolean');
  });

  it('refreshes only the landing query before other tabs are visited', async () => {
    mockRefresh.mockResolvedValue(undefined);
    renderWithProvider(<TopTradersView />);
    const list = screen.getByTestId(TopTradersViewSelectorsIDs.TRADER_LIST);

    await act(async () => {
      await list.props.refreshControl.props.onRefresh();
    });

    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('refreshes visited tab queries when the scroll view is pulled down', async () => {
    mockRefresh.mockResolvedValue(undefined);
    renderWithProvider(<TopTradersView />);
    selectTypeFilter('all');
    selectTypeFilter('perps');
    const list = screen.getByTestId(TopTradersViewSelectorsIDs.TRADER_LIST);

    await act(async () => {
      await list.props.refreshControl.props.onRefresh();
    });

    expect(mockRefresh).toHaveBeenCalledTimes(3);
  });

  it('invalidates only the spot-backed all query when perps are disabled', async () => {
    mockSelectSocialLeaderboardPerpsEnabled.mockReturnValue(false);
    mockRefresh.mockResolvedValue(undefined);
    renderWithProvider(<TopTradersView />);
    const list = screen.getByTestId(TopTradersViewSelectorsIDs.TRADER_LIST);

    await act(async () => {
      await list.props.refreshControl.props.onRefresh();
    });

    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('logs an error when refresh fails', async () => {
    const refreshError = new Error('fetch failed');
    mockRefresh.mockRejectedValue(refreshError);
    renderWithProvider(<TopTradersView />);
    const list = screen.getByTestId(TopTradersViewSelectorsIDs.TRADER_LIST);

    await act(async () => {
      await list.props.refreshControl.props.onRefresh();
    });

    expect(Logger.error).toHaveBeenCalledWith(
      refreshError,
      expect.objectContaining({
        tags: expect.objectContaining({
          feature: 'social',
          surface: 'top_traders',
          operation: 'pull_to_refresh',
        }),
        extras: expect.objectContaining({
          message: 'Top traders pull-to-refresh failed at TopTradersView',
        }),
      }),
    );
  });

  it('navigates back when the feature flag is disabled', () => {
    mockSelectSocialLeaderboardEnabled.mockReturnValue(false);
    renderWithProvider(<TopTradersView />);
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('renders the three asset-class options in the type filter sheet', () => {
    renderWithProvider(<TopTradersView />);
    fireEvent.press(
      screen.getByTestId(TopTradersViewSelectorsIDs.TYPE_SELECTOR),
    );
    expect(
      screen.getByTestId(getTypeFilterOptionTestId('all')),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(getTypeFilterOptionTestId('tokens')),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(getTypeFilterOptionTestId('perps')),
    ).toBeOnTheScreen();
  });

  it('hides the type selector entirely when perps are disabled', () => {
    mockSelectSocialLeaderboardPerpsEnabled.mockReturnValue(false);
    renderWithProvider(<TopTradersView />);

    expect(
      screen.queryByTestId(TopTradersViewSelectorsIDs.TYPE_SELECTOR),
    ).not.toBeOnTheScreen();
  });

  it('keeps the time frame and sort controls when perps are disabled', () => {
    mockSelectSocialLeaderboardPerpsEnabled.mockReturnValue(false);
    renderWithProvider(<TopTradersView />);

    expect(
      screen.getByTestId(TopTradersViewSelectorsIDs.TIMEFRAME_SELECTOR),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(TopTradersViewSelectorsIDs.SORT_SELECTOR),
    ).toBeOnTheScreen();
  });

  it('requests the 30-day window after it is picked in the time frame sheet', () => {
    renderWithProvider(<TopTradersView />);

    expect(mockUseTopTradersHook).toHaveBeenLastCalledWith(
      expect.objectContaining({ timeframe: '7d' }),
    );

    selectTimeframe('30d');

    expect(mockUseTopTradersHook).toHaveBeenLastCalledWith(
      expect.objectContaining({ timeframe: '30d' }),
    );
  });

  it('forwards the picked ranking metric to the leaderboard query', () => {
    renderWithProvider(<TopTradersView />);

    expect(mockUseTopTradersHook).toHaveBeenLastCalledWith(
      expect.objectContaining({ sort: 'pnl' }),
    );

    selectSort('winRate');

    expect(mockUseTopTradersHook).toHaveBeenLastCalledWith(
      expect.objectContaining({ sort: 'winRate' }),
    );
  });

  it('re-orders and renumbers the rows for the selected ranking metric', () => {
    renderWithProvider(<TopTradersView />);
    const listedTraders = () =>
      screen.getByTestId(TopTradersViewSelectorsIDs.TRADER_LIST).props
        .data as TopTrader[];

    // The fixtures rank the other way round by ROI than by PnL.
    expect(listedTraders().map((trader) => trader.username)).toEqual([
      'alpha.eth',
      'beta.eth',
      'gamma.eth',
    ]);

    selectSort('roi');

    expect(listedTraders().map((trader) => trader.username)).toEqual([
      'gamma.eth',
      'beta.eth',
      'alpha.eth',
    ]);
    expect(listedTraders().map((trader) => trader.rank)).toEqual([1, 2, 3]);
  });

  it('shows each row the value it is ranked by as the sort changes', () => {
    renderWithProvider(<TopTradersView />);

    expect(screen.getByText('+$963,146.80')).toBeOnTheScreen();

    selectSort('roi');

    expect(screen.getByText('+43.00%')).toBeOnTheScreen();
    expect(screen.queryByText('+$963,146.80')).not.toBeOnTheScreen();

    selectSort('winRate');

    expect(screen.getByText('92%')).toBeOnTheScreen();
    expect(screen.queryByText('+43.00%')).not.toBeOnTheScreen();
  });

  it('prefetches the remaining queries once the Tokens query settles', () => {
    jest.useFakeTimers();
    try {
      const { rerender } = renderWithProvider(<TopTradersView />);

      setTabResult(LANDING_TAB, { isFetching: false });
      rerender(<TopTradersView />);

      // The prefetch is deferred to idle, so flush the scheduled task before
      // asserting the secondary queries switch on.
      act(() => {
        jest.runOnlyPendingTimers();
      });

      expectLatestQueryEnabledStates({
        all: true,
        tokens: true,
        perps: true,
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('holds the prefetch back while a warm Tokens cache revalidates', () => {
    // A cached-but-stale tab reports `isLoading: false` with `isFetching: true`,
    // so gating on `isLoading` alone would release the prefetch too early.
    setTabResult(LANDING_TAB, { isLoading: false, isFetching: true });

    renderWithProvider(<TopTradersView />);

    expectLatestQueryEnabledStates({
      all: false,
      tokens: true,
      perps: false,
    });
  });

  it('does not notify feed prefetch while the visible leaderboard query is in flight', () => {
    const onVisibleLeaderboardSettled = jest.fn();

    renderWithProvider(
      <TopTradersView
        onVisibleLeaderboardSettled={onVisibleLeaderboardSettled}
      />,
    );

    expect(onVisibleLeaderboardSettled).not.toHaveBeenCalled();
  });

  it('notifies feed prefetch once the visible leaderboard query has fetched', () => {
    const onVisibleLeaderboardSettled = jest.fn();
    const { rerender } = renderWithProvider(
      <TopTradersView
        onVisibleLeaderboardSettled={onVisibleLeaderboardSettled}
      />,
    );

    setTabResult(LANDING_TAB, { isFetching: false, hasFetched: true });
    rerender(
      <TopTradersView
        onVisibleLeaderboardSettled={onVisibleLeaderboardSettled}
      />,
    );

    expect(onVisibleLeaderboardSettled).toHaveBeenCalledTimes(1);
  });

  it('holds feed prefetch back while a warm Tokens cache revalidates', () => {
    const onVisibleLeaderboardSettled = jest.fn();
    setTabResult(LANDING_TAB, {
      isLoading: false,
      isFetching: true,
      hasFetched: true,
    });

    renderWithProvider(
      <TopTradersView
        onVisibleLeaderboardSettled={onVisibleLeaderboardSettled}
      />,
    );

    expect(onVisibleLeaderboardSettled).not.toHaveBeenCalled();
  });

  it('narrows the enabled queries back to the visible tab when the sort changes', () => {
    jest.useFakeTimers();
    try {
      setTabResult(LANDING_TAB, { isFetching: false });
      const { rerender } = renderWithProvider(<TopTradersView />);

      // Let the deferred prefetch warm every tab first.
      act(() => {
        jest.runOnlyPendingTimers();
      });
      expectLatestQueryEnabledStates({
        all: true,
        tokens: true,
        perps: true,
      });

      // Sort is part of the query key, so the visible tab goes back in flight.
      setTabResult(LANDING_TAB, { isFetching: true });
      rerender(<TopTradersView />);
      selectSort('winRate');

      expectLatestQueryEnabledStates({
        all: false,
        tokens: true,
        perps: false,
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('enables the All query after the All option is selected', () => {
    renderWithProvider(<TopTradersView />);

    selectTypeFilter('all');

    expectLatestQueryEnabledStates({
      all: true,
      tokens: true,
      perps: false,
    });
  });

  it('enables the Perps query after the Perps option is selected', () => {
    renderWithProvider(<TopTradersView />);

    selectTypeFilter('perps');

    expectLatestQueryEnabledStates({
      all: false,
      tokens: true,
      perps: true,
    });
  });

  describe('pinned type filter', () => {
    it('scopes the queries to the pinned type and hides the type pill', () => {
      renderWithProvider(<TopTradersView pinnedTypeFilter="all" />);

      expect(
        screen.queryByTestId(TopTradersViewSelectorsIDs.TYPE_SELECTOR),
      ).toBeNull();
      expectLatestQueryEnabledStates({
        all: true,
        tokens: false,
        perps: false,
      });
    });

    it('does not prefetch the other type queries', () => {
      jest.useFakeTimers();
      try {
        setTabResult('all', { isFetching: false });
        const { rerender } = renderWithProvider(
          <TopTradersView pinnedTypeFilter="all" />,
        );

        rerender(<TopTradersView pinnedTypeFilter="all" />);
        act(() => {
          jest.runOnlyPendingTimers();
        });

        expectLatestQueryEnabledStates({
          all: true,
          tokens: false,
          perps: false,
        });
      } finally {
        jest.useRealTimers();
      }
    });

    it('keeps the pinned type enabled when the sort changes', () => {
      renderWithProvider(<TopTradersView pinnedTypeFilter="all" />);

      selectSort('winRate');

      expectLatestQueryEnabledStates({
        all: true,
        tokens: false,
        perps: false,
      });
    });

    it('reports the pinned type as the analytics chain filter', () => {
      renderWithProvider(<TopTradersView pinnedTypeFilter="all" />);

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_TRADER_LEADERBOARD_SCREEN_VIEWED,
        expect.objectContaining({ chain_filter: 'all' }),
      );
    });
  });

  describe('Social V1 filters', () => {
    it('shows ranking and custom filters without type, cohort, or date chips', () => {
      renderWithProvider(<TopTradersView useV1Filters />);

      expect(
        screen.getByTestId(TopTradersViewSelectorsIDs.RANKING_SELECTOR),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(TopTradersViewSelectorsIDs.FILTER_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(TopTradersViewSelectorsIDs.TYPE_SELECTOR),
      ).toBeNull();
      expect(
        screen.queryByTestId(TopTradersViewSelectorsIDs.COHORT_SELECTOR),
      ).toBeNull();
      expect(
        screen.queryByTestId(TopTradersViewSelectorsIDs.TIMEFRAME_SELECTOR),
      ).toBeNull();
      expect(
        screen.queryByTestId(TopTradersViewSelectorsIDs.SORT_SELECTOR),
      ).toBeNull();
    });

    it('starts on the all-types query', () => {
      renderWithProvider(<TopTradersView useV1Filters />);

      expectLatestQueryEnabledStates({
        all: true,
        tokens: false,
        perps: false,
      });
    });

    it('enables the tokens query when Custom filters apply the tokens type', () => {
      const { DEFAULT_FILTERS } = jest.requireActual(
        '../shell/filters/filterDefaults',
      ) as typeof import('../shell/filters/filterDefaults');

      renderWithProvider(
        <TopTradersView
          useV1Filters
          v1AppliedFilters={{ ...DEFAULT_FILTERS, type: 'tokens' }}
        />,
      );

      expectLatestQueryEnabledStates({
        all: true,
        tokens: true,
        perps: false,
      });
    });

    it('keeps the API sort on pnl when Volume is selected', () => {
      renderWithProvider(<TopTradersView useV1Filters />);

      fireEvent.press(
        screen.getByTestId(TopTradersViewSelectorsIDs.RANKING_SELECTOR),
      );
      fireEvent.press(
        screen.getByTestId(getRankingFilterOptionTestId('volume')),
      );

      const latestCalls = mockUseTopTradersHook.mock.calls.slice(-3);
      latestCalls.forEach(([options]) => {
        expect(options).toEqual(expect.objectContaining({ sort: 'pnl' }));
      });
    });

    it('pins the signed-in user above the list when they are not ranked in the page', () => {
      renderWithProvider(
        <TopTradersView useV1Filters RowComponent={SocialV1TraderRow} />,
      );

      expect(
        screen.getByTestId(TopTradersViewSelectorsIDs.VIEWER_CARD),
      ).toBeOnTheScreen();
      expect(screen.getByText('giga-whale')).toBeOnTheScreen();
      expect(screen.getByText('alpha.eth')).toBeOnTheScreen();
    });

    it('pins the signed-in user by short address, never display name, when they have no handle', () => {
      mockUseMyProfile.mockReturnValue({
        profile: {
          profileId: 'current-user',
          displayName: 'Giga Whale',
          handle: '',
          linkedAccountAddress: '0x00000000000000000000000000000000000000AA',
          pnlUsd: 7100,
        },
        isLoading: false,
        error: null,
        refresh: jest.fn(),
      });

      renderWithProvider(
        <TopTradersView useV1Filters RowComponent={SocialV1TraderRow} />,
      );

      expect(
        screen.getByTestId(TopTradersViewSelectorsIDs.VIEWER_CARD),
      ).toBeOnTheScreen();
      expect(screen.queryByText('Giga Whale')).toBeNull();
      expect(screen.getByText(/^0x00000\.\.\./)).toBeOnTheScreen();
    });

    it('omits the signed-in user from the list body when they appear in the ranking', () => {
      mockUseMyProfile.mockReturnValue({
        profile: {
          profileId: fixtureTraders[0].id,
          displayName: fixtureTraders[0].username,
          handle: fixtureTraders[0].username,
          linkedAccountAddress: fixtureTraders[0].address,
        },
        isLoading: false,
        error: null,
        refresh: jest.fn(),
      });

      renderWithProvider(
        <TopTradersView useV1Filters RowComponent={SocialV1TraderRow} />,
      );

      expect(
        screen.getByTestId(TopTradersViewSelectorsIDs.VIEWER_CARD),
      ).toBeOnTheScreen();
      expect(screen.getAllByText('alpha.eth')).toHaveLength(1);
    });

    it('filters the list to shrimp while keeping the pinned viewer', () => {
      const { DEFAULT_FILTERS } = jest.requireActual(
        '../shell/filters/filterDefaults',
      ) as typeof import('../shell/filters/filterDefaults');

      renderWithProvider(
        <TopTradersView
          useV1Filters
          RowComponent={SocialV1TraderRow}
          v1AppliedFilters={{ ...DEFAULT_FILTERS, traderCohort: 'shrimp' }}
        />,
      );

      expect(
        screen.getByTestId(TopTradersViewSelectorsIDs.VIEWER_CARD),
      ).toBeOnTheScreen();
      expect(screen.getByText('giga-whale')).toBeOnTheScreen();
      expect(screen.getByText('gamma.eth')).toBeOnTheScreen();
      expect(screen.queryByText('alpha.eth')).toBeNull();
      expect(screen.queryByText('beta.eth')).toBeNull();
    });

    it('opens the V1 profile from a V1 list row', () => {
      renderWithProvider(
        <TopTradersView useV1Filters RowComponent={SocialV1TraderRow} />,
      );

      fireEvent.press(screen.getByText('alpha.eth'));

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.SOCIAL.V1_PROFILE,
        {
          traderId: fixtureTraders[0].id,
          traderName: fixtureTraders[0].username,
          traderAddress: fixtureTraders[0].address,
          traderAvatarUri: fixtureTraders[0].avatarUri,
          source: 'leaderboard',
          traderRank: 1,
        },
        {},
      );
    });

    it('opens the owner V1 profile from the pinned viewer card', () => {
      renderWithProvider(
        <TopTradersView useV1Filters RowComponent={SocialV1TraderRow} />,
      );

      fireEvent.press(
        screen.getByTestId(TopTradersViewSelectorsIDs.VIEWER_CARD),
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.SOCIAL.V1_PROFILE,
        undefined,
        {},
      );
    });
  });

  it('uses the spot-only chains for the All tab when perps are disabled', () => {
    mockSelectSocialLeaderboardPerpsEnabled.mockReturnValue(false);
    renderWithProvider(<TopTradersView />);

    expect(mockUseTopTradersHook).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        chains: ['base', 'solana', 'ethereum', 'bsc', 'robinhood'],
        enabled: true,
      }),
    );
    expect(mockUseTopTradersHook).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        chains: ['base', 'solana', 'ethereum', 'bsc', 'robinhood'],
        enabled: false,
      }),
    );
    expect(mockUseTopTradersHook).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        chains: ['hyperliquid'],
        enabled: false,
      }),
    );
  });

  it('enables the landing Tokens query when perps hydrate on after mount', () => {
    mockSelectSocialLeaderboardPerpsEnabled.mockReturnValue(false);
    const { store } = renderWithProvider(<TopTradersView />);

    // Remote flags hydrate `false -> true` after mount. Flip the mock and bump
    // the store (a real state change) so `useSelector` re-reads the now-enabled
    // perps flag instead of returning its cached snapshot.
    mockSelectSocialLeaderboardPerpsEnabled.mockReturnValue(true);
    act(() => {
      store.dispatch(loadingSet('hydrating'));
    });

    expectLatestQueryEnabledStates({
      all: false,
      tokens: true,
      perps: false,
    });
  });

  it('renders the Tokens tab’s traders when the Tokens pill is tapped', () => {
    setTabResult('tokens', {
      traders: [
        { ...fixtureTraders[0], rank: 1 },
        { ...fixtureTraders[2], rank: 2 },
      ],
    });
    renderWithProvider(<TopTradersView />);

    selectTypeFilter('tokens');

    expect(screen.getByText('alpha.eth')).toBeOnTheScreen();
    expect(screen.getByText('gamma.eth')).toBeOnTheScreen();
    expect(screen.queryByText('beta.eth')).not.toBeOnTheScreen();
  });

  it('shows the Perps tab’s (hyperliquid) traders when selected', () => {
    setTabResult('perps', {
      traders: [{ ...fixtureTraders[2], rank: 1 }],
    });
    renderWithProvider(<TopTradersView />);

    selectTypeFilter('perps');

    expect(screen.getByText('gamma.eth')).toBeOnTheScreen();
    expect(screen.queryByText('beta.eth')).not.toBeOnTheScreen();
  });

  it('reports the rank the user saw when navigating to a profile', () => {
    // The API's rank reflects its own ranking window; the row is re-ranked to
    // the position actually shown, and that is what analytics should carry.
    setTabResult('tokens', {
      traders: [{ ...fixtureTraders[0], rank: 2 }],
    });
    renderWithProvider(<TopTradersView />);

    selectTypeFilter('tokens');
    fireEvent.press(screen.getByText('alpha.eth'));

    expect(mockNavigate).toHaveBeenCalledWith(
      'TraderProfileView',
      expect.objectContaining({
        traderId: 'trader-1',
        traderRank: 1,
      }),
    );
  });

  it('renders skeletons during initial load when no traders are cached', () => {
    setTabResult(LANDING_TAB, { isLoading: true, traders: [] });
    renderWithProvider(<TopTradersView />);
    expect(
      screen.queryByTestId(TopTradersViewSelectorsIDs.TYPE_SELECTOR),
    ).toBeOnTheScreen();
    expect(screen.queryByText('alpha.eth')).not.toBeOnTheScreen();
  });

  describe('previous-order reveal', () => {
    it('does not read a snapshot unless the surface opts in', () => {
      renderWithProvider(<TopTradersView />);

      expect(mockReadSnapshot).not.toHaveBeenCalled();
    });

    it('reads the snapshot for the active ranking when opted in', () => {
      renderWithProvider(<TopTradersView revealPreviousOrder />);

      expect(mockReadSnapshot).toHaveBeenCalledWith(
        expect.objectContaining({ type: LANDING_TAB }),
      );
    });

    it('renders the remembered order before revealing the fresh one', () => {
      jest.useFakeTimers();
      try {
        // The query has already answered (warm cache), so the only thing
        // holding the fresh order back is the reveal dwell.
        setTabResult(LANDING_TAB, { hasFetched: true });
        // Remembered order is the reverse of the fixture order.
        mockReadSnapshot.mockReturnValue(
          [...fixtureTraders].reverse().map((trader, index) => ({
            ...trader,
            rank: index + 1,
          })),
        );

        renderWithProvider(<TopTradersView revealPreviousOrder />);

        const remembered = screen
          .getAllByText(/\.eth$/)
          .map((node) => node.props.children);
        expect(remembered[0]).toBe('gamma.eth');

        act(() => {
          jest.advanceTimersByTime(REVEAL_DWELL_MS);
        });

        const revealed = screen
          .getAllByText(/\.eth$/)
          .map((node) => node.props.children);
        expect(revealed[0]).toBe('alpha.eth');
      } finally {
        jest.useRealTimers();
      }
    });

    it('suppresses the loading skeleton while a snapshot stands in', () => {
      setTabResult(LANDING_TAB, {
        isLoading: true,
        traders: [],
        hasFetched: false,
      });
      mockReadSnapshot.mockReturnValue(fixtureTraders);

      renderWithProvider(<TopTradersView revealPreviousOrder />);

      expect(screen.getByText('alpha.eth')).toBeOnTheScreen();
    });
  });

  describe('injected row components', () => {
    it('renders the legacy follow-button row by default', () => {
      renderWithProvider(<TopTradersView />);

      expect(screen.getAllByText('Follow').length).toBeGreaterThan(0);
    });

    it('renders an injected RowComponent with the trader and ranked metric', () => {
      const InjectedRow: React.FC<TraderRowProps> = ({ trader, metric }) => (
        <Text testID={`injected-row-${trader.id}`}>{metric?.label}</Text>
      );

      renderWithProvider(<TopTradersView RowComponent={InjectedRow} />);

      expect(screen.getByTestId('injected-row-trader-1')).toBeOnTheScreen();
      expect(screen.getByText('+$963,146.80')).toBeOnTheScreen();
      expect(screen.queryByText('Follow')).toBeNull();
    });

    it('renders an injected SkeletonComponent while loading', () => {
      setTabResult(LANDING_TAB, { isLoading: true, traders: [] });
      const InjectedSkeleton: React.FC = () => (
        <Text testID="injected-skeleton">loading</Text>
      );

      renderWithProvider(
        <TopTradersView SkeletonComponent={InjectedSkeleton} />,
      );

      expect(screen.getAllByTestId('injected-skeleton').length).toBeGreaterThan(
        0,
      );
    });

    it('sizes the skeleton count off the injected rowHeight', () => {
      setTabResult(LANDING_TAB, { isLoading: true, traders: [] });
      const InjectedSkeleton: React.FC = () => (
        <Text testID="injected-skeleton">loading</Text>
      );

      const renderWithRowHeight = (rowHeight: number) => {
        const { unmount } = renderWithProvider(
          <TopTradersView
            SkeletonComponent={InjectedSkeleton}
            rowHeight={rowHeight}
          />,
        );
        const count = screen.getAllByTestId('injected-skeleton').length;
        unmount();
        return count;
      };

      // Taller rows cover the viewport with fewer placeholders.
      expect(renderWithRowHeight(200)).toBeLessThan(renderWithRowHeight(50));
    });
  });

  describe('performance', () => {
    it('limits the initial trader row render batch during screen mount', () => {
      const { UNSAFE_getByType } = renderWithProvider(<TopTradersView />);

      const listProps = UNSAFE_getByType(FlatList).props;

      expect(listProps.initialNumToRender).toBe(6);
      expect(listProps.maxToRenderPerBatch).toBe(6);
    });

    it('keeps a stable renderItem reference across a parent re-render with unchanged trader props', async () => {
      // An inline `renderItem` closure would be re-created on every render,
      // defeating the `React.memo` on `TraderRow`. The memoized `renderTraderRow`
      // must keep a stable identity when nothing it depends on changes.
      //
      // Pull-to-refresh sets `refreshing` to true, forcing a parent re-render
      // while the trader data (and every renderItem dependency) stays unchanged.
      // Fake timers hold the view in that refreshing state so the re-render's
      // renderItem can be compared against the initial one.
      jest.useFakeTimers();
      mockRefresh.mockResolvedValue(undefined);
      const { UNSAFE_getByType } = renderWithProvider(<TopTradersView />);

      const renderItemBefore = UNSAFE_getByType(FlatList).props.renderItem;

      let refreshPromise: Promise<void> | undefined;
      act(() => {
        refreshPromise = screen
          .getByTestId(TopTradersViewSelectorsIDs.TRADER_LIST)
          .props.refreshControl.props.onRefresh();
      });

      const renderItemDuringRefresh =
        UNSAFE_getByType(FlatList).props.renderItem;

      expect(typeof renderItemBefore).toBe('function');
      expect(renderItemDuringRefresh).toBe(renderItemBefore);

      // Drain the artificial min-duration timer and let refresh settle so no
      // state update leaks outside `act`.
      await act(async () => {
        jest.runOnlyPendingTimers();
        await refreshPromise;
      });
      jest.useRealTimers();
    });
  });

  describe('trading signals setup intercept', () => {
    const followedTraders = fixtureTraders.map((trader) => ({
      ...trader,
      isFollowing: true,
    }));

    const runDeferredSetupAction = async () => {
      const setupCall = mockNavigate.mock.calls.find(
        ([route]) => route === Routes.SOCIAL.TRADING_SIGNALS_SETUP,
      );
      const onSetupComplete = setupCall?.[1]?.onSetupComplete;
      await act(async () => {
        onSetupComplete?.();
      });
    };

    it('follows and then opens the setup sheet when both channels are off', async () => {
      mockNotificationPreferences = channelsDisabledPreferences;

      renderWithProvider(<TopTradersView />);

      await act(async () => {
        fireEvent.press(screen.getAllByText('Follow')[0]);
      });

      expect(mockToggleFollow).toHaveBeenCalledTimes(1);
      expect(mockPlayErrorNotification).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.SOCIAL.TRADING_SIGNALS_SETUP,
        expect.objectContaining({ onSetupComplete: undefined }),
      );
    });

    it('follows and then opens the feature notifications gate when the master toggle is off', async () => {
      mockIsMasterNotificationsEnabled = false;

      renderWithProvider(<TopTradersView />);

      await act(async () => {
        fireEvent.press(screen.getAllByText('Follow')[0]);
      });

      expect(mockToggleFollow).toHaveBeenCalledTimes(1);
      expect(mockPlayErrorNotification).not.toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith(Routes.MODAL.ROOT_MODAL_FLOW, {
        screen: Routes.SHEET.FEATURE_NOTIFICATIONS_GATE,
        params: { feature: 'socialAI', autoDismiss: true },
      });
    });

    it('does not follow again when the setup sheet completes', async () => {
      mockNotificationPreferences = channelsDisabledPreferences;

      renderWithProvider(<TopTradersView />);

      await act(async () => {
        fireEvent.press(screen.getAllByText('Follow')[0]);
      });

      await runDeferredSetupAction();

      expect(mockToggleFollow).toHaveBeenCalledTimes(1);
    });

    it('keeps the trader unmuted when the bell intercept fires for an already-unmuted trader', async () => {
      mockNotificationPreferences = channelsDisabledPreferences;
      setTabResult(LANDING_TAB, { traders: followedTraders });
      mockIsTraderNotificationEnabled.mockImplementation(
        (traderId: string) => traderId === fixtureTraders[0].id,
      );

      renderWithProvider(<TopTradersView />);

      await act(async () => {
        fireEvent.press(screen.getByTestId('trader-row-mute-chip-trader-1'));
      });

      await runDeferredSetupAction();

      expect(mockToggleTraderNotification).not.toHaveBeenCalled();
    });

    it('unmutes the trader when the bell intercept fires for a muted trader', async () => {
      mockNotificationPreferences = {
        ...channelsDisabledPreferences,
        mutedTraderProfileIds: [fixtureTraders[0].id],
      };
      setTabResult(LANDING_TAB, { traders: followedTraders });
      mockIsTraderNotificationEnabled.mockReturnValue(false);

      renderWithProvider(<TopTradersView />);

      await act(async () => {
        fireEvent.press(screen.getByTestId('trader-row-mute-chip-trader-1'));
      });

      await runDeferredSetupAction();

      expect(mockToggleTraderNotification).toHaveBeenCalledWith(
        fixtureTraders[0].id,
      );
    });

    it('toggles mute normally when notifications are already enabled', async () => {
      setTabResult(LANDING_TAB, { traders: followedTraders });

      renderWithProvider(<TopTradersView />);

      await act(async () => {
        fireEvent.press(screen.getByTestId('trader-row-mute-chip-trader-1'));
      });

      expect(mockToggleTraderNotification).toHaveBeenCalledWith(
        fixtureTraders[0].id,
      );
      expect(mockPlayImpact).toHaveBeenCalledWith(ImpactMoment.FollowToggle);
      expect(mockPlayErrorNotification).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalledWith(
        Routes.SOCIAL.TRADING_SIGNALS_SETUP,
        expect.anything(),
      );
    });
  });

  describe('analytics', () => {
    it('fires Trader Leaderboard Screen Viewed once on mount with the active chain filter', () => {
      renderWithProvider(<TopTradersView />);
      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_TRADER_LEADERBOARD_SCREEN_VIEWED,
        expect.objectContaining({
          source: 'nav_tab',
          chain_filter: LANDING_TAB,
        }),
      );
    });

    it('fires Trader Leaderboard Chain Filter Changed when an option is selected', () => {
      renderWithProvider(<TopTradersView />);
      selectTypeFilter('perps');
      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_TRADER_LEADERBOARD_CHAIN_FILTER_CHANGED,
        expect.objectContaining({
          chain_filter: 'perps',
          previous_chain_filter: LANDING_TAB,
        }),
      );
    });

    it('triggers a selection haptic only when a different option is chosen', () => {
      renderWithProvider(<TopTradersView />);

      selectTypeFilter('perps');
      selectTypeFilter('perps');

      expect(mockPlaySelection).toHaveBeenCalledTimes(1);
    });

    it('fires Trader Leaderboard Trader Clicked with rank and chain filter on row press', () => {
      renderWithProvider(<TopTradersView />);
      fireEvent.press(screen.getByText('alpha.eth'));
      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_TRADER_LEADERBOARD_TRADER_CLICKED,
        expect.objectContaining({
          trader_address: fixtureTraders[0].address,
          trader_username: fixtureTraders[0].username,
          trader_rank: 1,
          chain_filter: LANDING_TAB,
        }),
      );
      expect(mockNavigate).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          source: 'leaderboard',
          traderAddress: fixtureTraders[0].address,
          traderRank: 1,
        }),
      );
    });
  });
});
