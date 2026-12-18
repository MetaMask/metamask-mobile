import type { Position } from '#app/core/Social';
import {
  clearSocialTestSession,
  jsonResponse,
  setupSocialTestSession,
} from '#app/core/Social/testUtils';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { AccessibilityInfo, View } from 'react-native';
import Routes from '../../../../constants/navigation/Routes';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import { TRADER_STAT_ROTATION_MS } from '../utils/traderStats';
import { SOCIAL_FEED_COPY_TRADE_GEO_BLOCK_TEST_ID } from '../hooks/useCopyTradeToPerps';
import { translateComment } from '../translateComment';
import {
  mockClosedPerpsFeedItem,
  mockOpenPerpsFeedItem,
  mockOpenSpotFeedItem,
} from '../mocks/socialV1Feed.mock';
import type { SocialV1FeedPost } from '../types';
import { SocialFeedSurfaceProvider } from '../SocialFeedSurface';
import {
  clearPendingReactionResume,
  resumePendingReaction,
  setPendingReactionResume,
  takePendingReactionResume,
} from '../reactionResume';
import SocialFeedPostShell from './SocialFeedPostShell';
import { SocialFeedPostShellSelectorsIDs } from './SocialFeedPostShell.testIds';
import { SocialFeedWindowOffsetContext } from './SocialFeedWindowOffsetContext';
import { ReactionPickerBalloonSelectorsIDs } from './ReactionPickerBalloon.testIds';
import { SocialCopyCountInfoSheetSelectorsIDs } from './SocialCopyCountInfoSheet.testIds';
import {
  ImpactMoment,
  playImpact,
  playSelection,
} from '../../../../util/haptics';
import { getHardwareTier } from '../../../../util/deviceCapability';
import {
  REACTION_EMOJI_BURST_PARTICLE_TEST_ID,
  REACTION_EMOJI_BURST_TEST_ID,
} from './ReactionEmojiBurst';
import { shareSocialPost } from '../../../Views/SocialLeaderboard/navigation/socialTraderDeeplink';

jest.mock('../../../../util/haptics');

jest.mock(
  '../../../Views/SocialLeaderboard/navigation/socialTraderDeeplink',
  () => ({
    ...jest.requireActual(
      '../../../Views/SocialLeaderboard/navigation/socialTraderDeeplink',
    ),
    shareSocialPost: jest.fn().mockResolvedValue(true),
  }),
);

jest.mock('../../../../util/deviceCapability', () => ({
  ...jest.requireActual('../../../../util/deviceCapability'),
  getHardwareTier: jest.fn(() => 'HIGH'),
}));

const mockGetHardwareTier = jest.mocked(getHardwareTier);

const mockAnimatedNumericTextRender = jest.fn();

jest.mock(
  '../../../../component-library/components-temp/AnimatedNumericText/AnimatedNumericText',
  () => {
    const { createElement } = jest.requireActual('react');
    const actual = jest.requireActual(
      '../../../../component-library/components-temp/AnimatedNumericText/AnimatedNumericText',
    ).default;
    return {
      __esModule: true,
      default: (props: object) => {
        mockAnimatedNumericTextRender(props);
        return createElement(actual, props);
      },
    };
  },
);

const mockEnsureSocialTermsAccepted = jest.fn<
  boolean,
  [unknown, { onAccepted?: () => void }?]
>(() => true);
const mockHasPendingSocialEntry = jest.fn<boolean, []>(() => false);
jest.mock(
  '../../../Views/SocialLeaderboard/terms/socialTermsAcceptance',
  () => ({
    ...jest.requireActual(
      '../../../Views/SocialLeaderboard/terms/__mocks__/socialTermsAcceptance',
    ),
    ensureSocialTermsAccepted: (
      navigate: unknown,
      options?: { onAccepted?: () => void },
    ) => mockEnsureSocialTermsAccepted(navigate, options),
    hasPendingSocialEntry: () => mockHasPendingSocialEntry(),
  }),
);

jest.mock(
  '#app/components/UI/SocialLeaderboard/hooks/useSocialProfileId',
  () => ({
    useSocialProfileId: () => ({
      profileId: 'viewer-profile-id',
      isLoading: false,
    }),
  }),
);

jest.mock('react-native-device-info', () => ({
  getModel: async () => 'iPhone 12',
  getApplicationName: async () => 'applicationName',
  getVersion: jest.fn(() => '99.0.0'),
  getSystemVersion: () => '14.5',
  getBuildNumber: async () => '500',
  hasNotch: () => true,
  getBrand: () => 'Apple',
  getTotalMemorySync: () => 4 * 1024 ** 3,
}));

jest.mock('../translateComment', () => ({
  translateComment: jest.fn().mockResolvedValue({ state: 'translationFailed' }),
}));

const mockEnsureSocialProfileOnboarding = jest.fn(() => true);

jest.mock(
  '../../../Views/SocialLeaderboard/hooks/useRequireSocialProfileOnboarding',
  () => ({
    useRequireSocialProfileOnboarding: () => ({
      ensureSocialProfileOnboarding: mockEnsureSocialProfileOnboarding,
    }),
  }),
);

// The real avatar falls back to a Maskicon, which loads its SVG asynchronously
// and reports un-acted state updates. Capture the props the shell passes in.
jest.mock('./TraderAvatar', () => {
  const { View: MockView } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({
      testID,
      imageUrl,
      address,
      profileId,
    }: {
      testID?: string;
      imageUrl?: string | null;
      address?: string;
      profileId?: string;
    }) => (
      <MockView
        testID={testID}
        imageUrl={imageUrl}
        address={address}
        profileId={profileId}
      />
    ),
  };
});

const mockNavigate = jest.fn();
const mockGate = jest.fn((action: () => Promise<void> | void) =>
  Promise.resolve(action()),
);
const mockSelectPerpsEligibility = jest.fn(() => true);

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('../../Compliance', () => ({
  useComplianceGate: () => ({ gate: mockGate }),
}));

jest.mock('../../Perps/selectors/perpsController', () => ({
  selectPerpsEligibility: () => mockSelectPerpsEligibility(),
}));

jest.mock('../../Perps/components/PerpsBottomSheetTooltip', () => {
  const { View: MockView } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ testID }: { testID?: string }) => <MockView testID={testID} />,
  };
});

jest.mock('./SocialFeedPositionCard', () => {
  const { Pressable, View: MockView } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ item }: { item: { id: string } }) => (
      <MockView testID={`social-feed-position-card-${item.id}`} />
    ),
    // Exposes the copy-trade handler the shell passes so the gate can be
    // exercised without rendering the real card.
    PositionCardBody: ({
      item,
      onCopyTrade,
      showCopyTrade = true,
    }: {
      item: { id: string };
      onCopyTrade?: () => void;
      showCopyTrade?: boolean;
    }) => (
      <MockView testID={`social-feed-position-card-${item.id}`}>
        {showCopyTrade && onCopyTrade ? (
          <Pressable
            testID={`social-feed-position-card-copy-trade-${item.id}`}
            onPress={onCopyTrade}
          />
        ) : null}
      </MockView>
    ),
  };
});

