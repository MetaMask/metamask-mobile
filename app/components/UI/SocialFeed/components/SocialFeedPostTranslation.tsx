import {
  Box,
  FontWeight,
  Text,
  TextButton,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  type TextLayoutEvent,
} from 'react-native';
import { useSelector } from 'react-redux';
import { getSocialScope, useSocialScope } from '#app/core/Social';
import { strings } from '../../../../../locales/i18n';
import { selectAiSocialCommentTranslationEnabled } from '../../../../selectors/featureFlagController/socialCommentTranslation';
import { normalizeLanguageCode } from '../../../../selectors/preferencesController';
import { useUserLanguage } from '../hooks/useUserLanguage';
import type { SocialV1FeedPost } from '../types';
import { translateComment } from '../translateComment';
import { shouldShowTranslateButton } from '../utils/commentLanguage';
import { stripKlipyGifUrls } from '../utils/klipyGifComment';
import { SocialFeedPostShellSelectorsIDs } from './SocialFeedPostShell.testIds';

const DEFAULT_LANGUAGE = 'en';

/** Feed captions collapse after this many lines. */
const FEED_COMMENT_PREVIEW_LINES = 4;

/**
 * Measures the full caption off-screen, then clamps the visible copy.
 * The measure text stays out of layout so a long post does not expand the
 * feed row before it collapses.
 */
const FeedCommentBody = ({ text }: { text: string }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isTruncated, setIsTruncated] = useState(false);

  const onMeasureLayout = useCallback((event: TextLayoutEvent) => {
    const nextTruncated =
      event.nativeEvent.lines.length > FEED_COMMENT_PREVIEW_LINES;
    setIsTruncated((current) =>
      current === nextTruncated ? current : nextTruncated,
    );
  }, []);

  const showToggle = isTruncated || isExpanded;

  return (
    <Box>
      <Box
        pointerEvents="none"
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        collapsable={false}
        className="absolute inset-x-0 opacity-0"
      >
        <Text
          variant={TextVariant.BodySm}
          fontWeight={FontWeight.Regular}
          onTextLayout={onMeasureLayout}
          testID={SocialFeedPostShellSelectorsIDs.COMMENT_MEASURE}
        >
          {text}
        </Text>
      </Box>
      <Text
        variant={TextVariant.BodySm}
        fontWeight={FontWeight.Regular}
        color={TextColor.TextDefault}
        numberOfLines={isExpanded ? undefined : FEED_COMMENT_PREVIEW_LINES}
        accessibilityLiveRegion="polite"
      >
        {text}
      </Text>
      {showToggle ? (
        <TextButton
          variant={TextVariant.BodySm}
          accessibilityState={{ expanded: isExpanded }}
          onPress={() => setIsExpanded((expanded) => !expanded)}
          testID={SocialFeedPostShellSelectorsIDs.SEE_MORE}
        >
          {strings(
            isExpanded
              ? 'social_leaderboard.translation.see_less'
              : 'social_leaderboard.translation.see_more',
          )}
        </TextButton>
      ) : null}
    </Box>
  );
};

type TranslationPhase =
  | 'idle'
  | 'pending'
  | 'translated'
  | 'alreadyInTarget'
  | 'failed';

interface TranslationState {
  identity: string;
  phase: TranslationPhase;
  translatedText: string | null;
  showsOriginal: boolean;
}

/**
 * Shown under a saved Call when the comment has translatable text whose
 * detected language differs from the user's normalized language.
 * A pending composer post stays as written until the Call exists on the server.
 */
export const showsTranslationControl = (
  post: SocialV1FeedPost,
  userLanguage: string = DEFAULT_LANGUAGE,
): boolean =>
  Boolean(
    post.item.comment &&
      post.commentId &&
      !post.isPending &&
      shouldShowTranslateButton({
        commentText: post.item.comment,
        sourceLanguage: post.sourceLanguage,
        userLanguage,
      }),
  );

const TranslationAction = ({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID: string;
}) => (
  <Text
    accessibilityRole="button"
    variant={TextVariant.BodySm}
    fontWeight={FontWeight.Medium}
    color={TextColor.TextAlternative}
    onPress={onPress}
    testID={testID}
  >
    {label}
  </Text>
);

