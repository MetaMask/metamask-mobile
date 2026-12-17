import type { ProfileAccount } from '@metamask/profile-metrics-controller';
import type {
  FeedActorSummary,
  FollowersResponse,
  FollowingResponse,
  FollowResponse,
  LeaderboardEntry,
  LeaderboardResponse,
  ProfileSummary,
  SwapCommentAuthor,
  TraderProfileResponse,
  UnfollowResponse,
} from '../client/types';

export const createProfileAccount = (
  account: string,
  scopes: string[],
  verified = true,
): ProfileAccount => ({ account, scopes, verified });

const traderId = '10000000-0000-4000-8000-000000000001';
const avatar = 'https://images.example.invalid/paper-otter.png';
const stats = {
  pnl30d: 24,
  winRate30d: 0.75,
  roiPercent30d: 12,
  tradeCount30d: 4,
  volumeUsd30d: 424,
  pnl7d: null,
  winRate7d: null,
  roiPercent7d: null,
  tradeCount7d: 0,
};

export const createProfileSummary = (
  overrides: Partial<ProfileSummary> = {},
): ProfileSummary => ({
  profileId: traderId,
  address: overrides.profileId ?? traderId,
  name: 'paper_otter',
  imageUrl: avatar,
  ...overrides,
});

export const createTraderProfileResponse = (
  overrides: Partial<TraderProfileResponse> = {},
): TraderProfileResponse => ({
  profile: { ...createProfileSummary(), allAddresses: [] },
  stats: { ...stats, medianHoldMinutes: 30 },
  perChainBreakdown: {
    perChainPnl: { base: 24 },
    perChainRoi: { base: 12 },
    perChainVolume: { base: 424 },
    perChainPnl7d: {},
    perChainRoi7d: {},
    perChainVolume7d: {},
  },
  socialHandles: { twitter: null, farcaster: null, ens: null, lens: null },
  followerCount: 1,
  followingCount: 0,
  copytradedAllTime: { count: 0, volumeUSD: 0, distinctActors: 0 },
  rankingTag: null,
  ...overrides,
});

export const createLeaderboardEntry = (
  overrides: Partial<LeaderboardEntry> = {},
): LeaderboardEntry => {
  const { profile, socialHandles, followerCount, perChainBreakdown } =
    createTraderProfileResponse();
  return {
    rank: 1,
    profileId: profile.profileId,
    addresses: [overrides.profileId ?? profile.profileId],
    name: profile.name,
    imageUrl: profile.imageUrl,
    ...stats,
    volumeUsd7d: 20,
    pnlPerChain: perChainBreakdown.perChainPnl,
    socialHandles,
    followerCount,
    ...overrides,
  };
};

export const createLeaderboardResponse = (
  overrides: Partial<LeaderboardResponse> = {},
): LeaderboardResponse => ({
  traders: [createLeaderboardEntry()],
  ...overrides,
});

export const createFeedActor = (
  overrides: Partial<FeedActorSummary> = {},
): FeedActorSummary => ({
  ...createProfileSummary({ profileId: overrides.profileId ?? traderId }),
  pnl30d: stats.pnl30d,
  winRate30d: stats.winRate30d,
  volumeUsd30d: stats.volumeUsd30d,
  volumeUsd7d: 20,
  tradeCount30d: stats.tradeCount30d,
  followerCount: 1,
  ...overrides,
});

export const createSwapCommentAuthor = (
  overrides: Partial<SwapCommentAuthor> = {},
): SwapCommentAuthor => ({
  id: traderId,
  name: createProfileSummary().name,
  images: { raw: avatar, sm: avatar, xs: avatar },
  addresses: [],
  metadata: {
    ...stats,
    volumeUsd7d: 20,
    medianHoldingTimeMinutes: 30,
    commentCount30d: 1,
    farcasterUsername: null,
    farcasterId: null,
    lensHandle: null,
    ensName: null,
    twitterHandle: null,
    xHandle: null,
    debankName: null,
    hlName: null,
    snsName: null,
  },
  isNSFW: false,
  ...overrides,
});

export const createFollowingResponse = (
  overrides: Partial<FollowingResponse> = {},
): FollowingResponse => ({
  following: [createProfileSummary()],
  count: overrides.following?.length ?? 1,
  cursor: null,
  ...overrides,
});

export const createFollowersResponse = (
  overrides: Partial<FollowersResponse> = {},
): FollowersResponse => ({
  followers: [createProfileSummary()],
  count: overrides.followers?.length ?? 1,
  cursor: null,
  ...overrides,
});

export const createFollowResponse = (
  overrides: Partial<FollowResponse> = {},
): FollowResponse => ({
  followed: [createProfileSummary()],
  ...overrides,
});

export const createUnfollowResponse = (
  overrides: Partial<UnfollowResponse> = {},
): UnfollowResponse => ({
  unfollowed: [createProfileSummary()],
  ...overrides,
});
