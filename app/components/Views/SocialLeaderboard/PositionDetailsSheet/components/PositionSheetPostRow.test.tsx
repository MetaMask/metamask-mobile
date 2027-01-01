import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import React from 'react';
import type { AuthorComment } from '@metamask/social-controllers';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { translateComment } from '../../../../UI/SocialFeed/translateComment';
import { SocialFeedPostShellSelectorsIDs } from '../../../../UI/SocialFeed/components/SocialFeedPostShell.testIds';
import type { SocialV1FeedAuthor } from '../../../../UI/SocialFeed/types';
import { PositionDetailsSheetSelectorsIDs } from '../PositionDetailsSheet.testIds';
import PositionSheetPostRow from './PositionSheetPostRow';

jest.mock('../../../../UI/SocialFeed/translateComment', () => ({
  translateComment: jest.fn(),
}));

jest.mock('react-native-device-info', () => ({
  getVersion: jest.fn(() => '99.0.0'),
}));

const mockTranslateComment = jest.mocked(translateComment);

const author: SocialV1FeedAuthor = {
  id: 'trader-1',
  username: 'cloakmk',
  avatarUri: null,
  winRatePercent: null,
};

const createComment = (
  overrides: Partial<AuthorComment> = {},
): AuthorComment => ({
  uid: 'comment-uid-1',
  text: '这个最亏，本来盈利200刀',
  timestamp: 1798291135,
  sourceLanguage: 'zh',
  engagement: { reactions: [], userReaction: null },
  ...overrides,
});

const renderRow = (
  post: AuthorComment,
  options: { translationEnabled?: boolean; currentLocale?: string } = {},
): ReturnType<typeof renderWithProvider> =>
  renderWithProvider(
    <PositionSheetPostRow post={post} author={author} now={1798291235} />,
    {
      state: {
        engine: {
          backgroundState: {
            PreferencesController: (options.currentLocale
              ? { currentLocale: options.currentLocale }
              : {}) as Record<string, unknown>,
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                aiSocialCommentTranslation: {
                  enabled: options.translationEnabled ?? true,
                  minimumVersion: '0.0.0',
                },
              },
            },
          },
        },
      },
    },
    false,
  );

describe('PositionSheetPostRow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows the translate control for a comment in another language', () => {
    renderRow(createComment(), { currentLocale: 'en_US' });

    expect(
      screen.getByTestId(
        `${SocialFeedPostShellSelectorsIDs.TRANSLATE}-comment-uid-1`,
      ),
    ).toBeOnTheScreen();
  });

  it('sends the comment uid as the Call id when translating', async () => {
    mockTranslateComment.mockResolvedValue({
      state: 'translated',
      sourceLanguage: 'zh',
      translations: { en: 'This one loses money' },
    });
    renderRow(createComment(), { currentLocale: 'en_US' });

    await act(async () => {
      fireEvent.press(
        screen.getByTestId(
          `${SocialFeedPostShellSelectorsIDs.TRANSLATE}-comment-uid-1`,
        ),
      );
    });

    await waitFor(() => {
      expect(screen.getByText('This one loses money')).toBeOnTheScreen();
    });
    expect(mockTranslateComment).toHaveBeenCalledWith({
      commentId: 'comment-uid-1',
      targetLanguage: 'en',
    });
  });

  it('uses a cached translation without calling the API', () => {
    renderRow(createComment({ translations: { en: 'Cached translation' } }), {
      currentLocale: 'en_US',
    });

    fireEvent.press(
      screen.getByTestId(
        `${SocialFeedPostShellSelectorsIDs.TRANSLATE}-comment-uid-1`,
      ),
    );

    expect(screen.getByText('Cached translation')).toBeOnTheScreen();
    expect(mockTranslateComment).not.toHaveBeenCalled();
  });

  it('hides the translate control when the comment is already in the user language', () => {
    renderRow(
      createComment({
        text: 'This position is up',
        sourceLanguage: 'en',
      }),
      { currentLocale: 'en_US' },
    );

    expect(screen.getByText('This position is up')).toBeOnTheScreen();
    expect(
      screen.queryByTestId(
        `${SocialFeedPostShellSelectorsIDs.TRANSLATE}-comment-uid-1`,
      ),
    ).not.toBeOnTheScreen();
  });

  it('keeps the plain comment text and no translate control when the flag is off', () => {
    renderRow(createComment(), {
      translationEnabled: false,
      currentLocale: 'en_US',
    });

    expect(screen.getByText('这个最亏，本来盈利200刀')).toBeOnTheScreen();
    expect(
      screen.queryByTestId(
        `${SocialFeedPostShellSelectorsIDs.TRANSLATE}-comment-uid-1`,
      ),
    ).not.toBeOnTheScreen();
  });

  it('renders the post row container', () => {
    renderRow(createComment());

    expect(
      screen.getByTestId(
        `${PositionDetailsSheetSelectorsIDs.POST_ROW}-comment-uid-1`,
      ),
    ).toBeOnTheScreen();
  });
});
