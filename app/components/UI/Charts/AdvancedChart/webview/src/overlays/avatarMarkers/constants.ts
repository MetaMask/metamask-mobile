// Single home for every WebView-side avatar marker constant (ASSETS-4102). The
// WebView is a separate webpack bundle and must not import RN code; the RN
// side keeps its own single file: app/components/UI/Charts/socialMarkers/constants.ts.
//
// Leaf module (no imports) so every avatarMarkers module and the shared
// chartCoordinates helpers can depend on it without cycles.

/** DOM id of the overlay laid over `#tv_chart_container`. */
export const OVERLAY_ID = 'avatar-marker-overlay';

/** Avatar circle diameter (px), border ring included. */
export const AVATAR_SIZE = 26;
/** Buy/sell border ring width (px). */
export const RING_WIDTH_PX = 2;
/** Count badge height / min width (px). */
export const COUNT_BADGE_SIZE = 14;
/** Count badge label size and line height (px). */
export const COUNT_BADGE_FONT_SIZE = 9;
/** Count badge offset (px) past the avatar's right edge. */
export const COUNT_BADGE_OFFSET_RIGHT_PX = -4;
/** Count badge offset (px) past the avatar's bottom edge. */
export const COUNT_BADGE_OFFSET_BOTTOM_PX = -2;
/** Count badge label font stack — MMDS Inter (bundled with the app). */
export const COUNT_BADGE_FONT_FAMILY =
  "Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif";
/** Count badge label for counts above {@link COUNT_BADGE_MAX}. */
export const COUNT_BADGE_MAX = 99;

/** Gap (px) between the candle's high and the bottom edge of the avatar. */
export const MARKER_GAP_PX = 6;
/** Smallest face center Y (px) so the face never clips the pane top. */
export const MIN_FACE_CENTER_Y = AVATAR_SIZE / 2 + 2;

/**
 * How long (ms) the per-frame reposition loop keeps running after the last
 * pan/zoom signal. Pinch and inertial pans don't bracket with
 * mouse_down/mouse_up on touch, so we tick a little past the last change.
 */
export const SETTLE_MS = 300;
/** Max finger travel (px) between touchstart and touchend that is still a tap. */
export const TAP_MOVE_TOLERANCE_PX = 10;

/**
 * TradingView `PriceScaleMode.Log` (v30.1.0 enum value). Used by
 * core/chartCoordinates `priceToY`.
 */
export const PRICE_SCALE_MODE_LOG = 1;
