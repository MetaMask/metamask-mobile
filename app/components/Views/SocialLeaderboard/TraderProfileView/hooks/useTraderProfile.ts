import {
  publishServerFollowerCount,
  useDisplayedFollowerCount,
} from '#app/components/hooks/optimisticFollowerCount';
import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getSocialScope,
  isSocialReady,
  isTraderDataUnavailable,
  traderProfileOptions,
  useSocialReady,
  useSocialScope,
  type TraderProfileResponse,
} from '#app/core/Social';
import { ensureError } from '#app/util/errorUtils';
import {
  useFollowToggle,
  type UseFollowToggleResult,
} from '../../../../hooks/useFollowToggle';

export interface UseTraderProfileOptions {
  refetchInterval?: number;
}

export interface UseTraderProfileResult {
  profile: TraderProfileResponse | null;
  isLoading: boolean;
  error: string | null;
  isFollowing: boolean;
  isFollowReady: boolean;
  toggleFollow: UseFollowToggleResult['toggleFollow'];
  refresh: () => Promise<void>;
}

export const useTraderProfile = (
  addressOrId: string,
  options?: UseTraderProfileOptions,
): UseTraderProfileResult => {
  const scope = useSocialScope();
  const ready = useSocialReady();
  const client = useQueryClient();
  const { data, isLoading, error } = useQuery({
    ...traderProfileOptions(addressOrId, scope),
    enabled: Boolean(addressOrId) && ready,
    refetchInterval: options?.refetchInterval,
  });

  const profile = isTraderDataUnavailable(error) ? null : (data ?? null);
  // Membership is keyed by profile ID. An unresolved alias is not a negative.
  const { isFollowing, isFollowReady, toggleFollow } = useFollowToggle(
    profile?.profile.profileId ?? '',
  );

  const target = profile?.profile.profileId ?? '';
  publishServerFollowerCount(target, profile?.followerCount);
  const displayed = useDisplayedFollowerCount(target, profile?.followerCount);
  const refresh = useCallback(async () => {
    if (addressOrId && isSocialReady() && scope === getSocialScope()) {
      await client.invalidateQueries({
        queryKey: traderProfileOptions(addressOrId, scope).queryKey,
        exact: true,
      });
    }
  }, [addressOrId, client, scope]);

  return {
    profile:
      profile && displayed != null && displayed !== profile.followerCount
        ? { ...profile, followerCount: displayed }
        : profile,
    isLoading,
    error: error ? ensureError(error).message : null,
    isFollowing,
    isFollowReady,
    toggleFollow,
    refresh,
  };
};

export default useTraderProfile;
