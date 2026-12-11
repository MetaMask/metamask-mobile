import '../../../../../tests/component-view/mocks';
import NetInfo from '@react-native-community/netinfo';
import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { FeedItem } from '@metamask/social-controllers';
import { initialStateSocialLeaderboard } from '../../../../../tests/component-view/presets/socialLeaderboard';
import {
  getRouteProbeTestId,
  renderScreenWithRoutes,
} from '../../../../../tests/component-view/render';
import Routes from '../../../../constants/navigation/Routes';
import Engine from '../../../../core/Engine';
import type NetInfoMock from '../../../../__mocks__/@react-native-community/netinfo';
import { getTotalMemorySync } from 'react-native-device-info';
import { strings } from '../../../../../locales/i18n';
import { AccessRestrictedProvider } from '../../../UI/Compliance';
import { getSocialFeedPostSkeletonTestId } from '../../../UI/SocialFeed/components/SocialFeedPostSkeleton.testIds';
import { mockSpotFeedItem } from '../../../UI/SocialFeed/mocks/coreFeed.mock';
import { SOCIAL_POST_PAGE_LOADING_PLACEHOLDER_TEST_ID } from './StandalonePostScreen.testIds';
import SocialPostPage from './index';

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

const PostWithCompliance: React.FC = () => (
  <AccessRestrictedProvider>
    <SocialPostPage />
  </AccessRestrictedProvider>
);

type MessengerResult = ReturnType<typeof Engine.controllerMessenger.call>;

interface RenderPostOptions {
  /** The viewer has hidden this comment locally. */
  hideComment?: boolean;
  /** Whether the shared link carries the author's traderId. */
  withTraderId?: boolean;
}

const renderPost = (
  fetchPost: () => Promise<FeedItem>,
  blocked = false,
  { hideComment = false, withTraderId = true }: RenderPostOptions = {},
): jest.SpiedFunction<typeof Engine.controllerMessenger.call> => {
  const originalCall = Engine.controllerMessenger.call.bind(
    Engine.controllerMessenger,
  );
  const messenger = jest
    .spyOn(Engine.controllerMessenger, 'call')
    .mockImplementation((...args): MessengerResult => {
      switch (args[0]) {
        case 'SocialService:fetchFeedItemByCommentId':
          return fetchPost();
        case 'SocialService:fetchBlockedProfiles':
          return Promise.resolve({
            items: blocked ? [{ profile: { profileId: TRADER_ID } }] : [],
            cursor: null,
          }) as MessengerResult;
        case 'SocialService:block':
          return Promise.resolve(undefined) as MessengerResult;
        case 'SocialService:fetchBlockedContent':
          return Promise.resolve({
            items: hideComment ? [{ type: 'comment', id: COMMENT_ID }] : [],
            cursor: null,
          }) as MessengerResult;
        default:
          return Reflect.apply(
            originalCall,
            undefined,
            args,
          ) as MessengerResult;
      }
    });

  renderScreenWithRoutes(
    PostWithCompliance,
    { name: Routes.SOCIAL.POST_PAGE },
    [{ name: Routes.SOCIAL.V1_PROFILE }],
    {
      state: initialStateSocialLeaderboard({
        linkedSocialProfile: true,
      }).build(),
    },
    {
      commentId: COMMENT_ID,
      ...(withTraderId ? { traderId: TRADER_ID } : {}),
    },
  );
  return messenger;
};

describe('SocialPostPage', () => {
  beforeEach(() => {
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
  });

  afterEach(() => {
    netInfoMock.__resetMockNetInfo();
    jest.restoreAllMocks();
  });

  it('renders the shared thesis, one copy action, and a profile shortcut', async () => {
    const messenger = renderPost(async () => feedItem);

    await screen.findByText(THESIS);
    expect(screen.getAllByText(/^Copy trade/)).toHaveLength(1);
    expect(screen.getByText('Copy trade · PEPE')).toBeOnTheScreen();
    expect(
      screen.getByRole('header', { name: /^More from/ }),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Post')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Share post')).not.toBeOnTheScreen();
    expect(messenger).toHaveBeenCalledWith(
      'SocialService:fetchFeedItemByCommentId',
      { commentId: COMMENT_ID },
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
  });
});
