const second = 1000;
const minute = 60 * second;
const hour = 60 * minute;
// Both largest-position routes serve at most 25 numbered pages of 20.
const rankingPages = 25;

interface CachePolicy {
  staleTime: number;
  gcTime: number;
  maxPages?: number;
}

/** Freshness / inactive retention. Polling intervals are separate. */
export const cachePolicy = {
  // The UI retains the assembled list. Share in-flight reads, but never serve
  // an old page after a refresh, invalidation or optimistic write.
  page: { staleTime: 0, gcTime: 0 },
  identity: { staleTime: Infinity, gcTime: 10 * minute },
  // Only anchored feeds can load evicted rows again. Forward-only previews
  // and profile feeds retain loaded pages until a reset or inactive GC.
  feed: { staleTime: 30 * second, gcTime: 10 * minute, maxPages: 10 },
  sharedPost: { staleTime: 30 * second, gcTime: 10 * minute },
  pendingPosts: { staleTime: Infinity, gcTime: 5 * minute },
  position: { staleTime: 15 * second, gcTime: 5 * minute },
  // My Profile can load older rows only. Evicting the head would hide newer
  // positions and break local sorting/filtering. Retain loaded pages until
  // pull-to-refresh resets to page one, or inactive GC clears the list.
  openPositions: { staleTime: 15 * second, gcTime: 5 * minute },
  closedPositions: { staleTime: minute, gcTime: 15 * minute },
  holders: { staleTime: minute, gcTime: 10 * minute, maxPages: rankingPages },
  markers: { staleTime: minute, gcTime: 10 * minute, maxPages: rankingPages },
  traderProfile: { staleTime: 30 * second, gcTime: 10 * minute },
  leaderboard: { staleTime: minute, gcTime: 10 * minute },
  following: { staleTime: minute, gcTime: 10 * minute },
  followers: { staleTime: minute, gcTime: 10 * minute },
  moderation: { staleTime: 30 * second, gcTime: 5 * minute },
  gifs: { staleTime: 5 * minute, gcTime: 15 * minute, maxPages: 10 },
  supportedNetworks: { staleTime: hour, gcTime: 24 * hour },
  quoteTokens: { staleTime: hour, gcTime: 24 * hour },
} as const satisfies Record<string, CachePolicy>;
