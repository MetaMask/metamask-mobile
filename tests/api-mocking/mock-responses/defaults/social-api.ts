import type {
  BlockedContentResponse,
  BlockedProfilesResponse,
  FeedResponse,
  QuoteTokensResponse,
  TraderProfileResponse,
} from '@metamask/social-controllers';
import { FEED_CAIP2_CHAINS } from '../../../../app/components/UI/SocialFeed/data/feed-constants';
import { MockEventsObject } from '../../../framework';

/**
 * Hosts used by builds.yml (`main-e2e` → social.dev-api; prod → social.api).
 * Match all environments so Appium smoke cleanup does not fail on unmocked
 * SocialService traffic when SOCIAL_API_URL points at dev-api.
 */
const SOCIAL_HOST = String.raw`https:\/\/social\.(?:dev-api|api|uat-api)\.cx\.metamask\.io`;

/** Empty leaderboard — valid for E2E that never open Social UI. */
const EMPTY_LEADERBOARD = { traders: [] };

/** Minimal profile so background SocialService fetches do not 404. */
const EMPTY_TRADER_PROFILE: TraderProfileResponse = {
  profile: {
    profileId: 'e2e-mock-trader',
    address: '0x0000000000000000000000000000000000000001',
    allAddresses: ['0x0000000000000000000000000000000000000001'],
    name: 'e2e-mock',
    imageUrl: null,
  },
  stats: {
    pnl30d: 0,
    winRate30d: 0,
    roiPercent30d: 0,
    tradeCount30d: 0,
    pnl7d: 0,
    winRate7d: 0,
    roiPercent7d: 0,
    tradeCount7d: 0,
  },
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
  followingCount: 0,
  copytradedAllTime: {
    count: 0,
    volumeUSD: 0,
    distinctActors: 0,
  },
};

/** PositionsResponse shape (`positions` array). */
const EMPTY_POSITIONS = { positions: [] };

/** Empty response for the wallet/asset open-position PnL endpoint. */
const EMPTY_OPEN_POSITION_PNL = {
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
const NO_BLOCKED_PROFILES: BlockedProfilesResponse = {
  items: [],
  cursor: null,
};
const NO_BLOCKED_CONTENT: BlockedContentResponse = { items: [], cursor: null };

/** Empty social feed — the Social V1 home and Explore token rows fetch it. */
const EMPTY_FEED: FeedResponse = {
  items: [],
  pagination: { olderCursor: null, newerCursor: null },
};

/** No holders for the token (`GET /api/v1/positions/:assetId`), and no next page. */
const NO_TOKEN_HOLDERS = { items: [], pagination: { hasMore: false } };
const NO_FOLLOWING_TOKEN_POSITIONS = {
  items: [],
  pagination: { hasMore: false },
};

/** No quote tokens, so no asset qualifies for a post-trade share. */
const NO_QUOTE_TOKENS: QuoteTokensResponse = { natives: [], stablecoins: [] };

/**
 * Chains social-api serves (`GET /v1/supportedNetworks`, CAIP-2). Mirrors the
 * built-in `FEED_CAIP2_CHAINS` fallback so the open-position gate behaves the
 * same as when the request fails.
 */
const SUPPORTED_NETWORKS = {
  fullSupport: [...FEED_CAIP2_CHAINS],
  partialSupport: [],
};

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
      response: {
        following: [],
        count: 0,
      },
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
      response: EMPTY_POSITIONS,
    },
    {
      urlEndpoint: new RegExp(
        `^${SOCIAL_HOST}\\/api\\/v1\\/traders\\/[^/]+\\/positions\\/closed(?:\\?.*)?$`,
      ),
      responseCode: 200,
      response: EMPTY_POSITIONS,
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
      response: NO_FOLLOWING_TOKEN_POSITIONS,
    },
  ],
};
