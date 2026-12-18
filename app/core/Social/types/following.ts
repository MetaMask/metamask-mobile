import type { ProfileSummary } from './profiles';

export interface FetchFollowersOptions {
  addressOrId: string;
  mutuals?: boolean;
}

export interface FetchTraderFollowingOptions {
  addressOrId: string;
}

interface ConnectionPage {
  /** Total across pages, not necessarily the number returned. */
  count: number;
  /** Forward only. Older deployments omitted this field. */
  cursor?: string | null;
}

export type FollowersResponse = ConnectionPage & {
  followers: ProfileSummary[];
};

export type FollowingResponse = ConnectionPage & {
  following: ProfileSummary[];
};

export interface FollowOptions {
  targets: string[];
}
export interface UnfollowOptions {
  targets: string[];
}
export interface FollowResponse {
  followed: ProfileSummary[];
}
export interface UnfollowResponse {
  unfollowed: ProfileSummary[];
}
