import { DEFAULT_SOCIAL_AI_PREFERENCES } from '@metamask/notification-services-controller/notification-services';
import type {
  Position,
  TraderProfileResponse,
} from '@metamask/social-controllers';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import Share from 'react-native-share';
import React from 'react';
import { AccessibilityInfo } from 'react-native';
import Routes from '../../../../constants/navigation/Routes';
import { ImpactMoment } from '../../../../util/haptics';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import type { SocialAIPreference } from '../NotificationPreferences/hooks';
import type { UseTraderPositionsResult } from './hooks/useTraderPositions';
import type { UseTraderProfileResult } from './hooks/useTraderProfile';
import TraderProfileView from './TraderProfileView';
import { TraderProfileViewSelectorsIDs } from './TraderProfileView.testIds';
import { SCROLLABLE_SCREEN_SAFE_AREA_EDGES } from '../shared/scrollableScreenSafeArea';
import { expectHeaderIncludesTopInset } from '../shared/scrollableScreenSafeArea.testUtils';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { createSocialOgImage } from '../navigation/socialOgImageService';

jest.mock('react-native-share', () => ({
  __esModule: true,
  default: {
    open: jest.fn(() => Promise.resolve({ success: true, message: '' })),
  },
}));

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
const mockToggleFollow = jest.fn();
const mockRefresh = jest.fn();
const mockRefetchPositions = jest.fn();
const mockPlayImpact = jest.fn().mockResolvedValue(undefined);
const mockPlaySelection = jest.fn().mockResolvedValue(undefined);
const mockPlayErrorNotification = jest.fn().mockResolvedValue(undefined);
const mockSocialFeedProps = jest.fn();

jest.mock('../terms/socialTermsAcceptance');

let mockHasSocialV1Access = false;
jest.mock('../../../../selectors/featureFlagController/socialV1', () => ({
  ...jest.requireActual('../../../../selectors/featureFlagController/socialV1'),
  selectHasSocialV1Access: () => mockHasSocialV1Access,
}));

const mockFollowSetupOptions = jest.fn();
jest.mock('../hooks/useFollowWithNotificationSetup', () => {
  const actual = jest.requireActual('../hooks/useFollowWithNotificationSetup');
  return {
    ...actual,
    useFollowWithNotificationSetup: (options: unknown) => {
      mockFollowSetupOptions(options);
      return actual.useFollowWithNotificationSetup(options);
    },
  };
});

