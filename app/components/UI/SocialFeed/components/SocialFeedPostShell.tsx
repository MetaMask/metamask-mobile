import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  ButtonBase,
  ButtonBaseSize,
  FontFamily,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { View } from 'react-native';
import { strings } from '../../../../../locales/i18n';
import EmojiAddIcon from '../../../../images/emoji-add.svg';
import AnimatedNumericText from '../../../../component-library/components-temp/AnimatedNumericText/AnimatedNumericText';
import { getHardwareTier } from '../../../../util/deviceCapability';
import {
  ImpactMoment,
  playImpact,
  playSelection,
} from '../../../../util/haptics';
import { useTheme } from '../../../../util/theme';
import { EnsureAccessRestricted } from '../../Compliance/contexts/AccessRestrictedContext';
import { useRequireSocialProfileOnboarding } from '../../../Views/SocialLeaderboard/hooks/useRequireSocialProfileOnboarding';
import { hasPendingSocialEntry } from '../../../Views/SocialLeaderboard/terms/socialTermsAcceptance';
import { useSocialTermsGate } from '../../../Views/SocialLeaderboard/terms/useSocialTermsGate';
import { useSocialEntryOptions } from './SocialEntryOptionsBottomSheet';
import SocialCopyCountInfoSheet from './SocialCopyCountInfoSheet';
import ShareButtonSpinner from '../../../Views/SocialLeaderboard/components/ShareButtonSpinner';
import SocialTraderIdentityRow from './SocialTraderIdentityRow';
import { useFeedPostReaction } from '../hooks/useFeedPostReaction';
import { useSocialPostCopyTrade } from '../hooks/useSocialPostCopyTrade';
import { useSocialPostShare } from '../../../Views/SocialLeaderboard/hooks/useSocialPostShare';
import { visibleReactions, type FeedReaction } from '../reactions';
import {
  clearPendingReactionResume,
  registerReactionOpener,
  resumePendingReaction,
  setPendingReactionResume,
  takePendingReactionResume,
} from '../reactionResume';
import type { SocialV1FeedPost } from '../types';
import PressablePositionCard from './PressablePositionCard';
import ReactionChip, {
  REACTION_PILL_TW_CLASS,
  type EmojiWindowFrame,
} from './ReactionChip';
import ReactionEmojiBurst from './ReactionEmojiBurst';
import SocialFeedPostTranslation from './SocialFeedPostTranslation';
import ReactionPickerBalloon, {
  type ReactionPickerAnchor,
} from './ReactionPickerBalloon';
import { PositionCardBody } from './SocialFeedPositionCard';
import SocialFeedGif from './SocialFeedGif';
import { SocialFeedWindowOffsetContext } from './SocialFeedWindowOffsetContext';
import {
  socialFeedScreenFor,
  useSocialFeedTracking,
} from '../socialFeedTracking';
import { useSocialFeedSurface } from '../SocialFeedSurface';
import { socialFeedPostAnalytics } from '../utils/socialPositionAnalytics';
import {
  SocialEvent,
  type SocialCopyTradeAnalyticsProperties,
  type SocialGate,
} from '../../../Views/SocialLeaderboard/analytics/socialEvents';
import { SocialFeedPostShellSelectorsIDs } from './SocialFeedPostShell.testIds';

// Runs when onboarding hands the tapped reaction back. It opens the menu of the
// row that is mounted now, through the registry, not a callback from the tap.
const resumeTappedReaction = (): void => {
  resumePendingReaction();
};

export interface SocialFeedPostShellProps {
  post: SocialV1FeedPost;
  onCopyTrade?: (item: SocialV1FeedPost['item'], commentId?: string) => void;
  onCopyTradeInteraction?: (
    position: SocialCopyTradeAnalyticsProperties,
  ) => void;
  onReactionInteraction?: (
    action: 'added' | 'removed',
    emotion: string,
    subject?: { post_id?: string; author_trader_id?: string },
  ) => void;
  onReactionPickerOpened?: () => void;
  onAuthorPress?: (post: SocialV1FeedPost) => void;
  /** Opens the position details. The card's own buttons keep their press. */
  onPositionPress?: (post: SocialV1FeedPost) => void;
  /**
   * Set `false` to hide Copy trade on an open card. The owner's profile posts
   * pass this so they cannot copy their own trade.
   */
  showCopyTrade?: boolean;
  /**
   * When false, the attached GIF keeps its frame and drops the decoded image.
   * Virtualized rows pass this from list viewability. Defaults to visible.
   */
  gifVisible?: boolean;
  /**
   * Set `false` to hide Share post and Copy link in the options sheet, e.g. on
   * the single-post page. Defaults to showing them.
   */
  allowShare?: boolean;
  /** User's normalized ISO 639-1 language code for comment translation. */
  userLanguage?: string;
}

