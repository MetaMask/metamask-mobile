import { FOLLOWING_TOKEN_POSITIONS_QUERY_KEY_PREFIX } from './constants';
import type { FetchFollowingTokenPositionsOptions } from './types';

/**
 * Query key for the followed-traders token-positions infinite query. One key
 * per asset: every page lives under it (the page number is the infinite
 * query's `pageParam`, never part of the key).
 */
export const buildFollowingTokenPositionsQueryKey = (
  assetId: string,
): [string, FetchFollowingTokenPositionsOptions] => [
  FOLLOWING_TOKEN_POSITIONS_QUERY_KEY_PREFIX,
  { assetId },
];
