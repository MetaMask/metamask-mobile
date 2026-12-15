import { useCallback, useMemo, type ReactNode } from 'react';
import { useRequireSocialProfileOnboarding } from '../../../Views/SocialLeaderboard/hooks/useRequireSocialProfileOnboarding';
import {
  SocialEvent,
  type SocialBlockedHandler,
  type SocialBlockedReason,
  type SocialCopyTradeAnalyticsProperties,
  type SocialGate,
  type SocialPositionAnalyticsProperties,
} from '../../../Views/SocialLeaderboard/analytics/socialEvents';
import { useSocialTermsGate } from '../../../Views/SocialLeaderboard/terms/useSocialTermsGate';
import type { SocialV1FeedPost } from '../types';
import {
  socialFeedPostAnalytics,
  socialFeedPostSubject,
} from '../utils/socialPositionAnalytics';
import { useCopyTradeToPerps } from './useCopyTradeToPerps';

export interface UseSocialPostCopyTradeOptions {
  post: SocialV1FeedPost;
  /** Spot copy hands the item to the caller's Quick Buy. */
  onSpotCopyTrade?: (
    item: SocialV1FeedPost['item'],
    commentId?: string,
  ) => void;
  /** Reports a copy tap that passed the gates. */
  onCopyTradeInteraction?: (
    position: SocialCopyTradeAnalyticsProperties,
  ) => void;
  /** Reports a copy tap that a gate stopped, with the reason. */
  onCopyTradeBlocked?: (
    position: SocialPositionAnalyticsProperties,
    reason: SocialBlockedReason,
  ) => void;
  /** Reports the gated action that the terms or profile gate blocked. */
  onActionBlocked?: SocialBlockedHandler;
}

export interface UseSocialPostCopyTradeResult {
  /** Undefined when the post has no copy path on this surface. */
  copyTradeHandler: (() => void) | undefined;
  geoBlockSheet: ReactNode;
}

/**
 * The Copy trade flow shared by feed cards and the standalone Post page.
 *
 * Runs the terms gate, then the profile-onboarding gate. A gate that stops
 * the tap reports it and resumes the tap after onboarding. A tap that passes
 * reports the copy, then opens the perps order or hands a spot post to Quick
 * Buy.
 */
export const useSocialPostCopyTrade = ({
  post,
  onSpotCopyTrade,
  onCopyTradeInteraction,
  onCopyTradeBlocked,
  onActionBlocked,
}: UseSocialPostCopyTradeOptions): UseSocialPostCopyTradeResult => {
  const { onCopyTrade: onPerpsCopyTrade, geoBlockSheet } = useCopyTradeToPerps(
    post.item,
    post.commentId,
  );
  const { ensureSocialProfileOnboarding } = useRequireSocialProfileOnboarding({
    onBlocked: onActionBlocked,
  });
  const { ensureSocialTermsAccepted } = useSocialTermsGate({
    onBlocked: onActionBlocked,
  });
  const postAnalytics = useMemo(() => socialFeedPostAnalytics(post), [post]);

  const getCopyTradeBlockedReason = useCallback(
    (onAccepted?: () => void): SocialBlockedReason | null => {
      const gate: SocialGate = {
        trigger: SocialEvent.OnboardingTrigger.COPY_TRADE,
        targetUsername: post.authorHandle,
        ...(postAnalytics.trade_type
          ? { tradeType: postAnalytics.trade_type }
          : {}),
      };
      if (!ensureSocialTermsAccepted(gate, onAccepted)) {
        return SocialEvent.BlockedReason.TERMS;
      }
      if (!ensureSocialProfileOnboarding(gate, onAccepted)) {
        return SocialEvent.BlockedReason.PROFILE_ONBOARDING;
      }
      return null;
    },
    [
      ensureSocialProfileOnboarding,
      ensureSocialTermsAccepted,
      post.authorHandle,
      postAnalytics.trade_type,
    ],
  );

  const allowCopyTrade = useCallback(
    (onAccepted?: () => void): boolean => {
      const blockedReason = getCopyTradeBlockedReason(onAccepted);
      if (blockedReason) {
        onCopyTradeBlocked?.(postAnalytics, blockedReason);
        return false;
      }
      onCopyTradeInteraction?.({
        ...postAnalytics,
        ...socialFeedPostSubject(post),
      });
      return true;
    },
    [
      getCopyTradeBlockedReason,
      onCopyTradeBlocked,
      onCopyTradeInteraction,
      post,
      postAnalytics,
    ],
  );

  // Perps opens the order sheet. Spot hands the item to the caller so Quick
  // Buy can target that token. A closed position has nothing to copy.
  const handleSpotCopyTrade = useCallback(
    function copySpot(): void {
      if (!allowCopyTrade(copySpot)) {
        return;
      }
      onSpotCopyTrade?.(post.item, post.commentId);
    },
    [allowCopyTrade, onSpotCopyTrade, post.item, post.commentId],
  );
  const handlePerpsCopyTrade = useCallback(
    function copyPerps(): void {
      if (!allowCopyTrade(copyPerps)) {
        return;
      }
      onPerpsCopyTrade?.();
    },
    [allowCopyTrade, onPerpsCopyTrade],
  );

  const copyTradeHandler =
    post.item.variant === 'perpsOpen'
      ? onPerpsCopyTrade && handlePerpsCopyTrade
      : onSpotCopyTrade && handleSpotCopyTrade;

  return { copyTradeHandler, geoBlockSheet };
};