interface SocialFeedPostFooterProps {
  postId: string;
  canReact: boolean;
  copyCount: number | undefined;
  chips: FeedReaction[];
  userReaction: string | null;
  burst: { key: number; emotion: string } | null;
  onToggleEmotion: (emotion: string) => void;
  onBurstAnchor: (nonce: number, frame: EmojiWindowFrame) => void;
  onOpenPicker: () => void;
  /** The chip row. The picker opens from its leading edge. */
  reactionRowRef: React.RefObject<View | null>;
  emojiColor: string;
  /**
   * Set when the post can be shared here. Shows Share in the reactions row, or
   * as the leading footer item on a trade-only card (copy count on the right).
   */
  onShare?: () => void;
  isSharing?: boolean;
  /** Opens the sheet that explains the copy count. */
  onCopyCountPress: () => void;
}

/** Reactions, Share and the copy count under a post. Renders nothing when all are absent. */
const SocialFeedPostFooter = ({
  postId,
  canReact,
  copyCount,
  chips,
  userReaction,
  burst,
  onToggleEmotion,
  onBurstAnchor,
  onOpenPicker,
  reactionRowRef,
  emojiColor,
  onShare,
  isSharing = false,
  onCopyCountPress,
}: SocialFeedPostFooterProps) => {
  if (!canReact && copyCount === undefined && !onShare) {
    return null;
  }

  // Share uses the same bordered circle as the add-reaction pill. It sits in
  // the reaction row beside that pill. On a trade-only card (no reaction row)
  // it is the leading item, with the copy count pushed to the right.
  const shareControl = onShare ? (
    isSharing ? (
      <ShareButtonSpinner
        testID={`${SocialFeedPostShellSelectorsIDs.SHARE_SPINNER}-${postId}`}
      />
    ) : (
      <ButtonBase
        size={ButtonBaseSize.Sm}
        className={`${REACTION_PILL_TW_CLASS} w-8 border-muted px-0`}
        accessibilityLabel={strings(
          'social_leaderboard.entry_options.share_post',
        )}
        onPress={onShare}
        testID={`${SocialFeedPostShellSelectorsIDs.SHARE}-${postId}`}
      >
        <Icon
          name={IconName.Share}
          size={IconSize.Sm}
          color={IconColor.IconAlternative}
        />
      </ButtonBase>
    )
  ) : null;

  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      justifyContent={
        canReact || onShare ? BoxJustifyContent.Between : BoxJustifyContent.End
      }
      gap={3}
    >
      {canReact ? (
        <Box
          ref={reactionRowRef}
          collapsable={false}
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          gap={2}
          testID={`${SocialFeedPostShellSelectorsIDs.REACTION_ROW}-${postId}`}
          className="min-w-0 flex-1 flex-wrap"
        >
          {chips.map((reaction) => (
            <ReactionChip
              key={reaction.emotion}
              emotion={reaction.emotion}
              count={reaction.count}
              isSelected={reaction.emotion === userReaction}
              onPress={() => onToggleEmotion(reaction.emotion)}
              burstNonce={
                burst?.emotion === reaction.emotion ? burst.key : undefined
              }
              onBurstAnchor={onBurstAnchor}
              testID={`${SocialFeedPostShellSelectorsIDs.CHIP}-${postId}-${reaction.emotion}`}
            />
          ))}
          <ButtonBase
            size={ButtonBaseSize.Sm}
            className={`${REACTION_PILL_TW_CLASS} w-8 border-muted px-0`}
            accessibilityLabel={strings('social_leaderboard.feed.add_reaction')}
            onPress={onOpenPicker}
            testID={`${SocialFeedPostShellSelectorsIDs.REACTIONS}-${postId}`}
          >
            <EmojiAddIcon
              width={16}
              height={16}
              color={emojiColor}
              name="emoji-add"
            />
          </ButtonBase>
          {shareControl}
        </Box>
      ) : null}

      {canReact ? null : shareControl}

      {copyCount !== undefined ? (
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          gap={3}
          testID={`${SocialFeedPostShellSelectorsIDs.TRAILING_GROUP}-${postId}`}
        >
          {/* Tapping explains the count; it does not list who copied.
          Absent on social-api builds that predate it, where it would
          otherwise read as a false zero. */}
          {copyCount !== undefined ? (
            <ButtonBase
              size={ButtonBaseSize.Sm}
              className="bg-transparent px-0"
              accessibilityLabel={strings(
                'social_leaderboard.feed.copies_info.accessibility_label',
                { count: copyCount },
              )}
              onPress={onCopyCountPress}
              testID={`${SocialFeedPostShellSelectorsIDs.COPIES}-${postId}`}
            >
              <Box
                flexDirection={BoxFlexDirection.Row}
                alignItems={BoxAlignItems.Center}
                gap={1}
              >
                <Icon
                  name={IconName.SwapHorizontal}
                  size={IconSize.Sm}
                  color={IconColor.IconAlternative}
                />
                {/* Default face keeps the count's look; AnimatedNumericText defaults to Hero.
                No container glide until Reanimated 4.6+ (TSA-1725): it could
                leave the count drawn over the post's GIF. */}
                <AnimatedNumericText
                  animated={getHardwareTier() !== 'LOW'}
                  animateContainerLayout={false}
                  color={TextColor.TextAlternative}
                  fontFamily={FontFamily.Default}
                  value={String(copyCount)}
                  variant={TextVariant.BodySm}
                />
              </Box>
            </ButtonBase>
          ) : null}
        </Box>
      ) : null}
    </Box>
  );
};

