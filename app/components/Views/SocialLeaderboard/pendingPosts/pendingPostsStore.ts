import { useMemo, useSyncExternalStore } from 'react';
import {
  queryOptions,
  skipToken,
  useQuery,
  type QueryClient,
} from '@tanstack/react-query';
import {
  cachePolicy,
  getSocialScope,
  pendingPostsKey,
  type SocialScope,
} from '#app/core/Social';
import type { SocialV1FeedPost } from '../../../UI/SocialFeed/types';

export type PendingPostSurface = 'trending' | 'following' | 'posts';

/**
 * How long a local Posts card may stay unconfirmed before a pull-to-refresh
 * drops it. Linking a comment can take a few minutes, so a refresh inside
 * this window still refetches and replaces the card when the feed has it,
 * but does not throw the local copy away.
 */
export const PENDING_POST_CONFIRM_WINDOW_MS = 5 * 60 * 1000;

interface Pin {
  commentId: string;
  ownerProfileId: string;
  createdAtMs: number;
  dismissedOn: Record<PendingPostSurface, boolean>;
}

interface Cards {
  post: SocialV1FeedPost;
  confirmedPost: SocialV1FeedPost | null;
  confirmedOnTrending?: boolean;
}

export interface PendingPostEntry extends Pin, Cards {
  positionId: string | null;
}

// A mounted feed can outlive inactive GC indefinitely. Keep just the newest
// pins, independently of socket rows and their eviction/reveal policy.
const MAX_PINS = 20;
const EMPTY: readonly Pin[] = [];
const pins = new WeakMap<SocialScope, readonly Pin[]>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const setPins = (scope: SocialScope, value: readonly Pin[]): void => {
  pins.set(scope, value);
  listeners.forEach((listener) => listener());
};
const options = (
  scope: SocialScope,
): ReturnType<typeof queryOptions<Cards[]>> =>
  queryOptions<Cards[]>({
    queryKey: pendingPostsKey(scope),
    queryFn: skipToken,
    ...cachePolicy.pendingPosts,
  });

function entriesFor(
  metadata: readonly Pin[],
  cards: Cards[] = [],
): PendingPostEntry[] {
  const byId = new Map(cards.map((pair) => [pair.post.commentId, pair]));
  return metadata.flatMap((pin) => {
    const pair = byId.get(pin.commentId);
    return pair
      ? [
          {
            ...pin,
            ...pair,
            positionId: pair.post.position?.positionId ?? null,
          },
        ]
      : [];
  });
}

export function usePendingPostPins(scope: SocialScope): readonly Pin[] {
  return useSyncExternalStore(subscribe, () => pins.get(scope) ?? EMPTY);
}

export function usePendingPosts(scope: SocialScope): PendingPostEntry[] {
  const metadata = usePendingPostPins(scope);
  const { data } = useQuery(options(scope));
  return useMemo(() => entriesFor(metadata, data), [metadata, data]);
}

export const getPendingPostsSnapshot = (
  client: QueryClient,
  scope = getSocialScope(),
): PendingPostEntry[] =>
  entriesFor(
    pins.get(scope) ?? EMPTY,
    client.getQueryData(options(scope).queryKey),
  );

/** Adds a just-written post. `post.commentId` is required to reconcile it. */
export const addPendingPost = (
  client: QueryClient,
  {
    ownerProfileId,
    post,
    nowMs = Date.now(),
  }: {
    ownerProfileId: string;
    post: SocialV1FeedPost & { commentId: string };
    nowMs?: number;
  },
  scope = getSocialScope(),
): void => {
  if (scope !== getSocialScope() || !post.commentId) return;
  const entry: Pin = {
    commentId: post.commentId,
    ownerProfileId,
    createdAtMs: nowMs,
    dismissedOn: { trending: false, following: false, posts: false },
  };
  // Install the policy before setQueryData, even when posting from outside
  // Social with no feed observer mounted yet.
  const config = options(scope);
  client.getQueryCache().build<Cards[]>(client, config);
  const retained = (client.getQueryData(config.queryKey) ?? [])
    .filter((existing) => existing.post.commentId !== post.commentId)
    .slice(0, MAX_PINS - 1);
  client.setQueryData(config.queryKey, [
    { post: { ...post, isPending: true }, confirmedPost: null },
    ...retained,
  ]);
  const ids = new Set(retained.map((pair) => pair.post.commentId));
  setPins(scope, [
    entry,
    ...(pins.get(scope) ?? EMPTY).filter((pin) => ids.has(pin.commentId)),
  ]);
};

/**
 * Records the server's copy of each entry a feed has now returned. The first
 * copy wins: every mounted surface runs this, and each serves its own object
 * for the same comment, so replacing on identity makes surfaces overwrite each
 * other's copy forever (a store write per pass, never settling). Only Trending
 * can promote another feed's confirmation to a Trending confirmation.
 */
export const confirmPendingPosts = (
  client: QueryClient,
  serverPosts: SocialV1FeedPost[],
  scope = getSocialScope(),
  surface?: PendingPostSurface,
): void => {
  if (scope !== getSocialScope()) return;
  const byCommentId = new Map(
    serverPosts.flatMap((post) =>
      post.commentId ? [[post.commentId, post] as const] : [],
    ),
  );
  const { queryKey } = options(scope);
  const cards = client.getQueryData(queryKey);
  if (!cards) return;
  let changed = false;
  const entries = cards.map((entry) => {
    const serverPost =
      entry.post.commentId && byCommentId.get(entry.post.commentId);
    const confirmedOnTrending = surface === 'trending';
    if (
      !serverPost ||
      (entry.confirmedPost &&
        (!confirmedOnTrending || entry.confirmedOnTrending))
    ) {
      return entry;
    }
    changed = true;
    return { ...entry, confirmedPost: serverPost, confirmedOnTrending };
  });
  if (changed) {
    client.setQueryData(queryKey, entries);
  }
};

/**
 * Called on a user refresh of `surface`: drops what that surface no longer
 * needs to hold, and ones past the confirmation window, which it is not going
 * to get. Without `servedCommentIds` an entry is settled once any feed has
 * confirmed it; with it, only once that surface serves the comment itself.
 */
export const dismissSettledPendingPosts = (
  client: QueryClient,
  surface: PendingPostSurface,
  nowMs = Date.now(),
  servedCommentIds?: ReadonlySet<string>,
  scope = getSocialScope(),
): void => {
  if (scope !== getSocialScope()) return;
  const confirmed =
    servedCommentIds ??
    new Set(
      getPendingPostsSnapshot(client, scope)
        .filter((row) => row.confirmedPost)
        .map((row) => row.commentId),
    );
  let changed = false;
  const entries = (pins.get(scope) ?? EMPTY).map((entry) => {
    const settled =
      confirmed.has(entry.commentId) ||
      nowMs - entry.createdAtMs >= PENDING_POST_CONFIRM_WINDOW_MS;
    if (!settled || entry.dismissedOn[surface]) {
      return entry;
    }
    changed = true;
    return {
      ...entry,
      dismissedOn: { ...entry.dismissedOn, [surface]: true },
    };
  });
  if (changed) {
    setPins(scope, entries);
  }
};
