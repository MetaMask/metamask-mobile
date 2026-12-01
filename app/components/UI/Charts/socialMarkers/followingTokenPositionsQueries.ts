import type { FetchFollowingTokenPositionsOptions } from './types';

/**
 * Query-key namespace for the followed-traders token-positions query.
 *
 * Deliberately NOT a `SocialService:<action>` key: the hook supplies its own
 * `queryFn` (a direct fetch, see `fetchFollowingTokenPositions`), and a
 * `SocialService:`-prefixed key would make the `createUIQueryClient` wiring
 * subscribe to `SocialService:cacheUpdated:*` and route invalidation through a
 * SocialService action that does not exist for this route. Switch to
 * `'SocialService:<action>'` once `@metamask/social-controllers` ships one.
 */
export const FOLLOWING_TOKEN_POSITIONS_QUERY_KEY_PREFIX =
  'ChartSocialMarkers:followingTokenPositions';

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