const TranslationStatus = ({
  phase,
  onTranslate,
  onShowOriginal,
  postId,
  canShowOriginal,
  showsOriginal,
}: {
  phase: TranslationPhase;
  onTranslate: () => void;
  onShowOriginal: () => void;
  postId: string;
  canShowOriginal: boolean;
  showsOriginal: boolean;
}) => {
  if (phase === 'alreadyInTarget') {
    return null;
  }

  if (phase === 'pending') {
    return (
      <Box
        className="flex-row items-center gap-1"
        accessibilityLiveRegion="polite"
        accessibilityState={{ busy: true }}
      >
        <ActivityIndicator
          size="small"
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.TextAlternative}
          accessibilityState={{ busy: true }}
          testID={`${SocialFeedPostShellSelectorsIDs.TRANSLATING}-${postId}`}
        >
          {strings('social_leaderboard.translation.translating')}
        </Text>
      </Box>
    );
  }

  if (phase === 'failed') {
    return (
      <Box
        className="flex-row items-center gap-1"
        accessibilityLiveRegion="polite"
      >
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.TextAlternative}
          accessibilityRole="alert"
          testID={`${SocialFeedPostShellSelectorsIDs.TRANSLATION_FAILED}-${postId}`}
        >
          {strings('social_leaderboard.translation.failed')}
        </Text>
        <TranslationAction
          label={strings('social_leaderboard.translation.try_again')}
          onPress={onTranslate}
          testID={`${SocialFeedPostShellSelectorsIDs.TRANSLATION_RETRY}-${postId}`}
        />
      </Box>
    );
  }

  if (phase === 'translated' && showsOriginal) {
    return (
      <TranslationAction
        label={strings('social_leaderboard.translation.see_translation')}
        onPress={onTranslate}
        testID={`${SocialFeedPostShellSelectorsIDs.TRANSLATE}-${postId}`}
      />
    );
  }

  if (phase === 'translated' && canShowOriginal) {
    return (
      <TranslationAction
        label={strings('social_leaderboard.translation.see_original')}
        onPress={onShowOriginal}
        testID={`${SocialFeedPostShellSelectorsIDs.SEE_ORIGINAL}-${postId}`}
      />
    );
  }

  if (phase === 'translated') {
    return (
      <Text
        variant={TextVariant.BodySm}
        fontWeight={FontWeight.Medium}
        color={TextColor.TextAlternative}
        accessibilityLiveRegion="polite"
        testID={`${SocialFeedPostShellSelectorsIDs.TRANSLATED}-${postId}`}
      >
        {strings('social_leaderboard.translation.translated')}
      </Text>
    );
  }

  return (
    <TranslationAction
      label={strings('social_leaderboard.translation.see_translation')}
      onPress={onTranslate}
      testID={`${SocialFeedPostShellSelectorsIDs.TRANSLATE}-${postId}`}
    />
  );
};

export interface SocialFeedPostTranslationProps {
  post: SocialV1FeedPost;
  /**
   * User's normalized ISO 639-1 language code. When omitted, reads live
   * locale from `useUserLanguage`.
   */
  userLanguage?: string;
}

