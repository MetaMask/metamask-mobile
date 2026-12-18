const second = 1000;
const minute = 60 * second;
const hour = 60 * minute;

const cachePolicy = {
  feed: { staleTime: 30 * second, gcTime: 10 * minute },
  sharedPost: { staleTime: 30 * second, gcTime: 10 * minute },
  position: { staleTime: 15 * second, gcTime: 5 * minute },
  openPositions: { staleTime: 15 * second, gcTime: 5 * minute },
  closedPositions: { staleTime: minute, gcTime: 15 * minute },
  holders: { staleTime: minute, gcTime: 10 * minute },
  markers: { staleTime: minute, gcTime: 10 * minute },
  traderProfile: { staleTime: 30 * second, gcTime: 10 * minute },
  leaderboard: { staleTime: minute, gcTime: 10 * minute },
  following: { staleTime: minute, gcTime: 10 * minute },
  followers: { staleTime: minute, gcTime: 10 * minute },
  moderation: { staleTime: 30 * second, gcTime: 5 * minute },
  gifs: { staleTime: 5 * minute, gcTime: 15 * minute },
  supportedNetworks: { staleTime: hour, gcTime: 24 * hour },
  quoteTokens: { staleTime: hour, gcTime: 24 * hour },
} as const;

/** Messenger reads and the cache policy for each individual service response. */
export const readPolicies = {
  fetchLeaderboard: cachePolicy.leaderboard,
  fetchTraderProfile: cachePolicy.traderProfile,
  fetchPositionById: cachePolicy.position,
  fetchOpenPositionForAsset: cachePolicy.position,
  fetchOpenPositions: cachePolicy.openPositions,
  fetchClosedPositions: cachePolicy.closedPositions,
  fetchTokenHoldersPage: cachePolicy.holders,
  fetchFollowingTokenPositions: cachePolicy.markers,
  fetchFeed: cachePolicy.feed,
  fetchTraderFeed: cachePolicy.feed,
  fetchTokenFeed: cachePolicy.feed,
  fetchFeedItemByCommentId: cachePolicy.sharedPost,
  fetchFollowing: cachePolicy.following,
  fetchMyFollowers: cachePolicy.followers,
  fetchFollowers: cachePolicy.followers,
  fetchTraderFollowing: cachePolicy.following,
  fetchBlockedProfiles: cachePolicy.moderation,
  fetchBlockedContent: cachePolicy.moderation,
  fetchModerationStatus: cachePolicy.moderation,
  fetchQuoteTokens: cachePolicy.quoteTokens,
  fetchSupportedNetworks: cachePolicy.supportedNetworks,
  fetchTrendingGifs: cachePolicy.gifs,
  searchGifs: cachePolicy.gifs,
} as const;

export type ReadMethod = keyof typeof readPolicies;
