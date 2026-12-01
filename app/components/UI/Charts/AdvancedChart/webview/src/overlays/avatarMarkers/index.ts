// Follower avatar marker overlay for the candlestick (TradingView) chart —
// ASSETS-4102.
//
// TradingView's Drawing API (createShape) can only render icon glyphs, stickers
// and emojis — never a remote image — so avatars cannot use the dot path in
// overlays/tradeMarkers. Instead we render a DOM layer: one absolutely-
// positioned element per *marker*, inside a container overlaid on
// #tv_chart_container. X comes from the time scale's continuous barSpacing()/
// rightOffset() geometry (smooth on zoom) and Y from the visible price range
// (core/chartCoordinates.ts). Positions are re-synced on pan/zoom/data and every
// animation frame while the chart is moving: mouse_down/up bracket drags, and
// the time scale's rightOffsetChanged (pan) / barSpacingChanged (zoom) plus
// onVisibleRangeChanged keep the rAF loop alive through inertial and
// programmatic moves (see attachAvatarMarkerSync).
//
// Visibility is decided per marker in PIXELS from that same continuous X: a
// marker is drawn iff `-AVATAR_SIZE/2 <= x <= plotWidth + AVATAR_SIZE/2`
// (computeMarkerLayouts). The bar-quantized visible range is not used — it
// kept scrolled-off candles "visible" (pinning their avatar at the edge) and
// toggled at bar boundaries (flicker). The overlay has `overflow:hidden`, so a
// face whose candle is crossing the edge is clipped, never pulled inward.
// Frames where the chart is ready but layout inputs are unusable hide the
// faces instead of leaving stale positions on screen (hideAllFaces).
//
// Grouping (see grouping.ts): markers are first bucketed per candle — one
// candle is the smallest group and never splits, however far the user zooms.
// Every group draws at a fixed width: at most MAX_FACES (3) overlapping faces
// (distinct traders, most recent), each with its own buy/sell badge, plus a
// total-count disc when the group holds more trades than faces. Groups whose
// drawn footprints would overlap are merged left to right, so zoomed out
// (narrow bars) neighbouring candles collapse together and zooming in splits
// them again. Only the visible faces get DOM elements; hidden members are
// reachable by tapping, which posts every member id (`tapGroupByMarkerId`).

import { postToRN, reportErrorToRN } from '../../core/bridge';
import { onDataLifecycle } from '../../core/dataLifecycle';
import {
  getOhlcvData,
  getTheme,
  getWidget,
  isChartReady,
} from '../../core/state';
import { registerHandler } from '../../messages/handler';
import type {
  AvatarMarker,
  SetAvatarMarkersPayload,
} from '../../messages/contract';
import type {
  ChartTheme,
  OHLCVBar,
  TVActiveChart,
  TVChartingLibraryWidget,
} from '../../core/types';
import {
  barIndexToX,
  getPlotWidth,
  getTimeScaleGeometry,
  getVisibleTimeRangeSec,
  isXWithinPlot,
  containingBarIndex,
  priceToY,
  type TimeScaleGeometry,
} from '../../core/chartCoordinates';
import { setReservedTopPx } from '../../widget/paneMargins';
import {
  clearAvatarElements,
  getAvatarElements,
  getAvatarImages,
  getAvatarMarkers,
  setAvatarImages,
  setAvatarMarkers,
  type AvatarCluster,
} from './state';
import {
  AVATAR_SIZE,
  bucketByCandle,
  fanStepPx,
  mergeOverlappingGroups,
  planGroupRender,
  type MarkerLayout,
} from './grouping';

const OVERLAY_ID = 'avatar-marker-overlay';
/** Buy(+)/sell(−) badge diameter (px), shown on every marker. */
const BADGE_SIZE = 14;
/** Group-count disc diameter (px). Rendered as a standalone circle centered at
 * the bottom of an overlapping bunch, slightly smaller than a face so it reads
 * as a distinct counter beneath the group. */
const COUNT_BADGE_SIZE = AVATAR_SIZE - 4;
/** Debounce for re-positioning after a settled pan/zoom/pagination. */
const REFRESH_DEBOUNCE_MS = 120;
/** Gap (px) between the candle's high and the bottom edge of the avatar. */
const MARKER_GAP_PX = 10;
/** Breathing room (px) kept between a face's top edge and the pane top. */
const TOP_EDGE_PAD_PX = 2;
/**
 * Pixels the overlay needs above the highest visible price: gap + one face +
 * edge padding. Reserved through TradingView's auto-scale top margin (see
 * widget/paneMargins.ts) so the highest candle's avatars are never clipped.
 * The count disc hangs BELOW the faces, so it needs no headroom.
 */
