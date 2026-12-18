import { strings } from '../../../../../locales/i18n';
import {
  act,
  cleanup,
  fireEvent,
  render as renderComponent,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { useIsFocused } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Position, SocialFeedQuery } from '#app/core/Social';
import type { FlashListProps, ViewToken } from '@shopify/flash-list';
import React from 'react';
import { FlatList, StyleSheet, Text } from 'react-native';
import { PullToRefreshTestIds } from '../../../../component-library/components-temp/PullToRefresh';
import { FloatingTabBarInsetContext } from '../../../../component-library/components/Navigation/TabBarFloating/FloatingTabBarInsetContext';
import {
  makeMutable,
  useAnimatedScrollHandler,
  useComposedEventHandler,
} from 'react-native-reanimated';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { createSocialFeedEntrances } from '../data/socialFeedEntrances';
import { useSocialFeed, type SocialFeedState } from '../data/useSocialFeed';
import { useSocialLivePrices } from '../live/SocialLivePricesContext';
import { mockOpenPerpsFeedItem } from '../mocks/socialV1Feed.mock';
import type { SocialFeedPageHandle, SocialV1FeedPost } from '../types';
import FeedItemEntryAnimation from './FeedItemEntryAnimation';
import type { SocialFeedInlineRow } from './SocialFeed.types';
import { useSocialFeedRealtime } from './SocialFeedRealtime/SocialFeedRealtimeContext';
import { addPendingPost } from '../../../Views/SocialLeaderboard/pendingPosts/pendingPostsStore';
import SocialFeedVirtualized, {
  REFRESH_MIN_DURATION_MS,
  getSocialFeedListItemType,
  shouldSlideFeedCell,
  viewablePostIds,
} from './SocialFeedVirtualized';
import type { SocialFeedListItem } from '../utils/buildSocialFeedListItems';

const RealtimeProbe = () => {
  const realtime = useSocialFeedRealtime();
  if (!realtime) {
    return null;
  }
  const { paused, pendingNewCount } = realtime;
  return <Text>{`${pendingNewCount} held${paused ? ', paused' : ''}`}</Text>;
};

jest.mock('../../../../util/haptics', () => ({
  ...jest.requireActual('../../../../util/haptics'),
  playSelection: jest.fn(() => Promise.resolve()),
  fireImpact: jest.fn(),
}));

let mockViewerProfileId: string | undefined;

jest.mock('@shopify/flash-list', () => {
  const ReactMock = jest.requireActual<typeof import('react')>('react');
  const { FlatList: MockFlashList } =
    jest.requireActual<typeof import('react-native')>('react-native');

  return {
    FlashList: ReactMock.forwardRef(
      (
        props: FlashListProps<unknown>,
        ref: React.ForwardedRef<FlatList<unknown>>,
      ) =>
        ReactMock.createElement(MockFlashList, {
          ...props,
          initialNumToRender: props.data?.length,
          ref,
        } as unknown as React.ComponentPropsWithRef<typeof MockFlashList>),
    ),
  };
});

jest.mock(
  '#app/components/UI/SocialLeaderboard/hooks/useSocialProfileId',
  () => ({
    useSocialProfileId: () => ({
      profileId: mockViewerProfileId,
      isLoading: false,
    }),
  }),
);

jest.mock('react-redux', () => ({ useSelector: jest.fn(() => true) }));

const mockUseSocialFeedScreenView = jest.fn();
jest.mock('../socialFeedTracking', () => ({
  SocialFeedTrackingProvider: ({ children }: { children: React.ReactNode }) =>
    children,
  useSocialFeedTracking: () => ({}),
  useSocialFeedScreenView: (...args: unknown[]) =>
    mockUseSocialFeedScreenView(...args),
  useSocialFeedSessionAnalytics: () => ({ recordScroll: jest.fn() }),
  socialFeedTracksLocation: () => false,
}));
import { getSocialFeedPostSkeletonTestId } from './SocialFeedPostSkeleton.testIds';
import {
  SOCIAL_FEED_EMPTY_TEST_ID,
  SOCIAL_FEED_RETRY_TEST_ID,
} from './SocialFeedStates.testIds';
import { getSocialV1FeedEntryDividerTestId } from './SocialV1FeedPostList.testIds';
import {
  SocialFeedSurfaceProvider,
  useSocialFeedSurface,
} from '../SocialFeedSurface';
import { useSocialTabFirstContentTrace } from '../../../Views/SocialLeaderboard/SocialV1View/performance/useSocialTabFirstContentTrace';
import type { SocialPerformanceContext } from '#app/components/UI/SocialLeaderboard/socialPerformance';

jest.mock(
  '../../../Views/SocialLeaderboard/SocialV1View/performance/useSocialTabFirstContentTrace',
  () => ({ useSocialTabFirstContentTrace: jest.fn() }),
);

jest.mock('@react-navigation/native', () => ({
  useIsFocused: jest.fn(() => true),
}));

jest.mock('../data/useSocialFeed', () => ({
  useSocialFeed: jest.fn(),
}));

jest.mock('../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(() => null),
}));

jest.mock('../../../../util/deviceCapability', () => ({
  getHardwareTier: jest.fn(() => null),
}));

jest.mock('../live/SocialLivePricesContext', () => ({
  useSocialLivePrices: jest.fn(() => null),
}));

const mockIsEntryHidden = jest.fn((_entry: { postId: string }) => false);
jest.mock('./SocialEntryOptionsBottomSheet', () => ({
  useSocialEntryModeration: () => ({ isEntryHidden: mockIsEntryHidden }),
}));

jest.mock('./SocialFeedPostShell', () => {
  const { Text: MockText } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({
      post,
      onPositionPress,
    }: {
      post: { id: string };
      onPositionPress?: (post: { id: string }) => void;
    }) => (
      <MockText onPress={() => onPositionPress?.(post)}>{post.id}</MockText>
    ),
  };
});