const SocialFeedPostTranslation = ({
  post,
  userLanguage,
}: SocialFeedPostTranslationProps) => {
  const translationEnabled = useSelector(
    selectAiSocialCommentTranslationEnabled,
  );
  const selectedUserLanguage = useUserLanguage();
  const targetLanguage =
    normalizeLanguageCode(userLanguage ?? selectedUserLanguage) ??
    DEFAULT_LANGUAGE;
  const comment = post.item.comment ?? '';
  const scope = useSocialScope();
  const identity = JSON.stringify([
    scope,
    post.commentId,
    comment,
    targetLanguage,
  ]);
  const [translation, setTranslation] = useState<TranslationState>({
    identity,
    phase: 'idle',
    translatedText: null,
    showsOriginal: false,
  });
  const activeRequest = useRef<{ identity: string } | null>(null);
  const currentIdentity = useRef(identity);
  currentIdentity.current = identity;
  const isCurrentTranslation = translation.identity === identity;
  const phase = isCurrentTranslation ? translation.phase : 'idle';
  const translatedText = isCurrentTranslation
    ? translation.translatedText
    : null;
  const showsOriginal = isCurrentTranslation && translation.showsOriginal;
  const canShowOriginal = Boolean(translatedText && translatedText !== comment);
  const visibleComment =
    phase === 'translated' && translatedText && !showsOriginal
      ? translatedText
      : comment;

  useEffect(() => {
    if (phase === 'idle' || phase === 'alreadyInTarget') {
      return;
    }
    const announcement =
      phase === 'pending'
        ? strings('social_leaderboard.translation.translating')
        : phase === 'failed'
          ? strings('social_leaderboard.translation.failed')
          : showsOriginal
            ? visibleComment
            : `${visibleComment} ${strings(
                'social_leaderboard.translation.translated',
              )}`;
    AccessibilityInfo.announceForAccessibility(announcement);
  }, [phase, showsOriginal, visibleComment]);

  const onTranslate = (): void => {
    const { commentId } = post;
    if (
      !commentId ||
      activeRequest.current?.identity === identity ||
      getSocialScope() !== scope
    ) {
      return;
    }
    if (
      isCurrentTranslation &&
      translation.phase === 'translated' &&
      translation.translatedText &&
      translation.showsOriginal
    ) {
      setTranslation({ ...translation, showsOriginal: false });
      return;
    }

    const cached =
      stripKlipyGifUrls(post.translations?.[targetLanguage]) || null;
    if (cached) {
      setTranslation({
        identity,
        phase: cached === comment ? 'alreadyInTarget' : 'translated',
        translatedText: cached === comment ? null : cached,
        showsOriginal: false,
      });
      return;
    }

    const request = { identity };
    activeRequest.current = request;
    setTranslation({
      identity,
      phase: 'pending',
      translatedText: null,
      showsOriginal: false,
    });
    translateComment({ commentId, targetLanguage })
      .then((result) => {
        if (
          activeRequest.current !== request ||
          currentIdentity.current !== identity
        ) {
          return;
        }
        if (result.state !== 'translated') {
          setTranslation({
            identity,
            phase: 'failed',
            translatedText: null,
            showsOriginal: false,
          });
          return;
        }
        const rawTranslation = result.translations[targetLanguage];
        if (rawTranslation == null) {
          setTranslation({
            identity,
            phase: 'alreadyInTarget',
            translatedText: null,
            showsOriginal: false,
          });
          return;
        }
        const translated = stripKlipyGifUrls(rawTranslation) || null;
        if (!translated) {
          setTranslation({
            identity,
            phase: 'failed',
            translatedText: null,
            showsOriginal: false,
          });
          return;
        }
        if (translated === comment) {
          setTranslation({
            identity,
            phase: 'alreadyInTarget',
            translatedText: null,
            showsOriginal: false,
          });
          return;
        }
        setTranslation({
          identity,
          phase: 'translated',
          translatedText: translated,
          showsOriginal: false,
        });
      })
      .catch(() => {
        if (
          activeRequest.current === request &&
          currentIdentity.current === identity
        ) {
          setTranslation({
            identity,
            phase: 'failed',
            translatedText: null,
            showsOriginal: false,
          });
        }
      })
      .finally(() => {
        if (activeRequest.current === request) {
          activeRequest.current = null;
        }
      });
  };

  const onShowOriginal = (): void => {
    setTranslation((current) =>
      current.identity === identity
        ? { ...current, showsOriginal: true }
        : current,
    );
  };

  return (
    <Box className="mt-2">
      <FeedCommentBody
        key={`${post.id}:${visibleComment}`}
        text={visibleComment}
      />
      {translationEnabled && showsTranslationControl(post, targetLanguage) ? (
        <TranslationStatus
          phase={phase}
          onTranslate={onTranslate}
          onShowOriginal={onShowOriginal}
          postId={post.id}
          canShowOriginal={canShowOriginal}
          showsOriginal={showsOriginal}
        />
      ) : null}
    </Box>
  );
};

export default SocialFeedPostTranslation;
