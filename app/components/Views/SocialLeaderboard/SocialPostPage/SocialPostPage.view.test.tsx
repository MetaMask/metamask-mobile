import '../../../../../tests/component-view/mocks';
import '../../../../../tests/component-view/api-mocking/socialSession';
import NetInfo from '@react-native-community/netinfo';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { FeedItem } from '#app/core/Social';
import {
  clearLeaderboardApiMock,
  getSocialRequestSpy,
  setupLeaderboardApiMock,
} from '../../../../../tests/component-view/api-mocking/socialLeaderboard';
import { getRouteProbeTestId } from '../../../../../tests/component-view/render';
import { interactionsOf } from '../../../../../tests/component-view/helpers/analytics';
import { renderSocialPostPage } from '../../../../../tests/component-view/renderers/socialLeaderboard';
import Routes from '../../../../constants/navigation/Routes';
import type NetInfoMock from '../../../../__mocks__/@react-native-community/netinfo';
import { getTotalMemorySync } from 'react-native-device-info';
import { strings } from '../../../../../locales/i18n';
import { analytics } from '../../../../util/analytics/analytics';
import { getSocialFeedPostSkeletonTestId } from '../../../UI/SocialFeed/components/SocialFeedPostSkeleton.testIds';
import {
  mockPerpFeedItem,
  mockSpotFeedItem,
} from '../../../UI/SocialFeed/mocks/coreFeed.mock';
import { SocialEvent } from '../analytics/socialEvents';
import {
  acceptSocialTerms,
  resetSocialTermsAcceptance,
} from '../terms/socialTermsAcceptance';
import { SOCIAL_POST_PAGE_LOADING_PLACEHOLDER_TEST_ID } from './StandalonePostScreen.testIds';

const COMMENT_ID = 'shared-comment';
const THESIS = 'Waiting for an ETH breakout';
const feedItem = mockSpotFeedItem({
  isOpen: true,
  authorComment: {
    uid: COMMENT_ID,
    text: THESIS,
    timestamp: 1_700_000_000,
    engagement: { reactions: [], userReaction: null },
  },
});
const TRADER_ID = feedItem.actor.profileId;
const netInfoMock = NetInfo as unknown as typeof NetInfoMock;

/** An open perp, so Copy trade opens the perps order rather than Quick Buy. */
const openPerpItem = mockPerpFeedItem({
  positionId: 'cv-open-perp',
  tokenSymbol: 'ETH',
  isOpen: true,
  timestamp: 1_700_000_000,
  lastTradeAt: 1_700_000_000,
  authorComment: {
    uid: COMMENT_ID,
    text: 'Riding the trend',
    timestamp: 1_700_000_000,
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
      timestamp: 1_700_000_000,
      transactionHash: '0xcv-open-perp',
      classification: 'perp',
      perpPositionType: 'long',
      perpLeverage: 8,
    },
  ],
});

const eligibleOverrides = {
  engine: {
    backgroundState: {
      PerpsController: { isEligible: true },
    },
  },
};

interface RenderPostOptions {
  /** The viewer has hidden this comment locally. */
  hideComment?: boolean;
  /** Whether the shared link carries the author's traderId. */
  withTraderId?: boolean;
  /** Whether the viewer has a linked social profile. Defaults to true. */
  linkedSocialProfile?: boolean;
  /** Extra Redux state, e.g. the Perps eligibility the copy path reads. */
  overrides?: Parameters<typeof renderSocialPostPage>[0]['overrides'];
  /** Routes the page may navigate to, for navigation assertions. */
  extraRoutes?: Parameters<typeof renderSocialPostPage>[0]['extraRoutes'];
}

const renderPost = (
  fetchPost: () => Promise<FeedItem>,
  blocked = false,
  {
    hideComment = false,
    withTraderId = true,
    linkedSocialProfile,
    overrides,
    extraRoutes,
  }: RenderPostOptions = {},
): ReturnType<typeof getSocialRequestSpy> => {
  setupLeaderboardApiMock({
    fetchFeedItemByCommentId: fetchPost,
    blockedProfileIds: blocked ? [TRADER_ID] : [],
    blockedCommentIds: hideComment ? [COMMENT_ID] : [],
  });
  renderSocialPostPage({
    commentId: COMMENT_ID,
    traderId: withTraderId ? TRADER_ID : undefined,
    presetOptions: { linkedSocialProfile },
    overrides,
    extraRoutes,
  });
  return getSocialRequestSpy();
};

