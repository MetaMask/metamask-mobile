import {
  hashKey,
  mutationOptions,
  queryOptions,
  type QueryClient,
} from '@tanstack/react-query';
import type { FollowingResponse, TraderProfileResponse } from '../client/types';
import {
  socialScopeKey,
  getSocialScope,
  isSocialReady,
  onSocialSessionReset,
  type SocialScope,
} from '../session';
import { socialApiClient } from '../client/instance';
import { assertCurrent } from './assertCurrent';
import { cachePolicy } from './cachePolicy';
import { followingFeedPrefixes } from './feed';
import { traderProfileOptions } from './profiles';
import { markerPrefix } from './rankings';
import { socialRead, socialWritePolicy } from './requestPolicy';

export const followingKey = (scope = getSocialScope()) =>
  [...socialScopeKey(scope), 'following'] as const;

export const followingOptions = (scope = getSocialScope()) =>
  queryOptions({
    queryKey: followingKey(scope),
    ...cachePolicy.following,
    ...socialRead(async (options) => {
      assertCurrent(scope);
      return socialApiClient.fetchFollowing(options);
    }),
  });

export const followersOptions = (
  addressOrId?: string,
  mutuals = false,
  scope = getSocialScope(),
) => {
  const params = addressOrId
    ? { addressOrId, ...(mutuals && { mutuals }) }
    : null;
  return queryOptions({
    queryKey: [
      ...socialScopeKey(scope),
      'connections',
      'followers',
      params,
    ] as const,
    ...cachePolicy.followers,
    ...socialRead(async (options) => {
      assertCurrent(scope);
      return params
        ? socialApiClient.fetchFollowers(params, options)
        : socialApiClient.fetchMyFollowers(options);
    }),
  });
};

export const traderFollowingOptions = (
  addressOrId: string,
  scope = getSocialScope(),
) =>
  queryOptions({
    queryKey: [
      ...socialScopeKey(scope),
      'connections',
      'following',
      { addressOrId },
    ] as const,
    ...cachePolicy.following,
    ...socialRead(async (options) => {
      assertCurrent(scope);
      return socialApiClient.fetchTraderFollowing({ addressOrId }, options);
    }),
  });

/** A returned row proves membership. Only a complete page proves absence. */
export function isFollowingComplete(data?: FollowingResponse): boolean {
  return Boolean(
    data && data.cursor == null && data.count === data.following.length,
  );
}

export interface FollowIntent {
  target: string;
  follow: boolean;
}

export const followMutationKey = (scope = getSocialScope()) =>
  [...socialScopeKey(scope), 'changeFollow'] as const;

export function isFollowPending(
  client: QueryClient,
  scope: SocialScope,
  target: string,
): boolean {
  return (
    client.isMutating({
      mutationKey: followMutationKey(scope),
      predicate: ({ state }) =>
        (state.variables as FollowIntent).target === target,
    }) > 0
  );
}

// Profiles can be open under both a wallet alias and a canonical profile ID.
function profileKeys(client: QueryClient, scope: SocialScope, id: string) {
  const canonical = traderProfileOptions(id, scope).queryKey;
  const aliases = client
    .getQueriesData<TraderProfileResponse>({
      queryKey: [...socialScopeKey(scope), 'traderProfile'],
    })
    .filter(
      ([key, data]) =>
        data?.profile.profileId === id && hashKey(key) !== hashKey(canonical),
    )
    .map(([key]) => key);
  return [canonical, ...aliases];
}

export const followMutationOptions = (
  client: QueryClient,
  scope = getSocialScope(),
) =>
  mutationOptions({
    ...socialWritePolicy,
    mutationKey: followMutationKey(scope),
    async onMutate({ target, follow }: FollowIntent) {
      assertCurrent(scope);
      const keys = profileKeys(client, scope, target);
      await Promise.all(
        [followingKey(scope), ...keys].map(async (queryKey) =>
          client.cancelQueries({ queryKey }),
        ),
      );
      assertCurrent(scope);
      // Patch the shared response itself, never a screen-local count delta.
      return keys.map((queryKey) => {
        const before = client.getQueryData<TraderProfileResponse>(queryKey);
        const optimistic =
          before &&
          client.setQueryData(queryKey, {
            ...before,
            followerCount: Math.max(
              0,
              before.followerCount + (follow ? 1 : -1),
            ),
          });
        return { queryKey, before, optimistic };
      });
    },
    async mutationFn({ target, follow }: FollowIntent) {
      assertCurrent(scope);
      const params = { targets: [target] };
      const controller = new AbortController();
      const release = onSocialSessionReset(() => controller.abort());
      try {
        const options = { signal: controller.signal };
        return follow
          ? await socialApiClient.follow(params, options)
          : await socialApiClient.unfollow(params, options);
      } finally {
        release();
      }
    },
    onError(_error, _intent, patches) {
      if (scope !== getSocialScope()) return;
      for (const { queryKey, before, optimistic } of patches ?? []) {
        client.cancelQueries({ queryKey }).catch(() => undefined);
        if (before && client.getQueryData(queryKey) === optimistic) {
          client.setQueryData(queryKey, before);
        }
      }
    },
    onSettled(result, _error, { target }) {
      if (scope !== getSocialScope()) return;
      const listKey = followingOptions(scope).queryKey;
      const keys = [
        listKey,
        ...profileKeys(client, scope, target),
        ...(scope.profileId ? profileKeys(client, scope, scope.profileId) : []),
        [...socialScopeKey(scope), 'connections'],
        ...followingFeedPrefixes(scope),
        markerPrefix(scope),
      ];
      // A GET may have started during the write, even for an empty cache.
      // Abort synchronously before patching or starting reconciliation.
      for (const queryKey of keys) {
        client.cancelQueries({ queryKey }).catch(() => undefined);
      }
      if (result) {
        client.setQueryData(listKey, (current) => {
          if (!current) return undefined;
          const remaining = current.following.filter(
            (row) => row.profileId !== target,
          );
          const added = 'followed' in result ? result.followed : [];
          const following = [...added, ...remaining];
          return {
            ...current,
            following,
            count: current.count + following.length - current.following.length,
          };
        });
      }
      // Invalidation also repairs uncertain writes. A lock keeps entries
      // stale for unlock without starting protected work in the background.
      for (const queryKey of keys) {
        client
          .invalidateQueries({
            queryKey,
            refetchType: isSocialReady() ? 'active' : 'none',
          })
          .catch(() => undefined);
      }
    },
  });

/** AUS has already committed. This request never retries or replays. */
export async function refreshNotificationPreferencesCache(
  scope: SocialScope,
): Promise<void> {
  if (scope === getSocialScope() && isSocialReady()) {
    const controller = new AbortController();
    const release = onSocialSessionReset(() => controller.abort());
    try {
      await socialApiClient.refreshNotificationPreferencesCache({
        signal: controller.signal,
      });
    } finally {
      release();
    }
  }
}