const basePost = (
  overrides: Partial<SocialV1FeedPost> = {},
): SocialV1FeedPost => ({
  id: 'post-1',
  authorHandle: 'giga-whale',
  authorImageUrl: null,
  timestampMs: Date.now(),
  commentId: 'comment-1',
  reactions: [{ emotion: '🔥', count: 12 }],
  item: mockOpenPerpsFeedItem({ id: 'item-1', comment: 'Amazing position' }),
  ...overrides,
});

const renderShell = (
  post: SocialV1FeedPost,
  options?: {
    onAuthorPress?: (post: SocialV1FeedPost) => void;
    onCopyTrade?: (item: SocialV1FeedPost['item'], commentId?: string) => void;
    onPositionPress?: (post: SocialV1FeedPost) => void;
    showCopyTrade?: boolean;
    allowShare?: boolean;
    gifVisible?: boolean;
    /** `null` renders with no surface provider, so invented values stay hidden. */
    showMockedFields?: boolean | null;
    /** Feed surface. Sets the Perps order source for that tab. */
    location?:
      | 'social_trending'
      | 'social_following'
      | 'social_live'
      | 'my_profile';
    /** Turns on `aiSocialCommentTranslation` for this render. */
    translationEnabled?: boolean;
    /** Provides `SocialFeedWindowOffsetContext`, as a Social V1 pager page does. */
    windowOffsetY?: number;
  },
) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const showMockedFields =
    options && 'showMockedFields' in options ? options.showMockedFields : true;
  const renderTree = (currentPost: SocialV1FeedPost) => {
    const postShell = (
      <SocialFeedPostShell
        post={currentPost}
        onAuthorPress={options?.onAuthorPress}
        onPositionPress={options?.onPositionPress}
        onCopyTrade={options?.onCopyTrade}
        showCopyTrade={options?.showCopyTrade}
        allowShare={options?.allowShare}
        gifVisible={options?.gifVisible}
      />
    );
    const shell =
      options?.windowOffsetY === undefined ? (
        postShell
      ) : (
        <SocialFeedWindowOffsetContext.Provider value={options.windowOffsetY}>
          {postShell}
        </SocialFeedWindowOffsetContext.Provider>
      );
    return (
      <QueryClientProvider client={queryClient}>
        {showMockedFields === null ? (
          shell
        ) : (
          <SocialFeedSurfaceProvider
            showMockedFields={showMockedFields}
            location={options?.location}
          >
            {shell}
          </SocialFeedSurfaceProvider>
        )}
      </QueryClientProvider>
    );
  };
  const rendered = renderWithProvider(
    renderTree(post),
    options?.translationEnabled
      ? {
          state: {
            engine: {
              backgroundState: {
                RemoteFeatureFlagController: {
                  remoteFeatureFlags: {
                    aiSocialCommentTranslation: {
                      enabled: true,
                      minimumVersion: '0.0.0',
                    },
                  },
                },
              },
            },
          },
        }
      : undefined,
  );
  return {
    ...rendered,
    queryClient,
    rerenderWithPost: (nextPost: SocialV1FeedPost) =>
      rendered.rerender(renderTree(nextPost)),
  };
};

/** An item whose author reports nothing the stat line could show. */
const itemWithoutStats = (id: string, comment: string) => {
  const item = mockOpenPerpsFeedItem({ id, comment });
  return {
    ...item,
    author: {
      ...item.author,
      winRatePercent: null,
      pnl30d: null,
      followerCount: null,
    },
  };
};

const setupReaction = async (
  userReaction: string | null = '🔥',
  reactions = [{ emotion: '🔥', count: 1 }],
): Promise<jest.SpiedFunction<typeof fetch>> => {
  await setupSocialTestSession('viewer-profile-id');
  return jest.spyOn(globalThis, 'fetch').mockImplementation(async () =>
    jsonResponse({
      userReaction,
      reactions: reactions.map((reaction) => ({ ...reaction, profiles: [] })),
    }),
  );
};

