import React from 'react';
import { Pressable, View } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { toast } from '@metamask/design-system-react-native';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import {
  buildAuthor,
  buildPosition,
} from '../../../Views/SocialLeaderboard/PositionDetailsSheet/positionDetailsSheet.fixtures';
import { fetchSpotTraderPositionPrices } from '../../../Views/SocialLeaderboard/TraderPositionView/useSpotTraderPositionPrices';
import {
  copySocialPostLink,
  shareSocialPost,
  shareSocialTraderPosition,
} from '../../../Views/SocialLeaderboard/navigation/socialTraderDeeplink';
import type { SocialV1FeedPost } from '../types';
import SocialEntryOptionsBottomSheet, {
  SocialEntryReportReason,
  SocialEntryOptionsProvider,
  useSocialEntryOptions,
} from './SocialEntryOptionsBottomSheet';
import {
  getSocialEntryReportReasonTestId,
  SocialEntryOptionsBottomSheetSelectorsIDs,
} from './SocialEntryOptionsBottomSheet.testIds';
import { useSocialModerationActions } from '../hooks/useSocialModerationActions';

jest.mock('../../../../../locales/i18n', () => ({
  strings: (key: string) => key,
}));

const mockTrackInteraction = jest.fn();
jest.mock(
  '../../../Views/SocialLeaderboard/analytics/useSocialV1Analytics',
  () => ({
    ...jest.requireActual(
      '../../../Views/SocialLeaderboard/analytics/useSocialV1Analytics',
    ),
    useSocialAnalytics: (): { trackInteraction: jest.Mock } => ({
      trackInteraction: mockTrackInteraction,
    }),
  }),
);

jest.mock(
  '../../../Views/SocialLeaderboard/navigation/socialTraderDeeplink',
  () => ({
    copySocialPostLink: jest.fn(),
    shareSocialPost: jest.fn(),
    shareSocialTraderPosition: jest.fn(),
  }),
);

jest.mock(
  '../../../Views/SocialLeaderboard/TraderPositionView/useSpotTraderPositionPrices',
  () => ({ fetchSpotTraderPositionPrices: jest.fn() }),
);

const mockBlockComment = jest.fn();
const mockBlockProfile = jest.fn();
const mockInvalidateBlockLists = jest.fn();
jest.mock('../moderationApi', () => ({
  blockComment: (...args: unknown[]) => mockBlockComment(...args),
  blockProfile: (...args: unknown[]) => mockBlockProfile(...args),
  invalidateBlockLists: () => mockInvalidateBlockLists(),
}));

let mockBlockLists = {
  blockedProfileIds: new Set<string>(),
  blockedCommentIds: new Set<string>(),
};
jest.mock('../hooks/useSocialBlockLists', () => ({
  useSocialBlockLists: () => mockBlockLists,
}));

const mockEnsureSocialProfileOnboarding = jest.fn();
jest.mock(
  '../../../Views/SocialLeaderboard/hooks/useRequireSocialProfileOnboarding',
  () => ({
    useRequireSocialProfileOnboarding: () => ({
      ensureSocialProfileOnboarding: mockEnsureSocialProfileOnboarding,
    }),
  }),
);

const mockOpenSocialSupport = jest.fn();
jest.mock('../hooks/useOpenSocialSupport', () => ({
  useOpenSocialSupport: () => mockOpenSocialSupport,
}));

const mockReportSocialServiceFailure = jest.fn();
jest.mock('../../../../util/social/socialServiceTelemetry', () => ({
  reportSocialServiceFailure: (...args: unknown[]) =>
    mockReportSocialServiceFailure(...args),
}));

interface MockSocialProfileIdResult {
  profileId: string | undefined;
  isLoading: boolean;
}

const mockUseSocialProfileId = jest.fn<MockSocialProfileIdResult, []>(() => ({
  profileId: 'viewer-1',
  isLoading: false,
}));
jest.mock('../../../../util/social/useSocialProfileId', () => ({
  useSocialProfileId: () => mockUseSocialProfileId(),
}));

