// WebView-side avatar marker constants (separate webpack bundle — must not import RN code); the RN side lives in app/components/UI/Charts/socialMarkers/constants.ts.
//
// Leaf module: no imports, so grouping.ts, index.ts and tests can all depend on
// it without cycles.

// ---------------------------------------------------------------------------
// Face geometry + grouping (see grouping.ts)
// ---------------------------------------------------------------------------

/** Avatar circle diameter (px). */
export const AVATAR_SIZE = 28;
/** Horizontal step (px) between overlapping faces in a group (~40% overlap). */
export const AVATAR_FAN_PX = Math.round(AVATAR_SIZE * 0.6);
/** Max faces drawn per group; the rest are represented by the count badge. */
export const MAX_FACES = 3;
/** Minimum gap (px) kept between two drawn groups before they merge. */
export const GROUP_GAP_PX = 4;
/** Extra gap (px) a previously-merged pair needs before it is allowed to split. */
export const HYSTERESIS_PX = 4;
/** Tightest fan step (px) that still reads as separate faces. */
export const MIN_FAN_PX = 6;

// ---------------------------------------------------------------------------
// DOM overlay (see index.ts)
// ---------------------------------------------------------------------------

/** DOM id of the overlay container laid over `#tv_chart_container`. */
export const OVERLAY_ID = 'avatar-marker-overlay';
/** Buy(+)/sell(−) badge diameter (px), shown on every marker. */
export const BADGE_SIZE = 14;
/**
 * Group-count disc diameter (px) — MMDS AvatarBase Sm (24px). Rendered as a
 * standalone circle centered at the bottom of an overlapping bunch.
 */
export const COUNT_BADGE_SIZE = 24;
/** Count label typography — MMDS BodyXsMedium (fontSize2 / medium, Inter). */
export const COUNT_BADGE_FONT_SIZE = 12;
export const COUNT_BADGE_FONT_WEIGHT = 500;
export const COUNT_BADGE_FONT_FAMILY =
  "Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif";

// ---------------------------------------------------------------------------
// Vertical placement
// ---------------------------------------------------------------------------

/** Gap (px) between the candle's high and the bottom edge of the avatar. */
export const MARKER_GAP_PX = 10;
/** Breathing room (px) kept between a face's top edge and the pane top. */
export const TOP_EDGE_PAD_PX = 2;
/**
 * Pixels the overlay needs above the highest visible price: gap + one face +
 * edge padding. Reserved through TradingView's auto-scale top margin (see
 * widget/paneMargins.ts) so the highest candle's avatars are never clipped.
 * The count disc hangs BELOW the faces, so it needs no headroom.
 */
export const RESERVED_TOP_PX = MARKER_GAP_PX + AVATAR_SIZE + TOP_EDGE_PAD_PX;
/** Smallest allowed face center Y — keeps the whole face inside the pane. */
export const MIN_FACE_CENTER_Y = AVATAR_SIZE / 2 + TOP_EDGE_PAD_PX;
/**
 * Pixel drift of the live bar's high needed before its cached Y anchor moves.
 * Smaller than {@link MARKER_GAP_PX}, so a face never overlaps the wick while
 * it stays put.
 */
export const LIVE_ANCHOR_SNAP_PX = 6;

// ---------------------------------------------------------------------------
// Timing + interaction
// ---------------------------------------------------------------------------

/** Debounce (ms) for re-positioning after a settled pan/zoom/pagination. */
export const REFRESH_DEBOUNCE_MS = 120;
/**
 * How long (ms) to keep the per-frame reposition loop alive after the last
 * pan/zoom signal. Pinch-zoom and inertial pan don't reliably bracket with
 * mouse_down/mouse_up on touch, so we tick a little past the last range change
 * before going idle.
 */
export const SETTLE_MS = 300;
/** Max finger travel (px) between touchstart and touchend that still counts as a tap. */
export const TAP_MOVE_TOLERANCE_PX = 10;
/** Min interval (ms) between two posted taps on the same face (touch + click). */
export const TAP_DEBOUNCE_MS = 400;
