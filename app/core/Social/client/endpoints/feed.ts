import type {
  FeedItem,
  FeedResponse,
  FetchFeedItemByCommentIdOptions,
  FetchFeedOptions,
  FetchTokenFeedOptions,
  FetchTraderFeedOptions,
} from '../types';
import { withQuery, type Endpoint, type SocialRequest } from './request';

export interface FeedEndpoints {
  fetchFeed: Endpoint<FeedResponse, [FetchFeedOptions?]>;
  fetchFeedItemByCommentId: Endpoint<
    FeedItem,
    [FetchFeedItemByCommentIdOptions]
  >;
  fetchTraderFeed: Endpoint<FeedResponse, [FetchTraderFeedOptions]>;
  fetchTokenFeed: Endpoint<FeedResponse, [FetchTokenFeedOptions]>;
}

export const feedEndpoints = (request: SocialRequest): FeedEndpoints => ({
  async fetchFeed(params, options) {
    const {
      scope,
      chains,
      assetIds,
      profileId,
      commentedOnly,
      limit,
      olderThan,
      newerThan,
    } = params ?? {};
    return request(
      'fetchFeed',
      withQuery('/api/v1/feed', {
        scope,
        chains,
        assetIds,
        profileId,
        // Trending is comment-only; explicitly passing false is a 400.
        commentedOnly: commentedOnly ? true : undefined,
        limit,
        olderThan,
        newerThan,
      }),
      options,
    );
  },

  async fetchFeedItemByCommentId({ commentId }, options) {
    return request(
      'fetchFeedItemByCommentId',
      `/api/v1/feed/items/by-comment/${encodeURIComponent(commentId)}`,
      options,
    );
  },

  async fetchTraderFeed(
    { addressOrId, commentedOnly, limit, olderThan, newerThan },
    options,
  ) {
    return request(
      'fetchTraderFeed',
      withQuery(`/api/v1/traders/${encodeURIComponent(addressOrId)}/feed`, {
        commentedOnly: commentedOnly ? true : undefined,
        limit,
        olderThan,
        newerThan,
      }),
      options,
    );
  },

  async fetchTokenFeed(
    { chain, contractAddress, status, limit, olderThan, newerThan },
    options,
  ) {
    return request(
      'fetchTokenFeed',
      withQuery(
        `/api/v1/tokens/${encodeURIComponent(chain)}/${encodeURIComponent(
          contractAddress,
        )}/feed`,
        { status, limit, olderThan, newerThan },
      ),
      options,
    );
  },
});