interface EntryProps {
  postId: string;
  authorId?: string;
  commentId?: string;
  post?: SocialV1FeedPost;
  allowShare?: boolean;
}

/** A feed row: renders nothing once hidden, like the real rows. */
const Entry = ({
  postId,
  authorId = 'author-1',
  commentId,
  post,
  allowShare,
}: EntryProps) => {
  const { open, sheet, isHidden } = useSocialEntryOptions({
    postId,
    authorId,
    authorHandle: 'alice',
    commentId,
    post,
    allowShare,
  });
  if (isHidden) {
    return null;
  }
  return (
    <>
      <Pressable testID={`trigger-${postId}`} onPress={open} />
      <View testID={`post-${postId}`} />
      {sheet}
    </>
  );
};

const OwnAuthorBlockAction = () => {
  const { blockUser } = useSocialModerationActions();
  return (
    <Pressable
      testID="own-author-block-trigger"
      onPress={() =>
        blockUser(
          {
            postId: 'own-post',
            authorId: 'viewer-1',
            authorHandle: 'viewer',
          },
          {
            apply: jest.fn(),
            revert: jest.fn(),
          },
        )
      }
    />
  );
};

const openOptionsFor = (postId: string) =>
  fireEvent.press(screen.getByTestId(`trigger-${postId}`));

const pressOption = (testID: string) =>
  fireEvent.press(screen.getByTestId(testID));

const submitReport = (reason: SocialEntryReportReason) => {
  pressOption(SocialEntryOptionsBottomSheetSelectorsIDs.REPORT);
  pressOption(getSocialEntryReportReasonTestId(reason));
  pressOption(SocialEntryOptionsBottomSheetSelectorsIDs.REPORT_SUBMIT);
};

