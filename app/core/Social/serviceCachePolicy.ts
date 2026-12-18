const second = 1000;
const minute = 60 * second;
const hour = 60 * minute;

const cachePolicy = {
  // The UI retains the assembled list; the service only shares in-flight pages.
  page: { staleTime: 0, gcTime: 0 },
  position: { staleTime: 15 * second, gcTime: 5 * minute },
  traderProfile: { staleTime: 30 * second, gcTime: 10 * minute },
  leaderboard: { staleTime: minute, gcTime: 10 * minute },
  following: { staleTime: minute, gcTime: 10 * minute },
  followers: { staleTime: minute, gcTime: 10 * minute },
  moderation: { staleTime: 30 * second, gcTime: 5 * minute },
  supportedNetworks: { staleTime: hour, gcTime: 24 * hour },
  quoteTokens: { staleTime: hour, gcTime: 24 * hour },
} as const;

/** Messenger reads and the cache policy for each individual service response. */
export const readPolicies = {
  fetchLeaderboard: cachePolicy.leaderboard,
  fetchTraderProfile: cachePolicy.traderProfile,
  fetchPositionById: cachePolicy.position,
  fetchOpenPositionForAsset: cachePolicy.position,
  fetchOpenPositions: cachePolicy.page,
  fetchClosedPositions: cachePolicy.page,
  fetchTokenHoldersPage: cachePolicy.page,
  fetchFollowingTokenPositions: cachePolicy.page,
  fetchFeed: cachePolicy.page,
  fetchTraderFeed: cachePolicy.page,
  fetchTokenFeed: cachePolicy.page,
  fetchFeedItemByCommentId: cachePolicy.page,
  fetchFollowing: cachePolicy.following,
  fetchMyFollowers: cachePolicy.followers,
  fetchFollowers: cachePolicy.followers,
  fetchTraderFollowing: cachePolicy.following,
  fetchBlockedProfiles: cachePolicy.page,
  fetchBlockedContent: cachePolicy.page,
  fetchModerationStatus: cachePolicy.moderation,
  fetchQuoteTokens: cachePolicy.quoteTokens,
  fetchSupportedNetworks: cachePolicy.supportedNetworks,
  fetchTrendingGifs: cachePolicy.page,
  searchGifs: cachePolicy.page,
} as const;

export type ReadMethod = keyof typeof readPolicies;