const RESERVED_TOP_PX = MARKER_GAP_PX + AVATAR_SIZE + TOP_EDGE_PAD_PX;
/** Smallest allowed face center Y — keeps the whole face inside the pane. */
const MIN_FACE_CENTER_Y = AVATAR_SIZE / 2 + TOP_EDGE_PAD_PX;
/**
 * How long (ms) to keep the per-frame reposition loop alive after the last
 * pan/zoom signal. Pinch-zoom and inertial pan don't reliably bracket with
 * mouse_down/mouse_up on touch, so we tick a little past the last range change
 * before going idle.
 */
const SETTLE_MS = 300;
/** Max finger travel (px) between touchstart and touchend that still counts as a tap. */
const TAP_MOVE_TOLERANCE_PX = 10;

/*
 * Y-anchor stabilisation for avatar markers on the live (forming) candle.
 *
 * Markers sit above their candle's `high`. On the last bar that value moves
 * on every price tick, so anchoring straight to it makes the face jitter. We
 * keep one cached anchor price for the live bar and only move it when the
 * live `high` drifts at least {@link LIVE_ANCHOR_SNAP_PX} pixels away from it.
 * That threshold is smaller than the marker's gap above the high
 * (`MARKER_GAP_PX`), so the face never overlaps the wick while it stays put.
 * A new live bar (different open time) always starts a fresh anchor.
 */

/** Pixel drift of the live bar's high needed before the anchor moves. */
export const LIVE_ANCHOR_SNAP_PX = 6;

export interface LiveBarAnchor {
  /** Open time (ms) of the bar the anchor belongs to. */
  barTime: number;
  /** Cached anchor price (the bar's high when last snapped). */
  price: number;
}

/**
 * Returns the anchor to use for the live bar this frame.
 *
 * @param prev - Anchor cached on an earlier frame, or null.
 * @param barTime - Open time (ms) of the current live bar.
 * @param high - The live bar's current high.
 * @param pixelDistance - Pixel distance between two prices on the current
 * price scale, or null when the scale isn't usable (then the anchor follows
 * the high, matching the non-live behaviour).
 */
export function resolveLiveBarAnchor(
  prev: LiveBarAnchor | null,
  barTime: number,
  high: number,
  pixelDistance: (a: number, b: number) => number | null,
): LiveBarAnchor {
  if (!prev || prev.barTime !== barTime || !Number.isFinite(prev.price)) {
    return { barTime, price: high };
  }
  if (prev.price === high) return prev;
  const distance = pixelDistance(prev.price, high);
  if (distance === null || distance >= LIVE_ANCHOR_SNAP_PX) {
    return { barTime, price: high };
  }
  return prev;
}

let refreshDebounce: ReturnType<typeof setTimeout> | null = null;
let rafId: number | null = null;
let interacting = false;
let activeUntilMs = 0;
/** Grouping signature of the clusters currently in the DOM. */
let lastSignature = '';
/** Group keys rendered last frame — drives merge hysteresis (no flicker). */
let prevGroupKeys: Set<string> = new Set();
/** Theme the cached faces were built with (inline styles bake its colors). */
let builtWithTheme: ChartTheme | null = null;
/** Stabilised Y anchor for markers on the live (last) bar. */
let liveBarAnchor: LiveBarAnchor | null = null;

function initialOf(name: string | undefined): string {
  const ch = name?.trim()?.[0];
  return ch ? ch.toUpperCase() : '?';
}

/**
 * Accepts a renderable <img> source: an http(s) URL or a `data:image/…` URI.
 * RN resolves avatar URLs to data URIs before posting them (so the WebView
 * never fetches a remote host and the CSP needs no external `img-src` host),
 * but http(s) is still accepted as a fallback.
 */
function isRenderableImageSrc(url: string | undefined): url is string {
  return typeof url === 'string' && /^(https?:\/\/|data:image\/)/i.test(url);
}

/**
 * Resolves a marker's `avatarUrl` to an <img> src. RN sends each avatar image
 * once in the `avatars` table (url -> data URI) and markers carry the url as a
 * key, so hundreds of markers don't each repeat the same data URI. An inline
 * `data:` value is still accepted. A remote url with no table entry (not yet
 * resolved, or failed) yields null -> initials, so the WebView never fetches a
 * remote host itself.
 */
function resolveAvatarSrc(url: string | undefined): string | null {
  if (!url) return null;
  const fromTable = getAvatarImages()[url];
  if (isRenderableImageSrc(fromTable)) return fromTable;
  return /^data:image\//i.test(url) ? url : null;
}

function getContainer(): HTMLElement | null {
  return document.getElementById('tv_chart_container');
}

