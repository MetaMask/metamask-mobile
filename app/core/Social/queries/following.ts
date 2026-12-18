import type { QueryKey } from '@metamask/base-data-service';
import {
  hashKey,
  mutationOptions,
  type QueryClient,
} from '@tanstack/react-query';
import type { FollowingResponse, TraderProfileResponse } from '../types';
import { scopeKey, getSocialScope, isSocialReady } from '../session/lifecycle';
import { type SocialScope } from '../session/viewer';
import { assertCurrentScope } from '../session/assertCurrentScope';
import { followingFeedPrefixes } from './feed';
import { traderProfileOptions } from './profiles';
import { markerPrefix } from './rankings';
import { readQueryOptions, writePolicy } from './queryOptions';
import { readQueryKey } from './queryKeys';

export const followingKey = (scope = getSocialScope()) =>
  readQueryKey('fetchFollowing', scope);

export const followingOptions = (scope = getSocialScope()) =>
  readQueryOptions('fetchFollowing', scope);

export const followersOptions = (
  addressOrId?: string,
  mutuals = false,
  scope = getSocialScope(),
) =>
  addressOrId
    ? readQueryOptions('fetchFollowers', scope, {
        addressOrId,
        ...(mutuals && { mutuals }),
      })
    : readQueryOptions('fetchMyFollowers', scope);

export const traderFollowingOptions = (
  addressOrId: string,
  scope = getSocialScope(),
) => readQueryOptions('fetchTraderFollowing', scope, { addressOrId });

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
  [...scopeKey(scope), 'changeFollow'] as const;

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
      queryKey: readQueryKey('fetchTraderProfile', scope),
    })
    .filter(
      ([key, data]) =>
        data?.profile.profileId === id && hashKey(key) !== hashKey(canonical),
    )
    .map(([key]) => key as QueryKey);
  return [canonical, ...aliases];
}

// Locking pauses reads but does not retire the viewer who owns the write.
function ownsWrite(scope: SocialScope): boolean {
  const { generation, profileId } = getSocialScope();
  return generation === scope.generation && profileId === scope.profileId;
}

export const followMutationOptions = (
  client: QueryClient,
  scope = getSocialScope(),
) =>
  mutationOptions({
    ...writePolicy,
    mutationKey: followMutationKey(scope),
    async onMutate({ target, follow }: FollowIntent) {
      assertCurrentScope(scope);
      const keys = profileKeys(client, scope, target);
      await Promise.all(
        [followingKey(scope), ...keys].map(async (queryKey) =>
          client.cancelQueries({ queryKey }),
        ),
      );
      assertCurrentScope(scope);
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
      const { default: Engine } = await import('#app/core/Engine');
      assertCurrentScope(scope);
      const params = { targets: [target] };
      return follow
        ? Engine.controllerMessenger.call(
            'SocialDataService:follow',
            scope,
            params,
          )
        : Engine.controllerMessenger.call(
            'SocialDataService:unfollow',
            scope,
            params,
          );
    },
    onError(_error, _intent, patches) {
      if (!ownsWrite(scope)) return;
      for (const { queryKey, before, optimistic } of patches ?? []) {
        client.cancelQueries({ queryKey }).catch(() => undefined);
        if (before && client.getQueryData(queryKey) === optimistic) {
          client.setQueryData(queryKey, before);
        }
      }
    },
    onSettled(result, _error, { target }) {
      if (!ownsWrite(scope)) return;
      const listKey = followingOptions(scope).queryKey;
      const keys = [
        listKey,
        ...profileKeys(client, scope, target),
        ...(scope.profileId ? profileKeys(client, scope, scope.profileId) : []),
        readQueryKey('fetchMyFollowers', scope),
        readQueryKey('fetchFollowers', scope),
        readQueryKey('fetchTraderFollowing', scope),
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
    const { default: Engine } = await import('#app/core/Engine');
    await Engine.controllerMessenger.call(
      'SocialDataService:refreshNotificationPreferencesCache',
      scope,
    );
  }
}
