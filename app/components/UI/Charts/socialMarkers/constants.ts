// RN-side social markers constants. The chart WebView is a separate bundle with
// its own copy: AdvancedChart/webview/src/overlays/avatarMarkers/constants.ts.
//
// Type-only imports below: this module must stay a leaf (no runtime imports)
// so every socialMarkers module can depend on it without import cycles.
import type { CandleAvatarMarkersResult } from './mapFollowingPositionsToCandleAvatarMarkers';
import type { TradeFilter } from './SocialMarkersBottomSheet.types';
import type {
  FollowingPositionsPagination,
  FollowingTokenPositionsResponse,
} from './types';

// ---------------------------------------------------------------------------
// followed-by-me positions query
// ---------------------------------------------------------------------------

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

/** Positions only move when followed traders trade; avoid refetch churn. */
export const FOLLOWING_TOKEN_POSITIONS_STALE_TIME_MS = 60_000;

/**
 * Server cap on `?page` for `followed-by-me` (20 items/page → 500 positions).
 * The auto-pager never asks past it, even if the API still reports `hasMore`,
 * and it is also the device policy's default page cap.
 */
export const MAX_FOLLOWING_POSITIONS_PAGES = 25;

/** Pagination of a last (or only) page: nothing more to load. */
export const NO_MORE_FOLLOWING_POSITIONS_PAGES: Readonly<FollowingPositionsPagination> =
  Object.freeze({ hasMore: false });

/** What an empty / unavailable response maps to: no positions, no more pages. */
export const EMPTY_FOLLOWING_TOKEN_POSITIONS: FollowingTokenPositionsResponse =
  {
    items: [],
    pagination: NO_MORE_FOLLOWING_POSITIONS_PAGES,
  };

// ---------------------------------------------------------------------------
// Device policy (see socialMarkersDevicePolicy.ts)
// ---------------------------------------------------------------------------

/** Default distinct avatar downloads per chart (newest trades first). */
export const DEFAULT_MAX_AVATAR_IMAGES = 100;
/** LOW hardware: fewer `followed-by-me` pages to map/group. */
export const LOW_HARDWARE_MAX_PAGES = 5;
/** LOW hardware: fewer avatar images to download and decode. */
export const LOW_HARDWARE_MAX_AVATAR_IMAGES = 30;
/** SLOW_CELLULAR network: page 1 only, on any hardware. */
export const SLOW_CELLULAR_MAX_PAGES = 1;

// ---------------------------------------------------------------------------
// Avatar data-URI store (see avatarDataUriStore.ts)
// ---------------------------------------------------------------------------

/**
 * Max avatars kept in memory. Above the per-chart download cap
 * ({@link DEFAULT_MAX_AVATAR_IMAGES}) so the chart on screen never evicts its
 * own faces.
 */
export const MAX_CACHED_AVATAR_DATA_URIS = 200;

/** Batching window (ms) for publishing resolved avatars to subscribers. */
export const AVATAR_DATA_URI_EMIT_INTERVAL_MS = 100;

/** Initial / cleared avatar data-URI snapshot (stable frozen reference). */
export const EMPTY_AVATAR_DATA_URI_SNAPSHOT: Readonly<Record<string, string>> =
  Object.freeze({});

// ---------------------------------------------------------------------------
// Candle avatar markers
// ---------------------------------------------------------------------------

/** No markers and an empty id→trade lookup (stable reference for memos). */
export const EMPTY_CANDLE_AVATAR_MARKERS: CandleAvatarMarkersResult = {
  markers: [],
  byId: {},
};

// ---------------------------------------------------------------------------
// Social markers bottom sheet
// ---------------------------------------------------------------------------

/** Trader avatar diameter (px) in a bottom-sheet row. */
export const ROW_AVATAR_SIZE = 36;

/** Buy/sell filter chips shown when a tapped cluster mixes buys and sells. */
export const FILTER_OPTIONS: readonly {
  value: TradeFilter;
  labelKey: string;
}[] = [
  {
    value: 'all',
    labelKey: 'social_leaderboard.chart_markers_sheet.filter_all',
  },
  {
    value: 'buy',
    labelKey: 'social_leaderboard.chart_markers_sheet.filter_buys',
  },
  {
    value: 'sell',
    labelKey: 'social_leaderboard.chart_markers_sheet.filter_sells',
  },
];