jest.mock('../../../../util/haptics', () => ({
  ...jest.requireActual('../../../../util/haptics'),
  playImpact: (...args: unknown[]) => mockPlayImpact(...args),
  playSelection: (...args: unknown[]) => mockPlaySelection(...args),
  playErrorNotification: (...args: unknown[]) =>
    mockPlayErrorNotification(...args),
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

jest.mock('../../../UI/Bridge/hooks/useAssetMetadata/utils', () => ({
  getAssetImageUrl: () => 'https://example.com/token.png',
  toAssetId: (address: string, chainId: string) =>
    `${chainId}/erc20:${address}`,
}));

const mockTrack = jest.fn();
jest.mock('../analytics', () => {
  const actual = jest.requireActual('../analytics');
  return {
    ...actual,
    useSocialLeaderboardAnalytics: () => ({ track: mockTrack }),
  };
});

const mockSelectSocialLeaderboardPerpsEnabled = jest.fn(() => true);
jest.mock(
  '../../../../selectors/featureFlagController/socialLeaderboard',
  () => ({
    selectSocialLeaderboardEnabled: () => true,
    selectSocialLeaderboardPerpsEnabled: () =>
      mockSelectSocialLeaderboardPerpsEnabled(),
  }),
);

jest.mock('../navigation/socialOgImageService', () => ({
  createSocialOgImage: jest
    .fn()
    .mockResolvedValue(
      'https://social.dev-api.cx.metamask.io/api/v1/og-images/card.png?v=1',
    ),
  getSocialOgDefaultImageUrl: () =>
    'https://social.dev-api.cx.metamask.io/api/v1/og-images/default.jpg',
}));

let mockNotificationPreferences: SocialAIPreference = {
  ...DEFAULT_SOCIAL_AI_PREFERENCES,
  mutedTraderProfileIds: [
    ...DEFAULT_SOCIAL_AI_PREFERENCES.mutedTraderProfileIds,
  ],
};
let mockIsLoadingPreferences = false;
const mockSetPushNotificationsEnabled = jest.fn();
const mockSetInAppNotificationsEnabled = jest.fn();
const mockSetTxAmountLimit = jest.fn();
const mockToggleTraderNotification = jest.fn();
const mockIsTraderNotificationEnabled = jest.fn().mockReturnValue(true);
const mockHasNotificationPreferences = jest.fn(() => true);

jest.mock('../NotificationPreferences/hooks', () => ({
  ...jest.requireActual('../NotificationPreferences/hooks'),
  useNotificationPreferences: () => ({
    preferences: mockNotificationPreferences,
    hasNotificationPreferences: mockHasNotificationPreferences(),
    isLoading: mockIsLoadingPreferences,
    error: null,
    setPushNotificationsEnabled: mockSetPushNotificationsEnabled,
    setInAppNotificationsEnabled: mockSetInAppNotificationsEnabled,
    setTxAmountLimit: mockSetTxAmountLimit,
    toggleTraderNotification: mockToggleTraderNotification,
    isTraderNotificationEnabled: mockIsTraderNotificationEnabled,
  }),
}));

jest.mock('../../../../selectors/currencyRateController', () => ({
  selectCurrentCurrency: () => 'USD',
}));

let mockIsMasterNotificationsEnabled = true;
jest.mock('../../../../selectors/notifications', () => ({
  ...jest.requireActual('../../../../selectors/notifications'),
  selectIsMetamaskNotificationsEnabled: () => mockIsMasterNotificationsEnabled,
}));

jest.mock(
  '../../../../component-library/components/BottomSheets/BottomSheet',
  () => {
    const ReactActual = jest.requireActual('react');
    const { View } = jest.requireActual('react-native');
    return ReactActual.forwardRef(
      (
        props: {
          children?: React.ReactNode;
          onClose?: () => void;
          testID?: string;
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
  },
);

jest.mock(
  '../../../../component-library/components/BottomSheets/BottomSheet/BottomSheet',
  () => {
    const ReactActual = jest.requireActual('react');
    const { View } = jest.requireActual('react-native');
    return ReactActual.forwardRef(
      (
        props: {
          children?: React.ReactNode;
          onClose?: () => void;
          testID?: string;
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
  },
);

let mockRouteParams: {
  traderId: string;
  traderName?: string;
  traderAddress?: string;
  source?: string;
  traderRank?: number;
} = {
  traderId: 'trader-1',
  traderName: 'trader1',
  traderAddress: '0xabc',
  source: 'leaderboard',
  traderRank: 1,
};

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({ goBack: mockGoBack, navigate: mockNavigate }),
    useRoute: () => ({ params: mockRouteParams }),
  };
});

const fixtureProfile: TraderProfileResponse = {
  profile: {
    profileId: 'trader-1',
    address: '0xabc',
    allAddresses: ['0xabc'],
    name: 'trader1',
    imageUrl: 'https://example.com/avatar.png',
  },
  stats: {
    pnl30d: 20610,
    winRate30d: 0.92,
    roiPercent30d: 1.5,
    tradeCount30d: 48,
    pnl7d: 20610,
    winRate7d: 0.92,
    roiPercent7d: 1.5,
    tradeCount7d: 48,
  },
  perChainBreakdown: {
    perChainPnl: {},
    perChainRoi: {},
    perChainVolume: {},
    perChainPnl7d: {},
    perChainRoi7d: {},
    perChainVolume7d: {},
  },
  socialHandles: {},
  followerCount: 45,
  followingCount: 12,
  copytradedAllTime: {
    count: 0,
    volumeUSD: 0,
    distinctActors: 0,
  },
};

const fixtureOpenPositions: Position[] = [
  {
    positionId: 'starkbot-base',
    tokenSymbol: 'STARKBOT',
    tokenName: 'Starkbot',
    tokenAddress: '0x123',
    chain: 'base',
    positionAmount: 1500000000,
    boughtUsd: 1200,
    soldUsd: 0,
    realizedPnl: 0,
    costBasis: 1200,
    trades: [],
    lastTradeAt: Date.now(),
    currentValueUSD: 2259.96,
    pnlValueUsd: 1059.96,
    pnlPercent: 182,
  },
];

const fixturePerpOpenPosition: Position = {
  positionId: 'btc-hyperliquid-long',
  tokenSymbol: 'BTC',
  tokenName: 'Bitcoin',
  tokenAddress: 'BTC',
  chain: 'hyperliquid',
  positionAmount: 1,
  boughtUsd: 100000,
  soldUsd: 0,
  realizedPnl: 0,
  costBasis: 100000,
  trades: [],
  lastTradeAt: Date.now(),
  currentValueUSD: 125000,
  pnlValueUsd: 25000,
  pnlPercent: 25,
  perpPositionType: 'long',
  perpLeverage: 5,
};

const fixtureClosedPositions: Position[] = [
  {
    positionId: 'cult-eth',
    tokenSymbol: 'CULT',
    tokenName: 'Cult',
    tokenAddress: '0xc01t',
    chain: 'ethereum',
    positionAmount: 0,
    boughtUsd: 100,
    soldUsd: 300,
    realizedPnl: 200,
    costBasis: 100,
    trades: [],
    lastTradeAt: 1000,
    currentValueUSD: 0,
    pnlValueUsd: 200,
    pnlPercent: null,
  },
  {
    positionId: 'moonkin-sol',
    tokenSymbol: 'MOONKIN',
    tokenName: 'Moonkin',
    tokenAddress: '0xm00n',
    chain: 'solana',
    positionAmount: 0,
    boughtUsd: 100,
    soldUsd: 1000,
    realizedPnl: 900,
    costBasis: 100,
    trades: [],
    lastTradeAt: 3000,
    currentValueUSD: 0,
    pnlValueUsd: 900,
    pnlPercent: null,
  },
  {
    positionId: 'dope-base',
    tokenSymbol: 'DOPE',
    tokenName: 'Dope',
    tokenAddress: '0xd0pe',
    chain: 'base',
    positionAmount: 0,
    boughtUsd: 500,
    soldUsd: 500,
    realizedPnl: 0,
    costBasis: 500,
    trades: [],
    lastTradeAt: 2000,
    currentValueUSD: 0,
    pnlValueUsd: 0,
    pnlPercent: null,
  },
];

let mockProfileResult: UseTraderProfileResult = {
  profile: fixtureProfile,
  isLoading: false,
  error: null,
  isFollowing: false,
  toggleFollow: mockToggleFollow,
  refresh: mockRefresh,
};

let mockPositionsResult: UseTraderPositionsResult = {
  openPositions: fixtureOpenPositions,
  closedPositions: [],
  isLoadingOpen: false,
  isLoadingClosed: false,
  error: null,
  openError: null,
  closedError: null,
  refetch: mockRefetchPositions,
  refetchOpen: mockRefetchPositions,
};

jest.mock('./hooks', () => ({
  useTraderProfile: () => mockProfileResult,
  useTraderPositions: () => mockPositionsResult,
}));

const mockRefreshPosts = jest.fn().mockResolvedValue(undefined);
let mockPostsResult = {
  posts: [] as { id: string }[],
  rows: [] as never[],
  isLoading: false,
  isFetchingNextPage: false,
  hasNextPage: false,
  loadMore: jest.fn(),
  error: null as string | null,
  refresh: mockRefreshPosts,
};

jest.mock('../../../UI/SocialFeed/components/SocialFeed', () => {
  const ReactActual = jest.requireActual('react');
  const { View, Text } = jest.requireActual('react-native');
  const MockSocialFeed = (props: {
    emptyState?: React.ReactNode;
    refreshRef?: React.Ref<{ refresh: () => Promise<void> }>;
  }) => {
    mockSocialFeedProps(props);
    ReactActual.useImperativeHandle(props.refreshRef, () => ({
      refresh: mockPostsResult.refresh,
    }));
    return (
      <View>
        {mockPostsResult.posts.length > 0
          ? mockPostsResult.posts.map((post) => (
              <View key={post.id} testID={`trader-profile-post-${post.id}`}>
                <Text>{post.id}</Text>
              </View>
            ))
          : props.emptyState}
      </View>
    );
  };

  return {
    __esModule: true,
    default: MockSocialFeed,
  };
});

const channelsDisabledPreferences: SocialAIPreference = {
  ...DEFAULT_SOCIAL_AI_PREFERENCES,
  pushNotificationsEnabled: false,
  inAppNotificationsEnabled: false,
  mutedTraderProfileIds: [
    ...DEFAULT_SOCIAL_AI_PREFERENCES.mutedTraderProfileIds,
  ],
};

const openPositionsTab = () => {
  fireEvent.press(screen.getByTestId(TraderProfileViewSelectorsIDs.TAB_OPEN));
};

describe('TraderProfileView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .spyOn(AccessibilityInfo, 'isScreenReaderEnabled')
      .mockResolvedValue(false);
    mockProfileResult = {
      profile: fixtureProfile,
      isLoading: false,
      error: null,
      isFollowing: false,
      toggleFollow: mockToggleFollow,
      refresh: mockRefresh,
    };
    mockPositionsResult = {
      openPositions: fixtureOpenPositions,
      closedPositions: [],
      isLoadingOpen: false,
      isLoadingClosed: false,
      error: null,
      openError: null,
      closedError: null,
      refetch: mockRefetchPositions,
      refetchOpen: mockRefetchPositions,
    };
    mockPostsResult = {
      posts: [],
      rows: [],
      isLoading: false,
      isFetchingNextPage: false,
      hasNextPage: false,
      loadMore: jest.fn(),
      error: null,
      refresh: mockRefreshPosts,
    };
    mockRefresh.mockResolvedValue(undefined);
    mockRefreshPosts.mockResolvedValue(undefined);
    mockRefetchPositions.mockResolvedValue(undefined);
    mockToggleFollow.mockResolvedValue(undefined);
    mockHasSocialV1Access = false;
    mockNotificationPreferences = {
      ...DEFAULT_SOCIAL_AI_PREFERENCES,
      mutedTraderProfileIds: [
        ...DEFAULT_SOCIAL_AI_PREFERENCES.mutedTraderProfileIds,
      ],
    };
    mockHasNotificationPreferences.mockReturnValue(true);
    mockIsLoadingPreferences = false;
    mockIsMasterNotificationsEnabled = true;
    mockIsTraderNotificationEnabled.mockReturnValue(true);
    mockSelectSocialLeaderboardPerpsEnabled.mockReturnValue(true);
    mockRouteParams = {
      traderId: 'trader-1',
      traderName: 'trader1',
      traderAddress: '0xabc',
      source: 'leaderboard',
      traderRank: 1,
    };
  });

  it('renders the container', () => {
    renderWithProvider(<TraderProfileView />);
    expect(
      screen.getByTestId(TraderProfileViewSelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();
  });

  it('shares the trader profile deeplink from the header', async () => {
    renderWithProvider(<TraderProfileView />);

    fireEvent.press(
      screen.getByTestId(TraderProfileViewSelectorsIDs.SHARE_BUTTON),
    );

    await waitFor(() => {
      expect(Share.open).toHaveBeenCalledWith({
        url: 'https://link.metamask.io/social/profile?traderId=trader-1&share=1',
        failOnCancel: false,
      });
    });
    expect(mockPlaySelection).toHaveBeenCalledTimes(1);
    expect(
      screen.getByTestId(TraderProfileViewSelectorsIDs.SHARE_BUTTON),
    ).toHaveProp('accessibilityLabel', 'Share profile');
  });

  it('shows a spinner in place of the share button until the share sheet opens', async () => {
    let finishCard: (url: string) => void = () => undefined;
    (createSocialOgImage as jest.Mock).mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          finishCard = resolve;
        }),
    );
    renderWithProvider(<TraderProfileView />);

    fireEvent.press(
      screen.getByTestId(TraderProfileViewSelectorsIDs.SHARE_BUTTON),
    );

    expect(
      await screen.findByTestId(TraderProfileViewSelectorsIDs.SHARE_SPINNER),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(TraderProfileViewSelectorsIDs.SHARE_BUTTON),
    ).not.toBeOnTheScreen();
    expect(Share.open).not.toHaveBeenCalled();

    finishCard(
      'https://social.dev-api.cx.metamask.io/api/v1/og-images/card.png?v=3',
    );

    expect(
      await screen.findByTestId(TraderProfileViewSelectorsIDs.SHARE_BUTTON),
    ).toBeOnTheScreen();
    expect(Share.open).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByTestId(TraderProfileViewSelectorsIDs.SHARE_SPINNER),
    ).not.toBeOnTheScreen();
  });

  describe('safe area layout', () => {
    it('excludes bottom safe area so the scroll list extends to the screen edge', () => {
      renderWithProvider(<TraderProfileView />);

      expect(
        screen.getByTestId(TraderProfileViewSelectorsIDs.CONTAINER).props.edges,
      ).toEqual(SCROLLABLE_SCREEN_SAFE_AREA_EDGES);
    });

    it('keeps the top inset on the header to prevent layout shift on push', () => {
      renderWithProvider(<TraderProfileView />);

      expectHeaderIncludesTopInset(
        screen.getByTestId(TraderProfileViewSelectorsIDs.HEADER),
      );
    });
  });

  it('displays the trader name in the profile header and compact nav header', () => {
    renderWithProvider(<TraderProfileView />);
    expect(
      within(
        screen.getByTestId(TraderProfileViewSelectorsIDs.PROFILE_HEADER),
      ).getByText('trader1'),
    ).toBeOnTheScreen();
    expect(
      within(
        screen.getByTestId(
          TraderProfileViewSelectorsIDs.HEADER_COMPACT_IDENTITY,
        ),
      ).getByText('trader1'),
    ).toBeOnTheScreen();
  });

  it('omits win rate and PnL from the compact nav header', () => {
    renderWithProvider(<TraderProfileView />);

    const header = screen.getByTestId(TraderProfileViewSelectorsIDs.HEADER);

    expect(
      within(header).queryByTestId(
        TraderProfileViewSelectorsIDs.HEADER_COMPACT_WIN_RATE,
      ),
    ).toBeNull();
    expect(
      within(header).queryByTestId(
        TraderProfileViewSelectorsIDs.HEADER_COMPACT_PNL,
      ),
    ).toBeNull();
  });

  it('calls goBack when the back button is pressed', () => {
    renderWithProvider(<TraderProfileView />);
    fireEvent.press(
      screen.getByTestId(TraderProfileViewSelectorsIDs.BACK_BUTTON),
    );
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('does not render a follower count', () => {
    renderWithProvider(<TraderProfileView />);
    expect(screen.queryByText(/follower/i)).toBeNull();
  });

  it('renders the win rate stat', () => {
    renderWithProvider(<TraderProfileView />);
    expect(
      within(
        screen.getByTestId(TraderProfileViewSelectorsIDs.STATS_ROW),
      ).getByText('92%'),
    ).toBeOnTheScreen();
  });

  it('renders the Follow button when not following', () => {
    renderWithProvider(<TraderProfileView />);
    expect(screen.getByText('Follow')).toBeOnTheScreen();
  });

  it('renders the Following button when following', () => {
    mockProfileResult.isFollowing = true;
    renderWithProvider(<TraderProfileView />);
    expect(screen.getByText('Following')).toBeOnTheScreen();
  });

  it('asks for the Social terms and a social profile before following in Social V1', () => {
    mockHasSocialV1Access = true;

    renderWithProvider(<TraderProfileView />);

    expect(mockFollowSetupOptions).toHaveBeenLastCalledWith({
      requireSocialTerms: true,
      requireSocialProfile: true,
      screenName: 'trader_profile',
    });
  });

  it('follows without the Social gates outside Social V1', () => {
    renderWithProvider(<TraderProfileView />);

    expect(mockFollowSetupOptions).toHaveBeenLastCalledWith({
      requireSocialTerms: false,
      requireSocialProfile: false,
      screenName: 'trader_profile',
    });
  });

  it('calls toggleFollow when the follow button is pressed', async () => {
    renderWithProvider(<TraderProfileView />);
    await act(async () => {
      fireEvent.press(screen.getByTestId('trader-profile-follow-button'));
    });
    expect(mockToggleFollow).toHaveBeenCalledTimes(1);
  });

  const runDeferredSetupAction = async () => {
    const setupCall = mockNavigate.mock.calls.find(
      ([route]) => route === Routes.SOCIAL.TRADING_SIGNALS_SETUP,
    );
    const onSetupComplete = setupCall?.[1]?.onSetupComplete;
    await act(async () => {
      onSetupComplete?.();
    });
  };

  it('navigates to the trading signals setup sheet when following with both channels off', async () => {
    mockNotificationPreferences = {
      ...DEFAULT_SOCIAL_AI_PREFERENCES,
      pushNotificationsEnabled: false,
      inAppNotificationsEnabled: false,
      mutedTraderProfileIds: [
        ...DEFAULT_SOCIAL_AI_PREFERENCES.mutedTraderProfileIds,
      ],
    };

    renderWithProvider(<TraderProfileView />);

    await act(async () => {
      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.FOLLOW_BUTTON),
      );
    });

    expect(mockToggleFollow).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.SOCIAL.TRADING_SIGNALS_SETUP,
      expect.objectContaining({ onSetupComplete: undefined }),
    );
    expect(mockPlayErrorNotification).toHaveBeenCalledTimes(1);
  });

  it('navigates to the feature notifications gate when following with the master toggle off', async () => {
    mockIsMasterNotificationsEnabled = false;

    renderWithProvider(<TraderProfileView />);

    await act(async () => {
      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.FOLLOW_BUTTON),
      );
    });

    expect(mockToggleFollow).toHaveBeenCalledTimes(1);
    expect(mockPlayErrorNotification).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith(Routes.MODAL.ROOT_MODAL_FLOW, {
      screen: Routes.SHEET.FEATURE_NOTIFICATIONS_GATE,
      params: { feature: 'socialAI', autoDismiss: true },
    });
  });

  it('follows immediately without a haptic when a channel is already enabled', async () => {
    renderWithProvider(<TraderProfileView />);

    await act(async () => {
      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.FOLLOW_BUTTON),
      );
    });

    expect(mockToggleFollow).toHaveBeenCalledTimes(1);
    expect(mockPlayErrorNotification).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalledWith(
      Routes.SOCIAL.TRADING_SIGNALS_SETUP,
      expect.anything(),
    );
  });

  it('does not follow again when the setup sheet completes', async () => {
    mockNotificationPreferences = channelsDisabledPreferences;

    renderWithProvider(<TraderProfileView />);

    await act(async () => {
      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.FOLLOW_BUTTON),
      );
    });

    await runDeferredSetupAction();

    expect(mockToggleFollow).toHaveBeenCalledTimes(1);
  });

  it('navigates to the setup sheet instead of toggling mute when both channels are off', async () => {
    mockProfileResult.isFollowing = true;
    mockNotificationPreferences = {
      ...DEFAULT_SOCIAL_AI_PREFERENCES,
      pushNotificationsEnabled: false,
      inAppNotificationsEnabled: false,
      mutedTraderProfileIds: ['trader-1'],
    };
    mockIsTraderNotificationEnabled.mockReturnValue(false);

    renderWithProvider(<TraderProfileView />);

    await act(async () => {
      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.MUTE_CHIP),
      );
    });

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.SOCIAL.TRADING_SIGNALS_SETUP,
      expect.objectContaining({ onSetupComplete: expect.any(Function) }),
    );
    expect(mockToggleTraderNotification).not.toHaveBeenCalled();
    expect(mockPlayErrorNotification).toHaveBeenCalledTimes(1);
  });

  it('keeps the trader unmuted when the bell intercept fires for an already-unmuted trader', async () => {
    mockProfileResult.isFollowing = true;
    mockNotificationPreferences = channelsDisabledPreferences;
    mockIsTraderNotificationEnabled.mockReturnValue(true);

    renderWithProvider(<TraderProfileView />);

    await act(async () => {
      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.MUTE_CHIP),
      );
    });

    await runDeferredSetupAction();

    expect(mockToggleTraderNotification).not.toHaveBeenCalled();
  });

  it('unmutes the trader when the bell intercept fires for a muted trader', async () => {
    mockProfileResult.isFollowing = true;
    mockNotificationPreferences = {
      ...channelsDisabledPreferences,
      mutedTraderProfileIds: ['trader-1'],
    };
    mockIsTraderNotificationEnabled.mockReturnValue(false);

    renderWithProvider(<TraderProfileView />);

    await act(async () => {
      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.MUTE_CHIP),
      );
    });

    await runDeferredSetupAction();

    expect(mockToggleTraderNotification).toHaveBeenCalledTimes(1);
  });

  it('toggles mute normally when notifications are already enabled', async () => {
    mockProfileResult.isFollowing = true;

    renderWithProvider(<TraderProfileView />);

    await act(async () => {
      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.MUTE_CHIP),
      );
    });

    expect(mockToggleTraderNotification).toHaveBeenCalledTimes(1);
    expect(mockPlayImpact).toHaveBeenCalledWith(ImpactMoment.FollowToggle);
    expect(mockPlayErrorNotification).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalledWith(
      Routes.SOCIAL.TRADING_SIGNALS_SETUP,
      expect.anything(),
    );
  });

  it('renders open positions', () => {
    renderWithProvider(<TraderProfileView />);
    openPositionsTab();

    expect(screen.getByText('STARKBOT')).toBeOnTheScreen();
    expect(screen.getByText('$2,259.96')).toBeOnTheScreen();
  });

  it('does not render perp positions when social leaderboard perps are disabled', () => {
    mockSelectSocialLeaderboardPerpsEnabled.mockReturnValue(false);
    mockPositionsResult.openPositions = [
      ...fixtureOpenPositions,
      fixturePerpOpenPosition,
    ];

    renderWithProvider(<TraderProfileView />);
    openPositionsTab();

    expect(screen.getByText('STARKBOT')).toBeOnTheScreen();
    expect(screen.queryByText('BTC')).not.toBeOnTheScreen();
  });

  it('does not navigate when a flagged position is pressed', () => {
    const flaggedPosition = {
      ...fixtureOpenPositions[0],
      flags: ['insider'],
    };
    mockPositionsResult.openPositions = [flaggedPosition];

    renderWithProvider(<TraderProfileView />);
    openPositionsTab();

    fireEvent.press(screen.getByTestId('position-row-STARKBOT'));

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(
      screen.getByTestId('position-row-flag-label-STARKBOT'),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId('position-row-STARKBOT').props.accessibilityRole,
    ).toBeUndefined();
  });

  it('navigates to the trader position view when a position is pressed', () => {
    renderWithProvider(<TraderProfileView />);
    openPositionsTab();

    fireEvent.press(screen.getByTestId('position-row-STARKBOT'));

    expect(mockNavigate).toHaveBeenCalledWith(Routes.SOCIAL.POSITION, {
      traderId: 'trader-1',
      traderName: 'trader1',
      traderImageUrl: 'https://example.com/avatar.png',
      traderAddress: '0xabc',
      tokenSymbol: fixtureOpenPositions[0].tokenSymbol,
      position: fixtureOpenPositions[0],
      source: 'profile_position',
      originalEntryPoint: 'leaderboard',
      isClosed: false,
    });
  });

  it('tracks Trader Profile Position Clicked with perps_market for a perp row', () => {
    mockPositionsResult.openPositions = [
      ...fixtureOpenPositions,
      fixturePerpOpenPosition,
    ];

    renderWithProvider(<TraderProfileView />);
    openPositionsTab();

    fireEvent.press(screen.getByTestId('position-row-BTC'));

    expect(mockTrack).toHaveBeenCalledWith(
      MetaMetricsEvents.SOCIAL_TRADER_PROFILE_POSITION_CLICKED,
      expect.objectContaining({
        trader_address: '0xabc',
        asset_name: 'BTC',
        chain_name: 'hyperliquid',
        perps_market: 'BTC',
        is_open: true,
      }),
    );
  });

  it('shows empty state when no positions', () => {
    mockPositionsResult.openPositions = [];
    renderWithProvider(<TraderProfileView />);
    openPositionsTab();

    expect(screen.getByText('No open positions')).toBeOnTheScreen();
  });

  it('switches to closed tab', () => {
    renderWithProvider(<TraderProfileView />);
    fireEvent.press(screen.getByTestId('trader-profile-tab-closed'));
    expect(screen.getByText('No closed positions')).toBeOnTheScreen();
  });

  it('defaults to Open and shows the same posts empty state as my profile', () => {
    renderWithProvider(<TraderProfileView />);

    expect(screen.getByTestId('position-row-STARKBOT')).toBeOnTheScreen();
    expect(screen.queryByText('No posts yet')).not.toBeOnTheScreen();

    fireEvent.press(
      screen.getByTestId(TraderProfileViewSelectorsIDs.TAB_POSTS),
    );

    expect(screen.getByText('No posts yet')).toBeOnTheScreen();
    expect(mockSocialFeedProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        scope: 'all',
        profileId: 'trader-1',
        commentedOnly: true,
        location: 'trader_profile',
        realtime: true,
      }),
    );
    expect(mockSocialFeedProps.mock.lastCall?.[0].filterPost).toBeUndefined();
  });

  it('renders trader posts on the Posts tab', () => {
    mockPostsResult.posts = [{ id: 'post-1' }];
    renderWithProvider(<TraderProfileView />);
    fireEvent.press(
      screen.getByTestId(TraderProfileViewSelectorsIDs.TAB_POSTS),
    );

    expect(screen.getByText('post-1')).toBeOnTheScreen();
    expect(screen.queryByText('No posts yet')).not.toBeOnTheScreen();
  });

  it('renders skeleton placeholders when profile is loading', () => {
    mockProfileResult.isLoading = true;
    mockProfileResult.profile = null;
    renderWithProvider(<TraderProfileView />);
    expect(
      screen.getByTestId(TraderProfileViewSelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(TraderProfileViewSelectorsIDs.HEADER),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(TraderProfileViewSelectorsIDs.PROFILE_HEADER),
    ).not.toBeOnTheScreen();
  });

  it('renders position skeletons when positions are loading', () => {
    mockPositionsResult.openPositions = [];
    mockPositionsResult.isLoadingOpen = true;
    renderWithProvider(<TraderProfileView />);
    openPositionsTab();

    expect(screen.queryByText('STARKBOT')).not.toBeOnTheScreen();
  });

  it('keeps cached positions visible during background refetch', () => {
    mockPositionsResult.isLoadingOpen = true;
    renderWithProvider(<TraderProfileView />);
    openPositionsTab();

    expect(screen.getByText('STARKBOT')).toBeOnTheScreen();
    expect(
      screen.getByTestId(TraderProfileViewSelectorsIDs.SORT_BUTTON),
    ).toBeOnTheScreen();
  });

  it('renders closed position skeletons when closed tab is loading', () => {
    mockPositionsResult.closedPositions = [];
    mockPositionsResult.isLoadingClosed = true;
    renderWithProvider(<TraderProfileView />);
    fireEvent.press(
      screen.getByTestId(TraderProfileViewSelectorsIDs.TAB_CLOSED),
    );
    expect(screen.queryByText('No closed positions')).not.toBeOnTheScreen();
  });

  describe('pull-to-refresh', () => {
    it('calls both profile refresh and positions refetch when pulled', async () => {
      const screenReader = jest
        .spyOn(AccessibilityInfo, 'isScreenReaderEnabled')
        .mockResolvedValue(true);
      try {
        renderWithProvider(<TraderProfileView />);

        const control = () =>
          screen.getByTestId(TraderProfileViewSelectorsIDs.SCROLL).props
            .refreshControl.props;
        await waitFor(() => {
          expect(control().enabled).not.toBe(false);
        });

        await act(async () => {
          control().onRefresh();
        });

        expect(mockRefresh).toHaveBeenCalledTimes(1);
        expect(mockRefetchPositions).toHaveBeenCalledTimes(1);
        expect(mockRefreshPosts).not.toHaveBeenCalled();

        fireEvent.press(
          screen.getByTestId(TraderProfileViewSelectorsIDs.TAB_POSTS),
        );
        await act(async () => {
          control().onRefresh();
        });

        expect(mockRefreshPosts).toHaveBeenCalledTimes(1);
      } finally {
        screenReader.mockRestore();
      }
    });
  });

  it('keeps cached profile visible during background refetch', () => {
    mockProfileResult.isLoading = true;
    renderWithProvider(<TraderProfileView />);
    expect(
      screen.getByTestId(TraderProfileViewSelectorsIDs.HEADER),
    ).toBeOnTheScreen();
    expect(screen.getByText('Follow')).toBeOnTheScreen();
  });

  it('title section onLayout sets header height for scroll animation', () => {
    renderWithProvider(<TraderProfileView />);

    const titleSectionWrapper = screen.getByTestId(
      TraderProfileViewSelectorsIDs.TITLE_SECTION_WRAPPER,
    );
    fireEvent(titleSectionWrapper, 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 100, height: 80 } },
    });

    expect(titleSectionWrapper).toBeOnTheScreen();
    expect(
      screen.getByTestId(TraderProfileViewSelectorsIDs.HEADER),
    ).toBeOnTheScreen();
  });

  it('does not render profile header when profile is null and not loading', () => {
    mockProfileResult.profile = null;
    renderWithProvider(<TraderProfileView />);
    expect(
      screen.getByTestId(TraderProfileViewSelectorsIDs.HEADER),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(TraderProfileViewSelectorsIDs.PROFILE_HEADER),
    ).not.toBeOnTheScreen();
  });

  describe('error state', () => {
    beforeEach(() => {
      mockProfileResult.profile = null;
      mockProfileResult.isLoading = false;
      mockProfileResult.error = 'Network request failed';
    });

    it('shows the error banner instead of skeleton when profile fetch fails', () => {
      renderWithProvider(<TraderProfileView />);
      expect(
        screen.getByTestId(TraderProfileViewSelectorsIDs.ERROR_BANNER),
      ).toBeOnTheScreen();
    });

    it('displays the error message text', () => {
      renderWithProvider(<TraderProfileView />);
      expect(screen.getByText("Couldn't load profile")).toBeOnTheScreen();
    });

    it('displays the retry button', () => {
      renderWithProvider(<TraderProfileView />);
      expect(screen.getByText('Retry')).toBeOnTheScreen();
    });

    it('calls refresh when the retry button is pressed', () => {
      renderWithProvider(<TraderProfileView />);
      fireEvent.press(screen.getByText('Retry'));
      expect(mockRefresh).toHaveBeenCalledTimes(1);
    });

    it('does not show skeleton when error is present', () => {
      renderWithProvider(<TraderProfileView />);
      expect(
        screen.getByTestId(TraderProfileViewSelectorsIDs.HEADER),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(TraderProfileViewSelectorsIDs.PROFILE_HEADER),
      ).not.toBeOnTheScreen();
      expect(screen.queryByText('Follow')).not.toBeOnTheScreen();
    });

    it('does not show error banner while still loading', () => {
      mockProfileResult.isLoading = true;
      renderWithProvider(<TraderProfileView />);
      expect(
        screen.queryByTestId(TraderProfileViewSelectorsIDs.ERROR_BANNER),
      ).not.toBeOnTheScreen();
    });

    it('does not show error banner when profile loaded successfully', () => {
      mockProfileResult.profile = fixtureProfile;
      mockProfileResult.error = 'stale error';
      renderWithProvider(<TraderProfileView />);
      expect(
        screen.queryByTestId(TraderProfileViewSelectorsIDs.ERROR_BANNER),
      ).not.toBeOnTheScreen();
      expect(
        screen.getByTestId(TraderProfileViewSelectorsIDs.PROFILE_HEADER),
      ).toBeOnTheScreen();
    });
  });

  describe('source param fallback', () => {
    it('defaults source to deep_link when source param is absent', () => {
      mockRouteParams = {
        traderId: 'trader-1',
        traderName: 'trader1',
        traderAddress: '0xabc',
        traderRank: 1,
      };
      renderWithProvider(<TraderProfileView />);
      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_TRADER_PROFILE_SCREEN_VIEWED,
        expect.objectContaining({ source: 'deep_link' }),
      );
    });
  });

  describe('traderAddress fallback', () => {
    it('falls back to profile address when traderAddress route param is absent', () => {
      mockRouteParams = {
        traderId: 'trader-1',
        traderName: 'trader1',
        source: 'leaderboard',
        traderRank: 1,
      };
      renderWithProvider(<TraderProfileView />);
      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_TRADER_PROFILE_SCREEN_VIEWED,
        expect.objectContaining({ trader_address: '0xabc' }),
      );
    });

    it('does not track tab change when traderAddress is absent and profile has no address', () => {
      mockRouteParams = { traderId: 'trader-1', traderName: 'trader1' };
      mockProfileResult = {
        ...mockProfileResult,
        profile: {
          ...fixtureProfile,
          profile: { ...fixtureProfile.profile, address: '' },
        },
      };
      renderWithProvider(<TraderProfileView />);

      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.TAB_CLOSED),
      );

      expect(mockTrack).not.toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_TRADER_PROFILE_TAB_CHANGED,
        expect.anything(),
      );
    });
  });

  describe('analytics', () => {
    it('fires Trader Profile Screen Viewed once profile resolves with route source/rank', () => {
      renderWithProvider(<TraderProfileView />);
      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_TRADER_PROFILE_SCREEN_VIEWED,
        expect.objectContaining({
          trader_address: '0xabc',
          trader_username: 'trader1',
          source: 'leaderboard',
          is_following: false,
          trader_rank: 1,
        }),
      );
    });

    it('forwards an analyticsContext when the follow button is pressed', () => {
      renderWithProvider(<TraderProfileView />);
      fireEvent.press(screen.getByTestId('trader-profile-follow-button'));
      expect(mockToggleFollow).toHaveBeenCalledWith(
        expect.objectContaining({
          source: 'trader_profile',
          traderAddress: '0xabc',
          traderUsername: 'trader1',
          traderAvatarUri: fixtureProfile.profile.imageUrl,
        }),
      );
    });
  });

  describe('sort button', () => {
    it('renders with default Recent label on the Open tab', () => {
      renderWithProvider(<TraderProfileView />);
      openPositionsTab();

      expect(
        screen.getByTestId(TraderProfileViewSelectorsIDs.SORT_BUTTON),
      ).toBeOnTheScreen();
      expect(screen.getByText('Recent')).toBeOnTheScreen();
    });

    it('cycles Open tab sort Recent -> Value -> P&L % -> Recent on consecutive taps', () => {
      renderWithProvider(<TraderProfileView />);
      openPositionsTab();

      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.SORT_BUTTON),
      );
      expect(screen.getByText('Value')).toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.SORT_BUTTON),
      );
      expect(screen.getByText('P&L %')).toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.SORT_BUTTON),
      );
      expect(screen.getByText('Recent')).toBeOnTheScreen();
    });

    it('defaults Closed tab sort to Recent and cycles Recent -> Top Trades -> P&L % -> Recent', () => {
      mockPositionsResult.closedPositions = fixtureClosedPositions;
      renderWithProvider(<TraderProfileView />);
      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.TAB_CLOSED),
      );

      expect(screen.getByText('Recent')).toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.SORT_BUTTON),
      );
      expect(screen.getByText('Top Trades')).toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.SORT_BUTTON),
      );
      expect(screen.getByText('P&L %')).toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.SORT_BUTTON),
      );
      expect(screen.getByText('Recent')).toBeOnTheScreen();
    });

    it('preserves independent sort state when switching between tabs', () => {
      mockPositionsResult.closedPositions = fixtureClosedPositions;
      renderWithProvider(<TraderProfileView />);
      openPositionsTab();
      mockPlaySelection.mockClear();

      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.SORT_BUTTON),
      );
      expect(screen.getByText('Value')).toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.TAB_CLOSED),
      );
      expect(screen.getByText('Recent')).toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.SORT_BUTTON),
      );
      expect(screen.getByText('Top Trades')).toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.TAB_OPEN),
      );
      expect(screen.getByText('Value')).toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.TAB_CLOSED),
      );
      expect(screen.getByText('Top Trades')).toBeOnTheScreen();
      expect(mockPlaySelection).toHaveBeenCalledTimes(5);
    });

    it('triggers a haptic on each sort tap', () => {
      renderWithProvider(<TraderProfileView />);
      openPositionsTab();
      mockPlaySelection.mockClear();

      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.SORT_BUTTON),
      );
      fireEvent.press(
        screen.getByTestId(TraderProfileViewSelectorsIDs.SORT_BUTTON),
      );

      expect(mockPlaySelection).toHaveBeenCalledTimes(2);
    });

    it('hides the sort button when positions list is empty', () => {
      mockPositionsResult.openPositions = [];
      renderWithProvider(<TraderProfileView />);
      openPositionsTab();

      expect(
        screen.queryByTestId(TraderProfileViewSelectorsIDs.SORT_BUTTON),
      ).not.toBeOnTheScreen();
    });

    it('hides the sort button when positions are loading with no cached data', () => {
      mockPositionsResult.openPositions = [];
      mockPositionsResult.isLoadingOpen = true;
      renderWithProvider(<TraderProfileView />);
      openPositionsTab();

      expect(
        screen.queryByTestId(TraderProfileViewSelectorsIDs.SORT_BUTTON),
      ).not.toBeOnTheScreen();
    });
  });

  describe('headline PnL (7d sum across all chains incl. hyperliquid)', () => {
    it('sums perChainPnl7d across every chain, including hyperliquid', () => {
      mockProfileResult.profile = {
        ...fixtureProfile,
        stats: { ...fixtureProfile.stats, pnl7d: 999999 },
        perChainBreakdown: {
          perChainPnl: {},
          perChainRoi: {},
          perChainVolume: {},
          perChainPnl7d: {
            base: 50_000,
            solana: 30_000,
            ethereum: 20_000,
            hyperliquid: 900_000,
          },
        },
      };

      renderWithProvider(<TraderProfileView />);

      // Sum is 1,000,000 — hyperliquid is included; rendered with the full
      // no-decimals formatter: 1,000,000 → +$1,000,000
      expect(
        within(
          screen.getByTestId(TraderProfileViewSelectorsIDs.STATS_ROW),
        ).getByText('+$1,000,000'),
      ).toBeOnTheScreen();
      // And the trader's global pnl7d (999,999) is NOT what we display
      expect(screen.queryByText('+$999,999')).not.toBeOnTheScreen();
    });

    it('shows the Hyperliquid PnL for a perps-only trader (regression: was 0)', () => {
      mockProfileResult.profile = {
        ...fixtureProfile,
        // Global pnl7d is 0 for a perps-only trader; the real PnL lives in the
        // per-chain hyperliquid breakdown.
        stats: { ...fixtureProfile.stats, pnl7d: 0 },
        perChainBreakdown: {
          perChainPnl: {},
          perChainRoi: {},
          perChainVolume: {},
          perChainPnl7d: { hyperliquid: 1_474_000 },
        },
      };

      renderWithProvider(<TraderProfileView />);

      // 1,474,000 rendered with the full no-decimals formatter → +$1,474,000
      expect(
        within(
          screen.getByTestId(TraderProfileViewSelectorsIDs.STATS_ROW),
        ).getByText('+$1,474,000'),
      ).toBeOnTheScreen();
      expect(screen.queryByText('$0')).not.toBeOnTheScreen();
    });

    it('sums negative per-chain values (incl. hyperliquid) into a negative total', () => {
      mockProfileResult.profile = {
        ...fixtureProfile,
        stats: { ...fixtureProfile.stats, pnl7d: 12_345 },
        perChainBreakdown: {
          perChainPnl: {},
          perChainRoi: {},
          perChainVolume: {},
          perChainPnl7d: {
            base: -1_000,
            solana: -2_500,
            ethereum: 500,
            hyperliquid: -50_000,
          },
        },
      };

      renderWithProvider(<TraderProfileView />);

      // -1000 + -2500 + 500 + -50000 = -53000 (hyperliquid included);
      // rendered with the full no-decimals formatter: -53,000 → -$53,000
      expect(
        within(
          screen.getByTestId(TraderProfileViewSelectorsIDs.STATS_ROW),
        ).getByText('-$53,000'),
      ).toBeOnTheScreen();
    });

    it('treats a missing chain entry as 0', () => {
      mockProfileResult.profile = {
        ...fixtureProfile,
        stats: { ...fixtureProfile.stats, pnl7d: 999 },
        perChainBreakdown: {
          perChainPnl: {},
          perChainRoi: {},
          perChainVolume: {},
          perChainPnl7d: { base: 7_500 }, // solana, ethereum, hyperliquid absent
        },
      };

      renderWithProvider(<TraderProfileView />);

      expect(
        within(
          screen.getByTestId(TraderProfileViewSelectorsIDs.STATS_ROW),
        ).getByText('+$7,500'),
      ).toBeOnTheScreen();
    });

    it('falls back to the global stats.pnl7d when perChainPnl7d is empty', () => {
      mockProfileResult.profile = {
        ...fixtureProfile,
        stats: { ...fixtureProfile.stats, pnl7d: 20_610 },
        perChainBreakdown: {
          perChainPnl: {},
          perChainRoi: {},
          perChainVolume: {},
          perChainPnl7d: {},
        },
      };

      renderWithProvider(<TraderProfileView />);

      expect(
        within(
          screen.getByTestId(TraderProfileViewSelectorsIDs.STATS_ROW),
        ).getByText('+$20,610'),
      ).toBeOnTheScreen();
    });

    it('excludes Hyperliquid from headline PnL when social leaderboard perps are disabled', () => {
      mockSelectSocialLeaderboardPerpsEnabled.mockReturnValue(false);
      mockProfileResult.profile = {
        ...fixtureProfile,
        stats: { ...fixtureProfile.stats, pnl7d: 999999 },
        perChainBreakdown: {
          perChainPnl: {},
          perChainRoi: {},
          perChainVolume: {},
          perChainPnl7d: {
            base: 50_000,
            solana: 30_000,
            ethereum: 20_000,
            hyperliquid: 900_000,
          },
        },
      };

      renderWithProvider(<TraderProfileView />);

      expect(
        within(
          screen.getByTestId(TraderProfileViewSelectorsIDs.STATS_ROW),
        ).getByText('+$100,000'),
      ).toBeOnTheScreen();
      expect(screen.queryByText('+$1,000,000')).not.toBeOnTheScreen();
    });
  });

  it('opens the stats sheet when the headline stats row is pressed', () => {
    renderWithProvider(<TraderProfileView />);

    fireEvent.press(
      screen.getByTestId(TraderProfileViewSelectorsIDs.STATS_ROW),
    );

    expect(screen.getByTestId('trader-stats-sheet')).toBeOnTheScreen();
  });
});