describe('SocialFeedPostShell', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetHardwareTier.mockReturnValue('HIGH');
    mockEnsureSocialProfileOnboarding.mockReturnValue(true);
    mockEnsureSocialTermsAccepted.mockReturnValue(true);
    mockHasPendingSocialEntry.mockReturnValue(false);
    clearPendingReactionResume();
    jest.spyOn(View.prototype, 'measureInWindow').mockImplementation((cb) => {
      cb(20, 100, 40, 24);
    });
  });

  afterEach(() => {
    clearSocialTestSession();
    jest.restoreAllMocks();
  });

  it('opens the balloon and adds a reaction chip when an emoji is picked', async () => {
    await setupReaction();
    renderShell(basePost({ reactions: [] }));

    fireEvent.press(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.REACTIONS}-post-1`),
    );

    expect(
      screen.getByTestId(ReactionPickerBalloonSelectorsIDs.BALLOON),
    ).toBeOnTheScreen();
    await waitFor(
      () => {
        expect(
          screen.getByTestId(ReactionPickerBalloonSelectorsIDs.STRIP),
        ).toHaveProp('scrollEnabled', true);
      },
      { timeout: 5000 },
    );

    fireEvent.press(
      screen.getByTestId(`${ReactionPickerBalloonSelectorsIDs.EMOJI}-🔥`),
    );

    expect(playSelection).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(
        screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.CHIP}-post-1-🔥`),
      ).toBeOnTheScreen();
    });
  });

  it('anchors the picker to the reaction row, not the add button', () => {
    jest
      .spyOn(View.prototype, 'measureInWindow')
      .mockImplementation(function measure(this: unknown, cb) {
        const testID = (this as { props?: { testID?: string } }).props?.testID;
        if (
          testID === `${SocialFeedPostShellSelectorsIDs.REACTION_ROW}-post-1`
        ) {
          cb(16, 300, 200, 40);
          return;
        }
        cb(200, 320, 36, 36);
      });

    renderShell(basePost());

    fireEvent.press(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.REACTIONS}-post-1`),
    );

    expect(
      screen.getByTestId(ReactionPickerBalloonSelectorsIDs.BALLOON),
    ).toHaveStyle({ left: 16 });
  });

  it.each([
    ['outside a pager page', undefined, 300],
    ['on an iOS pager page that starts below the safe area', 62, 362],
  ])(
    'opens the picker at the reaction row window position %s',
    (_label, windowOffsetY, expectedTop) => {
      jest
        .spyOn(View.prototype, 'measureInWindow')
        .mockImplementation(function measure(this: unknown, cb) {
          const testID = (this as { props?: { testID?: string } }).props
            ?.testID;
          if (
            testID === `${SocialFeedPostShellSelectorsIDs.REACTION_ROW}-post-1`
          ) {
            cb(16, 300, 200, 40);
            return;
          }
          cb(200, 320, 36, 36);
        });

      renderShell(basePost(), { windowOffsetY });

      fireEvent.press(
        screen.getByTestId(
          `${SocialFeedPostShellSelectorsIDs.REACTIONS}-post-1`,
        ),
      );

      expect(
        screen.getByTestId(ReactionPickerBalloonSelectorsIDs.BALLOON),
      ).toHaveStyle({ top: expectedTop });
    },
  );

  it('plays a light impact when the reaction tray opens', () => {
    renderShell(basePost({ reactions: [] }));

    fireEvent.press(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.REACTIONS}-post-1`),
    );

    expect(playImpact).toHaveBeenCalledTimes(1);
    expect(playImpact).toHaveBeenCalledWith(ImpactMoment.SecondaryCTA);
    expect(playSelection).not.toHaveBeenCalled();
  });

  it('navigates to profile onboarding instead of opening the picker without a linked wallet', () => {
    mockEnsureSocialProfileOnboarding.mockImplementation(() => {
      mockNavigate(Routes.SOCIAL.PROFILE_ONBOARDING);
      return false;
    });

    renderShell(basePost({ reactions: [] }));

    fireEvent.press(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.REACTIONS}-post-1`),
    );

    expect(mockNavigate).toHaveBeenCalledWith(Routes.SOCIAL.PROFILE_ONBOARDING);
    expect(
      screen.queryByTestId(ReactionPickerBalloonSelectorsIDs.BALLOON),
    ).not.toBeOnTheScreen();
    expect(playImpact).not.toHaveBeenCalled();
  });

  describe('resuming the picker after onboarding', () => {
    const pressAddReaction = () =>
      fireEvent.press(
        screen.getByTestId(
          `${SocialFeedPostShellSelectorsIDs.REACTIONS}-post-1`,
        ),
      );

    it('opens the picker only once for one tap', () => {
      mockEnsureSocialProfileOnboarding.mockReturnValueOnce(false);
      renderShell(basePost({ reactions: [] }));
      pressAddReaction();

      act(() => {
        resumePendingReaction();
      });
      const resumedAgain = resumePendingReaction();

      expect(resumedAgain).toBe(false);
      expect(playImpact).toHaveBeenCalledTimes(1);
    });

    it('opens the picker on mount when onboarding already finished', () => {
      setPendingReactionResume('post-1');

      renderShell(basePost({ reactions: [] }));

      expect(
        screen.getByTestId(ReactionPickerBalloonSelectorsIDs.BALLOON),
      ).toBeOnTheScreen();
    });

    it('leaves the tap for onboarding to resume while onboarding is still open', () => {
      setPendingReactionResume('post-1');
      mockHasPendingSocialEntry.mockReturnValue(true);

      renderShell(basePost({ reactions: [] }));

      expect(
        screen.queryByTestId(ReactionPickerBalloonSelectorsIDs.BALLOON),
      ).not.toBeOnTheScreen();
      expect(takePendingReactionResume('post-1')).toBe(true);
    });

    it('does not open the picker for a tap on another post', () => {
      setPendingReactionResume('another-post');

      renderShell(basePost({ reactions: [] }));

      expect(
        screen.queryByTestId(ReactionPickerBalloonSelectorsIDs.BALLOON),
      ).not.toBeOnTheScreen();
    });
  });

  it('does not change an existing reaction without a linked wallet', async () => {
    const fetchMock = await setupReaction();
    mockEnsureSocialProfileOnboarding.mockImplementation(() => {
      mockNavigate(Routes.SOCIAL.PROFILE_ONBOARDING);
      return false;
    });

    renderShell(basePost());

    fireEvent.press(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.CHIP}-post-1-🔥`),
    );

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.SOCIAL.PROFILE_ONBOARDING,
      );
    });
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining('/reaction'),
      expect.anything(),
    );
  });

  it('closes the balloon when the scrim is pressed', async () => {
    renderShell(basePost({ reactions: [] }));

    fireEvent.press(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.REACTIONS}-post-1`),
    );
    expect(
      screen.getByTestId(ReactionPickerBalloonSelectorsIDs.BALLOON),
    ).toBeOnTheScreen();

    await waitFor(
      () => {
        expect(
          screen.getByTestId(ReactionPickerBalloonSelectorsIDs.STRIP),
        ).toHaveProp('scrollEnabled', true);
      },
      { timeout: 5000 },
    );
    fireEvent.press(
      screen.getByTestId(ReactionPickerBalloonSelectorsIDs.SCRIM),
    );

    await waitFor(
      () => {
        expect(
          screen.queryByTestId(ReactionPickerBalloonSelectorsIDs.BALLOON),
        ).toBeNull();
      },
      { timeout: 5000 },
    );
  });

  it('renders the author, comment, position card, and engagement row', () => {
    renderShell(basePost());

    expect(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.CONTAINER}-post-1`),
    ).toBeOnTheScreen();
    expect(screen.getByText('giga-whale')).toBeOnTheScreen();
    expect(screen.getByText('Amazing position')).toBeOnTheScreen();
    expect(screen.getByText('Just now')).toBeOnTheScreen();
    expect(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.CHIP}-post-1-🔥`),
    ).toBeOnTheScreen();
    expect(screen.getByText('🔥')).toBeOnTheScreen();
    expect(screen.getByText('12')).toBeOnTheScreen();
    expect(
      screen.getByTestId('social-feed-position-card-item-1'),
    ).toBeOnTheScreen();
  });

  it('leads the stat line with the trader 30-day P&L', () => {
    renderShell(basePost());

    expect(
      screen.getByTestId(SocialFeedPostShellSelectorsIDs.TRADER_STAT),
    ).toHaveTextContent('$50K P&L (30d)');
  });

  it('omits the verified badge and mock marker from the author row', () => {
    renderShell(basePost());

    expect(
      screen.queryByTestId(SocialFeedPostShellSelectorsIDs.VERIFIED_BADGE),
    ).toBeNull();
    expect(
      screen.queryByTestId(
        `${SocialFeedPostShellSelectorsIDs.MOCK_MARKER}-post-1`,
      ),
    ).toBeNull();
    expect(screen.queryByText('*')).toBeNull();
  });

  it('places the post age on the author row', () => {
    renderShell(basePost({ timestampMs: Date.now() - 7 * 60 * 1000 }));

    expect(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.TIMESTAMP}-post-1`),
    ).toHaveTextContent('7m ago');
  });

  it('omits the stat line for a trader with no stats', () => {
    renderShell(basePost({ item: itemWithoutStats('item-3', 'No stats') }));

    expect(
      screen.queryByTestId(SocialFeedPostShellSelectorsIDs.TRADER_STAT),
    ).toBeNull();
  });

  describe('trader stat line by surface', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('shows every stat inline and static on the live tab', () => {
      renderShell(basePost(), { location: 'social_live' });

      act(() => {
        jest.advanceTimersByTime(TRADER_STAT_ROTATION_MS * 3);
      });

      expect(
        screen.getByTestId(SocialFeedPostShellSelectorsIDs.TRADER_STAT),
      ).toHaveTextContent('92% win rate·$50K P&L (30d)', { exact: true });
    });

    it('keeps rotating the stat on the trending tab', () => {
      renderShell(basePost(), { location: 'social_trending' });

      act(() => {
        jest.advanceTimersByTime(TRADER_STAT_ROTATION_MS);
      });

      expect(
        screen.getByTestId(SocialFeedPostShellSelectorsIDs.TRADER_STAT),
      ).toHaveTextContent('17.2K followers');
    });
  });

  it('omits optional chrome when comment or gif are absent', () => {
    renderShell(
      basePost({
        gifUri: undefined,
        item: mockOpenPerpsFeedItem({ id: 'item-2', comment: '' }),
      }),
    );

    expect(screen.queryByText('Amazing position')).toBeNull();
    expect(
      screen.queryByTestId(`${SocialFeedPostShellSelectorsIDs.GIF}-post-1`),
    ).toBeNull();
  });

  it('marks a pending post as posting', () => {
    renderShell(basePost({ isPending: true }));

    expect(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.PENDING}-post-1`),
    ).toHaveTextContent('Posting...');
  });

  it('shows no posting label once the post is confirmed', () => {
    renderShell(basePost());

    expect(
      screen.queryByTestId(`${SocialFeedPostShellSelectorsIDs.PENDING}-post-1`),
    ).toBeNull();
  });

  it('renders an attached gif preview', () => {
    renderShell(basePost({ gifUri: 'https://media.test/cat.gif' }));

    expect(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.GIF}-post-1`),
    ).toBeOnTheScreen();
  });

  it('drops the decoded gif while the row is off screen', () => {
    renderShell(basePost({ gifUri: 'https://media.test/cat.gif' }), {
      gifVisible: false,
    });

    expect(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.GIF}-post-1`).props
        .source,
    ).toBeUndefined();
  });

  it('shows the add-reaction button and no zero when the Call has no reactions', () => {
    renderShell(basePost({ reactions: [] }));

    expect(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.REACTIONS}-post-1`),
    ).toHaveProp('accessibilityLabel', 'Add reaction');
    expect(screen.queryByText('0')).toBeNull();
  });

  it('hides reaction controls on a trade-only card and keeps the copy count', () => {
    renderShell(
      basePost({
        commentId: undefined,
        reactions: [{ emotion: '🔥', count: 12 }],
        copyCount: 3,
      }),
    );

    expect(
      screen.queryByTestId(
        `${SocialFeedPostShellSelectorsIDs.REACTIONS}-post-1`,
      ),
    ).toBeNull();
    expect(
      screen.queryByTestId(`${SocialFeedPostShellSelectorsIDs.CHIP}-post-1-🔥`),
    ).toBeNull();
    expect(
      screen.queryByTestId(ReactionPickerBalloonSelectorsIDs.BALLOON),
    ).toBeNull();
    expect(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.COPIES}-post-1`),
    ).toHaveTextContent('3');
  });

  it('omits the footer when a trade-only card has no copy count', () => {
    renderShell(basePost({ commentId: undefined, reactions: [] }));

    expect(
      screen.queryByTestId(
        `${SocialFeedPostShellSelectorsIDs.REACTIONS}-post-1`,
      ),
    ).toBeNull();
    expect(
      screen.queryByTestId(`${SocialFeedPostShellSelectorsIDs.COPIES}-post-1`),
    ).toBeNull();
  });

  it('keeps the add-reaction button next to existing chips', () => {
    renderShell(basePost());

    fireEvent.press(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.REACTIONS}-post-1`),
    );

    expect(
      screen.getByTestId(ReactionPickerBalloonSelectorsIDs.BALLOON),
    ).toBeOnTheScreen();
  });

  describe('reaction chips', () => {
    const chipTestId = `${SocialFeedPostShellSelectorsIDs.CHIP}-post-1-🔥`;

    it('marks the chip the reader reacted with as selected', () => {
      renderShell(basePost({ userReaction: '🔥' }));

      expect(screen.getByTestId(chipTestId)).toHaveProp('accessibilityState', {
        selected: true,
      });
    });

    it('leaves chips the reader did not pick unselected', () => {
      renderShell(basePost({ userReaction: null }));

      expect(screen.getByTestId(chipTestId)).toHaveProp('accessibilityState', {
        selected: false,
      });
    });

    it('adds the reader to a chip when it is pressed', async () => {
      const fetchMock = await setupReaction('🔥', [
        { emotion: '🔥', count: 13 },
      ]);
      renderShell(basePost());

      fireEvent.press(screen.getByTestId(chipTestId));

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          expect.stringContaining('/comment-1/reaction'),
          expect.objectContaining({ method: 'PUT' }),
        );
        expect(screen.getByTestId(chipTestId)).toHaveTextContent('🔥13');
      });
      expect(screen.getByTestId(chipTestId)).toHaveProp('accessibilityState', {
        selected: true,
      });
      await waitFor(() => {
        const particles = screen.getAllByTestId(
          REACTION_EMOJI_BURST_PARTICLE_TEST_ID,
          { includeHiddenElements: true },
        );
        expect(particles.length).toBeGreaterThanOrEqual(4);
        expect(particles.length).toBeLessThanOrEqual(7);
        expect(particles[0]).toHaveTextContent('🔥');
      });
    });

    it('plays a selection haptic when an existing chip is pressed', async () => {
      await setupReaction();
      renderShell(basePost());

      fireEvent.press(screen.getByTestId(chipTestId));

      expect(playSelection).toHaveBeenCalledTimes(1);
      await waitFor(() => {
        expect(screen.getByTestId(chipTestId)).toHaveProp(
          'accessibilityState',
          {
            selected: true,
          },
        );
      });
    });

    it('plays a selection haptic when the reader removes their chip', async () => {
      await setupReaction(null);
      renderShell(
        basePost({
          reactions: [{ emotion: '🔥', count: 2 }],
          userReaction: '🔥',
        }),
      );

      fireEvent.press(screen.getByTestId(chipTestId));

      expect(playSelection).toHaveBeenCalledTimes(1);
      await waitFor(() => {
        expect(screen.getByTestId(chipTestId)).toHaveProp(
          'accessibilityState',
          {
            selected: false,
          },
        );
      });
    });

    it('stays quiet when profile onboarding blocks the chip', async () => {
      const fetchMock = await setupReaction();
      mockEnsureSocialProfileOnboarding.mockReturnValueOnce(false);
      renderShell(basePost());

      fireEvent.press(screen.getByTestId(chipTestId));

      expect(playSelection).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalledWith(
        expect.stringContaining('/reaction'),
        expect.anything(),
      );
    });

    it('stays quiet when a chip is pressed while a reaction is in flight', async () => {
      await setupReaction();
      renderShell(basePost());

      fireEvent.press(screen.getByTestId(chipTestId));
      fireEvent.press(screen.getByTestId(chipTestId));

      expect(playSelection).toHaveBeenCalledTimes(1);
    });

    it('removes the reader from their own chip when it is pressed', async () => {
      const fetchMock = await setupReaction(null);
      renderShell(
        basePost({
          reactions: [{ emotion: '🔥', count: 2 }],
          userReaction: '🔥',
        }),
      );

      fireEvent.press(screen.getByTestId(chipTestId));

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          expect.stringContaining('/comment-1/reaction'),
          expect.objectContaining({ method: 'DELETE' }),
        );
        expect(screen.getByTestId(chipTestId)).toHaveTextContent('🔥1');
      });
      expect(screen.queryByTestId(REACTION_EMOJI_BURST_TEST_ID)).toBeNull();
    });
  });

  describe('reaction order', () => {
    const chipId = (emotion: string) =>
      `${SocialFeedPostShellSelectorsIDs.CHIP}-post-1-${emotion}`;

    it('does not restack chips after the reader reacts', async () => {
      await setupReaction('💀', [
        { emotion: '💀', count: 6 },
        { emotion: '🔥', count: 5 },
        { emotion: '❤️', count: 3 },
        { emotion: '😂', count: 1 },
        { emotion: '👀', count: 1 },
      ]);
      renderShell(
        basePost({
          reactions: [
            { emotion: '🔥', count: 5 },
            { emotion: '❤️', count: 3 },
            { emotion: '💀', count: 2 },
            { emotion: '😂', count: 1 },
            { emotion: '👀', count: 1 },
          ],
          userReaction: null,
        }),
      );

      fireEvent.press(screen.getByTestId(chipId('💀')));

      await waitFor(() => {
        expect(screen.getByTestId(chipId('💀'))).toHaveTextContent('💀6');
      });
      const order = screen
        .getAllByTestId(new RegExp(`^${SocialFeedPostShellSelectorsIDs.CHIP}`))
        .map((chip) => chip.props.testID);
      expect(order).toStrictEqual(['🔥', '❤️', '💀', '😂', '👀'].map(chipId));
    });
  });

  describe('copies count', () => {
    const copiesTestId = `${SocialFeedPostShellSelectorsIDs.COPIES}-post-1`;

    it('shows how many readers copied the trade', () => {
      renderShell(basePost({ copyCount: 3 }));

      expect(screen.getByTestId(copiesTestId)).toHaveTextContent('3');
    });

    it('announces the count to screen readers, not just the sheet title', () => {
      renderShell(basePost({ copyCount: 3 }));

      expect(screen.getByLabelText('3 times copied')).toBe(
        screen.getByTestId(copiesTestId),
      );
    });

    it('shows a reported zero', () => {
      renderShell(basePost({ copyCount: 0 }));

      expect(screen.getByTestId(copiesTestId)).toHaveTextContent('0');
    });

    it('hides the engagement row on the live tab', () => {
      renderShell(basePost({ copyCount: 3 }), { location: 'social_live' });

      expect(screen.queryByTestId(copiesTestId)).toBeNull();
      expect(
        screen.queryByTestId(
          `${SocialFeedPostShellSelectorsIDs.REACTIONS}-post-1`,
        ),
      ).toBeNull();
      expect(
        screen.getByTestId('social-feed-position-card-item-1'),
      ).toBeOnTheScreen();
    });

    it('shows the new count when the copy count changes', () => {
      const { rerenderWithPost } = renderShell(basePost({ copyCount: 3 }));

      rerenderWithPost(basePost({ copyCount: 4 }));

      expect(screen.getByTestId(copiesTestId)).toHaveTextContent('4');
      expect(screen.getByTestId(copiesTestId)).not.toHaveTextContent('3');
    });

    it('does not animate the count on low-tier hardware', () => {
      mockGetHardwareTier.mockReturnValue('LOW');

      renderShell(basePost({ copyCount: 3 }));

      expect(mockAnimatedNumericTextRender).toHaveBeenLastCalledWith(
        expect.objectContaining({ animated: false }),
      );
    });

    it('keeps the count animated when the hardware tier is unknown', () => {
      mockGetHardwareTier.mockReturnValue(null);

      renderShell(basePost({ copyCount: 3 }));

      expect(mockAnimatedNumericTextRender).toHaveBeenLastCalledWith(
        expect.objectContaining({ animated: true }),
      );
    });

    it('shows the count on a closed position', () => {
      renderShell(basePost({ item: mockClosedPerpsFeedItem(), copyCount: 7 }));

      expect(screen.getByTestId(copiesTestId)).toHaveTextContent('7');
    });

    it('omits the count when the API did not send one', () => {
      renderShell(basePost());

      expect(screen.queryByTestId(copiesTestId)).toBeNull();
    });

    it('explains the count when it is pressed, without opening the reaction picker', () => {
      renderShell(basePost({ copyCount: 3 }));

      fireEvent.press(screen.getByTestId(copiesTestId));

      expect(
        screen.getByTestId(SocialCopyCountInfoSheetSelectorsIDs.SHEET),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(ReactionPickerBalloonSelectorsIDs.BALLOON),
      ).toBeNull();
    });

    it('explains a reported zero when it is pressed', () => {
      renderShell(basePost({ copyCount: 0 }));

      fireEvent.press(screen.getByTestId(copiesTestId));

      expect(
        screen.getByTestId(SocialCopyCountInfoSheetSelectorsIDs.SHEET),
      ).toBeOnTheScreen();
    });

    it('closes the explainer from its close button', () => {
      renderShell(basePost({ copyCount: 3 }));
      fireEvent.press(screen.getByTestId(copiesTestId));

      fireEvent.press(
        screen.getByTestId(SocialCopyCountInfoSheetSelectorsIDs.CLOSE_BUTTON),
      );

      expect(
        screen.queryByTestId(SocialCopyCountInfoSheetSelectorsIDs.SHEET),
      ).toBeNull();
    });
  });

  it('passes the wallet address and profile id to the avatar when the author has no image', () => {
    const seeded = mockOpenPerpsFeedItem({
      id: 'item-1',
      comment: 'Amazing position',
    });
    const item = {
      ...seeded,
      author: { ...seeded.author, id: 'profile-alice', address: undefined },
    };

    renderShell(basePost({ authorImageUrl: null, item }));

    const avatar = screen.getByTestId(
      `${SocialFeedPostShellSelectorsIDs.AVATAR}-post-1`,
    );
    expect(avatar.props.profileId).toBe('profile-alice');
    expect(avatar.props.address).toBeUndefined();
    expect(avatar.props.imageUrl).toBeNull();
  });

  it('passes a real author image url through to the avatar', () => {
    renderShell(
      basePost({
        authorImageUrl: 'https://cdn.test/alice.png',
      }),
    );

    expect(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.AVATAR}-post-1`)
        .props.imageUrl,
    ).toBe('https://cdn.test/alice.png');
  });

  describe('inline share', () => {
    const shareTestId = `${SocialFeedPostShellSelectorsIDs.SHARE}-post-1`;
    const copiesTestId = `${SocialFeedPostShellSelectorsIDs.COPIES}-post-1`;

    beforeEach(() => {
      jest.mocked(shareSocialPost).mockClear();
    });

    it('shows Share beside the copies count on a published post', () => {
      renderShell(basePost({ copyCount: 3 }));

      expect(screen.getByTestId(shareTestId)).toBeOnTheScreen();
      expect(screen.getByTestId(copiesTestId)).toHaveTextContent('3');
    });

    it('shows Share when the API sent no copy count', () => {
      renderShell(basePost());

      expect(screen.getByTestId(shareTestId)).toBeOnTheScreen();
    });

    it('omits the trailing group when Share is in the reactions row and there is no copy count', () => {
      renderShell(basePost());

      expect(
        screen.queryByTestId(
          `${SocialFeedPostShellSelectorsIDs.TRAILING_GROUP}-post-1`,
        ),
      ).toBeNull();
    });

    it('puts Share outside the copy-count group on a trade-only card, so Share leads the footer', () => {
      renderShell(
        basePost({
          commentId: undefined,
          copyCount: 3,
          position: { positionId: 'position-1' } as Position,
        }),
      );

      const trailingGroup = screen.getByTestId(
        `${SocialFeedPostShellSelectorsIDs.TRAILING_GROUP}-post-1`,
      );

      expect(within(trailingGroup).getByTestId(copiesTestId)).toBeOnTheScreen();
      expect(within(trailingGroup).queryByTestId(shareTestId)).toBeNull();
      expect(screen.getByTestId(shareTestId)).toBeOnTheScreen();
    });

    it('shows Share alone on a trade-only card with no copy count, with no copy-count group', () => {
      renderShell(
        basePost({
          commentId: undefined,
          position: { positionId: 'position-1' } as Position,
        }),
      );

      expect(screen.getByTestId(shareTestId)).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          `${SocialFeedPostShellSelectorsIDs.TRAILING_GROUP}-post-1`,
        ),
      ).toBeNull();
    });

    it('hides Share on a pending post', () => {
      renderShell(basePost({ isPending: true }));

      expect(screen.queryByTestId(shareTestId)).toBeNull();
    });

    it('hides Share when the feed does not allow sharing', () => {
      renderShell(basePost(), { allowShare: false });

      expect(screen.queryByTestId(shareTestId)).toBeNull();
    });

    it('places Share in the reactions row, beside the add-reaction button', () => {
      renderShell(basePost({ copyCount: 3 }));

      const reactionRow = screen.getByTestId(
        `${SocialFeedPostShellSelectorsIDs.REACTION_ROW}-post-1`,
      );

      expect(within(reactionRow).getByTestId(shareTestId)).toBeOnTheScreen();
      expect(
        within(reactionRow).getByTestId(
          `${SocialFeedPostShellSelectorsIDs.REACTIONS}-post-1`,
        ),
      ).toBeOnTheScreen();
    });

    it('keeps Share on a trade-only card, which has no reactions row', () => {
      renderShell(
        basePost({
          commentId: undefined,
          copyCount: 3,
          position: { positionId: 'position-1' } as Position,
        }),
      );

      expect(
        screen.queryByTestId(
          `${SocialFeedPostShellSelectorsIDs.REACTION_ROW}-post-1`,
        ),
      ).toBeNull();
      expect(screen.getByTestId(shareTestId)).toBeOnTheScreen();
    });

    it('swaps Share for a spinner while the share prepares, then restores Share', async () => {
      let finishShare: (opened: boolean) => void = () => undefined;
      jest.mocked(shareSocialPost).mockImplementationOnce(
        () =>
          new Promise<boolean>((resolve) => {
            finishShare = resolve;
          }),
      );
      renderShell(basePost());

      fireEvent.press(screen.getByTestId(shareTestId));

      await waitFor(() => {
        expect(
          screen.getByTestId(
            `${SocialFeedPostShellSelectorsIDs.SHARE_SPINNER}-post-1`,
          ),
        ).toBeOnTheScreen();
      });
      expect(screen.queryByTestId(shareTestId)).toBeNull();

      await act(async () => {
        finishShare(true);
      });

      await waitFor(() => {
        expect(
          screen.queryByTestId(
            `${SocialFeedPostShellSelectorsIDs.SHARE_SPINNER}-post-1`,
          ),
        ).toBeNull();
      });
      expect(screen.getByTestId(shareTestId)).toBeOnTheScreen();
    });

    it('shares the post when Share is pressed', async () => {
      renderShell(basePost());

      fireEvent.press(screen.getByTestId(shareTestId));

      await waitFor(() => {
        expect(shareSocialPost).toHaveBeenCalledWith(
          'comment-1',
          expect.any(String),
          expect.any(Function),
          expect.anything(),
          expect.any(Function),
        );
      });
    });
  });

  describe('author identity press', () => {
    it('calls onAuthorPress when the identity is pressed', () => {
      const onAuthorPress = jest.fn();
      const post = basePost();
      renderShell(post, { onAuthorPress });

      fireEvent.press(
        screen.getByTestId(
          `${SocialFeedPostShellSelectorsIDs.IDENTITY_PRESS}-post-1`,
        ),
      );

      expect(onAuthorPress).toHaveBeenCalledTimes(1);
      expect(onAuthorPress).toHaveBeenCalledWith(post);
    });

    it('opens the author without a linked wallet or accepted terms', () => {
      mockEnsureSocialTermsAccepted.mockReturnValue(false);
      mockEnsureSocialProfileOnboarding.mockReturnValue(false);
      const onAuthorPress = jest.fn();
      const post = basePost();
      renderShell(post, { onAuthorPress });

      fireEvent.press(
        screen.getByTestId(
          `${SocialFeedPostShellSelectorsIDs.IDENTITY_PRESS}-post-1`,
        ),
      );

      expect(onAuthorPress).toHaveBeenCalledWith(post);
      expect(mockEnsureSocialTermsAccepted).not.toHaveBeenCalled();
    });

    it('does not wrap the identity in a pressable when onAuthorPress is omitted', () => {
      renderShell(basePost());

      expect(
        screen.queryByTestId(
          `${SocialFeedPostShellSelectorsIDs.IDENTITY_PRESS}-post-1`,
        ),
      ).toBeNull();
    });
  });

  describe('position press', () => {
    it('calls onPositionPress when the position card is pressed', () => {
      const onPositionPress = jest.fn();
      const post = basePost();
      renderShell(post, { onPositionPress });

      fireEvent.press(
        screen.getByTestId(
          `${SocialFeedPostShellSelectorsIDs.POSITION_PRESS}-post-1`,
        ),
      );

      expect(onPositionPress).toHaveBeenCalledWith(post);
    });

    it('opens the position without a linked wallet or accepted terms', () => {
      mockEnsureSocialTermsAccepted.mockReturnValue(false);
      mockEnsureSocialProfileOnboarding.mockReturnValue(false);
      const onPositionPress = jest.fn();
      const post = basePost();
      renderShell(post, { onPositionPress });

      fireEvent.press(
        screen.getByTestId(
          `${SocialFeedPostShellSelectorsIDs.POSITION_PRESS}-post-1`,
        ),
      );

      expect(onPositionPress).toHaveBeenCalledWith(post);
      expect(mockEnsureSocialTermsAccepted).not.toHaveBeenCalled();
      expect(mockEnsureSocialProfileOnboarding).not.toHaveBeenCalled();
    });

    it('keeps copy trade on its own press inside a pressable card', async () => {
      mockGate.mockImplementation((action: () => Promise<void> | void) =>
        Promise.resolve(action()),
      );
      mockSelectPerpsEligibility.mockReturnValue(true);
      const onPositionPress = jest.fn();
      renderShell(basePost(), { onPositionPress });

      fireEvent.press(
        screen.getByTestId('social-feed-position-card-copy-trade-item-1'),
      );

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith(
          Routes.PERPS.MODALS.ROOT,
          expect.anything(),
        );
      });
      expect(onPositionPress).not.toHaveBeenCalled();
    });

    it('does not wrap the card when onPositionPress is omitted', () => {
      renderShell(basePost());

      expect(
        screen.queryByTestId(
          `${SocialFeedPostShellSelectorsIDs.POSITION_PRESS}-post-1`,
        ),
      ).toBeNull();
    });
  });

  it('opens the report reason sheet from the post options', () => {
    renderShell(basePost());

    fireEvent.press(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.MORE}-post-1`),
    );

    expect(
      screen.getByTestId('social-entry-options-bottom-sheet'),
    ).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId('social-entry-options-report'));

    expect(
      screen.queryByTestId('social-entry-options-bottom-sheet'),
    ).toBeNull();
    expect(
      screen.getByTestId('social-entry-report-reason-bottom-sheet'),
    ).toBeOnTheScreen();
  });

  it('removes a post after Hide post is pressed', async () => {
    await setupSocialTestSession('viewer-profile-id');
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(jsonResponse(undefined, 204));
    const { queryClient } = renderShell(basePost());
    try {
      fireEvent.press(
        screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.MORE}-post-1`),
      );
      fireEvent.press(screen.getByTestId('social-entry-options-hide-post'));

      expect(
        screen.queryByTestId(
          `${SocialFeedPostShellSelectorsIDs.CONTAINER}-post-1`,
        ),
      ).toBeNull();
      await waitFor(() =>
        expect(fetchMock).toHaveBeenCalledWith(
          expect.stringContaining('/moderation/block'),
          expect.objectContaining({ method: 'PUT' }),
        ),
      );
    } finally {
      queryClient.clear();
      fetchMock.mockRestore();
      clearSocialTestSession();
    }
  });

  describe('copy trade', () => {
    beforeEach(() => {
      mockNavigate.mockClear();
      mockGate.mockImplementation((action: () => Promise<void> | void) =>
        Promise.resolve(action()),
      );
      mockSelectPerpsEligibility.mockReturnValue(true);
    });

    it('opens the perps order once the Social terms are accepted', async () => {
      mockEnsureSocialTermsAccepted.mockReturnValueOnce(false);
      renderShell(basePost());

      fireEvent.press(
        screen.getByTestId('social-feed-position-card-copy-trade-item-1'),
      );
      expect(mockNavigate).not.toHaveBeenCalled();
      mockEnsureSocialTermsAccepted.mock.calls[0][1]?.onAccepted?.();

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith(
          Routes.PERPS.MODALS.ROOT,
          expect.anything(),
        );
      });
    });

    it('opens a trending-feed perps order with the trending source', async () => {
      renderShell(basePost(), { location: 'social_trending' });

      fireEvent.press(
        screen.getByTestId('social-feed-position-card-copy-trade-item-1'),
      );

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith(
          Routes.PERPS.MODALS.ROOT,
          expect.objectContaining({
            params: expect.objectContaining({
              source: 'social_trending',
              isCopyTrade: true,
            }),
          }),
        );
      });
    });

    it('opens a profile perps order with the trader feed source, not the spot handler', async () => {
      const onCopyTrade = jest.fn();
      renderShell(basePost(), { location: 'my_profile', onCopyTrade });

      fireEvent.press(
        screen.getByTestId('social-feed-position-card-copy-trade-item-1'),
      );

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith(
          Routes.PERPS.MODALS.ROOT,
          expect.objectContaining({
            screen: Routes.PERPS.ORDER_REDIRECT,
            params: expect.objectContaining({
              source: 'trader_feed',
              stayOnCurrentScreen: true,
              copyTradeOrigin: {
                commentId: 'comment-1',
                asset: 'BTC',
                authorId: 'v1-trader-doji',
              },
            }),
          }),
        );
      });
      expect(onCopyTrade).not.toHaveBeenCalled();
    });

    it('opens the perps order redirect as a bottom sheet for an open perp', async () => {
      renderShell(basePost());

      fireEvent.press(
        screen.getByTestId('social-feed-position-card-copy-trade-item-1'),
      );

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.MODALS.ROOT, {
          screen: Routes.PERPS.ORDER_REDIRECT,
          params: {
            direction: 'short',
            asset: 'BTC',
            leverage: 40,
            source: 'trader_feed',
            stayOnCurrentScreen: true,
            isCopyTrade: true,
            copyTradeOrigin: {
              commentId: 'comment-1',
              asset: 'BTC',
              authorId: 'v1-trader-doji',
            },
          },
        });
      });
    });

    it('opens the perps order without a copy-trade origin for a post with no comment id', async () => {
      renderShell(basePost({ commentId: undefined }));
      fireEvent.press(
        screen.getByTestId('social-feed-position-card-copy-trade-item-1'),
      );

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith(
          Routes.PERPS.MODALS.ROOT,
          expect.objectContaining({
            params: expect.not.objectContaining({
              copyTradeOrigin: expect.anything(),
            }),
          }),
        );
      });
    });

    it('forwards an open spot item and does not open the perps order', () => {
      const onCopyTrade = jest.fn();
      const item = mockOpenSpotFeedItem({ id: 'item-spot' });

      renderShell(basePost({ item }), { onCopyTrade });
      fireEvent.press(
        screen.getByTestId('social-feed-position-card-copy-trade-item-spot'),
      );

      expect(onCopyTrade).toHaveBeenCalledWith(item, 'comment-1');
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('opens the perps order instead of the spot handler for an open perp', async () => {
      const onCopyTrade = jest.fn();

      renderShell(basePost(), { onCopyTrade });
      fireEvent.press(
        screen.getByTestId('social-feed-position-card-copy-trade-item-1'),
      );

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith(
          Routes.PERPS.MODALS.ROOT,
          expect.objectContaining({
            screen: Routes.PERPS.ORDER_REDIRECT,
          }),
        );
      });
      expect(onCopyTrade).not.toHaveBeenCalled();
    });

    it('navigates to profile onboarding instead of copying without a linked wallet', () => {
      mockEnsureSocialProfileOnboarding.mockImplementation(() => {
        mockNavigate(Routes.SOCIAL.PROFILE_ONBOARDING);
        return false;
      });

      renderShell(basePost());
      fireEvent.press(
        screen.getByTestId('social-feed-position-card-copy-trade-item-1'),
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.SOCIAL.PROFILE_ONBOARDING,
      );
      expect(mockNavigate).not.toHaveBeenCalledWith(
        Routes.PERPS.MODALS.ROOT,
        expect.anything(),
      );
    });

    it('forwards a spot copy only after the linked wallet gate passes', () => {
      mockEnsureSocialProfileOnboarding.mockImplementation(() => {
        mockNavigate(Routes.SOCIAL.PROFILE_ONBOARDING);
        return false;
      });
      const onCopyTrade = jest.fn();
      const item = mockOpenSpotFeedItem({ id: 'item-spot' });

      renderShell(basePost({ item }), { onCopyTrade });
      fireEvent.press(
        screen.getByTestId('social-feed-position-card-copy-trade-item-spot'),
      );

      expect(onCopyTrade).not.toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.SOCIAL.PROFILE_ONBOARDING,
      );
    });

    it('hides copy trade when the profile opts out', () => {
      renderShell(basePost(), { showCopyTrade: false });

      expect(
        screen.queryByTestId('social-feed-position-card-copy-trade-item-1'),
      ).toBeNull();
    });

    it('does not wire copy trade for a closed position', () => {
      renderShell(
        basePost({ item: mockClosedPerpsFeedItem({ id: 'item-closed' }) }),
      );

      expect(
        screen.queryByTestId(
          'social-feed-position-card-copy-trade-item-closed',
        ),
      ).toBeNull();
    });

    it('shows the geo block instead of navigating when ineligible', async () => {
      mockSelectPerpsEligibility.mockReturnValue(false);
      renderShell(basePost());

      fireEvent.press(
        screen.getByTestId('social-feed-position-card-copy-trade-item-1'),
      );

      await waitFor(() => {
        expect(
          screen.getByTestId(SOCIAL_FEED_COPY_TRADE_GEO_BLOCK_TEST_ID),
        ).toBeOnTheScreen();
      });
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  describe('translation', () => {
    const translate = translateComment as jest.Mock;

    beforeEach(() => {
      translate.mockReset();
      translate.mockResolvedValue({ state: 'translationFailed' });
    });

    it('offers translation when the Call language differs from the user language', () => {
      renderShell(
        basePost({
          sourceLanguage: null,
          item: mockOpenPerpsFeedItem({
            id: 'item-1',
            comment: 'Bonjour tout le monde, très bonne position',
          }),
        }),
        { translationEnabled: true },
      );

      expect(screen.getByText('See translation')).toBeOnTheScreen();
    });

    it('hides translation when the feature flag is off', () => {
      renderShell(basePost({ sourceLanguage: 'ko' }));

      expect(
        screen.queryByTestId(
          `${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`,
        ),
      ).not.toBeOnTheScreen();
      expect(screen.getByText('Amazing position')).toBeOnTheScreen();
    });

    it('hides translation for an English Call when the user language is English', () => {
      renderShell(basePost({ sourceLanguage: 'en' }), {
        translationEnabled: true,
      });

      expect(
        screen.queryByTestId(
          `${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`,
        ),
      ).not.toBeOnTheScreen();
      expect(screen.getByText('Amazing position')).toBeOnTheScreen();
    });

    it('hides translation on a pending post', () => {
      renderShell(basePost({ isPending: true, sourceLanguage: 'ko' }), {
        translationEnabled: true,
      });

      expect(
        screen.queryByTestId(
          `${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`,
        ),
      ).not.toBeOnTheScreen();
    });

    it('swaps in the English text after a successful translation', async () => {
      translate.mockResolvedValue({
        state: 'translated',
        sourceLanguage: 'ko',
        translations: { en: 'This content is in Korean.' },
      });
      renderShell(
        basePost({
          sourceLanguage: 'ko',
          item: mockOpenPerpsFeedItem({
            id: 'item-1',
            comment: '이 내용은 한국어입니다.',
          }),
        }),
        { translationEnabled: true },
      );

      const announce = jest.spyOn(
        AccessibilityInfo,
        'announceForAccessibility',
      );
      fireEvent.press(screen.getByRole('button', { name: 'See translation' }));

      expect(announce).toHaveBeenCalledWith('Translating...');
      expect(screen.getByText('Translating...')).toBeOnTheScreen();
      expect(screen.getByText('Translating...')).toHaveProp(
        'accessibilityState',
        { busy: true },
      );
      await waitFor(() => {
        expect(
          screen.getByText('This content is in Korean.'),
        ).toBeOnTheScreen();
      });
      expect(screen.getByText('See original')).toBeOnTheScreen();
      expect(announce).toHaveBeenCalledWith(
        'This content is in Korean. Translated',
      );
      announce.mockRestore();
      expect(
        screen.queryByText('이 내용은 한국어입니다.'),
      ).not.toBeOnTheScreen();
      expect(translate).toHaveBeenCalledWith({
        commentId: 'comment-1',
        targetLanguage: 'en',
      });
    });

    it('keeps the original text and hides Translate when the backend determines the comment is already in the target language', async () => {
      translate.mockResolvedValue({
        state: 'translated',
        sourceLanguage: 'en',
        translations: {},
      });
      renderShell(
        basePost({
          sourceLanguage: 'ko',
          item: mockOpenPerpsFeedItem({
            id: 'item-1',
            comment: 'Already English',
          }),
        }),
        { translationEnabled: true },
      );

      fireEvent.press(screen.getByRole('button', { name: 'See translation' }));

      await waitFor(() => {
        expect(
          screen.queryByTestId(
            `${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`,
          ),
        ).not.toBeOnTheScreen();
      });
      expect(screen.getByText('Already English')).toBeOnTheScreen();
      expect(screen.queryByText("Couldn't translate.")).not.toBeOnTheScreen();
    });

    it('keeps the original text and offers a retry when translation fails', async () => {
      renderShell(basePost({ sourceLanguage: 'ko' }), {
        translationEnabled: true,
      });

      fireEvent.press(screen.getByRole('button', { name: 'See translation' }));

      await waitFor(() => {
        expect(screen.getByText("Couldn't translate.")).toBeOnTheScreen();
      });
      expect(screen.getByText('Amazing position')).toBeOnTheScreen();

      translate.mockResolvedValue({
        state: 'translated',
        sourceLanguage: 'ko',
        translations: { en: 'Amazing position, in English' },
      });
      fireEvent.press(screen.getByRole('button', { name: 'Try again' }));

      await waitFor(() => {
        expect(
          screen.getByText('Amazing position, in English'),
        ).toBeOnTheScreen();
      });
    });

    it('uses an English translation already on the post', () => {
      renderShell(
        basePost({
          sourceLanguage: 'ko',
          translations: { en: 'Already translated' },
        }),
        { translationEnabled: true },
      );

      fireEvent.press(screen.getByRole('button', { name: 'See translation' }));

      expect(screen.getByText('Already translated')).toBeOnTheScreen();
      expect(translate).not.toHaveBeenCalled();
    });
  });
});
