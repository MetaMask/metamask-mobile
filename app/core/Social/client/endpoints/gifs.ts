import type { GifPageResponse, GifQueryParams } from '../types';
import { withQuery, type Endpoint, type SocialRequest } from './request';

export interface GifEndpoints {
  fetchTrendingGifs: Endpoint<GifPageResponse, [GifQueryParams?]>;
  searchGifs: Endpoint<GifPageResponse, [GifQueryParams?]>;
}

export const gifEndpoints = (request: SocialRequest): GifEndpoints => ({
  async fetchTrendingGifs(params, options) {
    return request(
      'fetchTrendingGifs',
      withQuery('/api/v1/gifs/trending', params ?? {}),
      options,
    );
  },

  async searchGifs(params, options) {
    return request(
      'searchGifs',
      withQuery('/api/v1/gifs/search', params ?? {}),
      options,
    );
  },
});