function ensureOverlayElement(): HTMLDivElement | null {
  const existing = document.getElementById(OVERLAY_ID);
  if (existing) return existing as HTMLDivElement;
  const container = getContainer();
  if (!container) return null;
  const div = document.createElement('div');
  div.id = OVERLAY_ID;
  // overflow:hidden clips faces whose candle is crossing a plot edge (they are
  // never pulled inward). Width starts at 100% and is narrowed to the plot
  // width every positioning pass (clipOverlayToPlot) so the right price axis
  // is excluded from the clip region.
  div.style.cssText =
    'position:absolute;top:0;left:0;width:100%;height:100%;' +
    'z-index:4;pointer-events:none;overflow:hidden;';
  container.style.position = 'relative';
  container.appendChild(div);
  return div;
}

/**
 * A cached avatar circle plus what it currently shows, so a later
 * SET_AVATAR_MARKERS can patch it in place (swap `img.src`, initials <-> image)
 * instead of rebuilding it.
 */
interface CachedCircle {
  el: HTMLDivElement;
  theme: ChartTheme;
  img: HTMLImageElement | null;
  initialsEl: HTMLSpanElement | null;
  /** The src currently assigned to `img` (null while showing initials). */
  src: string | null;
  /** Last src that failed to load; not retried until the table changes it. */
  failedSrc: string | null;
  initial: string;
}

function showInitials(entry: CachedCircle): void {
  if (entry.img) {
    entry.img.remove();
    entry.img = null;
  }
  entry.src = null;
  if (!entry.initialsEl) {
    const initials = document.createElement('span');
    initials.style.cssText =
      `color:${entry.theme.textColor};` +
      `font-size:${Math.round(AVATAR_SIZE / 2)}px;` +
      `font-weight:600;line-height:1;`;
    entry.el.appendChild(initials);
    entry.initialsEl = initials;
  }
  if (entry.initialsEl.textContent !== entry.initial) {
    entry.initialsEl.textContent = entry.initial;
  }
}

function showImage(entry: CachedCircle, src: string): void {
  if (entry.initialsEl) {
    entry.initialsEl.remove();
    entry.initialsEl = null;
  }
  if (!entry.img) {
    const img = document.createElement('img');
    img.referrerPolicy = 'no-referrer';
    img.style.cssText = 'width:100%;height:100%;object-fit:cover;';
    // Degrade to initials if the avatar fails to load (dead URL, CSP, offline)
    // so markers never show a broken-image glyph. Ignore errors from an <img>
    // this circle no longer shows.
    img.onerror = (): void => {
      if (entry.img !== img) return;
      entry.failedSrc = entry.src;
      showInitials(entry);
    };
    entry.el.appendChild(img);
    entry.img = img;
  }
  if (entry.src !== src) {
    entry.img.src = src;
    entry.src = src;
  }
}

/**
 * Makes a circle show what `marker` + the current avatar table resolve to,
 * touching the DOM only for what changed. The resolved src is looked up from
 * the table on every call (never cached by url), so an updated or newly
 * resolved data URI always replaces the old image.
 */
function syncCircleContent(entry: CachedCircle, marker: AvatarMarker): void {
  entry.initial = initialOf(marker.traderName);
  const src = resolveAvatarSrc(marker.avatarUrl);
  if (src && src !== entry.failedSrc) {
    showImage(entry, src);
  } else {
    showInitials(entry);
  }
}

/** Builds the circular avatar (image or initials fallback) for a marker. */
function buildAvatarCircle(
  marker: AvatarMarker,
  theme: ChartTheme,
): CachedCircle {
  const avatar = document.createElement('div');
  avatar.style.cssText =
    `width:${AVATAR_SIZE}px;height:${AVATAR_SIZE}px;border-radius:50%;` +
    `overflow:hidden;box-sizing:border-box;` +
    `border:1.5px solid ${theme.backgroundColor};` +
    `background:${theme.primaryColor};position:relative;` +
    `display:flex;align-items:center;justify-content:center;`;

  const entry: CachedCircle = {
    el: avatar,
    theme,
    img: null,
    initialsEl: null,
    src: null,
    failedSrc: null,
    initial: '?',
  };
  syncCircleContent(entry, marker);
  return entry;
}

/**
 * Cache of built avatar circles, keyed by marker id. Reused across DOM
 * rebuilds (e.g. when a cluster splits/merges on zoom) by re-parenting the same
 * node, so the `<img>` is never recreated and never re-decodes — which is what
 * caused clustered avatars to flash during zoom. A marker appears in at most one
 * rendered element per frame, so a node is never needed in two places at once.
 * SET_AVATAR_MARKERS patches entries in place (reconcileCircleCache).
 */
const circleCache = new Map<string, CachedCircle>();

/**
 * Face wrapper -> identity of the marker it was built for (`id|intent`). A face
 * key can stay the same while the marker behind it changes (same group, new
 * data), so syncElements rebuilds a wrapper when this no longer matches.
 */
