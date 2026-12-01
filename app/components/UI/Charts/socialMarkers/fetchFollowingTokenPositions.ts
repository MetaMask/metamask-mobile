import AppConstants from '../../../../core/AppConstants';
import Engine from '../../../../core/Engine';
import type { FollowingTokenPositionsResponse } from './types';

/** What an empty / unavailable response maps to: no positions, no more pages. */
export const EMPTY_FOLLOWING_TOKEN_POSITIONS: FollowingTokenPositionsResponse =
  {
    items: [],
    pagination: { hasMore: false },
  };

/**
 * URL for `GET /api/v1/positions/{assetId}/followed-by-me` on the build's
 * Social API (`AppConstants.SOCIAL_API_URL`, env `SOCIAL_API_URL`).
 *
 * The CAIP-19 asset id is percent-encoded: it carries a `/`, which the route
 * would otherwise read as another path segment (404).
 */
export const followingTokenPositionsUrl = (
  assetId: string,
  page?: number,
): string => {
  const base = AppConstants.SOCIAL_API_URL.replace(/\/$/, '');
  const query = page && page > 1 ? `?page=${page}` : '';
  return `${base}/api/v1/positions/${encodeURIComponent(
    assetId,
  )}/followed-by-me${query}`;
};

/**
 * The viewer's bearer token, obtained the same way `SocialService` does.
 * The route is follow-scoped, so without a token there is nothing to ask for.
 */
const getBearerToken = async (): Promise<string | undefined> => {
  try {
    const token = await Engine.controllerMessenger.call(
      'AuthenticationController:getBearerToken',
    );
    return token || undefined;
  } catch {
    return undefined;
  }
};

/**
 * Fetches one page (20) of the largest open positions in a token among the
 * traders the signed-in user follows.
 *
 * Called directly rather than through the messenger because
 * `@metamask/social-controllers` exposes no `SocialService` action for this
 * route yet (same reason as `tokenHoldersQueries`). Swap for the action once
 * it ships.
 *
 * No bearer token (signed out), a 404 (route not served by this cluster) or a
 * 400 (asset/chain the server doesn't serve — callers gate on supported
 * chains, but the server's rules can change ahead of the client) resolves to
 * {@link EMPTY_FOLLOWING_TOKEN_POSITIONS} so the chart shows no markers
 * instead of an error. Other non-2xx responses throw with the status
 * only (the body is never surfaced). A malformed body is normalised to an
 * empty `items` list.
 */
export const fetchFollowingTokenPositions = async (
  assetId: string,
  signal?: AbortSignal,
  page?: number,
): Promise<FollowingTokenPositionsResponse> => {
  const token = await getBearerToken();
  if (!token) {
    return EMPTY_FOLLOWING_TOKEN_POSITIONS;
  }

  const response = await fetch(followingTokenPositionsUrl(assetId, page), {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  });

  if (response.status === 404 || response.status === 400) {
    return EMPTY_FOLLOWING_TOKEN_POSITIONS;
  }
  if (!response.ok) {
    throw new Error(
      `Following token positions request failed with status ${response.status}`,
    );
  }

  const body =
    (await response.json()) as Partial<FollowingTokenPositionsResponse> | null;
  return {
    items: Array.isArray(body?.items) ? body.items : [],
    pagination: body?.pagination ?? { hasMore: false },
  };
};