const SocialFeedPostShell: React.FC<SocialFeedPostShellProps> = ({
  post,
  onCopyTrade: onSpotCopyTrade,
  onCopyTradeInteraction,
  onReactionInteraction,
  onReactionPickerOpened,
  onAuthorPress,
  onPositionPress,
  showCopyTrade = true,
  gifVisible = true,
  allowShare = true,
  userLanguage,
}) => {
  const tracked = useSocialFeedTracking();
  const { location } = useSocialFeedSurface();
  const showEngagement = location !== 'social_live';
  const notifyCopy = onCopyTradeInteraction ?? tracked.onCopyTradeInteraction;
  const notifyReaction = onReactionInteraction ?? tracked.onReactionInteraction;
  const notifyPicker = onReactionPickerOpened ?? tracked.onReactionPickerOpened;
  const { colors } = useTheme();
  const reactionRowRef = useRef<View>(null);
  const postRef = useRef<View>(null);
  const windowOffsetY = useContext(SocialFeedWindowOffsetContext);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [copyCountInfoOpen, setCopyCountInfoOpen] = useState(false);
  const openCopyCountInfo = useCallback(() => setCopyCountInfoOpen(true), []);
  const closeCopyCountInfo = useCallback(() => setCopyCountInfoOpen(false), []);
  const { ensureSocialProfileOnboarding } = useRequireSocialProfileOnboarding({
    onBlocked: tracked.onActionBlocked,
  });
  const { ensureSocialTermsAccepted } = useSocialTermsGate({
    onBlocked: tracked.onActionBlocked,
  });
  const postAnalytics = useMemo(() => socialFeedPostAnalytics(post), [post]);
  const reactGate = useMemo<SocialGate>(
    () => ({
      trigger: SocialEvent.OnboardingTrigger.REACT,
      targetUsername: post.authorHandle,
    }),
    [post.authorHandle],
  );
  const optionsTarget = useMemo(
    () => ({
      postId: post.id,
      authorId: post.item.author.id,
      authorHandle: post.authorHandle,
      commentId: post.commentId,
      post,
      allowShare,
    }),
    [allowShare, post],
  );
  const {
    open: openOptions,
    sheet: optionsSheet,
    isHidden,
  } = useSocialEntryOptions(optionsTarget);
  const [pickerAnchor, setPickerAnchor] = useState<ReactionPickerAnchor | null>(
    null,
  );
  const [burst, setBurst] = useState<{
    key: number;
    emotion: string;
    x?: number;
    y?: number;
  } | null>(null);
  const burstSerial = useRef(0);
  const clearBurst = useCallback((finishedKey: number) => {
    setBurst((current) => {
      if (current?.key !== finishedKey) {
        return current;
      }
      return null;
    });
  }, []);
  const celebrateReaction = useCallback((emotion: string) => {
    burstSerial.current += 1;
    setBurst({ key: burstSerial.current, emotion });
  }, []);
  const placeBurst = useCallback((nonce: number, frame: EmojiWindowFrame) => {
    postRef.current?.measureInWindow((postX, postY) => {
      setBurst((current) => {
        if (current?.key !== nonce) {
          return current;
        }
        return {
          ...current,
          x: frame.x - postX + frame.width / 2,
          y: frame.y - postY + frame.height / 2,
        };
      });
    });
  }, []);
  const { reactions, userReaction, isPending, pickEmotion } =
    useFeedPostReaction(
      post.commentId,
      post.reactions,
      post.userReaction ?? null,
    );
  const { copyTradeHandler, geoBlockSheet } = useSocialPostCopyTrade({
    post,
    onSpotCopyTrade,
    onCopyTradeInteraction: notifyCopy,
    onCopyTradeBlocked: tracked.onCopyTradeBlocked,
    onActionBlocked: tracked.onActionBlocked,
  });
  const { share, isSharing, canShare } = useSocialPostShare({
    post,
    source: SocialEvent.Source.FEED,
    screenName: socialFeedScreenFor(location),
  });
  // Same rule as the options sheet: Share only when the post can be shared here.
  const showInlineShare = canShare && allowShare;
  const shareFromFooter = useCallback((): void => {
    share();
  }, [share]);

  const chips = visibleReactions(reactions);
  const canReact = Boolean(post.commentId);

  const openPicker = useCallback((): void => {
    if (
      !ensureSocialTermsAccepted(reactGate, resumeTappedReaction) ||
      !ensureSocialProfileOnboarding(reactGate, resumeTappedReaction)
    ) {
      // Onboarding opened. Remember this post, so its menu opens when
      // onboarding hands the tapped reaction back.
      setPendingReactionResume(post.id);
      return;
    }

    reactionRowRef.current?.measureInWindow((x, y, width, height) => {
      clearPendingReactionResume();
      playImpact(ImpactMoment.SecondaryCTA).catch(() => undefined);
      setPickerAnchor({ x, y: y + windowOffsetY, width, height });
      setPickerVisible(true);
      notifyPicker?.();
    });
  }, [
    ensureSocialProfileOnboarding,
    ensureSocialTermsAccepted,
    notifyPicker,
    post.id,
    reactGate,
    windowOffsetY,
  ]);

  // Keeps the latest openPicker so the registered opener is never stale.
  const openPickerRef = useRef(openPicker);
  useEffect(() => {
    openPickerRef.current = openPicker;
  }, [openPicker]);

  // Registers this row so a resumed tap opens its own menu. A row that mounts
  // after onboarding finished takes a pending tap for its post. A row that
  // mounts while onboarding is still open leaves the tap for finish to resume.
  useEffect(() => {
    const open = (): void => {
      openPickerRef.current();
    };
    const unregister = registerReactionOpener(post.id, open);
    if (!hasPendingSocialEntry() && takePendingReactionResume(post.id)) {
      open();
    }
    return unregister;
  }, [post.id]);

  const closePicker = useCallback(() => {
    setPickerVisible(false);
  }, []);

  const toggleEmotion = useCallback(
    function toggle(emotion: string, withHaptic = true): void {
      const resume = () => toggle(emotion, withHaptic);
      if (
        !ensureSocialTermsAccepted(reactGate, resume) ||
        !ensureSocialProfileOnboarding(reactGate, resume) ||
        isPending
      ) {
        return;
      }

      if (userReaction !== emotion) {
        celebrateReaction(emotion);
      }
      notifyReaction?.(
        userReaction === emotion ? 'removed' : 'added',
        emotion,
        {
          ...(post.commentId ? { post_id: post.commentId } : {}),
          ...(post.item.author.id
            ? { author_trader_id: post.item.author.id }
            : {}),
        },
      );
      // The tray emoji already plays this tick before it calls onPick.
      if (withHaptic) {
        playSelection().catch(() => undefined);
      }
      pickEmotion(emotion).catch(() => undefined);
    },
    [
      celebrateReaction,
      ensureSocialProfileOnboarding,
      ensureSocialTermsAccepted,
      isPending,
      notifyReaction,
      pickEmotion,
      post.commentId,
      post.item.author.id,
      reactGate,
      userReaction,
    ],
  );

  const handlePick = useCallback(
    (emotion: string) => {
      toggleEmotion(emotion, false);
    },
    [toggleEmotion],
  );

  const handleIdentityPress = useCallback(() => {
    tracked.onAuthorTap?.(postAnalytics);
    onAuthorPress?.(post);
  }, [onAuthorPress, post, postAnalytics, tracked]);

  const handlePositionPress = useCallback(() => {
    tracked.onPositionTap?.(postAnalytics);
    onPositionPress?.(post);
  }, [onPositionPress, post, postAnalytics, tracked]);

  if (isHidden) {
    return null;
  }

  return (
    <Box
      ref={postRef}
      className={
        post.isPending
          ? 'overflow-visible py-2 opacity-60'
          : 'overflow-visible py-2'
      }
      testID={`${SocialFeedPostShellSelectorsIDs.CONTAINER}-${post.id}`}
    >
      <SocialTraderIdentityRow
        author={post.item.author}
        handle={post.authorHandle}
        imageUrl={post.authorImageUrl}
        timestampMs={post.timestampMs}
        recyclingKey={post.id}
        onMorePress={openOptions}
        onIdentityPress={onAuthorPress ? handleIdentityPress : undefined}
        statDisplay={location === 'social_live' ? 'inline' : 'rotating'}
        testIDs={{
          avatar: `${SocialFeedPostShellSelectorsIDs.AVATAR}-${post.id}`,
          timestamp: `${SocialFeedPostShellSelectorsIDs.TIMESTAMP}-${post.id}`,
          verifiedBadge: `${SocialFeedPostShellSelectorsIDs.VERIFIED_BADGE}-${post.id}`,
          traderStat: SocialFeedPostShellSelectorsIDs.TRADER_STAT,
          more: `${SocialFeedPostShellSelectorsIDs.MORE}-${post.id}`,
          identityPress: `${SocialFeedPostShellSelectorsIDs.IDENTITY_PRESS}-${post.id}`,
        }}
      >
        {post.isPending ? (
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            testID={`${SocialFeedPostShellSelectorsIDs.PENDING}-${post.id}`}
          >
            {strings('social_leaderboard.composer.posting')}
          </Text>
        ) : null}
        {post.item.comment ? (
          <SocialFeedPostTranslation post={post} userLanguage={userLanguage} />
        ) : null}

        {/* 8px before this group. The translation line keeps about 4px under
            its letters, so the space above the card reads near 12px. */}
        <Box className="mt-2 gap-3">
          {onPositionPress ? (
            <PressablePositionCard
              postId={post.id}
              onPress={handlePositionPress}
              testID={`${SocialFeedPostShellSelectorsIDs.POSITION_PRESS}-${post.id}`}
            >
              <PositionCardBody
                item={post.item}
                onCopyTrade={copyTradeHandler}
                showCopyTrade={showCopyTrade}
              />
            </PressablePositionCard>
          ) : (
            <PositionCardBody
              item={post.item}
              onCopyTrade={copyTradeHandler}
              showCopyTrade={showCopyTrade}
            />
          )}

          {post.gifUri ? (
            <Box className="overflow-hidden rounded-2xl">
              <SocialFeedGif
                uri={post.gifUri}
                visible={gifVisible}
                testID={`${SocialFeedPostShellSelectorsIDs.GIF}-${post.id}`}
              />
            </Box>
          ) : null}

          {showEngagement ? (
            <SocialFeedPostFooter
              postId={post.id}
              canReact={canReact}
              copyCount={post.copyCount}
              chips={chips}
              userReaction={userReaction}
              burst={burst}
              onToggleEmotion={toggleEmotion}
              onBurstAnchor={placeBurst}
              onOpenPicker={openPicker}
              reactionRowRef={reactionRowRef}
              emojiColor={colors.icon.alternative}
              onShare={showInlineShare ? shareFromFooter : undefined}
              isSharing={isSharing}
              onCopyCountPress={openCopyCountInfo}
            />
          ) : null}
        </Box>
      </SocialTraderIdentityRow>

      {canReact ? (
        <ReactionPickerBalloon
          visible={pickerVisible}
          anchor={pickerAnchor}
          onClose={closePicker}
          onPick={handlePick}
        />
      ) : null}
      {optionsSheet}
      {copyCountInfoOpen ? (
        <SocialCopyCountInfoSheet onClose={closeCopyCountInfo} />
      ) : null}
      {geoBlockSheet}
      {burst?.x != null && burst.y != null ? (
        <ReactionEmojiBurst
          key={burst.key}
          burstKey={burst.key}
          emotion={burst.emotion}
          originX={burst.x}
          originY={burst.y}
          onFinished={clearBurst}
        />
      ) : null}
    </Box>
  );
};

const SocialFeedPostShellWithCompliance: React.FC<
  React.ComponentProps<typeof SocialFeedPostShell>
> = (props) => (
  <EnsureAccessRestricted>
    <SocialFeedPostShell {...props} />
  </EnsureAccessRestricted>
);

export default SocialFeedPostShellWithCompliance;
