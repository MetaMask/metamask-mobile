import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import React from 'react';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { resetSocialSession } from '#app/core/Social/testUtils';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import { mockOpenPerpsFeedItem } from '../mocks/socialV1Feed.mock';
import {
  translateComment,
  type TranslateCommentResult,
} from '../translateComment';
import type { SocialV1FeedPost } from '../types';
import { KLIPY_STATIC_GIF_EXAMPLE } from '../utils/klipyGifComment';
import SocialFeedPostTranslation from './SocialFeedPostTranslation';
import { SocialFeedPostShellSelectorsIDs } from './SocialFeedPostShell.testIds';

jest.mock('react-native-device-info', () => ({
  getVersion: jest.fn(() => '99.0.0'),
}));

jest.mock('../translateComment', () => ({
  translateComment: jest.fn(),
}));

const createPost = (
  overrides: Partial<SocialV1FeedPost> = {},
): SocialV1FeedPost => ({
  id: 'post-1',
  authorHandle: 'giga-whale',
  authorImageUrl: null,
  timestampMs: 1,
  commentId: 'comment-1',
  reactions: [],
  sourceLanguage: 'ko',
  item: mockOpenPerpsFeedItem({
    id: 'item-1',
    comment: 'Original comment',
  }),
  ...overrides,
});

