import type {
  FetchFollowersOptions,
  FetchTraderFollowingOptions,
  FollowersResponse,
  FollowingResponse,
  FollowOptions,
  FollowResponse,
  UnfollowOptions,
  UnfollowResponse,
} from '../types';
import { withQuery, type Endpoint, type SocialRequest } from './request';

export interface FollowingEndpoints {
  fetchFollowing: Endpoint<FollowingResponse>;
  fetchMyFollowing: Endpoint<FollowingResponse>;
  fetchMyFollowers: Endpoint<FollowersResponse>;
  fetchFollowers: Endpoint<FollowersResponse, [FetchFollowersOptions]>;
  fetchTraderFollowing: Endpoint<
    FollowingResponse,
    [FetchTraderFollowingOptions]
  >;
  follow: Endpoint<FollowResponse, [FollowOptions]>;
  unfollow: Endpoint<UnfollowResponse, [UnfollowOptions]>;
  refreshNotificationPreferencesCache: Endpoint<void>;
}

export const followingEndpoints = (
  request: SocialRequest,
): FollowingEndpoints => {
  const fetchFollowing: Endpoint<FollowingResponse> = async (options) =>
    request('fetchFollowing', '/api/v1/users/me/following', options);

  return {
    fetchFollowing,
    fetchMyFollowing: fetchFollowing,

    async fetchMyFollowers(options) {
      return request('fetchMyFollowers', '/api/v1/users/me/followers', options);
    },

    async fetchFollowers({ addressOrId, mutuals }, options) {
      return request(
        'fetchFollowers',
        withQuery(
          `/api/v1/traders/${encodeURIComponent(addressOrId)}/followers`,
          { mutuals: mutuals ? true : undefined },
        ),
        options,
      );
    },

    async fetchTraderFollowing({ addressOrId }, options) {
      return request(
        'fetchTraderFollowing',
        `/api/v1/traders/${encodeURIComponent(addressOrId)}/following`,
        options,
      );
    },

    async follow({ targets }, options) {
      return request('follow', '/api/v1/users/me/follows', {
        ...options,
        method: 'PUT',
        body: { targets },
      });
    },

    async unfollow({ targets }, options) {
      return request(
        'unfollow',
        withQuery('/api/v1/users/me/follows', { targets }),
        { ...options, method: 'DELETE' },
      );
    },

    async refreshNotificationPreferencesCache(options) {
      return request(
        'refreshNotificationPreferencesCache',
        '/api/v1/notifications/preferences/cache-refresh',
        { ...options, method: 'POST', response: 'void' },
      );
    },
  };
};
