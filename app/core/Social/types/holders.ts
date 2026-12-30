import type { FeedItem } from './feed';
import type { Pagination } from './positions';

export interface FetchTokenPositionsOptions {
  assetId: string;
  page?: number;
}

/** Both holder rankings return feed rows, but use numbered pagination. */
export interface LargestPositionsResponse {
  items: FeedItem[];
  pagination: Pagination;
}