const faceMarkerSignature = new WeakMap<HTMLDivElement, string>();

function faceSignatureOf(marker: AvatarMarker): string {
  return `${String(marker.id)}|${marker.intent}`;
}

/**
 * markerId -> ids of every marker in its current group (all n members, not just
 * the drawn faces), refreshed each positioning pass. A tap on any face opens the
 * sheet scoped to that whole group, so trades without a visible face are still
 * reachable. Read live at tap time (not baked into the element) because group
 * membership changes as groups merge/split on zoom.
 */
const tapGroupByMarkerId = new Map<string, string[]>();

/**
 * Face key -> the group-count disc element currently attached to that face.
 * Only the middle face of a group holding more trades than faces carries one;
 * refreshed every positioning pass so counts follow merges/splits on zoom.
 */
const countBadgeByFaceKey = new Map<string, HTMLDivElement>();

function getOrBuildAvatarCircle(
  marker: AvatarMarker,
  theme: ChartTheme,
): HTMLDivElement {
  const id = String(marker.id);
  let circle = circleCache.get(id);
  if (!circle) {
    circle = buildAvatarCircle(marker, theme);
    circleCache.set(id, circle);
  }
  return circle.el;
}

/**
 * Brings the circle cache in line with a new marker set: drops circles for
 * markers that left, and patches the rest in place (image src / initials) so
 * a changed `avatars` table never rebuilds or flashes a face.
 */
function reconcileCircleCache(markers: readonly AvatarMarker[]): void {
  const byId = new Map<string, AvatarMarker>();
  for (const marker of markers) byId.set(String(marker.id), marker);
  for (const [id, entry] of circleCache) {
    const marker = byId.get(id);
    if (!marker) {
      entry.el.remove();
      circleCache.delete(id);
      continue;
    }
    syncCircleContent(entry, marker);
  }
}

/**
 * Buy(+)/sell(−) badge for a marker. Rendered as a sibling of the avatar circle
 * (not a child) so the circle's `overflow:hidden` (which discs the image)
 * doesn't clip it.
 */
function buildIntentBadge(
  intent: AvatarMarker['intent'],
  theme: ChartTheme,
): HTMLDivElement {
  const isBuy = intent === 'enter';
  const badge = document.createElement('div');
  badge.textContent = isBuy ? '+' : '\u2212';
  badge.style.cssText =
    `position:absolute;right:-3px;bottom:-3px;` +
    `width:${BADGE_SIZE}px;height:${BADGE_SIZE}px;border-radius:50%;` +
    `background:${isBuy ? theme.successColor : theme.errorColor};` +
    `color:${theme.backgroundColor};` +
    `border:1.5px solid ${theme.backgroundColor};box-sizing:border-box;` +
    `font-size:${Math.round(BADGE_SIZE * 0.85)}px;font-weight:700;` +
    `line-height:1;display:flex;align-items:center;justify-content:center;`;
  return badge;
}

/**
 * Group-count disc: the total number of trades in a group (e.g. "100", capped
 * at "99+"). Rendered as a standalone circle centered at the BOTTOM of the group
 * (just below the fanned faces, overlapping them slightly), so the faces sit
 * above it — matching the design. Count only — no +/− (direction is on each face).
 */
function buildCountBadge(label: string, theme: ChartTheme): HTMLDivElement {
  const badge = document.createElement('div');
  badge.textContent = label;
  badge.style.cssText =
    // pointer-events:none so the disc never steals taps from the avatars beneath
    // it (it sits over the lower half of the bunch); only faces are tap targets.
    `position:absolute;left:50%;top:100%;transform:translate(-50%,-10px);` +
    `pointer-events:none;` +
    `min-width:${COUNT_BADGE_SIZE}px;height:${COUNT_BADGE_SIZE}px;padding:0 4px;` +
    `border-radius:${COUNT_BADGE_SIZE}px;box-sizing:border-box;` +
    `background:${theme.backgroundColor};color:${theme.textColor};` +
    `border:1px solid ${theme.borderColor};box-shadow:0 1px 3px rgba(0,0,0,0.25);` +
    `font-size:${Math.round(COUNT_BADGE_SIZE * 0.5)}px;font-weight:700;` +
    `line-height:1;display:flex;align-items:center;justify-content:center;`;
  return badge;
}

/**
 * One drawn face: a single trader's avatar + its own buy(+)/sell(−) badge. A
 * group draws at most MAX_FACES of these; hidden members get no element and are
 * reachable via the shared tap group (`tapGroupByMarkerId`).
 */