describe('sharing from post options', () => {
  const author = buildAuthor({ id: 'author-1', username: 'alice' });
  const position = buildPosition();
  const buildPost = (
    overrides: Partial<SocialV1FeedPost> = {},
  ): SocialV1FeedPost => ({
    id: 'post-1',
    timestampMs: position.lastTradeAt,
    commentId: 'comment-1',
    authorHandle: 'alice',
    reactions: [],
    item: {
      id: position.positionId,
      author,
      timestamp: position.lastTradeAt,
      asset: { symbol: position.tokenSymbol, avatar: position },
      comment: 'My take on this trade',
      variant: 'spotOpen',
      side: 'buy',
      valueLabel: '$240',
      pnlLabel: '+20%',
      isPnlPositive: true,
    },
    ...overrides,
  });

  const renderPostOptions = (post: SocialV1FeedPost): void => {
    renderWithProvider(
      <SocialEntryOptionsProvider>
        <Entry postId={post.id} commentId={post.commentId} post={post} />
      </SocialEntryOptionsProvider>,
    );
    openOptionsFor(post.id);
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(copySocialPostLink).mockResolvedValue(true);
    jest.mocked(shareSocialPost).mockResolvedValue(true);
    jest.mocked(shareSocialTraderPosition).mockResolvedValue(true);
  });

  it('keeps the sheet open when the native share sheet did not open', async () => {
    jest.mocked(shareSocialPost).mockResolvedValueOnce(false);
    renderPostOptions(buildPost());

    await act(async () => {
      pressOption(SocialEntryOptionsBottomSheetSelectorsIDs.SHARE_POST);
    });

    expect(
      screen.getByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.SHEET),
    ).toBeOnTheScreen();
  });

  it('shares a published post and tracks only a completed native share', async () => {
    const post = buildPost();
    renderPostOptions(post);

    await act(async () => {
      pressOption(SocialEntryOptionsBottomSheetSelectorsIDs.SHARE_POST);
    });

    expect(shareSocialPost).toHaveBeenCalledWith(
      'comment-1',
      'author-1',
      expect.any(Function),
      expect.objectContaining({ title: post.item.comment }),
      expect.any(Function),
    );
    expect(
      screen.queryByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.SHEET),
    ).not.toBeOnTheScreen();
    expect(mockTrackInteraction).not.toHaveBeenCalled();
    jest.mocked(shareSocialPost).mock.calls[0][2]?.();
    expect(mockTrackInteraction).toHaveBeenCalledWith({
      interaction_type: 'post_shared',
      screen_name: 'post_options_sheet',
      share_destination: 'external',
      source: 'feed_overflow_menu',
      post_id: 'comment-1',
      author_trader_id: 'author-1',
    });
  });

  it('hides Share post and Copy link when sharing is not allowed', () => {
    renderWithProvider(
      <SocialEntryOptionsProvider>
        <Entry
          postId="post-1"
          commentId="comment-1"
          allowShare={false}
          post={buildPost()}
        />
      </SocialEntryOptionsProvider>,
    );
    openOptionsFor('post-1');

    expect(
      screen.queryByTestId(
        SocialEntryOptionsBottomSheetSelectorsIDs.SHARE_POST,
      ),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.COPY_LINK),
    ).not.toBeOnTheScreen();
    expect(
      screen.getByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.REPORT),
    ).toBeOnTheScreen();
  });

  it('confirms and tracks a copied post link', async () => {
    renderPostOptions(buildPost());

    await act(async () => {
      pressOption(SocialEntryOptionsBottomSheetSelectorsIDs.COPY_LINK);
    });

    expect(copySocialPostLink).toHaveBeenCalledWith(
      'comment-1',
      'author-1',
      expect.objectContaining({ description: 'My take on this trade' }),
      expect.any(Function),
    );
    expect(toast).toHaveBeenCalledWith({
      title: 'social_leaderboard.entry_options.link_copied',
      showCloseButton: false,
    });
    expect(mockTrackInteraction).toHaveBeenCalledWith({
      interaction_type: 'post_shared',
      screen_name: 'post_options_sheet',
      share_destination: 'copy_link',
      source: 'feed_overflow_menu',
      post_id: 'comment-1',
      author_trader_id: 'author-1',
    });
    expect(
      screen.queryByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.SHEET),
    ).not.toBeOnTheScreen();
  });

  it('does not confirm or track a link that was not copied', async () => {
    jest.mocked(copySocialPostLink).mockResolvedValueOnce(false);
    renderPostOptions(buildPost());

    await act(async () => {
      pressOption(SocialEntryOptionsBottomSheetSelectorsIDs.COPY_LINK);
    });

    expect(toast).not.toHaveBeenCalled();
    expect(mockTrackInteraction).not.toHaveBeenCalled();
  });

  it('builds the existing trade share card from the underlying spot position', async () => {
    renderPostOptions(buildPost({ position }));
    jest.mocked(fetchSpotTraderPositionPrices).mockResolvedValueOnce([
      ['1728000000000', 100],
      ['1728009000000', 120],
    ]);

    await act(async () => {
      pressOption(SocialEntryOptionsBottomSheetSelectorsIDs.SHARE_POST);
    });
    const request = await jest.mocked(shareSocialPost).mock.calls[0][4]?.({
      promoCode: 'CODE',
    });

    expect(request).toMatchObject({
      kind: 'trade',
      positionId: position.positionId,
    });
  });

  it('uses the generic card fallback when the post has no position', async () => {
    renderPostOptions(buildPost());

    await act(async () => {
      pressOption(SocialEntryOptionsBottomSheetSelectorsIDs.SHARE_POST);
    });
    const request = await jest.mocked(shareSocialPost).mock.calls[0][4]?.({});

    expect(request).toBeUndefined();
    expect(fetchSpotTraderPositionPrices).not.toHaveBeenCalled();
  });

  it('shares the position link on a trade-only row without offering Copy link', async () => {
    renderPostOptions(buildPost({ commentId: undefined, position }));

    await act(async () => {
      pressOption(SocialEntryOptionsBottomSheetSelectorsIDs.SHARE_POST);
    });

    expect(shareSocialTraderPosition).toHaveBeenCalledWith(
      position.positionId,
      'author-1',
      expect.any(Function),
      expect.objectContaining({ imageUrl: expect.any(String) }),
      expect.any(Function),
    );
    expect(
      screen.queryByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.COPY_LINK),
    ).not.toBeOnTheScreen();
  });

  it.each([
    ['pending', { isPending: true, position }],
    ['without a comment or position', { commentId: undefined }],
  ] as const)(
    'hides both sharing actions on a post %s',
    (_label, overrides) => {
      renderPostOptions(buildPost(overrides));

      expect(
        screen.queryByTestId(
          SocialEntryOptionsBottomSheetSelectorsIDs.SHARE_POST,
        ),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          SocialEntryOptionsBottomSheetSelectorsIDs.COPY_LINK,
        ),
      ).not.toBeOnTheScreen();
    },
  );
});

describe('SocialEntryOptionsBottomSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseSocialProfileId.mockReturnValue({
      profileId: 'viewer-1',
      isLoading: false,
    });
    mockBlockComment.mockResolvedValue(undefined);
    mockBlockProfile.mockResolvedValue(undefined);
    mockInvalidateBlockLists.mockResolvedValue(undefined);
    mockEnsureSocialProfileOnboarding.mockReturnValue(true);
    mockBlockLists = {
      blockedProfileIds: new Set(),
      blockedCommentIds: new Set(),
    };
  });

  it('renders nothing while closed', () => {
    const { toJSON } = renderWithProvider(
      <SocialEntryOptionsBottomSheet isOpen={false} onClose={jest.fn()} />,
    );

    expect(toJSON()).toBeNull();
  });

  it('renders all moderation actions when open', () => {
    renderWithProvider(
      <SocialEntryOptionsBottomSheet isOpen onClose={jest.fn()} />,
    );

    expect(
      screen.getByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.SHEET),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.REPORT),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.HIDE_POST),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.BLOCK_USER),
    ).toBeOnTheScreen();
  });

  it('collects a reason before submitting a report', () => {
    const onClose = jest.fn();
    const onReport = jest.fn();

    renderWithProvider(
      <SocialEntryOptionsBottomSheet
        isOpen
        onClose={onClose}
        onReport={onReport}
      />,
    );

    fireEvent.press(
      screen.getByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.REPORT),
    );

    expect(
      screen.getByTestId(
        SocialEntryOptionsBottomSheetSelectorsIDs.REPORT_REASON_SHEET,
      ),
    ).toBeOnTheScreen();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.press(
      screen.getByTestId(
        getSocialEntryReportReasonTestId(
          SocialEntryReportReason.ScamsAndPhishing,
        ),
      ),
    );
    fireEvent.press(
      screen.getByTestId(
        SocialEntryOptionsBottomSheetSelectorsIDs.REPORT_SUBMIT,
      ),
    );

    expect(onReport).toHaveBeenCalledWith(
      SocialEntryReportReason.ScamsAndPhishing,
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not submit a report until a reason is selected', () => {
    const onClose = jest.fn();
    const onReport = jest.fn();

    renderWithProvider(
      <SocialEntryOptionsBottomSheet
        isOpen
        onClose={onClose}
        onReport={onReport}
      />,
    );

    fireEvent.press(
      screen.getByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.REPORT),
    );
    fireEvent.press(
      screen.getByTestId(
        SocialEntryOptionsBottomSheetSelectorsIDs.REPORT_SUBMIT,
      ),
    );

    expect(onReport).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('opens customer support for impersonation and skips the report', () => {
    const onClose = jest.fn();
    const onReport = jest.fn();

    renderWithProvider(
      <SocialEntryOptionsBottomSheet
        isOpen
        onClose={onClose}
        onReport={onReport}
      />,
    );

    fireEvent.press(
      screen.getByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.REPORT),
    );
    fireEvent.press(
      screen.getByTestId(
        getSocialEntryReportReasonTestId(SocialEntryReportReason.Impersonation),
      ),
    );
    fireEvent.press(
      screen.getByTestId(
        SocialEntryOptionsBottomSheetSelectorsIDs.REPORT_SUBMIT,
      ),
    );

    expect(onReport).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(
      screen.getByTestId(
        SocialEntryOptionsBottomSheetSelectorsIDs.IMPERSONATION_SUPPORT,
      ),
    ).toBeOnTheScreen();

    fireEvent.press(
      screen.getByTestId(
        SocialEntryOptionsBottomSheetSelectorsIDs.IMPERSONATION_SUPPORT_CONTACT,
      ),
    );

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockOpenSocialSupport).toHaveBeenCalledTimes(1);
    expect(onClose.mock.invocationCallOrder[0]).toBeLessThan(
      mockOpenSocialSupport.mock.invocationCallOrder[0],
    );
  });

  it.each([
    [SocialEntryOptionsBottomSheetSelectorsIDs.HIDE_POST, 'onHidePost'],
    [SocialEntryOptionsBottomSheetSelectorsIDs.BLOCK_USER, 'onBlockUser'],
  ] as const)('closes after %s is pressed', (testID, callbackName) => {
    const onClose = jest.fn();
    const callback = jest.fn();

    renderWithProvider(
      <SocialEntryOptionsBottomSheet
        isOpen
        onClose={onClose}
        {...{ [callbackName]: callback }}
      />,
    );

    fireEvent.press(screen.getByTestId(testID));

    expect(callback).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes from the backdrop without reporting', () => {
    const onClose = jest.fn();
    const onReport = jest.fn();

    renderWithProvider(
      <SocialEntryOptionsBottomSheet
        isOpen
        onClose={onClose}
        onReport={onReport}
      />,
    );

    fireEvent.press(
      screen.getByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.BACKDROP),
    );

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onReport).not.toHaveBeenCalled();
  });

  it('hosts a single sheet outside the trigger when a provider is mounted', () => {
    const Trigger = () => {
      const { open, sheet } = useSocialEntryOptions({
        postId: 'post-1',
        authorId: 'author-1',
        authorHandle: 'alice',
      });
      return (
        <>
          <Pressable testID="options-trigger" onPress={open} />
          {sheet}
        </>
      );
    };

    renderWithProvider(
      <SocialEntryOptionsProvider>
        <Trigger />
      </SocialEntryOptionsProvider>,
    );

    expect(
      screen.queryByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.SHEET),
    ).toBeNull();

    fireEvent.press(screen.getByTestId('options-trigger'));

    expect(
      screen.getByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.SHEET),
    ).toBeOnTheScreen();
  });

  it('hides only the selected post', () => {
    renderWithProvider(
      <SocialEntryOptionsProvider>
        <Entry postId="one" />
        <Entry postId="two" />
      </SocialEntryOptionsProvider>,
    );

    fireEvent.press(screen.getByTestId('trigger-one'));
    fireEvent.press(
      screen.getByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.HIDE_POST),
    );

    expect(screen.queryByTestId('post-one')).toBeNull();
    expect(screen.getByTestId('post-two')).toBeOnTheScreen();
  });

  it('hides every post from a blocked user', () => {
    renderWithProvider(
      <SocialEntryOptionsProvider>
        <Entry postId="one" />
        <Entry postId="two" />
      </SocialEntryOptionsProvider>,
    );

    fireEvent.press(screen.getByTestId('trigger-one'));
    fireEvent.press(
      screen.getByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.BLOCK_USER),
    );

    expect(screen.queryByTestId('post-one')).toBeNull();
    expect(screen.queryByTestId('post-two')).toBeNull();
  });

  it('shares moderation state across nested providers', () => {
    renderWithProvider(
      <SocialEntryOptionsProvider>
        <Entry postId="outer" />
        <SocialEntryOptionsProvider>
          <Entry postId="inner" />
        </SocialEntryOptionsProvider>
      </SocialEntryOptionsProvider>,
    );

    fireEvent.press(screen.getByTestId('trigger-inner'));
    fireEvent.press(
      screen.getByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.BLOCK_USER),
    );

    expect(screen.queryByTestId('post-inner')).toBeNull();
    expect(screen.queryByTestId('post-outer')).toBeNull();
  });

  it('hides the report option for a post without a comment', () => {
    renderWithProvider(
      <SocialEntryOptionsBottomSheet
        isOpen
        onClose={jest.fn()}
        canReport={false}
      />,
    );

    expect(
      screen.queryByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.REPORT),
    ).toBeNull();
    expect(
      screen.getByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.HIDE_POST),
    ).toBeOnTheScreen();
  });

  describe('moderation actions', () => {
    const renderFeed = (...entries: EntryProps[]) =>
      renderWithProvider(
        <SocialEntryOptionsProvider>
          {entries.map((entry) => (
            <Entry key={entry.postId} {...entry} />
          ))}
        </SocialEntryOptionsProvider>,
      );

    it('reports the comment with the chosen reason and hides the post', async () => {
      renderFeed({ postId: 'one', commentId: 'comment-1' });

      openOptionsFor('one');
      submitReport(SocialEntryReportReason.HarassmentHateAndThreats);

      expect(screen.queryByTestId('post-one')).toBeNull();
      await waitFor(() =>
        expect(mockBlockComment).toHaveBeenCalledWith(
          'comment-1',
          'harassment_hate_and_threats',
        ),
      );
      await waitFor(() => expect(mockInvalidateBlockLists).toHaveBeenCalled());
    });

    it('keeps an impersonation report off the social API', () => {
      renderFeed({ postId: 'one', commentId: 'comment-1' });

      openOptionsFor('one');
      submitReport(SocialEntryReportReason.Impersonation);

      expect(screen.getByTestId('post-one')).toBeOnTheScreen();
      expect(mockBlockComment).not.toHaveBeenCalled();
      expect(mockBlockProfile).not.toHaveBeenCalled();
      expect(
        screen.getByTestId(
          SocialEntryOptionsBottomSheetSelectorsIDs.IMPERSONATION_SUPPORT,
        ),
      ).toBeOnTheScreen();
    });

    it('offers no report for a post without a comment', () => {
      renderFeed({ postId: 'one' });

      openOptionsFor('one');

      expect(
        screen.queryByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.REPORT),
      ).toBeNull();
    });

    it('hides block and report for the viewer own post', () => {
      renderFeed({
        postId: 'own',
        authorId: 'viewer-1',
        commentId: 'comment-1',
      });

      openOptionsFor('own');

      expect(
        screen.queryByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.REPORT),
      ).toBeNull();
      expect(
        screen.queryByTestId(
          SocialEntryOptionsBottomSheetSelectorsIDs.BLOCK_USER,
        ),
      ).toBeNull();
      expect(
        screen.getByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.HIDE_POST),
      ).toBeOnTheScreen();
    });

    it('hides block and report while the viewer profile is loading', () => {
      mockUseSocialProfileId.mockReturnValue({
        profileId: undefined,
        isLoading: true,
      });
      renderFeed({
        postId: 'loading',
        authorId: 'author-1',
        commentId: 'comment-1',
      });

      openOptionsFor('loading');

      expect(
        screen.queryByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.REPORT),
      ).toBeNull();
      expect(
        screen.queryByTestId(
          SocialEntryOptionsBottomSheetSelectorsIDs.BLOCK_USER,
        ),
      ).toBeNull();
      expect(
        screen.getByTestId(SocialEntryOptionsBottomSheetSelectorsIDs.HIDE_POST),
      ).toBeOnTheScreen();
    });

    it('ignores a direct block action for the viewer own post', () => {
      renderWithProvider(<OwnAuthorBlockAction />);

      fireEvent.press(screen.getByTestId('own-author-block-trigger'));

      expect(mockBlockProfile).not.toHaveBeenCalled();
    });

    it('hides a post by blocking its comment, without a reason', async () => {
      renderFeed({ postId: 'one', commentId: 'comment-1' });

      openOptionsFor('one');
      pressOption(SocialEntryOptionsBottomSheetSelectorsIDs.HIDE_POST);

      expect(screen.queryByTestId('post-one')).toBeNull();
      await waitFor(() =>
        expect(mockBlockComment).toHaveBeenCalledWith('comment-1'),
      );
    });

    it('hides a post without a comment for the session only', () => {
      renderFeed({ postId: 'one' });

      openOptionsFor('one');
      pressOption(SocialEntryOptionsBottomSheetSelectorsIDs.HIDE_POST);

      expect(mockBlockComment).not.toHaveBeenCalled();
      expect(screen.queryByTestId('post-one')).toBeNull();
    });

    it('blocks the author and hides all of their posts', async () => {
      renderFeed(
        { postId: 'one', authorId: 'author-1' },
        { postId: 'two', authorId: 'author-1' },
        { postId: 'three', authorId: 'author-2' },
      );

      openOptionsFor('one');
      pressOption(SocialEntryOptionsBottomSheetSelectorsIDs.BLOCK_USER);

      expect(screen.queryByTestId('post-one')).toBeNull();
      expect(screen.queryByTestId('post-two')).toBeNull();
      expect(screen.getByTestId('post-three')).toBeOnTheScreen();
      await waitFor(() =>
        expect(mockBlockProfile).toHaveBeenCalledWith('author-1'),
      );
    });

    it('shows the post again and reports the failure when the request fails', async () => {
      const error = new Error('HTTP 500');
      mockBlockProfile.mockRejectedValue(error);
      renderFeed({ postId: 'one' });

      openOptionsFor('one');
      pressOption(SocialEntryOptionsBottomSheetSelectorsIDs.BLOCK_USER);

      expect(await screen.findByTestId('post-one')).toBeOnTheScreen();
      expect(mockReportSocialServiceFailure).toHaveBeenCalledWith(
        error,
        expect.objectContaining({
          surface: 'moderation',
          operation: 'block_user',
        }),
      );
      expect(mockInvalidateBlockLists).not.toHaveBeenCalled();
    });

    it('sends the viewer to onboarding instead of acting without a profile', () => {
      mockEnsureSocialProfileOnboarding.mockReturnValue(false);
      renderFeed({ postId: 'one', commentId: 'comment-1' });

      openOptionsFor('one');
      pressOption(SocialEntryOptionsBottomSheetSelectorsIDs.BLOCK_USER);

      expect(mockBlockProfile).not.toHaveBeenCalled();
      expect(screen.getByTestId('post-one')).toBeOnTheScreen();
    });

    it('hides posts from blocked traders and blocked comments', () => {
      mockBlockLists = {
        blockedProfileIds: new Set(['author-2']),
        blockedCommentIds: new Set(['comment-3']),
      };

      renderFeed(
        { postId: 'one', authorId: 'author-1', commentId: 'comment-1' },
        { postId: 'two', authorId: 'author-2' },
        { postId: 'three', authorId: 'author-1', commentId: 'comment-3' },
      );

      expect(screen.getByTestId('post-one')).toBeOnTheScreen();
      expect(screen.queryByTestId('post-two')).toBeNull();
      expect(screen.queryByTestId('post-three')).toBeNull();
    });

    it('persists actions from a standalone row too', async () => {
      renderWithProvider(<Entry postId="one" commentId="comment-1" />);

      openOptionsFor('one');
      pressOption(SocialEntryOptionsBottomSheetSelectorsIDs.HIDE_POST);

      expect(screen.queryByTestId('post-one')).toBeNull();
      await waitFor(() =>
        expect(mockBlockComment).toHaveBeenCalledWith('comment-1'),
      );
    });
  });
});
