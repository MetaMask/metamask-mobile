import { useCallback } from 'react';
import { SocialEvent, useTrackSocialActionBlocked } from '../analytics';
import type { SocialScreenName } from '../analytics/socialEvents';
import { useSocialTermsGate } from '../terms/useSocialTermsGate';
import { useOpenTradingSignalsSetup } from './useOpenTradingSignalsSetup';
import { useRequireSocialProfileOnboarding } from './useRequireSocialProfileOnboarding';

/** The follow or unfollow write. A follow runs before notification setup. */
type PerformFollow = () => void | Promise<void>;

const FOLLOW_GATE = { trigger: SocialEvent.OnboardingTrigger.FOLLOW } as const;

export interface UseFollowWithNotificationSetupOptions {
  /**
   * The Social screen that hosts the Follow button. A redirected Follow is
   * reported as `action_blocked` on it. Leave it out only on hosts that turn
   * both gates off.
   */
  screenName?: SocialScreenName;
  requireSocialTerms?: boolean;
  /**
   * Gates Follow behind a linked social wallet. Social V1 hosts pass this;
   * Social V0 and other embeds leave it off.
   */
  requireSocialProfile?: boolean;
  /**
   * Runs a gate's onboarding navigation. A bottom sheet passes one that closes
   * the sheet first, so onboarding opens full screen. Defaults to navigating
   * immediately.
   */
  runNavigation?: (navigate: () => void) => void;
}

export interface UseFollowWithNotificationSetupResult {
  /**
   * Runs `performFollow` immediately. When the action is a *follow* (not an
   * unfollow) and trading-signal notifications are off, notification setup
   * opens after the follow request settles. The follow is not handed to the
   * sheet: `performFollow` is a toggle, so running it again after a successful
   * follow would unfollow the trader.
   *
   * @param isFollowing - Whether the trader is currently followed. Unfollowing
   * never prompts for notification setup.
   * @param performFollow - The toggle-follow write, including its analytics
   * context. Kept caller-side because each surface reports a different
   * `source` and has a different way of resolving the trader.
   * @param targetUsername - The trader's handle. Words the contextual sheet a
   * signed-out user may see ("Follow @trader"). Never sent to analytics.
   */
  followWithSetup: (
    isFollowing: boolean,
    performFollow: PerformFollow,
    targetUsername?: string,
  ) => Promise<void>;
}

/**
 * Prompts for trading-signal notifications after a follow.
 *
 * Following no longer waits on the notification sheet. The follow request runs
 * first, then setup opens when a channel is still off. Unfollowing never
 * prompts. A rejected follow skips setup.
 *
 * Shared by the leaderboard, the trader profile, and the home carousel, which
 * all wrap their own `toggleFollow` call in this same prompt.
 */
export const useFollowWithNotificationSetup = ({
  screenName,
  requireSocialTerms = false,
  requireSocialProfile = false,
  runNavigation,
}: UseFollowWithNotificationSetupOptions = {}): UseFollowWithNotificationSetupResult => {
  const { openSetupIfNeeded } = useOpenTradingSignalsSetup();
  const onBlocked = useTrackSocialActionBlocked(screenName);
  const { ensureSocialTermsAccepted } = useSocialTermsGate({
    runNavigation,
    onBlocked,
  });
  const { ensureSocialProfileOnboarding } = useRequireSocialProfileOnboarding({
    runNavigation,
    onBlocked,
  });

  const followWithSetup = useCallback(
    async function follow(
      isFollowing: boolean,
      performFollow: PerformFollow,
      targetUsername?: string,
    ): Promise<void> {
      const gate = { ...FOLLOW_GATE, targetUsername };
      // The gate blocked the toggle, so replaying it after Accept runs it once.
      const resume = () => {
        follow(isFollowing, performFollow, targetUsername).catch(
          () => undefined,
        );
      };
      if (requireSocialTerms && !ensureSocialTermsAccepted(gate, resume)) {
        return;
      }
      if (
        requireSocialProfile &&
        !ensureSocialProfileOnboarding(gate, resume)
      ) {
        return;
      }
      try {
        await performFollow();
      } catch {
        // Cancelled/duplicate intents and failed requests never open setup.
        // The mutation already rolls back and the client records the attempt.
        return;
      }
      // Setup has no deferred follow. Passing `performFollow` would toggle
      // again once a channel is enabled and unfollow the trader.
      if (!isFollowing) {
        openSetupIfNeeded();
      }
    },
    [
      ensureSocialProfileOnboarding,
      ensureSocialTermsAccepted,
      openSetupIfNeeded,
      requireSocialProfile,
      requireSocialTerms,
    ],
  );

  return { followWithSetup };
};

export default useFollowWithNotificationSetup;