function buildIndividualElement(
  cluster: AvatarCluster,
  theme: ChartTheme,
): HTMLDivElement {
  const marker = cluster.marker;
  const wrapper = document.createElement('div');
  wrapper.style.cssText =
    `position:absolute;width:${AVATAR_SIZE}px;height:${AVATAR_SIZE}px;` +
    `will-change:transform;pointer-events:auto;cursor:pointer;` +
    `transform:translate(-50%,-50%);display:none;`;

  wrapper.appendChild(getOrBuildAvatarCircle(marker, theme));
  // Badge is a sibling of the circle so the circle's overflow:hidden (which
  // clips the image to a disc) doesn't clip the badge.
  wrapper.appendChild(buildIntentBadge(marker.intent, theme));
  faceMarkerSignature.set(wrapper, faceSignatureOf(marker));
  return wrapper;
}

/**
 * Attaches tap handling directly to a cluster's DOM element. A quick tap on
 * mobile does NOT move TradingView's crosshair (it only appears on long-press/
 * drag), so a crosshair-based hit-test never fires — but the avatar is a real
 * DOM node, so we let it capture its own tap and post its member ids straight
 * to RN. No coordinate math, and the tapped avatar is always the one reported.
 *
 * `touchend` is the reliable signal inside the RN WebView (TradingView's own
 * touch handling can swallow the synthesized `click`); `click` is kept as a
 * desktop fallback. A short time guard dedupes the two when both fire.
 *
 * The posted ids are read live from `tapGroupByMarkerId` (not baked in), so a
 * tap always reports the marker's CURRENT overlapping group even after the
 * grouping changed on zoom without the element being rebuilt.
 *
 * A pan that merely STARTS on a face must not open the sheet: the touchstart
 * point is recorded and `touchend` is ignored when the finger travelled more
 * than TAP_MOVE_TOLERANCE_PX, or when the touch was cancelled (TradingView
 * took over the gesture). Touchstart is not stopped, so the chart still pans.
 */
function attachClusterTap(el: HTMLDivElement, markerId: string): void {
  let lastFireMs = 0;
  let touchStart: { x: number; y: number } | null = null;
  const fire = (event: Event): void => {
    // Keep the tap from reaching the chart underneath (pan/crosshair).
    event.stopPropagation();
    const now = Date.now();
    if (now - lastFireMs < 400) return;
    lastFireMs = now;
    const ids = tapGroupByMarkerId.get(markerId) ?? [markerId];
    postToRN('AVATAR_MARKER_PRESSED', { ids });
  };
  el.addEventListener('touchstart', (event: TouchEvent) => {
    const touch = event.touches[0];
    touchStart = touch ? { x: touch.clientX, y: touch.clientY } : null;
  });
  el.addEventListener('touchcancel', () => {
    touchStart = null;
  });
  el.addEventListener('touchend', (event: TouchEvent) => {
    const start = touchStart;
    touchStart = null;
    if (!start) return;
    const touch = event.changedTouches[0];
    if (
      touch &&
      Math.hypot(touch.clientX - start.x, touch.clientY - start.y) >
        TAP_MOVE_TOLERANCE_PX
    ) {
      return;
    }
    fire(event);
  });
  el.addEventListener('click', fire);
}

export function clearAvatarMarkers(): void {
  clearAvatarElements();
  circleCache.clear();
  tapGroupByMarkerId.clear();
  countBadgeByFaceKey.clear();
  lastSignature = '';
  prevGroupKeys = new Set();
  liveBarAnchor = null;
}

interface PlacementContext {
  chart: TVActiveChart;
  geometry: TimeScaleGeometry;
  plotWidth: number;
  data: readonly OHLCVBar[];
}

/**
 * Stabilised anchor price for the live bar: follows its `high` only once it
 * drifts LIVE_ANCHOR_SNAP_PX away on screen, so per-tick updates don't move
 * the faces. Shared by every marker on that bar.
 */
function liveAnchorPriceFor(
  barTime: number,
  high: number,
  ctx: PlacementContext,
): number {
  liveBarAnchor = resolveLiveBarAnchor(liveBarAnchor, barTime, high, (a, b) => {
    const ya = priceToY(ctx.chart, a);
    const yb = priceToY(ctx.chart, b);
    return ya == null || yb == null ? null : Math.abs(ya - yb);
  });
  return liveBarAnchor.price;
}

/**
 * Resolves the on-screen X + anchor price for every visible marker.
 *
 * Visibility is decided in pixels from the continuous bar geometry: a marker
 * is kept iff some part of its face can overlap the plot, i.e.
 * `-AVATAR_SIZE/2 <= x <= plotWidth + AVATAR_SIZE/2`. The bar-quantized
 * visible range is deliberately NOT used — it still counts a candle that has
 * mostly/fully scrolled off as visible (which pinned its avatar at the edge),
 * toggles at bar boundaries while panning (flicker), and is time-shifted by a
 * 30.1.0 getVisibleBarsRange bug. Partially visible faces are clipped by the
 * overlay's `overflow:hidden`.
 */
