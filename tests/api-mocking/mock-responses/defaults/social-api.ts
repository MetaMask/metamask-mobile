import type {
  LargestPositionsResponse,
  OpenPositionPnl,
} from '#app/core/Social';
import {
  createBlockedContentResponse,
  createBlockedProfilesResponse,
  createClosedPositionsResponse,
  createFeedResponse,
  createFollowingResponse,
  createLeaderboardResponse,
  createModerationStatusResponse,
  createPositionsResponse,
  createQuoteTokensResponse,
  createSupportedNetworksResponse,
  createTraderProfileResponse,
  FEED_CAIP2_CHAINS,
} from '#app/core/Social/testUtils';
import { MockEventsObject } from '../../../framework';

/**
 * Hosts used by builds.yml (`main-e2e` → social.dev-api; prod → social.api).
 * Match all environments so Appium smoke cleanup does not fail on unmocked
 * Social traffic when SOCIAL_API_URL points at dev-api.
 */
const SOCIAL_HOST = String.raw`https:\/\/social\.(?:dev-api|api|uat-api)\.cx\.metamask\.io`;

/** Empty leaderboard — valid for E2E that never open Social UI. */
const EMPTY_LEADERBOARD = createLeaderboardResponse({ traders: [] });

/** Minimal profile so background profile fetches do not 404. */
const EMPTY_TRADER_PROFILE = createTraderProfileResponse({
  stats: {},
  perChainBreakdown: {
    perChainPnl: {},
    perChainRoi: {},
    perChainVolume: {},
    perChainPnl7d: {},
    perChainRoi7d: {},
    perChainVolume7d: {},
  },
  socialHandles: {},
  followerCount: 0,
});

/** Empty response for the wallet/asset open-position PnL endpoint. */
const EMPTY_OPEN_POSITION_PNL: OpenPositionPnl = {
  positionAmount: 0,
  isOpen: false,
  boughtUsd: 0,
  soldUsd: 0,
  realizedPnl: 0,
  costBasis: 0,
  currentValueUSD: null,
  pnlValueUsd: null,
  pnlPercent: null,
  pnlStatus: 'in-progress',
};

/**
 * The viewer has blocked nothing. Fetched on unlock by every leaderboard and
 * social feed, which hide what the viewer blocked.
 */
const NO_BLOCKED_PROFILES = createBlockedProfilesResponse({ items: [] });
const NO_BLOCKED_CONTENT = createBlockedContentResponse({ items: [] });

/** Empty social feed — the Social V1 home and Explore token rows fetch it. */
const EMPTY_FEED = createFeedResponse({ items: [] });

/** No holders for the token (`GET /api/v1/positions/:assetId`), and no next page. */
const NO_TOKEN_HOLDERS: LargestPositionsResponse = {
  items: [],
  pagination: { hasMore: false },
};

/** No quote tokens, so no asset qualifies for a post-trade share. */
const NO_QUOTE_TOKENS = createQuoteTokensResponse({
  natives: [],
  stablecoins: [],
});

/**
 * Chains social-api serves (`GET /v1/supportedNetworks`, CAIP-2). Mirrors the
 * built-in `FEED_CAIP2_CHAINS` fallback so the open-position gate behaves the
 * same as when the request fails.
 */
const SUPPORTED_NETWORKS = createSupportedNetworksResponse({
  fullSupport: [...FEED_CAIP2_CHAINS],
});

export const SOCIAL_API_MOCKS: MockEventsObject = {
  GET: [
    {
      urlEndpoint: new RegExp(
        `^${SOCIAL_HOST}\\/api\\/v1\\/supportedNetworks(?:\\?.*)?$`,
      ),
      responseCode: 200,
      response: SUPPORTED_NETWORKS,
    },
    {
      urlEndpoint: new RegExp(
        `^${SOCIAL_HOST}\\/api\\/v1\\/leaderboard(?:\\?.*)?$`,
      ),
      responseCode: 200,
      response: EMPTY_LEADERBOARD,
    },
    {
      urlEndpoint: new RegExp(
        `^${SOCIAL_HOST}\\/api\\/v1\\/users\\/me\\/following(?:\\?.*)?$`,
      ),
      responseCode: 200,
      response: createFollowingResponse({ following: [] }),
    },
    {
      urlEndpoint: new RegExp(
        `^${SOCIAL_HOST}\\/api\\/v1\\/traders\\/[^/]+\\/profile(?:\\?.*)?$`,
      ),
      responseCode: 200,
      response: EMPTY_TRADER_PROFILE,
    },
    {
      urlEndpoint: new RegExp(
        `^${SOCIAL_HOST}\\/api\\/v2\\/traders\\/[^/]+\\/positions\\/open(?:\\?.*)?$`,
      ),
      responseCode: 200,
      response: createPositionsResponse({ positions: [] }),
    },
    {
      urlEndpoint: new RegExp(
        `^${SOCIAL_HOST}\\/api\\/v1\\/traders\\/[^/]+\\/positions\\/closed(?:\\?.*)?$`,
      ),
      responseCode: 200,
      response: createClosedPositionsResponse({ positions: [] }),
    },
    {
      urlEndpoint: new RegExp(
        `^${SOCIAL_HOST}\\/api\\/v2\\/traders\\/[^/]+\\/(?!positions(?:\\/|$))[^/]+\\/open(?:\\?.*)?$`,
      ),
      responseCode: 200,
      response: EMPTY_OPEN_POSITION_PNL,
    },
    {
      urlEndpoint: new RegExp(
        `^${SOCIAL_HOST}\\/api\\/v1\\/moderation\\/status(?:\\?.*)?$`,
      ),
      responseCode: 200,
      response: createModerationStatusResponse(),
    },
    {
      urlEndpoint: new RegExp(
        `^${SOCIAL_HOST}\\/api\\/v1\\/moderation\\/blocks\\/profiles(?:\\?.*)?$`,
      ),
      responseCode: 200,
      response: NO_BLOCKED_PROFILES,
    },
    {
      urlEndpoint: new RegExp(
        `^${SOCIAL_HOST}\\/api\\/v1\\/moderation\\/blocks\\/content(?:\\?.*)?$`,
      ),
      responseCode: 200,
      response: NO_BLOCKED_CONTENT,
    },
    {
      urlEndpoint: new RegExp(`^${SOCIAL_HOST}\\/api\\/v1\\/feed(?:\\?.*)?$`),
      responseCode: 200,
      response: EMPTY_FEED,
    },
    {
      urlEndpoint: new RegExp(
        `^${SOCIAL_HOST}\\/api\\/v1\\/tokens\\/quote-tokens(?:\\?.*)?$`,
      ),
      responseCode: 200,
      response: NO_QUOTE_TOKENS,
    },
    {
      urlEndpoint: new RegExp(
        `^${SOCIAL_HOST}\\/api\\/v1\\/positions\\/[^/?]+(?:\\?.*)?$`,
      ),
      responseCode: 200,
      response: NO_TOKEN_HOLDERS,
    },
    {
      urlEndpoint: new RegExp(
        `^${SOCIAL_HOST}\\/api\\/v1\\/positions\\/[^/?]+\\/followed-by-me(?:\\?.*)?$`,
      ),
      responseCode: 200,
      response: NO_TOKEN_HOLDERS,
    },
  ],
};
