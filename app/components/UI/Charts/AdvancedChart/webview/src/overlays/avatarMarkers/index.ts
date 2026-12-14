// Followed-trader avatar markers (ASSETS-4102): one face per candle, drawn as
// a DOM overlay on top of the TradingView chart.
//
// Why DOM: v30.1.0 drawings (createShape / createAnchoredShape) and marks
// can't render remote images, so a real <img> per face is the only way to show
// avatars. Positions come from documented ITimeScaleApi / IPriceScaleApi
// values (see chartCoordinates.ts).
//
// Per candle: the trade with the lowest `rank` (biggest position) is drawn,
// with a green/red ring for buy/sell and a count badge when the candle holds
// more trades. Adjacent candles may overlap, which is intended. A tap posts
// every trade id on that candle to RN.
//
// Movement: TV fires rightOffsetChanged (pan), barSpacingChanged (zoom) and
// onVisibleRangeChanged; each keeps a requestAnimationFrame loop alive for
// SETTLE_MS so faces track the candles frame by frame, then it stops.

import { postToRN, reportErrorToRN } from '../../core/bridge';
import { onDataLifecycle } from '../../core/dataLifecycle';
import {
  getOhlcvData,
  getTheme,
  getWidget,
  isChartReady,
} from '../../core/state';
import type {
  ChartTheme,
  TVActiveChart,
  TVChartingLibraryWidget,
} from '../../core/types';
import type { SetAvatarMarkersPayload } from '../../messages/contract';
import { registerHandler } from '../../messages/handler';
import {
  barIndexToX,
  getTimeScaleGeometry,
  priceToY,
} from './chartCoordinates';
import {
  AVATAR_SIZE,
  MARKER_GAP_PX,
  MIN_FACE_CENTER_Y,
  OVERLAY_ID,
  SETTLE_MS,
} from './constants';
import {
  createFaceElement,
  updateFaceElement,
  type FaceElement,
} from './faceElement';
import { pickTopPerCandle, type CandlePick } from './pickTopPerCandle';
import {
  getAvatarImages,
  getAvatarMarkers,
  setAvatarMarkerData,
} from './state';

const HALF = AVATAR_SIZE / 2;

/** Candle picks for the current markers + bars; null = recompute. */
let picks: CandlePick[] | null = null;
/** Face elements keyed by the top marker id they show. */
const faces = new Map<string, FaceElement>();
/** Top marker id -> every trade id on its candle (read at tap time). */
const tapIds = new Map<string, string[]>();
/** Theme the faces were built with; a theme change rebuilds them. */
let facesTheme: ChartTheme | null = null;

let rafId: number | null = null;
let interacting = false;
let activeUntilMs = 0;

function getChart(): TVActiveChart | null {
  const widget = getWidget();
  if (!widget || !isChartReady()) return null;
  try {
    return widget.activeChart();
  } catch {
    return null;
  }
}

function ensureOverlay(): HTMLDivElement | null {
  const existing = document.getElementById(OVERLAY_ID);
  if (existing) return existing as HTMLDivElement;
  const container = document.getElementById('tv_chart_container');
  if (!container) return null;
  const overlay = document.createElement('div');
  overlay.id = OVERLAY_ID;
  // overflow:hidden clips faces at the plot edges; width/height are set to
  // the plot area every frame so the price axis and sub-panes stay clear.
  overlay.style.cssText =
    'position:absolute;left:0;top:0;width:0;height:0;' +
    'overflow:hidden;pointer-events:none;z-index:4;';
  container.appendChild(overlay);
  return overlay;
}

function removeAllFaces(): void {
  for (const face of faces.values()) face.el.remove();
  faces.clear();
  tapIds.clear();
}

function hideAllFaces(): void {
  for (const face of faces.values()) face.el.style.display = 'none';
}

function faceFor(
  markerId: string,
  overlay: HTMLDivElement,
  theme: ChartTheme,
): FaceElement {
  let face = faces.get(markerId);
  if (!face) {
    face = createFaceElement(theme, () => {
      const ids = tapIds.get(markerId);
      if (ids?.length) postToRN('AVATAR_MARKER_PRESSED', { ids });
    });
    overlay.appendChild(face.el);
    faces.set(markerId, face);
  }
  return face;
}

/** Recomputes the per-candle picks and drops faces no longer on top. */
function refreshPicks(): CandlePick[] {
  const next = pickTopPerCandle(getAvatarMarkers() ?? [], getOhlcvData());
  tapIds.clear();
  for (const pick of next) tapIds.set(String(pick.top.id), pick.ids);
  for (const [id, face] of faces) {
    if (!tapIds.has(id)) {
      face.el.remove();
      faces.delete(id);
    }
  }
  picks = next;
  return next;
}

