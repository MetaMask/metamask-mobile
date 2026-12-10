// Single home for every RN-side social markers constant. The chart WebView is a
// separate bundle with its own single constants file:
// AdvancedChart/webview/src/overlays/avatarMarkers/constants.ts.
//
// Type-only imports below: this module must stay a leaf (no runtime imports)
// so every socialMarkers module can depend on it without import cycles.
import type { CandleAvatarMarkersResult } from './mapFollowingPositionsToCandleAvatarMarkers';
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
// Line chart avatar markers (see LineChartAvatarMarkers/). Sizes mirror the
// WebView overlay constants so both charts draw the same face.
// ---------------------------------------------------------------------------

/** Avatar circle diameter (px), border ring included. */
export const LINE_AVATAR_SIZE = 26;
/** Buy/sell border ring width (px). */
export const LINE_AVATAR_RING_WIDTH = 2;
/** Count badge height / min width (px). */
export const LINE_COUNT_BADGE_SIZE = 14;
/** Count badge horizontal padding (px). */
export const LINE_COUNT_BADGE_PADDING_X = 3;
/** Approximate width (px) of one tabular digit at the badge font size. */
export const LINE_COUNT_BADGE_CHAR_WIDTH = 5.5;
/** Count badge label size (px). */
export const LINE_COUNT_BADGE_FONT_SIZE = 9;
/** How far (px) the badge sticks out past the avatar's right edge. */
export const LINE_COUNT_BADGE_OVERHANG_RIGHT = 4;
/** How far (px) the badge sticks out past the avatar's bottom edge. */
export const LINE_COUNT_BADGE_OVERHANG_BOTTOM = 2;
/** Count badge label for counts above this value is `99+`. */
export const LINE_COUNT_BADGE_MAX = 99;
/** Gap (px) between the line and the bottom edge of the avatar. */
export const LINE_MARKER_GAP = 6;
/** Smallest face center Y (px) so the face never clips the chart top. */
export const LINE_MIN_FACE_CENTER_Y = LINE_AVATAR_SIZE / 2 + 2;
/**
 * Horizontal room (px) one face takes. Trades closer than this on screen are
 * grouped into one face, so the grouping adapts to the time range and width.
 */
export const LINE_MARKER_SLOT_PX = LINE_AVATAR_SIZE + 2;
/** Half the tap target (px): 44pt square around the face center. */
export const LINE_MARKER_HIT_SLOP = 22;
/** Max finger travel (px) that is still a tap; past it the touch scrubs. */
export const LINE_MARKER_TAP_TOLERANCE_PX = 10;
