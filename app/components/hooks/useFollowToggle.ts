import { useCallback, useEffect, useMemo } from 'react';
import {
  CancelledError,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import {
  followMutationKey,
  followMutationOptions,
  followingOptions,
  getSocialScope,
  isFollowPending,
  isFollowingComplete,
  isSocialReady,
  isTraderDataUnavailable,
  onSocialSessionReset,
  useSocialReady,
  useSocialScope,
  type FollowIntent,
} from '#app/core/Social';
import { playImpact, ImpactMoment } from '#app/util/haptics';
import { useNetworkTier } from '#app/hooks/useNetworkTier';
import { selectSocialLeaderboardEnabled } from '#app/selectors/featureFlagController/socialLeaderboard';
import {
  SocialLeaderboardEventProperties,
  SocialLeaderboardEventValues,
  getSocialTraderFollowMilestone,
  useSocialLeaderboardAnalytics,
  type TraderFollowInteractionSource,
} from '../Views/SocialLeaderboard/analytics';
import { MetaMetricsEvents } from '#app/core/Analytics';
import { hasRealAvatar } from '../UI/SocialFeed/utils/avatarFallback';
import {
  clearPopularTraderDismissals,
  dismissPopularTrader,
  restorePopularTrader,
} from '../Views/SocialLeaderboard/SocialV1View/feed/hooks/popularTraderSessionDismiss';

export interface FollowToggleAnalyticsContext {
  source: TraderFollowInteractionSource;
  traderAddress: string;
  traderUsername?: string;
  traderRank?: number;
  traderAvatarUri?: string | null;
}

export interface UseFollowToggleManyResult {
  isFollowing: (addressOrId: string, knownFollowing?: boolean) => boolean;
  isFollowReady: (addressOrId: string, knownFollowing?: boolean) => boolean;
  toggleFollow: (
    addressOrId: string,
    analyticsContext?: FollowToggleAnalyticsContext,
    knownFollowing?: boolean,
  ) => Promise<void>;
}

export const useFollowToggleMany = (): UseFollowToggleManyResult => {
  const scope = useSocialScope();
  const ready = useSocialReady();
  const online = useNetworkTier() !== 'NONE';
  const client = useQueryClient();
  const { data, error: readError } = useQuery({
    ...followingOptions(scope),
    enabled: ready && online,
  });
  const { mutateAsync } = useMutation(followMutationOptions(client, scope));
  const pending = useMutationState({
    filters: { mutationKey: followMutationKey(scope), status: 'pending' },
    select: (mutation) => ({
      ...(mutation.state.variables as FollowIntent),
      generation: scope.generation,
    }),
  });
  const isSocialV1Enabled = useSelector(selectSocialLeaderboardEnabled);
  const { track } = useSocialLeaderboardAnalytics();
  useEffect(
    () => onSocialSessionReset(() => clearPopularTraderDismissals()),
    [],
  );

  const list = isTraderDataUnavailable(readError) ? undefined : data;
  const ids = useMemo(
    () => new Set(list?.following.map(({ profileId }) => profileId)),
    [list],
  );
  const isFollowing = useCallback(
    (target: string, knownFollowing = false) =>
      pending.find(
        (intent) =>
          intent.generation === scope.generation && intent.target === target,
      )?.follow ??
      (knownFollowing || ids.has(target)),
    [ids, pending, scope],
  );
  const isFollowReady = useCallback(
    (target: string, knownFollowing = false) =>
      ready &&
      online &&
      Boolean(target) &&
      (knownFollowing || ids.has(target) || isFollowingComplete(list)),
    [ids, list, online, ready],
  );

  const toggleFollow = useCallback(
    async (
      target: string,
      context?: FollowToggleAnalyticsContext,
      knownFollowing = false,
    ): Promise<void> => {
      // Onboarding may resume this callback much later. Do not toggle a
      // changed edge, reuse an old viewer, or prompt twice on duplicate taps.
      const state = client.getQueryState(followingOptions(scope).queryKey);
      const current = state?.data;
      const wasFollowing =
        Boolean(current?.following.some((row) => row.profileId === target)) ||
        (knownFollowing && (current === list || !isFollowingComplete(current)));
      if (
        !isSocialReady() ||
        scope !== getSocialScope() ||
        isTraderDataUnavailable(state?.error) ||
        !isFollowReady(target, knownFollowing) ||
        (!wasFollowing && !isFollowingComplete(current)) ||
        wasFollowing !== isFollowing(target, knownFollowing) ||
        isFollowPending(client, scope, target)
      ) {
        throw new CancelledError();
      }
      void playImpact(ImpactMoment.FollowToggle);
      const follow = !wasFollowing;
      if (follow) dismissPopularTrader(target);
      try {
        await mutateAsync({ target, follow });
      } catch (error) {
        if (follow && scope === getSocialScope()) restorePopularTrader(target);
        throw error;
      }
      if (scope !== getSocialScope() || !isSocialReady()) {
        throw new CancelledError();
      }
      if (context) {
        track(MetaMetricsEvents.SOCIAL_TRADER_FOLLOW_INTERACTION, {
          [SocialLeaderboardEventProperties.ACTION]: follow
            ? SocialLeaderboardEventValues.ACTION.FOLLOW
            : SocialLeaderboardEventValues.ACTION.UNFOLLOW,
          [SocialLeaderboardEventProperties.TRADER_ADDRESS]:
            context.traderAddress,
          [SocialLeaderboardEventProperties.TRADER_USERNAME]:
            context.traderUsername,
          [SocialLeaderboardEventProperties.SOURCE]: context.source,
          [SocialLeaderboardEventProperties.TRADER_RANK]: context.traderRank,
          [SocialLeaderboardEventProperties.TRADER_HAS_PROFILE_PICTURE_SET]:
            hasRealAvatar(context.traderAvatarUri),
        });
        if (isSocialV1Enabled) {
          const milestone = getSocialTraderFollowMilestone(
            follow ? 'follow' : 'unfollow',
            context.source,
          );
          track(milestone.event, milestone.properties);
        }
      }
    },
    [
      client,
      isFollowReady,
      isFollowing,
      isSocialV1Enabled,
      list,
      mutateAsync,
      scope,
      track,
    ],
  );

  return { isFollowing, isFollowReady, toggleFollow };
};

export interface UseFollowToggleResult {
  isFollowing: boolean;
  isFollowReady: boolean;
  toggleFollow: (
    analyticsContext?: FollowToggleAnalyticsContext,
  ) => Promise<void>;
}

export const useFollowToggle = (addressOrId: string): UseFollowToggleResult => {
  const { isFollowing, isFollowReady, toggleFollow } = useFollowToggleMany();
  const toggle = useCallback(
    async (analyticsContext?: FollowToggleAnalyticsContext) =>
      toggleFollow(addressOrId, analyticsContext),
    [toggleFollow, addressOrId],
  );
  return {
    isFollowing: isFollowing(addressOrId),
    isFollowReady: isFollowReady(addressOrId),
    toggleFollow: toggle,
  };
};

export default useFollowToggle;