const renderTranslation = (
  post: SocialV1FeedPost,
  options: { currentLocale?: string; userLanguage?: string } = {},
) =>
  renderWithProvider(
    <SocialFeedPostTranslation
      post={post}
      userLanguage={options.userLanguage}
    />,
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
                  enabled: true,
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

describe('SocialFeedPostTranslation', () => {
  const mockTranslateComment = jest.mocked(translateComment);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the comment as body sm regular', () => {
    renderTranslation(createPost());

    expect(
      StyleSheet.flatten(screen.getByText('Original comment').props.style),
    ).toEqual(
      expect.objectContaining({
        fontSize: 14,
        lineHeight: 22,
        fontFamily: 'Inter-Regular',
      }),
    );
  });

  it('ignores a pending translation after the comment changes', async () => {
    let resolveTranslation: (value: TranslateCommentResult) => void = jest.fn();
    mockTranslateComment.mockReturnValue(
      new Promise((resolve) => {
        resolveTranslation = resolve;
      }),
    );
    const { rerender } = renderTranslation(createPost());

    fireEvent.press(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`),
    );
    rerender(
      <SocialFeedPostTranslation
        post={createPost({
          commentId: 'comment-2',
          item: mockOpenPerpsFeedItem({
            id: 'item-1',
            comment: 'A newer comment',
          }),
        })}
      />,
    );
    await act(async () => {
      resolveTranslation({
        state: 'translated',
        sourceLanguage: 'ko',
        translations: { en: 'Stale translation' },
      });
    });

    expect(screen.getByText('A newer comment')).toBeOnTheScreen();
    expect(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Stale translation')).not.toBeOnTheScreen();
  });

  it('drops the translated caption when the session changes on the same post', async () => {
    mockTranslateComment.mockResolvedValueOnce({
      state: 'translated',
      sourceLanguage: 'ko',
      translations: { en: 'Previous session' },
    });
    renderTranslation(createPost());
    fireEvent.press(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`),
    );
    await screen.findByText('Previous session');

    act(() => resetSocialSession());

    expect(screen.getByText('Original comment')).toBeOnTheScreen();
    expect(screen.queryByText('Previous session')).not.toBeOnTheScreen();
  });

  it('keeps the first result when Translate is tapped twice before rerender', async () => {
    mockTranslateComment.mockResolvedValueOnce({
      state: 'translated',
      sourceLanguage: 'ko',
      translations: { en: 'Translated once' },
    });
    renderTranslation(createPost());
    const button = screen.getByTestId(
      `${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`,
    );

    act(() => {
      fireEvent.press(button);
      fireEvent.press(button);
    });

    expect(await screen.findByText('Translated once')).toBeOnTheScreen();
    expect(mockTranslateComment).toHaveBeenCalledTimes(1);
  });

  const fireMeasuredLines = (lineCount: number) => {
    act(() => {
      fireEvent(
        screen.getByTestId(SocialFeedPostShellSelectorsIDs.COMMENT_MEASURE, {
          includeHiddenElements: true,
        }),
        'onTextLayout',
        {
          nativeEvent: {
            lines: Array.from({ length: lineCount }, (_, index) => ({
              text: `line ${index + 1}`,
              x: 0,
              y: index * 22,
              width: 100,
              height: 22,
            })),
          },
        },
      );
    });
  };

  it('hides See more when the comment fits in 4 lines', () => {
    renderTranslation(createPost());

    fireMeasuredLines(4);

    expect(
      screen.queryByTestId(SocialFeedPostShellSelectorsIDs.SEE_MORE),
    ).not.toBeOnTheScreen();
    expect(screen.getByText('Original comment').props.numberOfLines).toBe(4);
  });

  it('shows See more when the comment is longer than 4 lines', () => {
    renderTranslation(createPost());

    fireMeasuredLines(5);

    expect(screen.getByText('See more')).toBeOnTheScreen();
    expect(screen.getByText('Original comment').props.numberOfLines).toBe(4);
  });

  it('expands the comment and offers See less', () => {
    renderTranslation(createPost());
    fireMeasuredLines(5);

    fireEvent.press(
      screen.getByTestId(SocialFeedPostShellSelectorsIDs.SEE_MORE),
    );

    expect(screen.getByText('See less')).toBeOnTheScreen();
    expect(
      screen.getByText('Original comment').props.numberOfLines,
    ).toBeUndefined();
  });

  it('collapses the comment after See less', () => {
    renderTranslation(createPost());
    fireMeasuredLines(5);
    fireEvent.press(
      screen.getByTestId(SocialFeedPostShellSelectorsIDs.SEE_MORE),
    );

    fireEvent.press(
      screen.getByTestId(SocialFeedPostShellSelectorsIDs.SEE_MORE),
    );

    expect(screen.getByText('See more')).toBeOnTheScreen();
    expect(screen.getByText('Original comment').props.numberOfLines).toBe(4);
  });

  it('collapses a new comment after the caption changes', () => {
    const { rerender } = renderTranslation(createPost());
    fireMeasuredLines(5);
    fireEvent.press(
      screen.getByTestId(SocialFeedPostShellSelectorsIDs.SEE_MORE),
    );

    rerender(
      <SocialFeedPostTranslation
        post={createPost({
          item: mockOpenPerpsFeedItem({
            id: 'item-1',
            comment: 'A newer comment',
          }),
        })}
      />,
    );

    expect(screen.queryByText('See less')).not.toBeOnTheScreen();
    expect(screen.getByText('A newer comment').props.numberOfLines).toBe(4);
  });

  it('returns to the original caption and reuses the English text', async () => {
    mockTranslateComment.mockResolvedValue({
      state: 'translated',
      sourceLanguage: 'ko',
      translations: { en: 'Translated comment' },
    });
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    renderTranslation(createPost());

    fireEvent.press(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`),
    );

    await waitFor(() => {
      expect(screen.getByText('Translated comment')).toBeOnTheScreen();
    });
    expect(screen.getByText('See original')).toBeOnTheScreen();
    expect(announce).toHaveBeenCalledWith('Translated comment Translated');

    fireEvent.press(
      screen.getByTestId(
        `${SocialFeedPostShellSelectorsIDs.SEE_ORIGINAL}-post-1`,
      ),
    );

    expect(screen.getByText('Original comment')).toBeOnTheScreen();
    expect(screen.queryByText('Translated comment')).not.toBeOnTheScreen();
    expect(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`),
    ).toBeOnTheScreen();
    expect(announce).toHaveBeenCalledWith('Original comment');

    fireEvent.press(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`),
    );

    expect(screen.getByText('Translated comment')).toBeOnTheScreen();
    expect(screen.getByText('See original')).toBeOnTheScreen();
    expect(mockTranslateComment).toHaveBeenCalledTimes(1);
    announce.mockRestore();
  });

  it('keeps the original caption and hides Translate when backend reports text: null (already in target language)', async () => {
    mockTranslateComment.mockResolvedValue({
      state: 'translated',
      sourceLanguage: 'en',
      translations: {},
    });
    renderTranslation(createPost({ sourceLanguage: 'ko' }), {
      currentLocale: 'en_US',
    });

    fireEvent.press(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`),
    );

    await waitFor(() => {
      expect(
        screen.queryByTestId(
          `${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`,
        ),
      ).not.toBeOnTheScreen();
    });
    expect(screen.queryByText('See original')).not.toBeOnTheScreen();
    expect(screen.getByText('Original comment')).toBeOnTheScreen();
  });

  it('hides Translate when sourceLanguage matches normalized PreferencesController locale', () => {
    renderTranslation(createPost({ sourceLanguage: 'pt' }), {
      currentLocale: 'pt-BR',
    });

    expect(
      screen.queryByTestId(
        `${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`,
      ),
    ).not.toBeOnTheScreen();
  });

  it('hides Translate when client-side detected language matches user language', () => {
    renderTranslation(
      createPost({
        sourceLanguage: null,
        item: mockOpenPerpsFeedItem({
          id: 'item-1',
          comment: 'Bonjour tout le monde, très bonne position',
        }),
      }),
      { currentLocale: 'fr_FR' },
    );

    expect(
      screen.queryByTestId(
        `${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`,
      ),
    ).not.toBeOnTheScreen();
  });

  it('shows Translate when client-side detected language differs from user language', () => {
    renderTranslation(
      createPost({
        sourceLanguage: null,
        item: mockOpenPerpsFeedItem({
          id: 'item-1',
          comment: 'Bonjour tout le monde, très bonne position',
        }),
      }),
      { currentLocale: 'en_US' },
    );

    expect(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`),
    ).toBeOnTheScreen();
  });

  it('hides Translate for emoji-only or URL-only comments', () => {
    renderTranslation(
      createPost({
        sourceLanguage: null,
        item: mockOpenPerpsFeedItem({
          id: 'item-1',
          comment: '🚀🔥💎',
        }),
      }),
      { currentLocale: 'en_US' },
    );

    expect(
      screen.queryByTestId(
        `${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`,
      ),
    ).not.toBeOnTheScreen();
  });

  it('updates live when the app language changes via I18nEvents (e.g. en -> fr)', () => {
    const I18nModule = jest.requireActual('../../../../../locales/i18n');
    const previousLocale = I18nModule.default.locale;
    I18nModule.default.locale = 'en';

    try {
      renderTranslation(
        createPost({
          sourceLanguage: 'en',
          item: mockOpenPerpsFeedItem({
            id: 'item-1',
            comment: 'This is an English post',
          }),
        }),
      );

      expect(
        screen.queryByTestId(
          `${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`,
        ),
      ).not.toBeOnTheScreen();

      act(() => {
        I18nModule.default.locale = 'fr';
        I18nModule.I18nEvents.emit('localeChanged', 'fr');
      });

      expect(
        screen.getByTestId(
          `${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`,
        ),
      ).toBeOnTheScreen();
    } finally {
      I18nModule.default.locale = previousLocale;
    }
  });

  it('uses cached translations[targetLanguage] for non-English user locale without calling API', () => {
    renderTranslation(
      createPost({
        sourceLanguage: 'en',
        translations: { fr: 'Commentaire traduit' },
      }),
      { currentLocale: 'fr-CA' },
    );

    fireEvent.press(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`),
    );

    expect(screen.getByText('Commentaire traduit')).toBeOnTheScreen();
    expect(screen.getByText('See original')).toBeOnTheScreen();
    expect(mockTranslateComment).not.toHaveBeenCalled();
  });

  it('calls translateComment with normalized targetLanguage from PreferencesController', async () => {
    mockTranslateComment.mockResolvedValue({
      state: 'translated',
      sourceLanguage: 'en',
      translations: { pt: 'Comentário traduzido' },
    });
    renderTranslation(createPost({ sourceLanguage: 'en' }), {
      currentLocale: 'pt-BR',
    });

    fireEvent.press(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`),
    );

    await waitFor(() => {
      expect(screen.getByText('Comentário traduzido')).toBeOnTheScreen();
    });
    expect(mockTranslateComment).toHaveBeenCalledWith({
      commentId: 'comment-1',
      targetLanguage: 'pt',
    });
  });

  it('keeps the original caption and shows retry when translation fails', async () => {
    mockTranslateComment.mockResolvedValueOnce({ state: 'translationFailed' });
    renderTranslation(createPost({ sourceLanguage: 'ko' }), {
      currentLocale: 'en_US',
    });

    fireEvent.press(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`),
    );

    await waitFor(() => {
      expect(
        screen.getByTestId(
          `${SocialFeedPostShellSelectorsIDs.TRANSLATION_RETRY}-post-1`,
        ),
      ).toBeOnTheScreen();
    });
    expect(screen.getByText('Original comment')).toBeOnTheScreen();
  });

  it('replaces the caption after a failed translation is retried', async () => {
    mockTranslateComment
      .mockResolvedValueOnce({ state: 'translationFailed' })
      .mockResolvedValueOnce({
        state: 'translated',
        sourceLanguage: 'ko',
        translations: { en: 'Retried translation' },
      });
    renderTranslation(createPost({ sourceLanguage: 'ko' }), {
      currentLocale: 'en_US',
    });
    fireEvent.press(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`),
    );
    await waitFor(() => {
      expect(
        screen.getByTestId(
          `${SocialFeedPostShellSelectorsIDs.TRANSLATION_RETRY}-post-1`,
        ),
      ).toBeOnTheScreen();
    });

    fireEvent.press(
      screen.getByTestId(
        `${SocialFeedPostShellSelectorsIDs.TRANSLATION_RETRY}-post-1`,
      ),
    );

    await waitFor(() => {
      expect(screen.getByText('Retried translation')).toBeOnTheScreen();
    });
    expect(mockTranslateComment).toHaveBeenCalledTimes(2);
  });

  it('strips a Klipy GIF URL from a cached multi-line translation', () => {
    renderTranslation(
      createPost({
        translations: {
          en: `First line\nSecond line\n${KLIPY_STATIC_GIF_EXAMPLE}`,
        },
      }),
    );

    fireEvent.press(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`),
    );

    expect(screen.getByText('First line\nSecond line')).toBeOnTheScreen();
    expect(
      screen.queryByText(new RegExp(KLIPY_STATIC_GIF_EXAMPLE)),
    ).not.toBeOnTheScreen();
    expect(mockTranslateComment).not.toHaveBeenCalled();
  });

  it('strips a Klipy GIF URL from a fetched multi-line translation', async () => {
    mockTranslateComment.mockResolvedValue({
      state: 'translated',
      sourceLanguage: 'zh',
      translations: {
        en: `First line\nSecond line\n${KLIPY_STATIC_GIF_EXAMPLE}`,
      },
    });
    renderTranslation(createPost());

    fireEvent.press(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`),
    );

    await waitFor(() => {
      expect(screen.getByText('First line\nSecond line')).toBeOnTheScreen();
    });
    expect(
      screen.queryByText(new RegExp(KLIPY_STATIC_GIF_EXAMPLE)),
    ).not.toBeOnTheScreen();
  });

  it('treats a fetched translation that is only a Klipy URL as failed', async () => {
    mockTranslateComment.mockResolvedValue({
      state: 'translated',
      sourceLanguage: 'zh',
      translations: {
        en: `${KLIPY_STATIC_GIF_EXAMPLE}\n${KLIPY_STATIC_GIF_EXAMPLE}`,
      },
    });
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    renderTranslation(createPost());

    fireEvent.press(
      screen.getByTestId(`${SocialFeedPostShellSelectorsIDs.TRANSLATE}-post-1`),
    );

    await waitFor(() => {
      expect(
        screen.getByTestId(
          `${SocialFeedPostShellSelectorsIDs.TRANSLATION_RETRY}-post-1`,
        ),
      ).toBeOnTheScreen();
    });
    expect(screen.getByText('Original comment')).toBeOnTheScreen();
    expect(screen.queryByText('Translated')).not.toBeOnTheScreen();
    expect(announce).toHaveBeenLastCalledWith("Couldn't translate.");
    announce.mockRestore();
  });
});