/** Positions every visible face. Cheap enough to run every animation frame. */
export function renderAvatarMarkers(): void {
  const theme = getTheme();
  const chart = getChart();
  if (!getAvatarMarkers() || !theme || !chart) {
    removeAllFaces();
    return;
  }
  const overlay = ensureOverlay();
  const geometry = getTimeScaleGeometry(chart);
  const data = getOhlcvData();
  if (!overlay || !geometry || !data.length) {
    hideAllFaces();
    return;
  }

  if (theme !== facesTheme) {
    removeAllFaces();
    facesTheme = theme;
    picks = null;
  }
  const current = picks ?? refreshPicks();

  overlay.style.width = `${geometry.width}px`;
  const paneHeight = chart.getPanes?.()[0]?.getHeight();
  overlay.style.height = paneHeight ? `${paneHeight}px` : '100%';

  const lastIndex = data.length - 1;
  const avatars = getAvatarImages();
  const shown = new Set<string>();

  for (const pick of current) {
    const x = barIndexToX(geometry, pick.barIdx, lastIndex);
    if (x < -HALF || x > geometry.width + HALF) continue;
    const highY = priceToY(chart, data[pick.barIdx].high);
    if (highY === null) continue;
    const y = Math.max(highY - MARKER_GAP_PX - HALF, MIN_FACE_CENTER_Y);

    const markerId = String(pick.top.id);
    const face = faceFor(markerId, overlay, theme);
    const src = pick.top.avatarUrl ? avatars[pick.top.avatarUrl] : undefined;
    updateFaceElement(face, pick.top, src ?? null, pick.ids.length, theme);
    face.el.style.transform = `translate(${x - HALF}px,${y - HALF}px)`;
    face.el.style.display = '';
    shown.add(markerId);
  }

  for (const [id, face] of faces) {
    if (!shown.has(id)) face.el.style.display = 'none';
  }
}

function tick(): void {
  try {
    renderAvatarMarkers();
  } catch (error) {
    reportErrorToRN(error);
  }
  if (interacting || Date.now() < activeUntilMs) {
    rafId = requestAnimationFrame(tick);
  } else {
    rafId = null;
  }
}

/** Keeps the per-frame loop running for SETTLE_MS past the latest change. */
function bumpActive(): void {
  if (!getAvatarMarkers()) return;
  activeUntilMs = Date.now() + SETTLE_MS;
  rafId ??= requestAnimationFrame(tick);
}

/** Bars or markers changed: re-pick, then follow TV's re-layout. */
function invalidate(): void {
  picks = null;
  bumpActive();
}

export function handleSetAvatarMarkers(payload: SetAvatarMarkersPayload): void {
  setAvatarMarkerData(payload?.markers ?? null, payload?.avatars);
  picks = null;
  renderAvatarMarkers();
}

/**
 * Subscribes the documented v30.1.0 pan/zoom signals. Called once from the
 * widget's onReady.
 */
export function attachAvatarMarkerSync(
  widget: TVChartingLibraryWidget,
  chart: TVActiveChart,
): void {
  const subscribe = (fn: () => void): void => {
    try {
      fn();
    } catch (error) {
      reportErrorToRN(error);
    }
  };
  subscribe(() => {
    widget.subscribe('mouse_down', () => {
      interacting = true;
      bumpActive();
    });
    widget.subscribe('mouse_up', () => {
      interacting = false;
      bumpActive();
    });
    widget.subscribe('panes_height_changed', bumpActive);
  });
  subscribe(() => chart.onVisibleRangeChanged().subscribe(null, bumpActive));
  subscribe(() => chart.onDataLoaded().subscribe(null, invalidate));
  subscribe(() => {
    const timeScale = chart.getTimeScale();
    timeScale.barSpacingChanged().subscribe(null, bumpActive);
    timeScale.rightOffsetChanged?.().subscribe(null, bumpActive);
  });
  renderAvatarMarkers();
}

/** Registers SET_AVATAR_MARKERS and data-lifecycle listeners (bootstrap). */
export function registerAvatarMarkerOverlay(): void {
  registerHandler('SET_AVATAR_MARKERS', handleSetAvatarMarkers);
  onDataLifecycle('ohlcvReset', invalidate);
  onDataLifecycle('ohlcvPrepended', invalidate);
  onDataLifecycle('realtimeBar', invalidate);
  onDataLifecycle('visibleRangeChanged', bumpActive);
}

/** Test-only: drop faces, picks and any pending frame. */
export function __resetAvatarMarkersForTests(): void {
  if (rafId !== null) cancelAnimationFrame(rafId);
  rafId = null;
  interacting = false;
  activeUntilMs = 0;
  picks = null;
  facesTheme = null;
  removeAllFaces();
  setAvatarMarkerData(null, null);
  document.getElementById(OVERLAY_ID)?.remove();
}