function computeMarkerLayouts(
  markers: readonly AvatarMarker[],
  ctx: PlacementContext,
): MarkerLayout[] {
  const layouts: MarkerLayout[] = [];
  const lastIndex = ctx.data.length - 1;
  for (const marker of markers) {
    if (!Number.isFinite(marker.time)) continue;
    // The bar whose period contains the trade (bar time = open).
    const barIdx = containingBarIndex(ctx.data, marker.time);
    if (barIdx < 0) continue;
    const x = barIndexToX(ctx.geometry, barIdx, lastIndex, ctx.plotWidth);
    if (!isXWithinPlot(x, ctx.plotWidth, AVATAR_SIZE / 2)) continue;
    const bar = ctx.data[barIdx];
    const high = bar ? Number(bar.high) : Number.NaN;
    let anchorPrice: number | null = null;
    if (Number.isFinite(high)) {
      // The live (last) bar's high moves every tick; use the stabilised
      // anchor so its faces don't jitter (see resolveLiveBarAnchor).
      anchorPrice =
        barIdx === lastIndex ? liveAnchorPriceFor(bar.time, high, ctx) : high;
    } else if (marker.price != null && Number.isFinite(marker.price)) {
      anchorPrice = marker.price;
    }
    layouts.push({ marker, barIdx, x, anchorPrice });
  }
  return layouts;
}

/**
 * Keyed diff of face elements against the current face set: removes faces
 * that left, rebuilds a face whose key survived but now draws a different
 * marker (or intent), and appends new faces. Untouched faces keep their DOM
 * node, so incremental marker updates (e.g. another page of positions) never
 * flash the faces already on screen.
 */
function syncElements(
  faces: readonly AvatarCluster[],
  theme: ChartTheme,
): void {
  const overlay = ensureOverlayElement();
  if (!overlay) return;
  const elements = getAvatarElements();
  const wantedSignature = new Map(
    faces.map((c) => [c.key, faceSignatureOf(c.marker)]),
  );

  for (const [key, el] of elements) {
    const signature = wantedSignature.get(key);
    if (signature === undefined || faceMarkerSignature.get(el) !== signature) {
      el.remove();
      elements.delete(key);
      // The count disc (if any) was a child of `el`, so it's already detached.
      countBadgeByFaceKey.delete(key);
    }
  }

  for (const face of faces) {
    if (elements.has(face.key)) continue;
    const el = buildIndividualElement(face, theme);
    attachClusterTap(el, String(face.marker.id));
    overlay.appendChild(el);
    elements.set(face.key, el);
  }
}

/** Positions each face element at its current pixel X/Y for this frame. */
function positionClusters(
  faces: readonly AvatarCluster[],
  chart: TVActiveChart,
): void {
  const elements = getAvatarElements();
  for (const face of faces) {
    const el = elements.get(face.key);
    if (!el) continue;
    const centerX = face.x;
    const anchorPrice = face.y; // anchor price (see planGroupRender)
    if (
      centerX == null ||
      anchorPrice == null ||
      !Number.isFinite(anchorPrice)
    ) {
      el.style.display = 'none';
      continue;
    }
    const anchorY = priceToY(chart, anchorPrice);
    if (anchorY == null || !Number.isFinite(anchorY)) {
      el.style.display = 'none';
      continue;
    }
    // Lift the avatar so its bottom edge sits MARKER_GAP_PX above the high.
    // Fallback clamp: the reserved top margin normally leaves room, but when
    // auto-scale is off (user dragged the price axis) or the pane is too short
    // for the capped margin, keep the face fully inside the pane instead of
    // clipping it at the top.
    const centerY = Math.max(
      MIN_FACE_CENTER_Y,
      anchorY - MARKER_GAP_PX - AVATAR_SIZE / 2,
    );
    el.style.transform = `translate(calc(${centerX}px - 50%),calc(${centerY}px - 50%))`;
    el.style.display = 'block';
    // Reset stacking each frame; the badged face of a group is lifted above its
    // overlapping neighbours in updateGroupCountBadges (runs right after).
    el.style.zIndex = '0';
  }
}

/**
 * Keeps exactly one count disc per group that holds more trades than faces.
 * `badgeByFaceKey` maps the group's middle face key to its label (total n).
 * Discs are added/updated on those faces and removed everywhere else.
 */