jest.mock('./FeedItemEntryAnimation', () => ({
  __esModule: true,
  default: jest.fn(({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  )),
  createFeedItemEntryScheduler: () => () => 0,
  FEED_ITEM_ENTRY_DURATION_MS: 500,
  FEED_ROW_SLIDE_MS_LOW: 250,
}));

jest.mock('react-native-reanimated', () => {
  const Reanimated = jest.requireActual('react-native-reanimated/mock');
  return {
    ...Reanimated,
    useAnimatedScrollHandler: jest.fn(() => 'near-top-handler'),
    useComposedEventHandler: jest.fn(() => undefined),
    useReducedMotion: jest.fn(() => false),
  };
});

type NearTopWorklet = (
  event: { contentOffset: { y: number } },
  context: Record<string, unknown>,
) => void;

const mockUseSocialFeed = jest.mocked(useSocialFeed);
const mockUseIsFocused = jest.mocked(useIsFocused);
const mockUseNetworkTier = jest.mocked(useNetworkTier);
const mockGetHardwareTier = jest.mocked(getHardwareTier);
const mockUseSocialLivePrices = jest.mocked(useSocialLivePrices);
const mockFeedItemEntryAnimation = jest.mocked(FeedItemEntryAnimation);
const mockUseAnimatedScrollHandler = jest.mocked(useAnimatedScrollHandler);
const mockUseComposedEventHandler = jest.mocked(useComposedEventHandler);
const mockUseSocialTabFirstContentTrace = jest.mocked(
  useSocialTabFirstContentTrace,
);

const performanceContext = (
  overrides: Partial<SocialPerformanceContext> = {},
): SocialPerformanceContext => ({
  enabled: true,
  hardwareTier: null,
  isActive: true,
  isFocused: true,
  networkTier: null,
  ...overrides,
});

const inlineRow = (key: string, afterIndex: number): SocialFeedInlineRow => ({
  key,
  afterIndex,
  render: () => <Text>{key}</Text>,
});

/** Text of every post and inline row on screen, top to bottom. */
const renderedRowTexts = (pattern: RegExp) =>
  screen.getAllByText(pattern).map((node) => node.props.children);

const SurfaceProbe: React.FC = () => {
  const { showMockedFields } = useSocialFeedSurface();
  return <Text>{`mocked:${showMockedFields}`}</Text>;
};

const query: SocialFeedQuery = { scope: 'all' };

const post = (id: string): SocialV1FeedPost => ({
  id,
  authorHandle: 'ada',
  timestampMs: 1,
  reactions: [],
  item: mockOpenPerpsFeedItem({ id }),
});

const feedState = (
  overrides: Partial<SocialFeedState> = {},
): SocialFeedState => ({
  posts: [],
  rows: [],
  isLoading: false,
  isFetchingNextPage: false,
  hasNextPage: false,
  loadMore: jest.fn(),
  error: null,
  refresh: jest.fn(async () => undefined),
  dataUpdatedAt: 1,
  ...overrides,
});

const realtimeState = (
  pendingNewCount = 0,
  hasPendingUpdate: (feedItemId: string) => boolean = () => false,
) => ({
  pendingNewCount,
  revealPending: jest.fn(),
  hasPendingUpdate,
  entrances: createSocialFeedEntrances(),
});

let client: QueryClient;
const QueryWrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const render = (view: React.ReactElement) =>
  renderComponent(view, { wrapper: QueryWrapper });

const renderFeed = (
  props: Partial<React.ComponentProps<typeof SocialFeedVirtualized>> = {},
) =>
  render(
    <SocialFeedVirtualized
      {...query}
      location="social_live"
      scrollMode="virtualized"
      scrollTestID="feed-scroll"
      {...props}
    />,
  );

const getList = () => screen.UNSAFE_getByType(FlatList);

const lastFeedOptions = () => mockUseSocialFeed.mock.lastCall?.[1];

describe('shouldSlideFeedCell', () => {
  it('slides a row shifted by one inserted post', () => {
    expect(shouldSlideFeedCell(1, 180)).toBe(true);
  });

  it('snaps a recycled cell that jumps several rows', () => {
    expect(shouldSlideFeedCell(8, 900)).toBe(false);
  });

  it('snaps when the cell did not move', () => {
    expect(shouldSlideFeedCell(0, 0)).toBe(false);
  });
});

describe('SocialFeedVirtualized', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseSocialFeed.mockReturnValue(feedState());
    mockUseIsFocused.mockReturnValue(true);
    mockUseNetworkTier.mockReturnValue(null);
    mockGetHardwareTier.mockReturnValue(null);
    mockUseSocialLivePrices.mockReturnValue(null);
    mockIsEntryHidden.mockReturnValue(false);
    mockViewerProfileId = undefined;
    client = new QueryClient();
  });

  afterEach(() => {
    cleanup();
    client.clear();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('pads the list clear of the floating tab bar', () => {
    render(
      <FloatingTabBarInsetContext.Provider value={84}>
        <SocialFeedVirtualized
          {...query}
          location="social_following"
          scrollMode="virtualized"
          scrollTestID="feed-scroll"
        />
      </FloatingTabBarInsetContext.Provider>,
    );

    expect(StyleSheet.flatten(getList().props.contentContainerStyle)).toEqual(
      expect.objectContaining({ paddingBottom: 108 }),
    );
  });

  it('renders posts with a divider below every post but the last', () => {
    mockUseSocialFeed.mockReturnValue(
      feedState({ posts: [post('one'), post('two')] }),
    );

    renderFeed();

    expect(screen.getByText('one')).toBeOnTheScreen();
    expect(screen.getByText('two')).toBeOnTheScreen();
    expect(
      screen.getByTestId(getSocialV1FeedEntryDividerTestId('social_live-one')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(
        getSocialV1FeedEntryDividerTestId('social_live-two'),
      ),
    ).toBeNull();
  });

  it('keeps the existing first post divider-free when a post lands on top', () => {
    mockUseSocialFeed.mockReturnValue(feedState({ posts: [post('one')] }));
    const { rerender } = renderFeed();
    const dividerBeforeInsert = screen.queryByTestId(
      getSocialV1FeedEntryDividerTestId('social_live-one'),
    );

    mockUseSocialFeed.mockReturnValue(
      feedState({ posts: [post('new'), post('one')] }),
    );
    rerender(
      <SocialFeedVirtualized
        {...query}
        location="social_live"
        scrollMode="virtualized"
        scrollTestID="feed-scroll"
      />,
    );

    expect(dividerBeforeInsert).toBeNull();
    expect(
      screen.queryByTestId(
        getSocialV1FeedEntryDividerTestId('social_live-one'),
      ),
    ).toBeNull();
    expect(
      screen.getByTestId(getSocialV1FeedEntryDividerTestId('social_live-new')),
    ).toBeOnTheScreen();
  });

  it('hides posts the viewer hid', () => {
    mockIsEntryHidden.mockImplementation(
      ({ postId }: { postId: string }) => postId === 'one',
    );
    mockUseSocialFeed.mockReturnValue(
      feedState({ posts: [post('one'), post('two')] }),
    );

    renderFeed();

    expect(screen.queryByText('one')).toBeNull();
    expect(screen.getByText('two')).toBeOnTheScreen();
  });

  it('reorders the shown posts with comparePosts, ties keeping the feed order', () => {
    const posts = [post('one'), post('two'), post('three')];
    mockUseSocialFeed.mockReturnValue(feedState({ posts }));
    const rank: Record<string, number> = { one: 1, two: 0, three: 1 };

    renderFeed({
      comparePosts: (left, right) => rank[left.id] - rank[right.id],
    });

    expect(
      screen
        .getAllByText(/^(one|two|three)$/u)
        .map((node) => node.props.children),
    ).toEqual(['two', 'one', 'three']);
    expect(posts.map(({ id }) => id)).toEqual(['one', 'two', 'three']);
  });

  it('passes the realtime, pause, and filter options to the feed', () => {
    const filterPost = jest.fn(() => true);

    renderFeed({ realtime: true, paused: true, filterPost });

    expect(mockUseSocialFeed).toHaveBeenCalledWith(query, {
      enabled: true,
      realtime: true,
      paused: true,
      nearTop: true,
      holdNewPosts: false,
      filterPost,
      windowed: true,
    });
  });

  it('bounds loaded pages on global feeds while keeping profile and following unbounded', () => {
    renderFeed();
    expect(lastFeedOptions()?.windowed).toBe(true);

    renderFeed({ scope: 'trending' });
    expect(lastFeedOptions()?.windowed).toBe(true);

    renderFeed({ profileId: 'profile-1' });
    expect(lastFeedOptions()?.windowed).toBe(false);

    renderFeed({ scope: 'following_v1' });
    expect(lastFeedOptions()?.windowed).toBe(false);
  });

  it('restores the anchor post with its viewport offset when a page is evicted', async () => {
    const initialPosts = Array.from({ length: 12 }, (_, index) =>
      post(`post-${index}`),
    );
    mockUseSocialFeed.mockReturnValue(
      feedState({ posts: initialPosts, hasPreviousPage: true }),
    );

    const scrollToIndex = jest
      .spyOn(FlatList.prototype, 'scrollToIndex')
      .mockImplementation(() => Promise.resolve() as unknown as void);
    const listProto = FlatList.prototype as unknown as {
      getLayout?: jest.Mock;
      getFirstItemOffset?: jest.Mock;
      getAbsoluteLastScrollOffset?: jest.Mock;
    };
    listProto.getLayout = jest.fn(() => ({
      x: 0,
      y: 500,
      width: 390,
      height: 120,
    }));
    listProto.getFirstItemOffset = jest.fn(() => 20);
    listProto.getAbsoluteLastScrollOffset = jest.fn(() => 560);

    try {
      const { rerender } = renderFeed();

      const nearTopWorklet = (
        useAnimatedScrollHandler as jest.Mock
      ).mock.calls.at(-1)?.[0]?.onScroll as (
        event: { contentOffset: { y: number } },
        context: { nearTop?: boolean },
      ) => void;
      act(() => {
        nearTopWorklet({ contentOffset: { y: 560 } }, {});
      });
      await waitFor(() => expect(lastFeedOptions()?.nearTop).toBe(false));

      const anchorPost = initialPosts[8];
      act(() => {
        getList().props.onViewableItemsChanged({
          viewableItems: [
            {
              item: { kind: 'post', post: anchorPost },
              isViewable: true,
              index: 8,
            } as ViewToken<SocialFeedListItem>,
          ],
        });
      });

      const evictedPosts = initialPosts.slice(6);
      mockUseSocialFeed.mockReturnValue(
        feedState({ posts: evictedPosts, hasPreviousPage: true }),
      );
      rerender(
        <SocialFeedVirtualized
          {...query}
          location="social_live"
          scrollMode="virtualized"
          scrollTestID="feed-scroll"
        />,
      );

      expect(scrollToIndex).toHaveBeenCalledWith({
        index: 2,
        animated: false,
        viewOffset: -40,
      });
    } finally {
      scrollToIndex.mockRestore();
      delete listProto.getLayout;
      delete listProto.getFirstItemOffset;
      delete listProto.getAbsoluteLastScrollOffset;
    }
  });

  describe('anchor restore when pages are evicted', () => {
    const anchorPosts = Array.from({ length: 12 }, (_, index) =>
      post(`post-${index}`),
    );
    const scrollToIndexSpy = () =>
      jest
        .spyOn(FlatList.prototype, 'scrollToIndex')
        .mockImplementation(() => Promise.resolve() as unknown as void);

    const scrollAway = () => {
      mockUseSocialFeed.mockReturnValue(
        feedState({ posts: anchorPosts, hasPreviousPage: true }),
      );
      const view = renderFeed();
      const nearTopWorklet = (
        useAnimatedScrollHandler as jest.Mock
      ).mock.calls.at(-1)?.[0]?.onScroll as (
        event: { contentOffset: { y: number } },
        context: { nearTop?: boolean },
      ) => void;
      act(() => {
        nearTopWorklet({ contentOffset: { y: 560 } }, {});
      });
      return view.rerender;
    };

    const viewPost = (index: number | null): void => {
      act(() => {
        getList().props.onViewableItemsChanged({
          viewableItems:
            index === null
              ? []
              : [
                  {
                    item: { kind: 'post', post: anchorPosts[index] },
                    isViewable: true,
                    index,
                  } as ViewToken<SocialFeedListItem>,
                ],
        });
      });
    };

    const evictFirstPages = (
      rerender: ReturnType<typeof renderFeed>['rerender'],
    ): void => {
      mockUseSocialFeed.mockReturnValue(
        feedState({ posts: anchorPosts.slice(6), hasPreviousPage: true }),
      );
      rerender(
        <SocialFeedVirtualized
          {...query}
          location="social_live"
          scrollMode="virtualized"
          scrollTestID="feed-scroll"
        />,
      );
    };

    it('restores the anchor when previous pages are prepended at the top', async () => {
      const scrollToIndex = scrollToIndexSpy();
      try {
        mockUseSocialFeed.mockReturnValue(
          feedState({ posts: anchorPosts.slice(6), hasPreviousPage: true }),
        );
        const { rerender } = renderFeed();
        await waitFor(() => expect(lastFeedOptions()?.nearTop).toBe(true));

        act(() => {
          getList().props.onViewableItemsChanged({
            viewableItems: [
              {
                item: { kind: 'post', post: anchorPosts[8] },
                isViewable: true,
                index: 2,
              } as ViewToken<SocialFeedListItem>,
            ],
          });
        });

        mockUseSocialFeed.mockReturnValue(feedState({ posts: anchorPosts }));
        rerender(
          <SocialFeedVirtualized
            {...query}
            location="social_live"
            scrollMode="virtualized"
            scrollTestID="feed-scroll"
          />,
        );

        expect(scrollToIndex).toHaveBeenCalledWith(
          expect.objectContaining({
            index: 8,
            animated: false,
          }),
        );
      } finally {
        scrollToIndex.mockRestore();
      }
    });

    it('does not scroll past new posts when the first page refreshes at the top', async () => {
      const scrollToIndex = scrollToIndexSpy();
      try {
        mockUseSocialFeed.mockReturnValue(
          feedState({ posts: anchorPosts.slice(6) }),
        );
        const { rerender } = renderFeed();
        await waitFor(() => expect(lastFeedOptions()?.nearTop).toBe(true));

        act(() => {
          getList().props.onViewableItemsChanged({
            viewableItems: [
              {
                item: { kind: 'post', post: anchorPosts[6] },
                isViewable: true,
                index: 0,
              } as ViewToken<SocialFeedListItem>,
            ],
          });
        });

        mockUseSocialFeed.mockReturnValue(feedState({ posts: anchorPosts }));
        rerender(
          <SocialFeedVirtualized
            {...query}
            location="social_live"
            scrollMode="virtualized"
            scrollTestID="feed-scroll"
          />,
        );

        expect(scrollToIndex).not.toHaveBeenCalled();
      } finally {
        scrollToIndex.mockRestore();
      }
    });

    it('leaves the scroll position alone when no post is in view', async () => {
      const scrollToIndex = scrollToIndexSpy();
      try {
        const rerender = scrollAway();
        await waitFor(() => expect(lastFeedOptions()?.nearTop).toBe(false));
        viewPost(null);

        evictFirstPages(rerender);

        expect(scrollToIndex).not.toHaveBeenCalled();
      } finally {
        scrollToIndex.mockRestore();
      }
    });

    it('restores the anchor without a viewport offset when the list exposes no layout', async () => {
      const scrollToIndex = scrollToIndexSpy();
      try {
        const rerender = scrollAway();
        await waitFor(() => expect(lastFeedOptions()?.nearTop).toBe(false));
        viewPost(8);

        evictFirstPages(rerender);

        expect(scrollToIndex).toHaveBeenCalledWith({
          index: 2,
          animated: false,
        });
      } finally {
        scrollToIndex.mockRestore();
      }
    });

    it('leaves the list alone when the anchor shifts by no more than one batch', async () => {
      const scrollToIndex = scrollToIndexSpy();
      try {
        const rerender = scrollAway();
        await waitFor(() => expect(lastFeedOptions()?.nearTop).toBe(false));
        viewPost(8);

        mockUseSocialFeed.mockReturnValue(
          feedState({ posts: anchorPosts.slice(1), hasPreviousPage: true }),
        );
        rerender(
          <SocialFeedVirtualized
            {...query}
            location="social_live"
            scrollMode="virtualized"
            scrollTestID="feed-scroll"
          />,
        );

        expect(scrollToIndex).not.toHaveBeenCalled();
      } finally {
        scrollToIndex.mockRestore();
      }
    });

    it('swallows a rejected anchor restore', async () => {
      const scrollToIndex = jest
        .spyOn(FlatList.prototype, 'scrollToIndex')
        .mockImplementation(
          () =>
            Promise.reject(new Error('not laid out yet')) as unknown as void,
        );
      try {
        const rerender = scrollAway();
        await waitFor(() => expect(lastFeedOptions()?.nearTop).toBe(false));
        viewPost(8);

        evictFirstPages(rerender);

        await waitFor(() => expect(scrollToIndex).toHaveBeenCalledTimes(1));
      } finally {
        scrollToIndex.mockRestore();
      }
    });
  });

  it('wires onStartReached to loadPrevious only when newer pages were evicted', () => {
    const loadPrevious = jest.fn();
    mockUseSocialFeed.mockReturnValue(
      feedState({
        posts: [post('one')],
        hasPreviousPage: true,
        loadPrevious,
      }),
    );

    renderFeed();

    expect(getList().props.onStartReached).toBe(loadPrevious);
    expect(getList().props.maintainVisibleContentPosition).toEqual({
      disabled: true,
    });
  });

  it('keeps maintainVisibleContentPosition disabled across scroll transitions', async () => {
    mockUseSocialFeed.mockReturnValue(feedState({ posts: [post('one')] }));
    renderFeed();
    const nearTopWorklet = (
      mockUseAnimatedScrollHandler.mock.calls[0][0] as {
        onScroll: NearTopWorklet;
      }
    ).onScroll;

    act(() => {
      nearTopWorklet({ contentOffset: { y: 120 } }, {});
    });

    await waitFor(() => expect(lastFeedOptions()?.nearTop).toBe(false));
    expect(getList().props.maintainVisibleContentPosition).toEqual({
      disabled: true,
    });
    expect(getList().props.onStartReached).toBeUndefined();
  });

  it('keeps the slide-in animation at the top of the newest page', () => {
    mockUseSocialFeed.mockReturnValue(feedState({ posts: [post('one')] }));

    renderFeed();

    expect(getList().props.maintainVisibleContentPosition).toEqual({
      disabled: true,
    });
    expect(getList().props.onStartReached).toBeUndefined();
  });

  it('stops fetching while unfocused', () => {
    mockUseIsFocused.mockReturnValue(false);

    renderFeed();

    expect(lastFeedOptions()?.enabled).toBe(false);
  });

  it('pauses an inactive pager tab even after its first activation', () => {
    renderFeed({ enabled: true, isActive: false });

    expect(lastFeedOptions()?.enabled).toBe(false);
  });

  it('reads the visible Perps feed with its native refresh control', () => {
    renderFeed({
      location: 'perps_market_details',
      enabled: true,
      isActive: false,
    });

    expect(lastFeedOptions()?.enabled).toBe(true);
  });

  it('stops fetching offline and replaces the cold skeleton with an offline state', () => {
    mockUseNetworkTier.mockReturnValue('NONE');
    mockUseSocialFeed.mockReturnValue(feedState({ dataUpdatedAt: undefined }));

    renderFeed();

    expect(lastFeedOptions()?.enabled).toBe(false);
    expect(mockUseSocialFeedScreenView).toHaveBeenCalledWith(
      'social_live',
      undefined,
      [true, false, false],
      undefined,
    );
    expect(screen.getByText(strings('offline_mode.title'))).toBeOnTheScreen();
    expect(screen.queryByTestId(getSocialFeedPostSkeletonTestId(0))).toBeNull();
  });

  it('shows the offline message above inline rows after a failed first page', () => {
    mockUseNetworkTier.mockReturnValue('NONE');
    mockUseSocialFeed.mockReturnValue(
      feedState({ dataUpdatedAt: undefined, error: 'feed down' }),
    );

    renderFeed({
      inlineRows: [inlineRow('rail', 3)],
      emptyState: <Text>nothing trending</Text>,
    });

    expect(screen.getByText(strings('offline_mode.title'))).toBeOnTheScreen();
    expect(screen.queryByText('nothing trending')).not.toBeOnTheScreen();
  });

  it('holds new posts on slow cellular', () => {
    mockUseNetworkTier.mockReturnValue('SLOW_CELLULAR');

    renderFeed();

    expect(lastFeedOptions()).toEqual(
      expect.objectContaining({ enabled: true, holdNewPosts: true }),
    );
  });

  it('shows two placeholder posts on low-end hardware', () => {
    mockGetHardwareTier.mockReturnValue('LOW');
    mockUseSocialFeed.mockReturnValue(feedState({ isLoading: true }));

    renderFeed();

    expect(
      screen.getByTestId(getSocialFeedPostSkeletonTestId(1)),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId(getSocialFeedPostSkeletonTestId(2))).toBeNull();
  });

  it('uses a smaller draw distance and reduced motion on low-end hardware', () => {
    mockGetHardwareTier.mockReturnValue('LOW');
    mockUseSocialFeed.mockReturnValue(feedState({ posts: [post('one')] }));

    renderFeed();

    expect(getList().props).toEqual(
      expect.objectContaining({
        drawDistance: 200,
        maintainVisibleContentPosition: { disabled: true },
      }),
    );
    expect(mockFeedItemEntryAnimation.mock.lastCall?.[0]).toEqual(
      expect.objectContaining({ reducedMotion: true }),
    );
  });

  it('keeps the default draw distance and skeleton while tiers are unknown', () => {
    mockUseSocialFeed.mockReturnValue(feedState({ isLoading: true }));

    renderFeed();

    expect(getList().props).toEqual(
      expect.objectContaining({
        drawDistance: 400,
        maintainVisibleContentPosition: { disabled: true },
      }),
    );
    expect(
      screen.getByTestId(getSocialFeedPostSkeletonTestId(3)),
    ).toBeOnTheScreen();
    expect(lastFeedOptions()).toEqual(
      expect.objectContaining({ enabled: true, holdNewPosts: false }),
    );
  });

  it('uses separate recycling pools for each row shape', () => {
    const items: SocialFeedListItem[] = [
      { kind: 'post', post: post('one') },
      { kind: 'inline', row: inlineRow('rail', 1) },
      { kind: 'placeholder' },
    ];

    const itemTypes = items.map(getSocialFeedListItemType);

    expect(itemTypes).toEqual(['post-perpsOpen', 'inline-rail', 'placeholder']);
  });

  it('does not key a row, so a recycled cell updates in place', () => {
    renderFeed();
    const renderItem = getList().props.renderItem as (info: {
      item: SocialFeedListItem;
      index: number;
    }) => React.ReactElement;
    const items: SocialFeedListItem[] = [
      { kind: 'post', post: post('one') },
      { kind: 'post', post: post('two') },
      { kind: 'inline', row: inlineRow('rail', 1) },
      { kind: 'placeholder' },
    ];

    expect(items.map((item, index) => renderItem({ item, index }).key)).toEqual(
      [null, null, null, null],
    );
  });

  it('composes the host scroll handler and reports leaving the top', async () => {
    const hostOnScroll = jest.fn();
    renderFeed({ onScroll: hostOnScroll as never });
    const nearTopWorklet = (
      mockUseAnimatedScrollHandler.mock.calls[0][0] as {
        onScroll: NearTopWorklet;
      }
    ).onScroll;

    act(() => {
      nearTopWorklet({ contentOffset: { y: 120 } }, {});
    });

    expect(mockUseComposedEventHandler).toHaveBeenCalledWith([
      hostOnScroll,
      'near-top-handler',
    ]);
    await waitFor(() => expect(lastFeedOptions()?.nearTop).toBe(false));
  });

  it('scrolls the list through the page ref', () => {
    const scrollToOffset = jest
      .spyOn(FlatList.prototype, 'scrollToOffset')
      .mockImplementation(() => undefined);
    const pageRef = React.createRef<SocialFeedPageHandle>();
    renderFeed({ pageRef });

    act(() => {
      pageRef.current?.scrollToOffset(12, true);
    });

    expect(scrollToOffset).toHaveBeenCalledWith({ offset: 12, animated: true });
  });

  it('loads the next page at the end of the list', () => {
    const loadMore = jest.fn();
    mockUseSocialFeed.mockReturnValue(feedState({ loadMore }));
    renderFeed();

    act(() => {
      getList().props.onEndReached();
    });

    expect(loadMore).toHaveBeenCalledTimes(1);
  });

  describe('enabled', () => {
    it('fetches by default', () => {
      renderFeed();

      expect(lastFeedOptions()?.enabled).toBe(true);
    });

    it('stops fetching when the host turns the feed off', () => {
      renderFeed({ enabled: false });

      expect(lastFeedOptions()?.enabled).toBe(false);
    });

    it('shows no rows, placeholder, or footer while off', () => {
      mockUseSocialFeed.mockReturnValue(
        feedState({
          posts: [post('p1'), post('p2')],
          error: 'boom',
          dataUpdatedAt: undefined,
        }),
      );

      renderFeed({ enabled: false });

      expect(screen.queryByText('p1')).toBeNull();
      expect(screen.queryByText('p2')).toBeNull();
      expect(screen.queryByTestId(SOCIAL_FEED_RETRY_TEST_ID)).toBeNull();
      expect(
        screen.queryByTestId(getSocialFeedPostSkeletonTestId(0)),
      ).toBeNull();
    });

    it('does not load the next page while off', () => {
      renderFeed({ enabled: false });

      expect(getList().props.onEndReached).toBeUndefined();
    });

    it('still tells the host about a pull-to-refresh but skips the feed refetch', async () => {
      jest.useFakeTimers();
      const refresh = jest.fn(async () => undefined);
      const onRefresh = jest.fn();
      mockUseSocialFeed.mockReturnValue(feedState({ refresh }));
      renderFeed({ enabled: false, onRefresh });

      await act(async () => {
        getList().props.onAccessibilityAction({
          nativeEvent: { actionName: 'activate' },
        });
        await Promise.resolve();
        jest.advanceTimersByTime(REFRESH_MIN_DURATION_MS);
        await Promise.resolve();
      });

      expect(onRefresh).toHaveBeenCalledTimes(1);
      expect(refresh).not.toHaveBeenCalled();
    });

    it('shows the rows again when turned back on', () => {
      mockUseSocialFeed.mockReturnValue(feedState({ posts: [post('p1')] }));
      const { rerender } = renderFeed({ enabled: false });
      expect(screen.queryByText('p1')).toBeNull();

      rerender(
        <SocialFeedVirtualized
          {...query}
          location="social_live"
          scrollMode="virtualized"
          scrollTestID="feed-scroll"
          enabled
        />,
      );

      expect(screen.getByText('p1')).toBeOnTheScreen();
    });
  });

  it('starts the pull-to-refresh spinner at the host offset', () => {
    renderFeed({ refreshProgressViewOffset: 120 });

    expect(
      StyleSheet.flatten(
        screen.getByTestId(PullToRefreshTestIds.INDICATOR).props.style,
      ),
    ).toEqual(expect.objectContaining({ top: 120 }));
  });

  it('applies contentTopInset as top padding on the list container', () => {
    renderFeed({ contentTopInset: 144 });

    expect(
      StyleSheet.flatten(
        screen.getByTestId('feed-scroll').props.contentContainerStyle,
      ),
    ).toEqual(expect.objectContaining({ paddingTop: 144 }));
  });

  it('offsets the pending posts pill container below the floating header', () => {
    renderFeed({ pendingPostsTopOffset: 96 });
    const pillOverlay = screen.UNSAFE_getAllByProps({
      pointerEvents: 'box-none',
    })[0];

    expect(StyleSheet.flatten(pillOverlay.props.style)).toEqual(
      expect.objectContaining({ top: 96 }),
    );
  });

  it('tracks a shared pendingPostsTopOffset for the floating pill container', () => {
    renderFeed({ pendingPostsTopOffset: makeMutable(112) });
    const pillOverlay = screen.UNSAFE_getAllByProps({
      pointerEvents: 'box-none',
    })[0];

    expect(StyleSheet.flatten(pillOverlay.props.style)).toEqual(
      expect.objectContaining({ top: 112 }),
    );
  });

  it('refreshes through the refresh control', async () => {
    jest.useFakeTimers();
    const refresh = jest.fn(async () => undefined);
    mockUseSocialFeed.mockReturnValue(feedState({ refresh }));
    renderFeed();

    await act(async () => {
      getList().props.onAccessibilityAction({
        nativeEvent: { actionName: 'activate' },
      });
      await Promise.resolve();
      jest.advanceTimersByTime(REFRESH_MIN_DURATION_MS);
      await Promise.resolve();
    });

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('drops a stale cache before the pull-to-refresh refetch', async () => {
    jest.useFakeTimers();
    const order: string[] = [];
    const refresh = jest.fn(async () => {
      order.push('refetch');
    });
    const prepareRefresh = jest.fn(async () => {
      order.push('prepare');
    });
    const onRefresh = jest.fn(() => {
      order.push('host');
    });
    mockUseSocialFeed.mockReturnValue(feedState({ refresh }));
    renderFeed({ prepareRefresh, onRefresh });

    await act(async () => {
      getList().props.onAccessibilityAction({
        nativeEvent: { actionName: 'activate' },
      });
      await Promise.resolve();
      jest.advanceTimersByTime(REFRESH_MIN_DURATION_MS);
      await Promise.resolve();
    });

    expect(order).toEqual(['prepare', 'refetch', 'host']);
  });

  it('tells the host about a pull-to-refresh', async () => {
    jest.useFakeTimers();
    const onRefresh = jest.fn();
    renderFeed({ onRefresh });

    await act(async () => {
      getList().props.onAccessibilityAction({
        nativeEvent: { actionName: 'activate' },
      });
      await Promise.resolve();
      jest.advanceTimersByTime(REFRESH_MIN_DURATION_MS);
      await Promise.resolve();
    });

    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('clears the refresh spinner when the host callback throws', async () => {
    jest.useFakeTimers();
    const onRefresh = jest.fn(() => {
      throw new Error('analytics down');
    });
    renderFeed({ onRefresh });

    await act(async () => {
      getList().props.onAccessibilityAction({
        nativeEvent: { actionName: 'activate' },
      });
      await Promise.resolve();
      jest.advanceTimersByTime(REFRESH_MIN_DURATION_MS);
      await Promise.resolve();
    });

    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(getList().props.accessibilityState).toEqual(
      expect.objectContaining({ busy: false }),
    );
  });

  it('holds the refresh spinner for the minimum duration', async () => {
    jest.useFakeTimers();
    renderFeed();

    await act(async () => {
      getList().props.onAccessibilityAction({
        nativeEvent: { actionName: 'activate' },
      });
      await Promise.resolve();
    });
    await act(async () => {
      jest.advanceTimersByTime(REFRESH_MIN_DURATION_MS - 1);
    });
    const refreshingBeforeMinimum = getList().props.accessibilityState?.busy;
    await act(async () => {
      jest.advanceTimersByTime(1);
      await Promise.resolve();
    });

    expect(refreshingBeforeMinimum).toBe(true);
    expect(getList().props.accessibilityState).toEqual(
      expect.objectContaining({ busy: false }),
    );
  });

  const trackRevealSteps = (
    pendingNewCount: number,
    settleRefresh: () => Promise<void> = async () => undefined,
  ) => {
    const calls: string[] = [];
    const realtime = realtimeState(pendingNewCount);
    realtime.revealPending.mockImplementation(() => calls.push('reveal'));
    const refresh = jest.fn(async () => {
      await settleRefresh();
      calls.push('refresh');
    });
    jest
      .spyOn(FlatList.prototype, 'scrollToOffset')
      .mockImplementation(({ offset }) => {
        calls.push(`scroll ${offset}`);
      });
    mockUseSocialFeed.mockReturnValue(feedState({ refresh, realtime }));
    return calls;
  };

  it('reveals held posts from the pill, scrolls to the top, then refreshes', async () => {
    const calls = trackRevealSteps(3);
    renderFeed({ realtime: true });

    await act(async () => {
      fireEvent.press(screen.getByLabelText('3 new updates'));
    });

    expect(calls).toEqual(['reveal', 'scroll 0', 'refresh']);
  });

  it('scrolls to the top from the pill before the refresh settles', async () => {
    const calls = trackRevealSteps(3, () => new Promise(() => undefined));
    renderFeed({ realtime: true });

    await act(async () => {
      fireEvent.press(screen.getByLabelText('3 new updates'));
    });

    expect(calls).toEqual(['reveal', 'scroll 0']);
  });

  describe('position press', () => {
    const positionPost = {
      ...post('post-1'),
      position: { positionId: 'position-1' } as Position,
    };

    it.each([
      ['the feed is live and the card is current', realtimeState(), true],
      [
        'an update to the card is held back',
        realtimeState(0, (id) => id === 'position-1'),
        false,
      ],
      ['the feed is not live', undefined, false],
    ])('reports isSnapshotLive when %s', (_label, realtime, isSnapshotLive) => {
      const onPositionPress = jest.fn();
      mockUseSocialFeed.mockReturnValue(
        feedState({ posts: [positionPost], realtime }),
      );

      renderFeed({ realtime: true, onPositionPress });
      fireEvent.press(screen.getByText('post-1'));

      expect(onPositionPress).toHaveBeenCalledWith(positionPost, {
        isSnapshotLive,
      });
    });
  });

  it('hides the pill without held posts', () => {
    mockUseSocialFeed.mockReturnValue(
      feedState({ realtime: realtimeState(0) }),
    );

    renderFeed({ realtime: true });

    expect(screen.queryByLabelText(/new update/)).toBeNull();
  });

  it('reveals held posts when resumed', async () => {
    const calls = trackRevealSteps(3);
    const { rerender } = renderFeed({ realtime: true, paused: true });

    await act(async () => {
      rerender(
        <SocialFeedVirtualized
          {...query}
          location="social_live"
          scrollMode="virtualized"
          scrollTestID="feed-scroll"
          realtime
          paused={false}
        />,
      );
    });

    expect(calls).toEqual(['reveal', 'scroll 0', 'refresh']);
  });

  it('reveals nothing while staying paused', async () => {
    const calls = trackRevealSteps(3);
    const { rerender } = renderFeed({ realtime: true, paused: true });

    await act(async () => {
      rerender(
        <SocialFeedVirtualized
          {...query}
          location="social_live"
          scrollMode="virtualized"
          scrollTestID="feed-scroll"
          realtime
          paused
        />,
      );
    });

    expect(calls).toEqual([]);
  });

  it('shares paused and the held count with the header', () => {
    mockUseSocialFeed.mockReturnValue(
      feedState({ realtime: realtimeState(2) }),
    );

    renderFeed({
      realtime: true,
      paused: true,
      renderHeader: () => <RealtimeProbe />,
    });

    expect(screen.getByText('2 held, paused')).toBeOnTheScreen();
  });

  it('checks live price visibility once scrolling settles', () => {
    const requestVisibilityCheck = jest.fn();
    mockUseSocialLivePrices.mockReturnValue({
      requestVisibilityCheck,
    } as unknown as ReturnType<typeof useSocialLivePrices>);
    renderFeed();

    act(() => {
      getList().props.onMomentumScrollEnd();
      getList().props.onScrollEndDrag();
    });

    expect(requestVisibilityCheck).toHaveBeenCalledTimes(2);
  });

  it('offers a retry after a failed page while posts stay visible', () => {
    const refresh = jest.fn(async () => undefined);
    mockUseSocialFeed.mockReturnValue(
      feedState({ posts: [post('one')], error: 'next page down', refresh }),
    );
    renderFeed();

    fireEvent.press(screen.getByTestId(SOCIAL_FEED_RETRY_TEST_ID));

    expect(screen.getByText('one')).toBeOnTheScreen();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('loads the query its fields describe', () => {
    const assetIds = ['eip155:999/perp:BTC'] as const;

    renderFeed({ scope: 'trending', assetIds });

    expect(mockUseSocialFeed.mock.lastCall?.[0]).toEqual({
      scope: 'trending',
      assetIds,
    });
  });

  describe('pending posts', () => {
    const VIEWER = 'viewer-profile';
    const pendingPost = () => ({
      ...post('pending-comment-1'),
      commentId: 'comment-1',
      isPending: true,
    });
    const servedComment = () => ({
      ...post('served-comment-1'),
      commentId: 'comment-1',
      realtimeEventId: 'event-1',
    });

    const arrangePendingPost = () => {
      mockViewerProfileId = VIEWER;
      addPendingPost(client, { ownerProfileId: VIEWER, post: pendingPost() });
    };

    it('pins the viewer’s pending post above the feed', () => {
      arrangePendingPost();
      mockUseSocialFeed.mockReturnValue(feedState({ posts: [post('one')] }));

      renderFeed({ pendingPostsSurface: 'trending' });

      expect(renderedRowTexts(/^(pending-comment-1|one)$/)).toEqual([
        'pending-comment-1',
        'one',
      ]);
    });

    it('shows no pending post on a feed without a pending surface', () => {
      arrangePendingPost();
      mockUseSocialFeed.mockReturnValue(feedState({ posts: [post('one')] }));

      renderFeed();

      expect(screen.queryByText('pending-comment-1')).toBeNull();
    });

    it('swaps in the feed’s copy in place once it streams in', () => {
      arrangePendingPost();
      mockUseSocialFeed.mockReturnValue(feedState({ posts: [post('one')] }));
      const { rerender } = renderFeed({ pendingPostsSurface: 'trending' });

      mockUseSocialFeed.mockReturnValue(
        feedState({ posts: [post('one'), servedComment()] }),
      );
      rerender(
        <SocialFeedVirtualized
          {...query}
          location="social_live"
          scrollMode="virtualized"
          pendingPostsSurface="trending"
        />,
      );

      const [pinned] = getList().props.data;
      expect(pinned.post).toEqual(
        expect.objectContaining({
          id: 'pending-comment-1',
          commentId: 'comment-1',
        }),
      );
      expect(pinned.post.isPending).toBeUndefined();
      expect(pinned.post.realtimeEventId).toBeUndefined();
      expect(screen.queryByText('served-comment-1')).toBeNull();
    });

    it('never refetches while waiting for the stream', () => {
      jest.useFakeTimers();
      arrangePendingPost();
      const refresh = jest.fn(async () => undefined);
      mockUseSocialFeed.mockReturnValue(feedState({ refresh }));
      renderFeed({ pendingPostsSurface: 'trending' });

      act(() => {
        jest.advanceTimersByTime(60_000);
      });

      expect(refresh).not.toHaveBeenCalled();
    });

    it('keeps the pending post through a refresh that does not return it', async () => {
      jest.useFakeTimers();
      arrangePendingPost();
      const refresh = jest.fn(async () => undefined);
      mockUseSocialFeed.mockReturnValue(feedState({ refresh }));
      renderFeed({ pendingPostsSurface: 'trending' });

      await act(async () => {
        getList().props.onAccessibilityAction({
          nativeEvent: { actionName: 'activate' },
        });
        await Promise.resolve();
        jest.advanceTimersByTime(REFRESH_MIN_DURATION_MS);
        await Promise.resolve();
      });

      expect(refresh).toHaveBeenCalledTimes(1);
      expect(screen.getByText('pending-comment-1')).toBeOnTheScreen();
    });
  });

  describe('mocked fields', () => {
    it('shows them when the host opts in', () => {
      renderFeed({
        showMockedFields: true,
        renderHeader: () => <SurfaceProbe />,
      });

      expect(screen.getByText('mocked:true')).toBeOnTheScreen();
    });

    it('keeps the outer surface choice when omitted', () => {
      render(
        <SocialFeedSurfaceProvider showMockedFields>
          <SocialFeedVirtualized
            {...query}
            location="social_live"
            scrollMode="virtualized"
            renderHeader={() => <SurfaceProbe />}
          />
        </SocialFeedSurfaceProvider>,
      );

      expect(screen.getByText('mocked:true')).toBeOnTheScreen();
    });
  });

  describe('inline rows', () => {
    const rowTextPattern = /^(one|two|three|rail|empty)$/;

    it('hides the rows while the first page loads', () => {
      mockUseSocialFeed.mockReturnValue(
        feedState({ isLoading: true, dataUpdatedAt: undefined }),
      );

      renderFeed({ inlineRows: [inlineRow('rail', 3)] });

      expect(screen.queryByText('rail')).toBeNull();
      expect(
        screen.getByTestId(getSocialFeedPostSkeletonTestId(0)),
      ).toBeOnTheScreen();
    });

    it('shows the rows under the empty state once the first page is empty', () => {
      renderFeed({
        inlineRows: [inlineRow('rail', 3)],
        emptyState: <Text>empty</Text>,
      });

      expect(renderedRowTexts(rowTextPattern)).toEqual(['empty', 'rail']);
    });

    it('keeps the retry below the rows after a failed first page', () => {
      mockUseSocialFeed.mockReturnValue(
        feedState({ error: 'feed down', dataUpdatedAt: undefined }),
      );

      renderFeed({
        inlineRows: [
          {
            key: 'rail',
            afterIndex: 3,
            render: () => <Text testID="inline-rail">rail</Text>,
          },
        ],
      });
      const orderedIds = screen
        .getAllByTestId(
          new RegExp(`^(inline-rail|${SOCIAL_FEED_RETRY_TEST_ID})$`),
        )
        .map((node) => node.props.testID);

      expect(screen.queryByTestId(SOCIAL_FEED_EMPTY_TEST_ID)).toBeNull();
      expect(orderedIds).toEqual(['inline-rail', SOCIAL_FEED_RETRY_TEST_ID]);
    });

    it('draws a divider under every row but the last, rows included', () => {
      mockUseSocialFeed.mockReturnValue(
        feedState({ posts: [post('one'), post('two')] }),
      );

      renderFeed({ inlineRows: [inlineRow('rail', 1)] });

      expect(
        screen.getByTestId(
          getSocialV1FeedEntryDividerTestId('social_live-one'),
        ),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(
          getSocialV1FeedEntryDividerTestId('social_live-inline-rail'),
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          getSocialV1FeedEntryDividerTestId('social_live-two'),
        ),
      ).toBeNull();
    });

    it('skips the divider when the row draws its own', () => {
      mockUseSocialFeed.mockReturnValue(
        feedState({ posts: [post('one'), post('two')] }),
      );

      renderFeed({
        inlineRows: [{ ...inlineRow('rail', 1), withDivider: false }],
      });

      expect(screen.getByText('rail')).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          getSocialV1FeedEntryDividerTestId('social_live-inline-rail'),
        ),
      ).toBeNull();
      expect(
        screen.getByTestId(
          getSocialV1FeedEntryDividerTestId('social_live-one'),
        ),
      ).toBeOnTheScreen();
    });
  });

  it('renders the host empty state in place of the default one', () => {
    renderFeed({ emptyState: <Text>nothing trending</Text> });

    expect(screen.getByText('nothing trending')).toBeOnTheScreen();
    expect(screen.queryByTestId(SOCIAL_FEED_EMPTY_TEST_ID)).toBeNull();
  });

  describe('performance', () => {
    it('traces the initial fetch for the tab while the context is enabled', () => {
      renderFeed({
        performance: { tab: 'trending', context: performanceContext() },
      });

      expect(lastFeedOptions()?.performance).toEqual({ tab: 'trending' });
    });

    it('does not trace the initial fetch while the context is disabled', () => {
      renderFeed({
        performance: {
          tab: 'trending',
          context: performanceContext({ enabled: false }),
        },
      });

      expect(lastFeedOptions()?.performance).toBeUndefined();
    });

    it('runs no first-content trace without a performance context', () => {
      renderFeed();

      expect(mockUseSocialTabFirstContentTrace).not.toHaveBeenCalled();
    });

    it.each<[string, Partial<SocialFeedState>, string | null, boolean]>([
      ['content once posts render', { posts: [post('one')] }, 'content', true],
      [
        'error when a failure leaves the list empty',
        { error: 'feed down', dataUpdatedAt: undefined },
        'error',
        false,
      ],
      ['empty when the settled first page is empty', {}, 'empty', true],
      [
        'nothing while the first page loads',
        { isLoading: true, dataUpdatedAt: undefined },
        null,
        false,
      ],
    ])('reports %s', (_label, overrides, expectedState, expectedUsableData) => {
      const context = performanceContext();
      mockUseSocialFeed.mockReturnValue(feedState(overrides));

      renderFeed({ performance: { tab: 'trending', context } });

      expect(mockUseSocialTabFirstContentTrace).toHaveBeenLastCalledWith({
        tab: 'trending',
        contentState: expectedState,
        hasUsableData: expectedUsableData,
        performance: context,
      });
    });
  });
});

describe('viewablePostIds', () => {
  const token = (
    id: string,
    isViewable: boolean,
  ): ViewToken<SocialFeedListItem> => ({
    item: { kind: 'post', post: { id } as SocialV1FeedPost },
    key: id,
    index: 0,
    isViewable,
    timestamp: 0,
  });

  it('keeps posts that are on screen', () => {
    const ids = viewablePostIds([
      token('on-screen', true),
      token('buffered', false),
    ]);

    expect([...ids]).toEqual(['on-screen']);
  });
});
