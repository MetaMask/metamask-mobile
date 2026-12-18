export const TRADING_PRIVACY_VALUES = ['public', 'private'] as const;
export type TradingPrivacy = (typeof TRADING_PRIVACY_VALUES)[number];

export const TRADER_RANKING_TAGS = ['shrimp', 'dolphin', 'whale'] as const;
export type TraderRankingTag = (typeof TRADER_RANKING_TAGS)[number];

/** Unlinked profiles and older responses may omit these fields. */
export interface ProfileIdentity {
  displayName?: string | null;
  bio?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  connectedToX?: boolean | null;
  verified?: boolean | null;
  tradingPrivacy?: TradingPrivacy | null;
}

export type ProfileSummary = ProfileIdentity & {
  profileId: string;
  /** Legacy field. Now carries the profile ID, not a wallet address. */
  address: string;
  name: string;
  imageUrl?: string | null;
};

export interface SocialHandles {
  twitter?: string | null;
  farcaster?: string | null;
  ens?: string | null;
  lens?: string | null;
}

export type TraderProfile = ProfileSummary & {
  /** Empty on builds that withhold wallets. */
  allAddresses: string[];
};

export interface TraderStats {
  pnl30d?: number | null;
  winRate30d?: number | null;
  roiPercent30d?: number | null;
  tradeCount30d?: number | null;
  volumeUsd30d?: number | null;
  pnl7d?: number | null;
  winRate7d?: number | null;
  roiPercent7d?: number | null;
  tradeCount7d?: number | null;
  medianHoldMinutes?: number | null;
}

/** Unsuffixed fields cover the last 30 days. */
export interface PerChainBreakdown {
  perChainPnl: Record<string, number>;
  perChainRoi: Record<string, number | null>;
  perChainVolume: Record<string, number>;
  perChainPnl7d?: Record<string, number>;
  perChainRoi7d?: Record<string, number | null>;
  perChainVolume7d?: Record<string, number>;
}

export interface CopytradedAllTime {
  count: number;
  volumeUSD: number;
  distinctActors: number;
}

export interface FetchTraderProfileOptions {
  addressOrId: string;
}

export interface TraderProfileResponse {
  profile: TraderProfile;
  stats: TraderStats;
  perChainBreakdown: PerChainBreakdown;
  socialHandles: SocialHandles;
  followerCount: number;
  followingCount: number;
  copytradedAllTime: CopytradedAllTime;
  /** Currently null; some deployments still return a tier. */
  rankingTag?: TraderRankingTag | null;
}

export interface FetchLeaderboardOptions {
  sort?: 'pnl' | 'winRate' | 'roi';
  /** Chain names, unlike the CAIP-2 filters on the feed. */
  chains?: string[];
  limit?: number;
}

export type LeaderboardEntry = Omit<ProfileSummary, 'address'> &
  Omit<TraderStats, 'medianHoldMinutes' | 'pnl30d'> & {
    rank: number;
    /** Currently [profileId], not a list of wallets. */
    addresses: string[];
    pnl30d: number;
    volumeUsd7d?: number | null;
    pnlPerChain: Record<string, number>;
    followerCount: number;
    socialHandles: SocialHandles;
  };

export interface LeaderboardResponse {
  traders: LeaderboardEntry[];
}