function updateGroupCountBadges(
  badgeByFaceKey: ReadonlyMap<string, string>,
  theme: ChartTheme,
): void {
  const elements = getAvatarElements();
  for (const [faceKey, badge] of countBadgeByFaceKey) {
    if (!badgeByFaceKey.has(faceKey)) {
      badge.remove();
      countBadgeByFaceKey.delete(faceKey);
    }
  }
  for (const [faceKey, label] of badgeByFaceKey) {
    const el = elements.get(faceKey);
    if (!el) continue;
    // Lift the badged face above the rest of its group so its bottom-centered
    // count disc sits cleanly on top, never occluded by the other faces.
    el.style.zIndex = '5';
    const existing = countBadgeByFaceKey.get(faceKey);
    if (existing) {
      existing.textContent = label;
    } else {
      const badge = buildCountBadge(label, theme);
      el.appendChild(badge);
      countBadgeByFaceKey.set(faceKey, badge);
    }
  }
}

/**
 * Hides every face element without destroying it. Used for frames where the
 * chart is ready but layout inputs are unusable (no plot width, no bar
 * geometry, no data): leaving the previous frame's elements on screen would
 * show stale positions. Elements (and their cached <img>) are kept so the next
 * valid frame just re-shows them — no rebuild, no image re-decode flash.
 */
function hideAllFaces(): void {
  for (const el of getAvatarElements().values()) el.style.display = 'none';
}

/**
 * Sizes the overlay to the plot area (time-scale width) so its
 * `overflow:hidden` clips faces at the plot edges — including the right edge,
 * where the price axis sits — instead of drawing them over the axis.
 */
function clipOverlayToPlot(plotWidth: number): void {
  const overlay = document.getElementById(OVERLAY_ID);
  if (!overlay) return;
  const width = `${plotWidth}px`;
  if (overlay.style.width !== width) overlay.style.width = width;
}

export function positionAvatarMarkers(): void {
  const markers = getAvatarMarkers();
  if (!markers?.length) return;
  const theme = getTheme();
  if (!theme) return;
  const widget = getWidget();
  if (!widget || !isChartReady()) return;
  // Faces bake theme colors into inline styles and are otherwise reused
  // across updates; on a theme change rebuild them once (rare).
  if (theme !== builtWithTheme) {
    clearAvatarMarkers();
    builtWithTheme = theme;
  }
  let chart: TVActiveChart;
  try {
    chart = widget.activeChart();
  } catch (error) {
    reportErrorToRN(error);
    return;
  }
  if (!chart) return;
  // Keep headroom reserved for the faces (no-op unless pane height changed).
  setReservedTopPx(RESERVED_TOP_PX, chart);
  const plotWidth = getPlotWidth(chart);
  const geometry = getTimeScaleGeometry(chart);
  const data = getOhlcvData();
  // The visible range is only a readiness signal here (TV has laid out bars);
  // visibility itself is decided in pixels (computeMarkerLayouts).
  const range = getVisibleTimeRangeSec(chart);
  if (!range || !(plotWidth > 0) || !geometry || !data.length) {
    hideAllFaces();
    return;
  }
  clipOverlayToPlot(plotWidth);

  const ctx: PlacementContext = { chart, geometry, plotWidth, data };
  const layouts = computeMarkerLayouts(markers, ctx);
  // One group per candle, then merge groups whose drawn footprints (at the
  // same edge-clamped X planGroupRender uses) would overlap; hysteresis against
  // last frame's groups keeps pan/zoom flicker-free.
  // Fan step follows bar spacing so zoomed-in candles get their own groups.
  const fanPx = fanStepPx(geometry.barSpacing);
  const groups = mergeOverlappingGroups(bucketByCandle(layouts), {
    plotWidth,
    prevMergedKeys: prevGroupKeys,
    fanPx,
  });
  const plan = planGroupRender(groups, plotWidth, fanPx);
  prevGroupKeys = plan.groupKeys;

  // Tapping any face reports its whole group (all n members, not just faces).
  tapGroupByMarkerId.clear();
  for (const [id, ids] of plan.tapIdsByMarkerId)
    tapGroupByMarkerId.set(id, ids);

  // Rebuild DOM only when the drawn face set changed (merge/split/new data);
  // pure pan/zoom frames just reposition the existing elements.
  const signature = plan.faces.map((c) => c.key).join(';');
  if (signature !== lastSignature) {
    syncElements(plan.faces, theme);
    lastSignature = signature;
  }
  positionClusters(plan.faces, chart);
  updateGroupCountBadges(plan.badgeByFaceKey, theme);
}

export function renderAvatarMarkers(): void {
  const markers = getAvatarMarkers();
  if (!markers?.length) {
    clearAvatarMarkers();
    setReservedTopPx(0);
    return;
  }
  if (!getTheme()) return;
  ensureOverlayElement();
  positionAvatarMarkers();
}