describe('SocialPostPage', () => {
  beforeEach(() => {
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
  });

  afterEach(() => {
    netInfoMock.__resetMockNetInfo();
    clearLeaderboardApiMock();
    jest.restoreAllMocks();
  });

  it('renders the shared thesis, one copy action, and a profile shortcut', async () => {
    const requests = renderPost(async () => feedItem);

    await screen.findByText(THESIS);
    expect(screen.getAllByText(/^Copy trade/)).toHaveLength(1);
    expect(screen.getByText('Copy trade · PEPE')).toBeOnTheScreen();
    expect(
      screen.getByRole('header', { name: /^More from/ }),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Post')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Share post')).not.toBeOnTheScreen();
    expect(requests).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'GET',
        url: expect.stringContaining(
          `/api/v1/feed/items/by-comment/${COMMENT_ID}`,
        ),
      }),
    );

    fireEvent.press(screen.getByText('View profile'));

    await waitFor(() =>
      expect(
        screen.getByTestId(getRouteProbeTestId(Routes.SOCIAL.V1_PROFILE)),
      ).toBeOnTheScreen(),
    );
  });

  it('treats a 404 as unavailable and offers the unblocked author profile', async () => {
    renderPost(async () => {
      throw Object.assign(new Error('Not found'), { httpStatus: 404 });
    });

    await screen.findByText('View profile');
    expect(
      screen.getByText('This post is no longer available'),
    ).toBeOnTheScreen();
    expect(screen.queryByLabelText('Share post')).not.toBeOnTheScreen();
    expect(screen.queryByText('Try again')).not.toBeOnTheScreen();
  });

  it('treats a 404 that is not an Error instance as unavailable', async () => {
    const fetchPost = jest.fn().mockRejectedValue({ httpStatus: 404 });
    renderPost(() => fetchPost());

    await screen.findByText('This post is no longer available');
    expect(screen.queryByText('Try again')).not.toBeOnTheScreen();
  });

  it('offers the author profile for a hidden post even without traderId in the link', async () => {
    renderPost(async () => feedItem, false, {
      hideComment: true,
      withTraderId: false,
    });

    await screen.findByText('View profile');
    expect(
      screen.getByText('This post is no longer available'),
    ).toBeOnTheScreen();
    expect(screen.queryByText(THESIS)).not.toBeOnTheScreen();
  });

  it('exposes the unavailable title as a heading', async () => {
    renderPost(async () => {
      throw Object.assign(new Error('Not found'), { httpStatus: 404 });
    });

    await screen.findByText('View profile');
    expect(
      screen.getByRole('header', { name: 'This post is no longer available' }),
    ).toBeOnTheScreen();
  });

  it('announces a load error to screen readers', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const fetchPost = jest.fn().mockRejectedValue(new Error('Temporary error'));
    renderPost(() => fetchPost());

    await screen.findByText('We couldn’t load this post.');
    expect(screen.getByRole('alert')).toBeOnTheScreen();
    expect(announce).toHaveBeenCalledWith('We couldn’t load this post.');
  });

  it('announces the offline message to screen readers', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    netInfoMock.__resetMockNetInfo();
    renderPost(async () => feedItem);

    await screen.findByText('You’re offline. Reconnect to load this post.');
    expect(announce).toHaveBeenCalledWith(
      'You’re offline. Reconnect to load this post.',
    );
  });

  it('hides the post and profile shortcut when the author is blocked', async () => {
    renderPost(async () => feedItem, true);

    await waitFor(() =>
      expect(
        screen.getByText('This post is no longer available'),
      ).toBeOnTheScreen(),
    );
    expect(screen.queryByText(THESIS)).not.toBeOnTheScreen();
    expect(screen.queryByText('View profile')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Share post')).not.toBeOnTheScreen();
  });

  it('loads the post after retrying a temporary failure', async () => {
    const fetchPost = jest
      .fn()
      .mockRejectedValueOnce(new Error('Temporary error'))
      .mockResolvedValue(feedItem);
    renderPost(fetchPost);

    await screen.findByText('We couldn’t load this post.');
    fireEvent.press(screen.getByText('Try again'));

    await waitFor(() => expect(screen.getByText(THESIS)).toBeOnTheScreen());
    expect(fetchPost).toHaveBeenCalledTimes(2);
  });

  it('does not request the post while offline and loads when reconnected', async () => {
    netInfoMock.__resetMockNetInfo();
    const fetchPost = jest.fn().mockResolvedValue(feedItem);
    renderPost(fetchPost);

    await screen.findByText('You’re offline. Reconnect to load this post.');
    expect(fetchPost).not.toHaveBeenCalled();

    act(() => {
      netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    });

    await waitFor(() => expect(screen.getByText(THESIS)).toBeOnTheScreen());
  });

  describe('copy trade', () => {
    beforeEach(async () => {
      await acceptSocialTerms();
    });

    afterEach(async () => {
      await resetSocialTermsAcceptance();
    });

    it('tracks the tap and opens the perps order for an eligible viewer', async () => {
      const trackEventSpy = jest.spyOn(analytics, 'trackEvent');
      renderPost(async () => openPerpItem, false, {
        overrides: eligibleOverrides,
        extraRoutes: [{ name: Routes.PERPS.MODALS.ROOT }],
      });

      fireEvent.press(await screen.findByText(/^Copy trade/));

      expect(
        await screen.findByTestId(
          getRouteProbeTestId(Routes.PERPS.MODALS.ROOT),
        ),
      ).toBeOnTheScreen();
      expect(
        interactionsOf(
          trackEventSpy,
          SocialEvent.Interaction.COPY_TRADE_TAPPED,
          SocialEvent.Screen.POST_VIEWED,
        ),
      ).toEqual([
        expect.objectContaining({
          trade_type: SocialEvent.Trade.PERPS,
        }),
      ]);
      trackEventSpy.mockRestore();
    });

    it('opens profile onboarding and tracks no tap when there is no linked profile', async () => {
      const trackEventSpy = jest.spyOn(analytics, 'trackEvent');
      renderPost(async () => openPerpItem, false, {
        linkedSocialProfile: false,
        overrides: eligibleOverrides,
        extraRoutes: [
          { name: Routes.PERPS.MODALS.ROOT },
          { name: Routes.SOCIAL.PROFILE_ONBOARDING },
        ],
      });

      fireEvent.press(await screen.findByText(/^Copy trade/));

      expect(
        await screen.findByTestId(
          getRouteProbeTestId(Routes.SOCIAL.PROFILE_ONBOARDING),
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(getRouteProbeTestId(Routes.PERPS.MODALS.ROOT)),
      ).not.toBeOnTheScreen();
      expect(
        interactionsOf(
          trackEventSpy,
          SocialEvent.Interaction.COPY_TRADE_TAPPED,
          SocialEvent.Screen.POST_VIEWED,
        ),
      ).toEqual([]);
      trackEventSpy.mockRestore();
    });
  });

  describe('device tier and moderation', () => {
    const DEFAULT_MEMORY_BYTES = 6 * 1024 ** 3;

    afterEach(() => {
      jest.mocked(getTotalMemorySync).mockReturnValue(DEFAULT_MEMORY_BYTES);
    });

    it('shows a static placeholder instead of the skeleton on LOW hardware', () => {
      jest.mocked(getTotalMemorySync).mockReturnValue(1024 ** 3);
      renderPost(async () => new Promise<FeedItem>(() => undefined));

      expect(
        screen.getByTestId(SOCIAL_POST_PAGE_LOADING_PLACEHOLDER_TEST_ID),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(getSocialFeedPostSkeletonTestId(0)),
      ).not.toBeOnTheScreen();
    });

    it('keeps the skeleton when the hardware tier is unknown', () => {
      jest.mocked(getTotalMemorySync).mockReturnValue(0);
      renderPost(async () => new Promise<FeedItem>(() => undefined));

      expect(
        screen.getByTestId(getSocialFeedPostSkeletonTestId(0)),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(SOCIAL_POST_PAGE_LOADING_PLACEHOLDER_TEST_ID),
      ).not.toBeOnTheScreen();
    });

    it('hides the post and its actions once hidden from the options menu', async () => {
      renderPost(async () => feedItem);

      await screen.findByText(THESIS);
      fireEvent.press(screen.getByTestId(/^social-v1-feed-post-more-/));
      fireEvent.press(
        await screen.findByText(
          strings('social_leaderboard.entry_options.hide_post'),
        ),
      );

      expect(
        await screen.findByText(
          strings('social_leaderboard.post_page.unavailable'),
        ),
      ).toBeOnTheScreen();
      expect(screen.queryByText(THESIS)).not.toBeOnTheScreen();
      expect(screen.queryByText('Copy trade · PEPE')).not.toBeOnTheScreen();
      expect(
        screen.queryByRole('header', { name: /^More from/ }),
      ).not.toBeOnTheScreen();
    });

    it('keeps Share post and Copy link out of the options menu on the post page', async () => {
      renderPost(async () => feedItem);

      await screen.findByText(THESIS);
      fireEvent.press(screen.getByTestId(/^social-v1-feed-post-more-/));
      await screen.findByText(
        strings('social_leaderboard.entry_options.hide_post'),
      );

      expect(
        screen.queryByText(
          strings('social_leaderboard.entry_options.share_post'),
        ),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByText(
          strings('social_leaderboard.entry_options.copy_link'),
        ),
      ).not.toBeOnTheScreen();
    });

    it('offers no author profile right after blocking the author from the options menu', async () => {
      renderPost(async () => feedItem);

      await screen.findByText(THESIS);
      fireEvent.press(screen.getByTestId(/^social-v1-feed-post-more-/));
      fireEvent.press(
        await screen.findByText(
          strings('social_leaderboard.entry_options.block_user'),
        ),
      );

      expect(
        await screen.findByText(
          strings('social_leaderboard.post_page.unavailable'),
        ),
      ).toBeOnTheScreen();
      expect(screen.queryByText(THESIS)).not.toBeOnTheScreen();
      expect(
        screen.queryByText(/^View (profile|author)/),
      ).not.toBeOnTheScreen();
    });
  });
});
