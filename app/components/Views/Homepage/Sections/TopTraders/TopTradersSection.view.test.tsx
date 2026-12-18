/**
 * Component-view tests for the homepage "Top traders" carousel.
 *
 * The section is the Social leaderboard's homepage entry point. These tests
 * drive it through the real pipeline – homepage viewport visibility gate →
 * scoped leaderboard and follow queries → rendered cards – and assert where
 * each entry point lands. External I/O is intercepted at HTTP
 * (tests/component-view/api-mocking/socialLeaderboard.ts).
 *
 * Run with:
 * yarn jest -c jest.config.view.js app/components/Views/Homepage/Sections/TopTraders/TopTradersSection.view.test.tsx --runInBand --silent --coverage=false
 */

import '../../../../../../tests/component-view/mocks';
import {
  __resetMockNetInfo,
  __setMockNetInfo,
} from '#app/__mocks__/@react-native-community/netinfo';
import {
  disposeHomeTopTradersSectionQueryClient,
  renderHomeTopTradersSection,
  restoreHomeTopTradersSectionStore,
  stubHomepageSectionMeasurement,
} from '../../../../../../tests/component-view/renderers/socialLeaderboard';
import { describeForPlatforms } from '../../../../../../tests/component-view/platform';
import {
  createFollowingResponse,
  createProfileSummary,
  jsonResponse,
} from '#app/core/Social/testUtils';
import { createDeferredPromise } from '@metamask/utils';
import { TopTradersSectionSelectorsIDs } from './TopTradersSection.testIds';
import { getTopTraderCardTestId } from './components/TopTraderCard.testIds';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import Routes from '../../../../../constants/navigation/Routes';
import { strings } from '../../../../../../locales/i18n';
import {
  DEFAULT_LEADERBOARD_SORT,
  SPOT_CHAINS,
} from '../../../shared/top-traders-constants';
import {
  clearLeaderboardApiMock,
  getSocialRequestSpy,
  mockLeaderboardTraders,
  setupLeaderboardApiMock,
} from '../../../../../../tests/component-view/api-mocking/socialLeaderboard';
import {
  createRouteParamsProbe,
  getRouteParamsProbeTestId,
  getRouteProbeTestId,
} from '../../../../../../tests/component-view/render';
// eslint-disable-next-line import-x/no-restricted-paths -- test-only: asserts the shared homepage section title id
import { WalletViewSelectorsIDs } from '../../../Wallet/WalletView.testIds';
// eslint-disable-next-line import-x/no-restricted-paths -- test-only: drives the A/B assignments this entry point forwards
/* eslint-disable import-x/no-restricted-paths -- test-only: exercises the post-consent V1 navigation path */
import {
  acceptSocialTerms,
  resetSocialTermsAcceptance,
} from '../../../SocialLeaderboard/terms/socialTermsAcceptance';
/* eslint-enable import-x/no-restricted-paths */

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const SECTION_ROOT_ID = TopTradersSectionSelectorsIDs.ROOT;
const CAROUSEL_ID = TopTradersSectionSelectorsIDs.CAROUSEL;
const VIEW_MORE_CARD_ID = TopTradersSectionSelectorsIDs.VIEW_MORE_CARD;
const SECTION_TITLE_ID =
  WalletViewSelectorsIDs.HOMEPAGE_SECTION_TITLE('top-traders');
const [alpha, beta, gamma] = mockLeaderboardTraders;

const cardId = getTopTraderCardTestId;

/** The React Query key of the notification preferences read (see `useNotificationStoragePreferences`). */
const NOTIFICATION_PREFERENCES_QUERY_KEY = [
  'AuthenticatedUserStorageService:getNotificationPreferences',
];

const abTestOverrides = (
  flags: Record<string, { enabled: boolean; minimumVersion: string }>,
) => ({
  engine: {
    backgroundState: {
      RemoteFeatureFlagController: { remoteFeatureFlags: flags },
    },
  },
});

const findAlphaCard = async () => screen.findByTestId(cardId(alpha.profileId));
const pressAlphaFollow = async () => {
  const card = within(await findAlphaCard());
  const follow = await card.findByText(strings('social_leaderboard.follow'));
  await act(async () => {
    fireEvent.press(follow);
  });
};
const leaderboardRequests = () =>
  getSocialRequestSpy()
    .mock.calls.map(([{ url }]) => new URL(url))
    .filter(({ pathname }) => pathname === '/api/v1/leaderboard');
