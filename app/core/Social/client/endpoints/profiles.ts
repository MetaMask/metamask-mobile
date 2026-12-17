import type {
  FetchLeaderboardOptions,
  FetchTraderProfileOptions,
  LeaderboardResponse,
  TraderProfileResponse,
} from '../types';
import { withQuery, type Endpoint, type SocialRequest } from './request';

export interface ProfileEndpoints {
  fetchLeaderboard: Endpoint<LeaderboardResponse, [FetchLeaderboardOptions?]>;
  fetchTraderProfile: Endpoint<
    TraderProfileResponse,
    [FetchTraderProfileOptions]
  >;
}

export const profileEndpoints = (request: SocialRequest): ProfileEndpoints => ({
  async fetchLeaderboard(params, options) {
    const { sort, chains, limit } = params ?? {};
    return request(
      'fetchLeaderboard',
      withQuery('/api/v1/leaderboard', { sort, chains, limit }),
      options,
    );
  },

  async fetchTraderProfile({ addressOrId }, options) {
    return request(
      'fetchTraderProfile',
      `/api/v1/traders/${encodeURIComponent(addressOrId)}/profile`,
      options,
    );
  },
});