export function handleSetAvatarMarkers(payload: SetAvatarMarkersPayload): void {
  setAvatarMarkers(payload?.markers?.length ? payload.markers : null);
  setAvatarImages(payload?.avatars ?? null);
  if (getAvatarMarkers() === null) {
    clearAvatarMarkers();
    // Markers removed (e.g. flag off / no trades): give the headroom back.
    setReservedTopPx(0);
    return;
  }
  // RN re-posts as positions pages arrive and avatar batches resolve. Update
  // incrementally: patch cached circles in place (img src / initials), drop
  // circles for markers that left, then force the keyed face diff (the face
  // key set can be unchanged while the markers behind it changed). Existing
  // faces keep their DOM nodes, so nothing already on screen flickers.
  reconcileCircleCache(getAvatarMarkers() ?? []);
  lastSignature = '';
  renderAvatarMarkers();
}

export function scheduleAvatarMarkerRefresh(): void {
  if (!getAvatarMarkers()) return;
  if (refreshDebounce) clearTimeout(refreshDebounce);
  refreshDebounce = setTimeout(() => {
    refreshDebounce = null;
    renderAvatarMarkers();
  }, REFRESH_DEBOUNCE_MS);
}

/**
 * rAF loop: recompute grouping + reposition every cluster each frame while the
 * chart is moving, so avatars stay locked to their candles and cluster/split
 * live throughout a pan/zoom. Stops once the chart has been idle past the
 * settle window.
 */
function tick(): void {
  positionAvatarMarkers();
  if (interacting || Date.now() < activeUntilMs) {
    rafId = requestAnimationFrame(tick);
  } else {
    rafId = null;
  }
}

function ensureLoop(): void {
  if (rafId != null) return;
  try {
    rafId = requestAnimationFrame(tick);
  } catch {
    tick();
  }
}

/** Keep the per-frame loop alive for SETTLE_MS past the latest chart change. */
function bumpActive(): void {
  activeUntilMs = Date.now() + SETTLE_MS;
  ensureLoop();
}

function startInteractionSync(): void {
  interacting = true;
  ensureLoop();
}

function stopInteractionSync(): void {
  interacting = false;
  bumpActive();
}

/**
 * Subscribes pan/zoom drivers so markers track the chart per-frame and stay
 * visible+locked. `mouse_down`/`mouse_up` bracket pointer drags (the loop runs
 * while held). `ITimeScaleApi.rightOffsetChanged` fires whenever the chart is
 * scrolled left/right (including inertial/programmatic pans),
 * `ITimeScaleApi.barSpacingChanged` fires on zoom, and `onVisibleRangeChanged`
 * is a coarse (bar-quantized) catch-all; each of those three keeps the rAF loop
 * alive for a short settle window.
 */
export function attachAvatarMarkerSync(
  widget: TVChartingLibraryWidget,
  chart: TVActiveChart,
): void {
  try {
    widget.subscribe('mouse_down', startInteractionSync);
    widget.subscribe('mouse_up', stopInteractionSync);
  } catch (error) {
    reportErrorToRN(error);
  }
  try {
    chart.onVisibleRangeChanged().subscribe(null, bumpActive);
  } catch (error) {
    reportErrorToRN(error);
  }
  try {
    chart.getTimeScale().barSpacingChanged().subscribe(null, bumpActive);
  } catch {
    // barSpacingChanged may be unavailable; visibleRange covers most cases.
  }
  try {
    const timeScale = chart.getTimeScale();
    if (typeof timeScale.rightOffsetChanged === 'function') {
      timeScale.rightOffsetChanged().subscribe(null, bumpActive);
    }
  } catch (error) {
    reportErrorToRN(error);
  }
}

/**
 * Registers the SET_AVATAR_MARKERS handler and data-lifecycle subscriptions.
 * Called once from bootstrap.
 */
export function registerAvatarMarkerOverlay(): void {
  registerHandler('SET_AVATAR_MARKERS', (payload) => {
    handleSetAvatarMarkers(payload);
  });
  onDataLifecycle('ohlcvReset', () => {
    clearAvatarMarkers();
    scheduleAvatarMarkerRefresh();
  });
  onDataLifecycle('ohlcvPrepended', scheduleAvatarMarkerRefresh);
  onDataLifecycle('visibleRangeChanged', scheduleAvatarMarkerRefresh);
}

/** Test-only: clear any pending refresh/raf so timers don't leak. */
export function __resetAvatarMarkerRefreshForTests(): void {
  if (refreshDebounce) clearTimeout(refreshDebounce);
  refreshDebounce = null;
  if (rafId != null) {
    try {
      cancelAnimationFrame(rafId);
    } catch {
      // ignore
    }
  }
  rafId = null;
  interacting = false;
  activeUntilMs = 0;
  lastSignature = '';
  prevGroupKeys = new Set();
  builtWithTheme = null;
  liveBarAnchor = null;
}