const followRequest = expect.objectContaining({
  method: 'PUT',
  url: expect.stringContaining('/api/v1/users/me/follows'),
});

const readRouteParams = async (routeName: string) => {
  const probe = await screen.findByTestId(getRouteParamsProbeTestId(routeName));
  return JSON.parse(probe.props.children as string) as Record<string, unknown>;
};

afterEach(async () => {
  await resetSocialTermsAcceptance();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describeForPlatforms('Homepage TopTradersSection', () => {
  let measurementSpy: jest.SpyInstance;

  beforeEach(() => {
    __setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    measurementSpy = stubHomepageSectionMeasurement();
    setupLeaderboardApiMock();
  });

  afterEach(() => {
    __resetMockNetInfo();
    restoreHomeTopTradersSectionStore();
    disposeHomeTopTradersSectionQueryClient();
    clearLeaderboardApiMock();
    measurementSpy.mockRestore();
  });

  // -------------------------------------------------------------------------
  // One visit: ranked cards, unfollow, follow, then open a profile
  // -------------------------------------------------------------------------

  it('ranks the spot traders, unfollows one, follows the other, and opens their profile', async () => {
    await acceptSocialTerms();
    setupLeaderboardApiMock({
      following: [createProfileSummary({ profileId: alpha.profileId })],
    });
    renderHomeTopTradersSection(
      [
        {
          name: Routes.SOCIAL.V1_PROFILE,
          Component: createRouteParamsProbe(Routes.SOCIAL.V1_PROFILE),
        },
      ],
      {
        presetOptions: {
          linkedSocialProfile: true,
        },
      },
    );

    // The idle placeholder is on screen before any data lands.
    expect(screen.getByTestId(CAROUSEL_ID)).toBeOnTheScreen();
    expect(screen.queryByTestId(cardId(alpha.profileId))).not.toBeOnTheScreen();

    expect(await findAlphaCard()).toBeOnTheScreen();

    // Homepage mirrors the leaderboard landing query: spot chains, P&L sort.
    expect(
      leaderboardRequests().map(({ searchParams }) => ({
        chains: searchParams.getAll('chains'),
        sort: searchParams.get('sort'),
      })),
    ).toContainEqual({ chains: SPOT_CHAINS, sort: DEFAULT_LEADERBOARD_SORT });
    const carousel = screen.getByTestId(CAROUSEL_ID);
    const items = carousel.props.data as (
      | { kind: 'trader'; trader: { username: string } }
      | { kind: 'view_more' }
    )[];
    expect(items.map((item) => item.kind)).toEqual([
      'trader',
      'trader',
      'view_more',
    ]);
    const alphaCard = within(screen.getByTestId(cardId(alpha.profileId)));
    expect(alphaCard.getByText(alpha.name)).toBeOnTheScreen();
    expect(alphaCard.getByText('+$963.1K')).toBeOnTheScreen();
    await waitFor(() =>
      expect(
        alphaCard.getByText(strings('social_leaderboard.following')),
      ).toBeOnTheScreen(),
    );
    const betaCard = within(screen.getByTestId(cardId(beta.profileId)));
    expect(betaCard.getByText(beta.name)).toBeOnTheScreen();
    expect(betaCard.getByText('+$474.8K')).toBeOnTheScreen();
    expect(
      betaCard.getByText(strings('social_leaderboard.follow')),
    ).toBeOnTheScreen();
    // The perps-only trader never reaches the homepage (spot chains only).
    expect(screen.queryByText(gamma.name)).not.toBeOnTheScreen();
    expect(screen.getByTestId(VIEW_MORE_CARD_ID)).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(
        alphaCard.getByText(strings('social_leaderboard.following')),
      );
    });
    expect(getSocialRequestSpy()).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'DELETE',
        url: expect.stringContaining(
          `/api/v1/users/me/follows?targets=${alpha.profileId}`,
        ),
      }),
    );

    await act(async () => {
      fireEvent.press(
        within(screen.getByTestId(cardId(beta.profileId))).getByText(
          strings('social_leaderboard.follow'),
        ),
      );
    });
    expect(getSocialRequestSpy()).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'PUT',
        body: { targets: [beta.profileId] },
      }),
    );

    fireEvent.press(screen.getByTestId(cardId(beta.profileId)));

    expect(await readRouteParams(Routes.SOCIAL.V1_PROFILE)).toEqual({
      traderId: beta.profileId,
      traderName: beta.name,
      traderAddress: beta.addresses[0],
      traderAvatarUri: beta.imageUrl,
      traderRank: beta.rank,
      source: 'home_carousel',
    });
  });

  it('shows ranked cards before membership resolves without offering an unknown follow action', async () => {
    const pending = createDeferredPromise<Response>();
    setupLeaderboardApiMock({
      reply: ({ url }): Promise<Response> | undefined =>
        new URL(url).pathname === '/api/v1/users/me/following'
          ? pending.promise
          : undefined,
    });
    renderHomeTopTradersSection();

    const card = within(await findAlphaCard());
    expect(card.queryByText(strings('social_leaderboard.follow'))).toBeNull();
    expect(
      card.queryByText(strings('social_leaderboard.following')),
    ).toBeNull();
    await act(async () => {
      pending.resolve(jsonResponse(createFollowingResponse({ following: [] })));
    });

    await waitFor(() =>
      expect(
        card.getByText(strings('social_leaderboard.follow')),
      ).toBeOnTheScreen(),
    );
  });

  it('opens the Social V1 profile when a treatment trader card is pressed', async () => {
    await acceptSocialTerms();
    renderHomeTopTradersSection(
      [
        {
          name: Routes.SOCIAL.V1_PROFILE,
          Component: createRouteParamsProbe(Routes.SOCIAL.V1_PROFILE),
        },
      ],
      {
        overrides: {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  aiSocialLeaderboardEnabled: {
                    enabled: true,
                    minimumVersion: '0.0.0',
                  },
                },
              },
            },
          },
        },
      },
    );

    const alphaCard = await findAlphaCard();

    fireEvent.press(alphaCard);

    expect(await readRouteParams(Routes.SOCIAL.V1_PROFILE)).toEqual({
      traderId: alpha.profileId,
      traderName: alpha.name,
      traderAddress: alpha.addresses[0],
      traderAvatarUri: alpha.imageUrl,
      source: 'home_carousel',
      traderRank: alpha.rank,
    });
  });

  // -------------------------------------------------------------------------
  // Empty / disabled / error
  // -------------------------------------------------------------------------

  it('renders nothing once the leaderboard resolves with no traders', async () => {
    clearLeaderboardApiMock();
    setupLeaderboardApiMock({ spotTraders: [] });

    renderHomeTopTradersSection();

    await waitFor(() => expect(leaderboardRequests()).toHaveLength(1));
    await waitFor(() =>
      expect(screen.queryByTestId(SECTION_ROOT_ID)).not.toBeOnTheScreen(),
    );
    expect(screen.queryByTestId(CAROUSEL_ID)).not.toBeOnTheScreen();
  });

  it('renders nothing and never fetches when the social leaderboard flag is off', async () => {
    renderHomeTopTradersSection([], {
      presetOptions: { featureEnabled: false },
    });

    // Let the visibility gate run before checking for an unwanted request.
    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    });

    expect(screen.queryByTestId(SECTION_ROOT_ID)).not.toBeOnTheScreen();
    expect(leaderboardRequests()).toHaveLength(0);
  });

  it('shows the section error state when the fetch fails and recovers after Try again', async () => {
    clearLeaderboardApiMock();
    setupLeaderboardApiMock({ leaderboardFailuresBeforeSuccess: 1 });

    renderHomeTopTradersSection();

    await waitFor(() =>
      expect(
        screen.getByText(
          strings('homepage.error.unable_to_load', {
            section: strings('homepage.sections.top_traders').toLowerCase(),
          }),
        ),
      ).toBeOnTheScreen(),
    );
    expect(screen.queryByTestId(CAROUSEL_ID)).not.toBeOnTheScreen();
    // The header stays interactive so the user can still open the leaderboard.
    expect(screen.getByTestId(SECTION_TITLE_ID)).toBeOnTheScreen();

    fireEvent.press(screen.getByText(strings('homepage.error.retry')));

    expect(await findAlphaCard()).toBeOnTheScreen();
    expect(
      screen.queryByText(strings('homepage.error.retry')),
    ).not.toBeOnTheScreen();
  });

  // -------------------------------------------------------------------------
  // Entry points: header / View more → Follow Trading home
  // -------------------------------------------------------------------------

  it('switches to the Social tab when the Social V1 treatment is assigned', async () => {
    await acceptSocialTerms();
    renderHomeTopTradersSection(
      [
        { name: Routes.SOCIAL.V1 },
        {
          name: Routes.HOME_TABS,
          Component: createRouteParamsProbe(Routes.HOME_TABS),
        },
      ],
      {
        overrides: {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  aiSocialLeaderboardEnabled: {
                    enabled: true,
                    minimumVersion: '0.0.0',
                  },
                },
              },
              ProfileController: {
                profile: { profileId: 'profile-1' },
              },
            },
          },
        },
      },
    );
    await findAlphaCard();

    fireEvent.press(screen.getByTestId(SECTION_TITLE_ID));

    expect(await readRouteParams(Routes.HOME_TABS)).toEqual({
      screen: Routes.SOCIAL.TAB,
      params: { source: 'home_carousel' },
    });
    expect(
      screen.queryByTestId(getRouteProbeTestId(Routes.SOCIAL.V1)),
    ).not.toBeOnTheScreen();
  });

  it('opens the Social tab from the header without Social terms or a profile', async () => {
    renderHomeTopTradersSection(
      [
        { name: Routes.SOCIAL.PROFILE_ONBOARDING },
        {
          name: Routes.HOME_TABS,
          Component: createRouteParamsProbe(Routes.HOME_TABS),
        },
      ],
      {
        overrides: abTestOverrides({
          aiSocialLeaderboardEnabled: {
            enabled: true,
            minimumVersion: '0.0.0',
          },
        }),
      },
    );
    await findAlphaCard();

    fireEvent.press(screen.getByTestId(SECTION_TITLE_ID));

    expect(await readRouteParams(Routes.HOME_TABS)).toEqual({
      screen: Routes.SOCIAL.TAB,
      params: { source: 'home_carousel' },
    });
    expect(
      screen.queryByTestId(
        getRouteProbeTestId(Routes.SOCIAL.PROFILE_ONBOARDING),
      ),
    ).not.toBeOnTheScreen();
  });

  it('opens profile onboarding instead of following without a profile when the Social V1 treatment is assigned', async () => {
    await acceptSocialTerms();
    renderHomeTopTradersSection([{ name: Routes.SOCIAL.PROFILE_ONBOARDING }], {
      overrides: abTestOverrides({
        aiSocialLeaderboardEnabled: { enabled: true, minimumVersion: '0.0.0' },
      }),
    });
    await pressAlphaFollow();

    await waitFor(() =>
      expect(
        screen.getByTestId(
          getRouteProbeTestId(Routes.SOCIAL.PROFILE_ONBOARDING),
        ),
      ).toBeOnTheScreen(),
    );
    expect(getSocialRequestSpy()).not.toHaveBeenCalledWith(followRequest);
  });

  // -------------------------------------------------------------------------
  // Follow runs, then trading-signals setup opens when notifications are off
  // -------------------------------------------------------------------------

  it('follows and then opens trading signals setup when both notification channels are off', async () => {
    await acceptSocialTerms();
    clearLeaderboardApiMock();
    setupLeaderboardApiMock({
      notificationPrefs: { pushEnabled: false, inAppEnabled: false },
    });
    const { queryClient } = renderHomeTopTradersSection(
      [{ name: Routes.SOCIAL.TRADING_SIGNALS_SETUP }],
      { presetOptions: { linkedSocialProfile: true } },
    );
    // Setup reads the notification preferences before it decides what to open,
    // and a Follow pressed while that read is loading skips setup. Wait for the
    // read to succeed so the press sees the loaded state.
    await waitFor(() =>
      expect(
        queryClient.getQueryState(NOTIFICATION_PREFERENCES_QUERY_KEY)?.status,
      ).toBe('success'),
    );

    await pressAlphaFollow();

    await waitFor(
      () =>
        expect(
          screen.queryByTestId(
            getRouteProbeTestId(Routes.SOCIAL.TRADING_SIGNALS_SETUP),
          ),
        ).toBeOnTheScreen(),
      {
        // Async boundary: the follow write settles after the press, then setup
        // opens, so allow loaded runners extra time to reach the route.
        timeout: 5000,
      },
    );
    expect(getSocialRequestSpy()).toHaveBeenCalledWith(followRequest);
  });
});
