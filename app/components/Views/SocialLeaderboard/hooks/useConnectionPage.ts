import { useCallback, useMemo } from 'react';
import {
  useQuery,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import {
  getSocialScope,
  isFollowingComplete,
  isSocialReady,
  isTraderDataUnavailable,
  useSocialReady,
  useSocialSessionPending,
  type FollowersResponse,
  type FollowingResponse,
  type SocialScope,
} from '#app/core/Social';
import { useNetworkTier } from '#app/hooks/useNetworkTier';
import { ensureError } from '#app/util/errorUtils';
import { isProfileVerified } from '#app/components/UI/SocialFeed/utils/profileVerified';

/** Single-page connections share row presentation, never viewer membership. */
export function useConnectionPage<
  Page extends FollowersResponse | FollowingResponse,
  Key extends readonly unknown[],
>(
  options: UseQueryOptions<Page, Error, Page, Key>,
  scope: SocialScope,
  enabled = true,
) {
  const ready = useSocialReady();
  const pending = useSocialSessionPending();
  const online = useNetworkTier() !== 'NONE';
  const canFetch = enabled && ready && online;
  const client = useQueryClient();
  const { data, isLoading, error } = useQuery({
    ...options,
    enabled: canFetch,
  });
  const page = isTraderDataUnavailable(error) ? undefined : data;
  const rows = useMemo(() => {
    const profiles =
      page && ('followers' in page ? page.followers : page.following);
    return (
      profiles?.map((profile) => ({
        id: profile.profileId,
        username: profile.name,
        address: profile.address,
        avatarUri: profile.imageUrl ?? undefined,
        verified: isProfileVerified(profile),
      })) ?? []
    );
  }, [page]);
  const complete = Boolean(
    page &&
      ('following' in page
        ? isFollowingComplete(page)
        : page.cursor == null && page.count === rows.length),
  );
  const refresh = useCallback(async () => {
    if (enabled && online && isSocialReady() && scope === getSocialScope()) {
      await client.invalidateQueries({
        queryKey: options.queryKey,
        exact: true,
      });
    }
  }, [client, enabled, online, options.queryKey, scope]);
  const loading = enabled && online && !page && (pending || isLoading);
  // Only a returned, incomplete page with no usable rows warrants a retry.
  const unavailable = canFetch && page && !complete && !rows.length;
  return {
    rows,
    count: page?.count,
    complete,
    isLoading: loading,
    error: error
      ? ensureError(error).message
      : unavailable
        ? 'Connections unavailable'
        : null,
    refresh,
  };
}
