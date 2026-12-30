/**
 * Component-view tests for Social V1 copy trade.
 *
 * Presses the live-feed Copy trade button through real Redux (eligibility,
 * compliance flag) and Engine.controllerMessenger (feed + OFAC check).
 * No hook or selector mocks.
 *
 * Run with:
 * yarn jest -c jest.config.view.js app/components/Views/SocialLeaderboard/SocialV1View/SocialV1View.view.test.tsx --runInBand --silent --coverage=false
 */
import '../../../../../tests/component-view/mocks';

import React from 'react';
import { Pressable, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import NetInfo from '@react-native-community/netinfo';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import type NetInfoMock from '../../../../__mocks__/@react-native-community/netinfo';
import Engine from '../../../../core/Engine';
import Routes from '../../../../constants/navigation/Routes';
import { AccessRestrictedModalSelectorsIDs } from '../../../UI/Compliance/AccessRestrictedModal/AccessRestrictedModal.testIds';
import {
  clearLeaderboardApiMock,
  setupLeaderboardApiMock,
} from '../../../../../tests/component-view/api-mocking/socialLeaderboard';
import {
  createRouteNameAndParamsProbe,
  findRouteParams,
  getRouteProbeTestId,
  renderScreenWithRoutes,
} from '../../../../../tests/component-view/render';
import {
  SOCIAL_ONBOARDING_AB_KEY,
  SocialOnboardingVariant,
} from '../ProfileOnboarding/abTestConfig';
import { SocialEvent } from '../analytics/socialEvents';
import {
  CV_SOCIAL_PROFILE,
  initialStateSocialLeaderboard,
} from '../../../../../tests/component-view/presets/socialLeaderboard';
import {
  initialStateQuickBuy,
  quickBuySellableUsdcOverrides,
} from '../../../../../tests/component-view/presets/quickBuy';
import { DEFAULT_QUICK_BUY_TARGET } from '../../../../../tests/component-view/renderers/quickBuy';
import type { DeepPartial } from '../../../../util/test/renderWithProvider';
import type { RootState } from '../../../../reducers';
import {
  bindReduxServiceToStore,
  renderSocialV1ViewWithRoutes,
} from '../../../../../tests/component-view/renderers/socialLeaderboard';
import { AccessRestrictedProvider } from '../../../UI/Compliance';
import { mockPerpFeedItem } from '../../../UI/SocialFeed/mocks/coreFeed.mock';
import { getSocialFeedPositionCardCopyTradeTestId } from '../../../UI/SocialFeed/components/SocialFeedPositionCard.testIds';
import { SocialFeedPostShellSelectorsIDs } from '../../../UI/SocialFeed/components/SocialFeedPostShell.testIds';
import { ReactionPickerBalloonSelectorsIDs } from '../../../UI/SocialFeed/components/ReactionPickerBalloon.testIds';
import { SocialCopyCountInfoSheetSelectorsIDs } from '../../../UI/SocialFeed/components/SocialCopyCountInfoSheet.testIds';
import { clearPendingReactionResume } from '../../../UI/SocialFeed/reactionResume';
import { updateBgState } from '../../../../core/redux/slices/engine';
import { TopTradersViewSelectorsIDs } from '../TopTradersView/TopTradersView.testIds';
import { QuickBuySheetSelectorsIDs } from '../../../UI/QuickBuy/QuickBuySheet.testIds';
import type { QuickBuyTarget, QuickBuyTradeMode } from '../../../UI/QuickBuy';
import { QuickBuySheetHostProvider } from '../../../UI/QuickBuy/QuickBuySheetHost';
import {
  beginPostTradeShareSession,
  clearPostTradeShareSession,
  PostTradeShareOwner,
  requestPostTradeShareReopen,
} from '../PostTradeShareBottomSheet/postTradeShareSession';
import SocialV1View from './SocialV1View';
import { SocialV1ViewSelectorsIDs } from './SocialV1View.testIds';
import {
  acceptSocialTerms,
  hasPendingSocialEntry,
  resetSocialTermsAcceptance,
  takePendingSocialEntry,
} from '../terms/socialTermsAcceptance';

const OPEN_PERP_POSITION_ID = 'cv-open-perp';
const OPEN_PERP_TIMESTAMP = 1_700_000_000;
const OPEN_PERP_POST_ID = `${OPEN_PERP_POSITION_ID}-${OPEN_PERP_TIMESTAMP}`;

const openPerpFeedItem = mockPerpFeedItem({
  positionId: OPEN_PERP_POSITION_ID,
  tokenSymbol: 'ETH',
  isOpen: true,
  timestamp: OPEN_PERP_TIMESTAMP,
  lastTradeAt: OPEN_PERP_TIMESTAMP,
  authorComment: {
    uid: `${OPEN_PERP_POSITION_ID}-comment`,
    text: 'Riding the trend',
    timestamp: OPEN_PERP_TIMESTAMP,
    engagement: { reactions: [], userReaction: null },
  },
  currentValueUSD: 60000,
  realizedPnl: 0,
  trades: [
    {
      direction: 'buy',
      intent: 'enter',
      action: 'opened',
      tokenAmount: 5,
      usdCost: 50600,
      timestamp: OPEN_PERP_TIMESTAMP,
      transactionHash: '0xcv-open-perp',
      classification: 'perp',
      perpPositionType: 'long',
      perpLeverage: 8,
    },
  ],
});

const copyTradeButtonTestId =
  getSocialFeedPositionCardCopyTradeTestId(OPEN_PERP_POST_ID);

const perpsModalsRoute = {
  name: Routes.PERPS.MODALS.ROOT,
};

const profileOnboardingRoute = {
  name: Routes.SOCIAL.PROFILE_ONBOARDING,
};

const noLinkedWalletOverrides: DeepPartial<RootState> = {
  engine: {
    backgroundState: {
      PerpsController: { isEligible: true },
      ProfileController: {
        profile: {
          profileId: '',
          username: '',
          displayName: '',
          bio: '',
          linkedAddresses: [],
          avatarUrl: '',
          tradingPrivacy: 'public' as const,
          connectedToX: false,
          createdAt: '',
          updatedAt: '',
        },
      },
    },
  },
};

const eligibleOverrides = {
  engine: {
    backgroundState: {
      PerpsController: { isEligible: true },
    },
  },
};

const ineligibleOverrides = {
  engine: {
    backgroundState: {
      PerpsController: { isEligible: false },
    },
  },
};

const complianceEnabledOverrides = {
  engine: {
    backgroundState: {
      RemoteFeatureFlagController: {
        remoteFeatureFlags: {
          complianceEnabled: { enabled: true, minimumVersion: '0.0.1' },
        },
      },
    },
  },
};

const installComplianceController = (blocked: boolean) => {
  Object.assign(Engine.context, {
    ComplianceController: {
      checkWalletsCompliance: jest.fn().mockResolvedValue([{ blocked }]),
    },
  });
};

const netInfoMock = NetInfo as unknown as typeof NetInfoMock;
const engineWithState = Engine as unknown as { state: typeof Engine.state };

// The tab feeds only fetch online, and the NetInfo mock starts offline.
beforeEach(() => {
  netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
});

afterEach(() => {
  netInfoMock.__resetMockNetInfo();
});

const findTrendingCopyTradeButton = () =>
  within(
    screen.getByTestId(SocialV1ViewSelectorsIDs.TRENDING_PAGE),
  ).findByTestId(copyTradeButtonTestId);

const pressCopyTrade = async () => {
  fireEvent.press(await findTrendingCopyTradeButton());
};

beforeEach(async () => {
  await acceptSocialTerms();
});

afterEach(async () => {
  await resetSocialTermsAcceptance();
});

describe('SocialV1View copy trade', () => {
  beforeEach(() => {
    setupLeaderboardApiMock({ feedItems: [openPerpFeedItem] });
    installComplianceController(false);
  });

  afterEach(() => {
    clearLeaderboardApiMock();
  });

  it('opens the perps order redirect over the feed when the trader is eligible', async () => {
    renderSocialV1ViewWithRoutes([perpsModalsRoute], {
      overrides: eligibleOverrides,
    });

    await pressCopyTrade();

    expect(
      await screen.findByTestId(getRouteProbeTestId(Routes.PERPS.MODALS.ROOT)),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(SocialV1ViewSelectorsIDs.COPY_TRADE_GEO_BLOCK),
    ).toBeNull();
    expect(
      screen.queryByTestId(AccessRestrictedModalSelectorsIDs.BOTTOM_SHEET),
    ).toBeNull();
  });

  it('shows the geo block and stays on the feed when the trader is ineligible', async () => {
    renderSocialV1ViewWithRoutes([perpsModalsRoute], {
      overrides: ineligibleOverrides,
    });

    await pressCopyTrade();

    expect(
      await screen.findByTestId(SocialV1ViewSelectorsIDs.COPY_TRADE_GEO_BLOCK),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(getRouteProbeTestId(Routes.PERPS.MODALS.ROOT)),
    ).toBeNull();
  });

  it('opens profile onboarding instead of the perps order when there is no linked wallet', async () => {
    renderSocialV1ViewWithRoutes([perpsModalsRoute, profileOnboardingRoute], {
      overrides: noLinkedWalletOverrides,
    });

    await pressCopyTrade();

    expect(
      await screen.findByTestId(
        getRouteProbeTestId(Routes.SOCIAL.PROFILE_ONBOARDING),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(getRouteProbeTestId(Routes.PERPS.MODALS.ROOT)),
    ).toBeNull();
  });

  it('shows the access-restricted modal and stays on the feed when compliance blocks the wallet', async () => {
    installComplianceController(true);
    renderSocialV1ViewWithRoutes([perpsModalsRoute], {
      overrides: {
        ...eligibleOverrides,
        ...complianceEnabledOverrides,
      },
    });

    await pressCopyTrade();

    expect(
      await screen.findByTestId(AccessRestrictedModalSelectorsIDs.BOTTOM_SHEET),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(getRouteProbeTestId(Routes.PERPS.MODALS.ROOT)),
    ).toBeNull();
    expect(
      screen.queryByTestId(SocialV1ViewSelectorsIDs.COPY_TRADE_GEO_BLOCK),
    ).toBeNull();
    expect(
      Engine.context.ComplianceController.checkWalletsCompliance,
    ).toHaveBeenCalled();
  });

  it.each([
    {
      name: 'geolocation is the UK',
      geolocation: { location: 'GB', status: 'complete' as const },
    },
    {
      name: 'geolocation has not resolved',
      geolocation: { location: 'UNKNOWN', status: 'loading' as const },
    },
  ])('hides Copy trade when $name', async ({ geolocation }) => {
    renderSocialV1ViewWithRoutes([perpsModalsRoute], {
      overrides: {
        engine: {
          backgroundState: {
            ...eligibleOverrides.engine.backgroundState,
            GeolocationController: geolocation,
          },
        },
      },
    });

    const trendingPage = within(
      screen.getByTestId(SocialV1ViewSelectorsIDs.TRENDING_PAGE),
    );
    await trendingPage.findByTestId(
      `${SocialFeedPostShellSelectorsIDs.CONTAINER}-${OPEN_PERP_POST_ID}`,
    );

    expect(trendingPage.queryByTestId(copyTradeButtonTestId)).toBeNull();
  });

  it('shows the open perp copy-trade card after the feed loads', async () => {
    renderSocialV1ViewWithRoutes([perpsModalsRoute], {
      overrides: eligibleOverrides,
    });

    const trendingPage = within(
      screen.getByTestId(SocialV1ViewSelectorsIDs.TRENDING_PAGE),
    );
    const card = await trendingPage.findByTestId(
      `${SocialFeedPostShellSelectorsIDs.CONTAINER}-${OPEN_PERP_POST_ID}`,
    );
    const cardScope = within(card);

    expect(cardScope.getByTestId(copyTradeButtonTestId)).toBeOnTheScreen();
    expect(cardScope.getByText(/ETH/)).toBeOnTheScreen();
    expect(
      screen.queryByTestId(getRouteProbeTestId(Routes.PERPS.MODALS.ROOT)),
    ).toBeNull();
  });
});

describe('SocialV1View inline share', () => {
  beforeEach(() => {
    setupLeaderboardApiMock({ feedItems: [openPerpFeedItem] });
    installComplianceController(false);
  });

  afterEach(() => {
    clearLeaderboardApiMock();
  });

  it('shows Share on a published feed post next to the copies count', async () => {
    renderSocialV1ViewWithRoutes([perpsModalsRoute], {
      overrides: eligibleOverrides,
    });

    const trendingPage = within(
      screen.getByTestId(SocialV1ViewSelectorsIDs.TRENDING_PAGE),
    );
    await trendingPage.findByTestId(
      `${SocialFeedPostShellSelectorsIDs.CONTAINER}-${OPEN_PERP_POST_ID}`,
    );

    expect(
      trendingPage.getByTestId(
        `${SocialFeedPostShellSelectorsIDs.SHARE}-${OPEN_PERP_POST_ID}`,
      ),
    ).toBeOnTheScreen();
  });
});

describe('SocialV1View copies explainer', () => {
  beforeEach(() => {
    setupLeaderboardApiMock({
      feedItems: [{ ...openPerpFeedItem, copyCount: 3 }],
    });
    installComplianceController(false);
  });

  afterEach(() => {
    clearLeaderboardApiMock();
  });

  it('explains the copies count from the trending post and closes back to the feed', async () => {
    renderSocialV1ViewWithRoutes([perpsModalsRoute], {
      overrides: eligibleOverrides,
    });

    const trendingPage = within(
      screen.getByTestId(SocialV1ViewSelectorsIDs.TRENDING_PAGE),
    );
    await trendingPage.findByTestId(
      `${SocialFeedPostShellSelectorsIDs.CONTAINER}-${OPEN_PERP_POST_ID}`,
    );

    fireEvent.press(
      trendingPage.getByTestId(
        `${SocialFeedPostShellSelectorsIDs.COPIES}-${OPEN_PERP_POST_ID}`,
      ),
    );

    await waitFor(() =>
      expect(
        screen.getByTestId(SocialCopyCountInfoSheetSelectorsIDs.SHEET),
      ).toBeOnTheScreen(),
    );

    fireEvent.press(
      screen.getByTestId(SocialCopyCountInfoSheetSelectorsIDs.CLOSE_BUTTON),
    );

    await waitFor(() =>
      expect(
        screen.queryByTestId(SocialCopyCountInfoSheetSelectorsIDs.SHEET),
      ).toBeNull(),
    );
    expect(
      trendingPage.getByTestId(
        `${SocialFeedPostShellSelectorsIDs.CONTAINER}-${OPEN_PERP_POST_ID}`,
      ),
    ).toBeOnTheScreen();
  });
});

describe('SocialV1View initial tab', () => {
  const feedPostTestId = `${SocialFeedPostShellSelectorsIDs.CONTAINER}-${OPEN_PERP_POST_ID}`;

  const SocialV1ViewWithAccessRestricted = () => (
    <AccessRestrictedProvider>
      <SocialV1View />
    </AccessRestrictedProvider>
  );

  const renderWithInitialTab = (initialTab: string) =>
    renderScreenWithRoutes(
      SocialV1ViewWithAccessRestricted,
      { name: Routes.SOCIAL.V1 },
      [],
      { state: initialStateSocialLeaderboard().build() },
      { initialTab },
    );

  beforeEach(() => {
    setupLeaderboardApiMock({ feedItems: [openPerpFeedItem] });
  });

  afterEach(() => {
    clearLeaderboardApiMock();
  });

  it('opens on Leaderboard instead of Trending when the initial tab is leaderboard', async () => {
    renderWithInitialTab('leaderboard');

    expect(
      await screen.findByTestId(TopTradersViewSelectorsIDs.TRADER_LIST),
    ).toBeOnTheScreen();
    // Pages mount lazily, so Trending has not rendered its feed yet.
    expect(screen.queryByTestId(feedPostTestId)).not.toBeOnTheScreen();
  });

  it('opens on Trending when the initial tab is not a Social V1 tab', async () => {
    renderWithInitialTab('feed');

    const trendingPage = within(
      screen.getByTestId(SocialV1ViewSelectorsIDs.TRENDING_PAGE),
    );
    expect(await trendingPage.findByTestId(feedPostTestId)).toBeOnTheScreen();
    expect(
      screen.queryByTestId(TopTradersViewSelectorsIDs.TRADER_LIST),
    ).not.toBeOnTheScreen();
  });

  it('switches to Leaderboard when the mounted view is re-entered with that initial tab', async () => {
    const returnToSocialTestId = 'return-to-social-on-leaderboard';
    const ReturnToSocialOnLeaderboard = () => {
      const navigation = useNavigation();
      return (
        <Pressable
          testID={returnToSocialTestId}
          onPress={() =>
            navigation.navigate(
              Routes.SOCIAL.V1,
              { initialTab: 'leaderboard' },
              { pop: true },
            )
          }
        />
      );
    };
    renderScreenWithRoutes(
      SocialV1ViewWithAccessRestricted,
      { name: Routes.SOCIAL.V1 },
      [
        {
          name: Routes.SOCIAL.MY_PROFILE,
          Component: ReturnToSocialOnLeaderboard,
        },
      ],
      {
        state: initialStateSocialLeaderboard({
          linkedSocialProfile: true,
        }).build(),
      },
    );
    const trendingPage = within(
      screen.getByTestId(SocialV1ViewSelectorsIDs.TRENDING_PAGE),
    );
    expect(await trendingPage.findByTestId(feedPostTestId)).toBeOnTheScreen();
    expect(
      screen.queryByTestId(TopTradersViewSelectorsIDs.TRADER_LIST),
    ).not.toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(SocialV1ViewSelectorsIDs.AVATAR_BUTTON));
    fireEvent.press(await screen.findByTestId(returnToSocialTestId));

    expect(
      await screen.findByTestId(TopTradersViewSelectorsIDs.TRADER_LIST),
    ).toBeOnTheScreen();
  });

  it('opens profile onboarding from the avatar without a social profile', async () => {
    renderScreenWithRoutes(
      SocialV1ViewWithAccessRestricted,
      { name: Routes.SOCIAL.V1 },
      [
        { name: Routes.SOCIAL.PROFILE_ONBOARDING },
        { name: Routes.SOCIAL.MY_PROFILE },
      ],
      { state: initialStateSocialLeaderboard().build() },
    );
    const trendingPage = within(
      screen.getByTestId(SocialV1ViewSelectorsIDs.TRENDING_PAGE),
    );
    expect(await trendingPage.findByTestId(feedPostTestId)).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(SocialV1ViewSelectorsIDs.AVATAR_BUTTON));

    expect(
      await screen.findByTestId(
        getRouteProbeTestId(Routes.SOCIAL.PROFILE_ONBOARDING),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(getRouteProbeTestId(Routes.SOCIAL.MY_PROFILE)),
    ).not.toBeOnTheScreen();
  });
});

describe('SocialV1View feed navigation', () => {
  const CLOSED_PERP_POSITION_ID = 'cv-closed-perp';
  const CLOSED_PERP_POST_ID = `${CLOSED_PERP_POSITION_ID}-${OPEN_PERP_TIMESTAMP}`;
  const closedPerpFeedItem = mockPerpFeedItem({
    positionId: CLOSED_PERP_POSITION_ID,
    tokenSymbol: 'ETH',
    isOpen: false,
    timestamp: OPEN_PERP_TIMESTAMP,
    lastTradeAt: OPEN_PERP_TIMESTAMP,
    authorComment: {
      uid: `${CLOSED_PERP_POSITION_ID}-comment`,
      text: 'Took profit',
      timestamp: OPEN_PERP_TIMESTAMP,
      engagement: { reactions: [], userReaction: null },
    },
  });

  const navigationRoutes = [
    {
      name: Routes.SOCIAL.POSITION_SHEET,
      Component: createRouteNameAndParamsProbe(Routes.SOCIAL.POSITION_SHEET),
    },
    {
      name: Routes.SOCIAL.V1_PROFILE,
      Component: createRouteNameAndParamsProbe(Routes.SOCIAL.V1_PROFILE),
    },
  ];

  const identityPressTestId = (postId: string): string =>
    `${SocialFeedPostShellSelectorsIDs.IDENTITY_PRESS}-${postId}`;
  const positionPressTestId = (postId: string): string =>
    `${SocialFeedPostShellSelectorsIDs.POSITION_PRESS}-${postId}`;
  const pressTab = (index: number): void => {
    fireEvent.press(
      screen.getByTestId(`${SocialV1ViewSelectorsIDs.TABS}-tab-${index}`),
    );
  };

  beforeEach(() => {
    setupLeaderboardApiMock({
      feedItems: [openPerpFeedItem, closedPerpFeedItem],
    });
  });

  afterEach(() => {
    clearLeaderboardApiMock();
  });

  it('opens another trader profile from a trending post', async () => {
    renderSocialV1ViewWithRoutes(navigationRoutes);
    const trendingPage = within(
      screen.getByTestId(SocialV1ViewSelectorsIDs.TRENDING_PAGE),
    );

    fireEvent.press(
      await trendingPage.findByTestId(identityPressTestId(OPEN_PERP_POST_ID)),
    );

    expect(
      await findRouteParams(screen.findByTestId, Routes.SOCIAL.V1_PROFILE),
    ).toEqual(
      expect.objectContaining({
        traderId: 'profile-2',
        source: 'trader_feed',
      }),
    );
  });

  it.each([
    {
      state: 'open',
      postId: OPEN_PERP_POST_ID,
      positionId: OPEN_PERP_POSITION_ID,
      isClosed: false,
    },
    {
      state: 'closed',
      postId: CLOSED_PERP_POST_ID,
      positionId: CLOSED_PERP_POSITION_ID,
      isClosed: true,
    },
  ])(
    'opens the $state position sheet from a trending post with the trending source',
    async ({ postId, positionId, isClosed }) => {
      renderSocialV1ViewWithRoutes(navigationRoutes);
      const trendingPage = within(
        screen.getByTestId(SocialV1ViewSelectorsIDs.TRENDING_PAGE),
      );

      fireEvent.press(
        await trendingPage.findByTestId(positionPressTestId(postId)),
      );

      expect(
        await findRouteParams(
          screen.findByTestId,
          Routes.SOCIAL.POSITION_SHEET,
        ),
      ).toEqual(
        expect.objectContaining({
          positionId,
          isClosed,
          isSnapshotLive: true,
          orderSource: 'social_trending',
          analyticsSource: 'social_trending',
          shareSource: 'social_trending',
        }),
      );
    },
  );

  it('opens the position sheet from a following post with the following source', async () => {
    renderSocialV1ViewWithRoutes(navigationRoutes);
    pressTab(1);
    const followingPage = within(
      await screen.findByTestId(SocialV1ViewSelectorsIDs.FOLLOWING_PAGE),
    );

    fireEvent.press(
      await followingPage.findByTestId(positionPressTestId(OPEN_PERP_POST_ID)),
    );

    expect(
      await findRouteParams(screen.findByTestId, Routes.SOCIAL.POSITION_SHEET),
    ).toEqual(
      expect.objectContaining({
        positionId: OPEN_PERP_POSITION_ID,
        orderSource: 'social_following',
        analyticsSource: 'social_following',
        shareSource: 'social_following',
      }),
    );
  });

  it('opens another trader profile from a live post', async () => {
    renderSocialV1ViewWithRoutes(navigationRoutes);
    pressTab(3);
    const livePage = within(
      await screen.findByTestId(SocialV1ViewSelectorsIDs.LIVE_PAGE),
    );

    fireEvent.press(
      await livePage.findByTestId(identityPressTestId(OPEN_PERP_POST_ID)),
    );

    expect(
      await findRouteParams(screen.findByTestId, Routes.SOCIAL.V1_PROFILE),
    ).toEqual(
      expect.objectContaining({
        traderId: 'profile-2',
        source: 'trader_feed',
      }),
    );
  });

  it('opens the position sheet from a live post with the live trades source', async () => {
    renderSocialV1ViewWithRoutes(navigationRoutes);
    pressTab(3);
    const livePage = within(
      await screen.findByTestId(SocialV1ViewSelectorsIDs.LIVE_PAGE),
    );

    fireEvent.press(
      await livePage.findByTestId(positionPressTestId(OPEN_PERP_POST_ID)),
    );

    expect(
      await findRouteParams(screen.findByTestId, Routes.SOCIAL.POSITION_SHEET),
    ).toEqual(
      expect.objectContaining({
        positionId: OPEN_PERP_POSITION_ID,
        isClosed: false,
        isSnapshotLive: true,
        orderSource: 'social_live_trades',
        analyticsSource: 'social_live_trades',
        shareSource: 'social_live_trades',
      }),
    );
  });
});

describe('SocialV1View post-trade Quick Buy reopen', () => {
  const target: QuickBuyTarget = {
    tokenAddress: '0x7fc66500c84a76ad7e9c93437bfc5ac33e2ddae9',
    tokenSymbol: 'AAVE',
    tokenName: 'Aave',
    chain: 'eip155:1',
  };

  const requestFeedQuickBuyReopen = (
    reopenTarget: QuickBuyTarget = target,
    tradeMode: QuickBuyTradeMode = 'buy',
  ) =>
    act(() => {
      beginPostTradeShareSession({
        owner: PostTradeShareOwner.socialV1Feed,
        status: 'failed',
        target: reopenTarget,
        tradeMode,
        preview: {
          tokenSymbol: reopenTarget.tokenSymbol,
          tokenAddress: reopenTarget.tokenAddress,
          chain: 'ethereum',
          side: tradeMode,
        },
      });
      requestPostTradeShareReopen();
    });

  // Quick Buy needs the bridge state its own CV suite uses on top of the feed preset.
  const quickBuyOverrides = (extraOverrides: DeepPartial<RootState> = {}) =>
    initialStateQuickBuy()
      .withOverrides(eligibleOverrides)
      .withOverrides(extraOverrides)
      .build();

  const renderFeedWithQuickBuyState = (
    extraOverrides?: DeepPartial<RootState>,
  ) =>
    renderSocialV1ViewWithRoutes([perpsModalsRoute], {
      overrides: quickBuyOverrides(extraOverrides),
    });

  const SocialV1ViewInHomeTabsHost = () => (
    <QuickBuySheetHostProvider>
      <AccessRestrictedProvider>
        <SocialV1View />
      </AccessRestrictedProvider>
    </QuickBuySheetHostProvider>
  );

  const queryQuickBuySheet = (
    scope: Pick<typeof screen, 'queryByTestId'> = screen,
  ) =>
    scope.queryByTestId(QuickBuySheetSelectorsIDs.CONTENT_LOADING, {
      includeHiddenElements: true,
    }) ??
    scope.queryByTestId(QuickBuySheetSelectorsIDs.CONTENT_CONTAINER, {
      includeHiddenElements: true,
    });

  beforeEach(() => {
    setupLeaderboardApiMock({ feedItems: [openPerpFeedItem] });
    installComplianceController(false);
  });

  afterEach(() => {
    clearLeaderboardApiMock();
    act(() => clearPostTradeShareSession());
  });

  it('reopens Quick Buy over the feed when a failed post-trade share retries', async () => {
    renderFeedWithQuickBuyState();
    await findTrendingCopyTradeButton();

    requestFeedQuickBuyReopen();

    await waitFor(() => expect(queryQuickBuySheet()).toBeOnTheScreen());
  });

  it('ignores the retry while another screen covers the feed', async () => {
    renderFeedWithQuickBuyState();
    await pressCopyTrade();
    await screen.findByTestId(getRouteProbeTestId(Routes.PERPS.MODALS.ROOT));

    requestFeedQuickBuyReopen();

    expect(queryQuickBuySheet()).toBeNull();
  });

  it('reopens Quick Buy in sell mode when the failed trade was a sell', async () => {
    renderFeedWithQuickBuyState(quickBuySellableUsdcOverrides());
    await findTrendingCopyTradeButton();

    requestFeedQuickBuyReopen(DEFAULT_QUICK_BUY_TARGET, 'sell');

    expect(await screen.findByText('Sell USDC')).toBeOnTheScreen();
  });

  it('renders the sheet in the home tabs host instead of inside the feed', async () => {
    renderScreenWithRoutes(
      SocialV1ViewInHomeTabsHost,
      { name: Routes.SOCIAL.V1 },
      [],
      {
        state: initialStateSocialLeaderboard()
          .withOverrides(quickBuyOverrides())
          .build(),
      },
    );
    await findTrendingCopyTradeButton();

    requestFeedQuickBuyReopen();

    await waitFor(() => expect(queryQuickBuySheet()).toBeOnTheScreen());
    expect(
      queryQuickBuySheet(
        within(screen.getByTestId(SocialV1ViewSelectorsIDs.CONTAINER)),
      ),
    ).toBeNull();
  });
});

describe('SocialV1View reactions', () => {
  const originalEngineState = engineWithState.state;
  let measureInWindowSpy: jest.SpyInstance;
  let restoreReduxStore: (() => void) | undefined;

  beforeEach(() => {
    setupLeaderboardApiMock({ feedItems: [openPerpFeedItem] });
    installComplianceController(false);
    measureInWindowSpy = jest
      .spyOn(View.prototype, 'measureInWindow')
      .mockImplementation((callback) => callback(20, 100, 40, 24));
  });

  afterEach(() => {
    measureInWindowSpy.mockRestore();
    restoreReduxStore?.();
    restoreReduxStore = undefined;
    engineWithState.state = originalEngineState;
    clearLeaderboardApiMock();
    clearPendingReactionResume();
    takePendingSocialEntry();
  });

  it('opens the reaction picker when onboarding hands the tapped reaction back', async () => {
    const finishOnboardingTestId = 'finish-onboarding';
    // Mirrors the real onboarding finish: leave the screen, then run the
    // action the user tapped.
    const FinishOnboarding = () => {
      const navigation = useNavigation();
      return (
        <Pressable
          testID={finishOnboardingTestId}
          onPress={() => {
            navigation.goBack();
            takePendingSocialEntry()?.();
          }}
        />
      );
    };
    const { store } = renderSocialV1ViewWithRoutes(
      [{ name: Routes.SOCIAL.PROFILE_ONBOARDING, Component: FinishOnboarding }],
      { overrides: noLinkedWalletOverrides },
    );
    // A resumed action reads the linked wallet from the app store, as it does
    // in the running app.
    restoreReduxStore = bindReduxServiceToStore(store);
    const reactionButtonTestId = `${SocialFeedPostShellSelectorsIDs.REACTIONS}-${OPEN_PERP_POST_ID}`;
    const trendingPage = within(
      screen.getByTestId(SocialV1ViewSelectorsIDs.TRENDING_PAGE),
    );
    await waitFor(() =>
      expect(trendingPage.getByTestId(reactionButtonTestId)).toBeOnTheScreen(),
    );

    fireEvent.press(trendingPage.getByTestId(reactionButtonTestId));
    await waitFor(() =>
      expect(screen.getByTestId(finishOnboardingTestId)).toBeOnTheScreen(),
    );
    await act(async () => {
      engineWithState.state = {
        ...Engine.state,
        ProfileController: { profile: CV_SOCIAL_PROFILE },
      };
      store.dispatch(updateBgState({ key: 'ProfileController' }));
    });
    fireEvent.press(screen.getByTestId(finishOnboardingTestId));

    await waitFor(() =>
      expect(
        screen.getByTestId(ReactionPickerBalloonSelectorsIDs.BALLOON),
      ).toBeOnTheScreen(),
    );
  });
});

describe('SocialV1View contextual gate sheet (TSA-1925 Variant B)', () => {
  const originalEngineState = engineWithState.state;
  let restoreReduxStore: (() => void) | undefined;

  const variantOverrides = (
    variant = SocialOnboardingVariant.ContextualSheet,
  ): DeepPartial<RootState> => ({
    engine: {
      backgroundState: {
        ...noLinkedWalletOverrides.engine?.backgroundState,
        RemoteFeatureFlagController: {
          remoteFeatureFlags: { [SOCIAL_ONBOARDING_AB_KEY]: variant },
        },
      },
    },
  });

  const renderVariantB = (variant?: SocialOnboardingVariant) => {
    const result = renderSocialV1ViewWithRoutes(
      [
        perpsModalsRoute,
        {
          name: Routes.SOCIAL.PROFILE_ONBOARDING,
          Component: createRouteNameAndParamsProbe(
            Routes.SOCIAL.PROFILE_ONBOARDING,
          ),
        },
        {
          name: Routes.SOCIAL.PROFILE_GATE_SHEET,
          Component: createRouteNameAndParamsProbe(
            Routes.SOCIAL.PROFILE_GATE_SHEET,
          ),
        },
      ],
      {
        overrides: variantOverrides(variant),
      },
    );
    // The gates read the assigned variant from the app store at tap time.
    restoreReduxStore = bindReduxServiceToStore(result.store);
    return result;
  };

  beforeEach(() => {
    setupLeaderboardApiMock({ feedItems: [openPerpFeedItem] });
    installComplianceController(false);
  });

  afterEach(() => {
    restoreReduxStore?.();
    restoreReduxStore = undefined;
    engineWithState.state = originalEngineState;
    clearLeaderboardApiMock();
    clearPendingReactionResume();
    takePendingSocialEntry();
  });

  it('opens the sheet for Copy trade, naming the trader, instead of onboarding', async () => {
    renderVariantB();

    await pressCopyTrade();

    expect(
      await findRouteParams(
        screen.findByTestId,
        Routes.SOCIAL.PROFILE_GATE_SHEET,
      ),
    ).toEqual({
      trigger: SocialEvent.OnboardingTrigger.COPY_TRADE,
      targetUsername: expect.any(String),
    });
    expect(
      screen.queryByTestId(
        getRouteProbeTestId(Routes.SOCIAL.PROFILE_ONBOARDING),
      ),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId(getRouteProbeTestId(Routes.PERPS.MODALS.ROOT)),
    ).not.toBeOnTheScreen();
  });

  it('opens the sheet for a reaction and holds the tapped reaction for onboarding', async () => {
    renderVariantB();
    const reactionButtonTestId = `${SocialFeedPostShellSelectorsIDs.REACTIONS}-${OPEN_PERP_POST_ID}`;
    const trendingPage = within(
      screen.getByTestId(SocialV1ViewSelectorsIDs.TRENDING_PAGE),
    );
    await waitFor(() =>
      expect(trendingPage.getByTestId(reactionButtonTestId)).toBeOnTheScreen(),
    );

    fireEvent.press(trendingPage.getByTestId(reactionButtonTestId));

    expect(
      await findRouteParams(
        screen.findByTestId,
        Routes.SOCIAL.PROFILE_GATE_SHEET,
      ),
    ).toEqual({
      trigger: SocialEvent.OnboardingTrigger.REACT,
      targetUsername: expect.any(String),
    });
    expect(hasPendingSocialEntry()).toBe(true);
  });

  it.each([
    ['control', SocialOnboardingVariant.Control],
    ['treatment', SocialOnboardingVariant.Treatment],
  ])(
    'opens onboarding directly for Copy trade in %s',
    async (_label, variant) => {
      renderVariantB(variant);

      await pressCopyTrade();

      expect(
        await screen.findByTestId(
          getRouteProbeTestId(Routes.SOCIAL.PROFILE_ONBOARDING),
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          getRouteProbeTestId(Routes.SOCIAL.PROFILE_GATE_SHEET),
        ),
      ).not.toBeOnTheScreen();
    },
  );
});
