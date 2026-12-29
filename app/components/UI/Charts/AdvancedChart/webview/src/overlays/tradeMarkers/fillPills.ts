// Labelled trade-marker overlay: draws round B / S pills above the candle of
// each marker (e.g. Perps order fills). Pills are plain DOM nodes inside
// #tv_chart_container (TradingView's own marks can't overlap), placed with the
// shared helpers in avatarMarkers/chartCoordinates.ts. One element per marker
// is created once and moved with `transform`.
//
// Movement: TV fires rightOffsetChanged (pan), barSpacingChanged (zoom),
// onVisibleRangeChanged and mouse events (touch drags, incl. the price axis);
// each keeps a requestAnimationFrame loop alive for SETTLE_MS so pills track
// the candles frame by frame, then it stops (same pattern as avatarMarkers).
//
// Pills that would overlap sideways are merged into one vertical stack with
// 50% overlap: buys nearest the candle (in front), sells above (behind).

import {
  getOhlcvData,
  getTheme,
  getWidget,
  isChartReady,
} from '../../core/state';
import type {
  ChartTheme,
  OHLCVBar,
  TVActiveChart,
  TVChartingLibraryWidget,
} from '../../core/types';
import type { TradeMarker } from '../../messages/contract';
import { reportErrorToRN } from '../../core/bridge';
import {
  barIndexToX,
  containingBarIndex,
  getTimeScaleGeometry,
  priceToY,
} from '../avatarMarkers/chartCoordinates';
import { SETTLE_MS } from '../avatarMarkers/constants';

const LAYER_ID = 'fill-pill-layer';
/** Pill diameter (px). */
export const PILL_SIZE = 20;
/** Vertical distance between stacked pills: 50% overlap. */
export const PILL_STEP = PILL_SIZE / 2;
/** Gap between the candle high and the lowest pill (px). */
const PILL_GAP = 4;

export interface PlacedMarker {
  marker: TradeMarker;
  /** Candle centre x (px). */
  x: number;
  /** Candle high y (px, smaller is higher on screen). */
  highY: number;
}

export interface PillStack {
  x: number;
  highY: number;
  /** Bottom to top: buys first (in front), then sells. */
  markers: TradeMarker[];
}

/**
 * Merges markers whose candles are closer than `minGap` px to the cluster's
 * highest candle into one stack, drawn on top of that candle. The anchor only
 * moves right, so consecutive stacks stay at least `minGap` apart.
 */
export function clusterMarkers(
  items: readonly PlacedMarker[],
  minGap: number,
): PillStack[] {
  const sorted = [...items].sort((a, b) => a.x - b.x);
  const stacks: PillStack[] = [];
  let cluster: PlacedMarker[] = [];
  let anchor: PlacedMarker | null = null;
  const flush = () => {
    if (!anchor) return;
    const markers = cluster.map((c) => c.marker);
    stacks.push({
      x: anchor.x,
      highY: anchor.highY,
      markers: [
        ...markers.filter((m) => m.intent !== 'exit'),
        ...markers.filter((m) => m.intent === 'exit'),
      ],
    });
    cluster = [];
    anchor = null;
  };
  for (const item of sorted) {
    if (anchor && item.x - anchor.x >= minGap) flush();
    cluster.push(item);
    if (!anchor || item.highY < anchor.highY) anchor = item;
  }
  flush();
  return stacks;
}

let rafId: number | null = null;
let layer: HTMLDivElement | null = null;
let reported = false;
let pillMarkers: TradeMarker[] = [];
/** Pill elements keyed by marker id; reused across frames. */
const pills = new Map<string, HTMLDivElement>();
/** Theme the pills were built with; a theme change rebuilds them. */
let pillsTheme: ChartTheme | null = null;
let interacting = false;
let activeUntilMs = 0;
let resizeAttached = false;

function ensureLayer(): HTMLDivElement | null {
  if (layer?.isConnected) return layer;
  const container = document.getElementById('tv_chart_container');
  if (!container) return null;
  layer = document.createElement('div');
  layer.id = LAYER_ID;
  // Width / height are set to the plot area every frame so the price axis and
  // sub-panes stay clear.
  layer.style.cssText =
    'position:absolute;top:0;left:0;width:0;height:0;overflow:hidden;' +
    'pointer-events:none;z-index:4;';
  container.appendChild(layer);
  return layer;
}

function removePills(): void {
  for (const el of pills.values()) el.remove();
  pills.clear();
}

function removeLayer(): void {
  removePills();
  layer?.remove();
  layer = null;
}

/**
 * Index of the candle that contains `timeMs`, or -1 when it falls before the
 * first loaded candle or after the last one (older fills than the loaded
 * history must not pile onto the first candle, and `containingBarIndex` maps
 * later times to the live bar).
 */
export function barIndexForFill(
  data: readonly OHLCVBar[],
  timeMs: number,
): number {
  const index = containingBarIndex(data, timeMs);
  const last = data.at(-1);
  if (index < 0 || !last) return -1;
  const prev = data.at(-2);
  const barMs = prev ? last.time - prev.time : Infinity;
  return timeMs >= last.time + barMs ? -1 : index;
}

function pillFor(
  marker: TradeMarker,
  target: HTMLDivElement,
  theme: ChartTheme,
): HTMLDivElement {
  const id = String(marker.id);
  let pill = pills.get(id);
  if (!pill) {
    const isSell = marker.intent === 'exit';
    const color = isSell ? theme.errorColor : theme.successColor;
    const textColor =
      (isSell ? theme.errorInverseColor : theme.successInverseColor) ?? 'white';
    pill = document.createElement('div');
    pill.textContent = marker.label ?? '';
    pill.style.cssText =
      'position:absolute;left:0;top:0;' +
      `width:${PILL_SIZE}px;height:${PILL_SIZE}px;border-radius:50%;` +
      `background:${color};color:${textColor};` +
      `font:700 11px/${PILL_SIZE}px sans-serif;text-align:center;` +
      `box-shadow:0 0 0 1.5px ${theme.backgroundColor};`;
    target.appendChild(pill);
    pills.set(id, pill);
  }
  return pill;
}

function render(): void {
  const theme = getTheme();
  const chart: TVActiveChart | null | undefined = isChartReady()
    ? getWidget()?.activeChart()
    : null;
  if (!chart || !theme) return;
  const target = ensureLayer();
  if (!target) return;

  const geometry = getTimeScaleGeometry(chart);
  const data = getOhlcvData();
  if (!geometry || !data.length) {
    for (const el of pills.values()) el.style.display = 'none';
    return;
  }

  if (theme !== pillsTheme) {
    removePills();
    pillsTheme = theme;
  }
  target.style.width = `${geometry.width}px`;
  const paneHeight = chart.getPanes?.()[0]?.getHeight();
  target.style.height = paneHeight ? `${paneHeight}px` : '100%';

  const lastIndex = data.length - 1;
  const placed: PlacedMarker[] = [];
  for (const marker of pillMarkers) {
    const index = barIndexForFill(data, marker.time);
    if (index < 0) continue;
    const x = barIndexToX(geometry, index, lastIndex);
    // Off-screen candles must not enter clustering: the highest candle anchors
    // a stack, so a clipped one would hide its visible neighbours' fills.
    if (x < 0 || x > geometry.width) continue;
    const highY = priceToY(chart, Number(data[index].high));
    if (highY === null || !paneHeight || highY < 0 || highY > paneHeight) {
      continue;
    }
    placed.push({ marker, x, highY });
  }

  const shown = new Set<string>();
  for (const stack of clusterMarkers(placed, PILL_SIZE)) {
    stack.markers.forEach((marker, slot) => {
      const pill = pillFor(marker, target, theme);
      const left = stack.x - PILL_SIZE / 2;
      const top = stack.highY - PILL_GAP - PILL_SIZE - slot * PILL_STEP;
      pill.style.transform = `translate(${left}px,${top}px)`;
      // Lower slots (buys) sit in front of the sells above them.
      pill.style.zIndex = String(1000 - slot);
      pill.style.display = '';
      shown.add(String(marker.id));
    });
  }
  for (const [id, el] of pills) {
    if (!shown.has(id)) el.style.display = 'none';
  }
}

function safeRender(): void {
  try {
    render();
  } catch (error) {
    // Best effort: retry next frame, but report only the first failure.
    if (!reported) {
      reported = true;
      reportErrorToRN(error);
    }
  }
}

function tick(): void {
  rafId = null;
  if (!pillMarkers.length) return;
  safeRender();
  if (interacting || Date.now() < activeUntilMs) {
    rafId = requestAnimationFrame(tick);
  }
}

/** Keeps the per-frame loop running for SETTLE_MS past the latest change. */
export function wakeFillPills(): void {
  if (!pillMarkers.length) return;
  activeUntilMs = Date.now() + SETTLE_MS;
  rafId ??= requestAnimationFrame(tick);
}

/**
 * Subscribes the documented v30.1.0 pan/zoom signals. Called once from the
 * widget's onReady.
 */
export function attachFillPillSync(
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
      wakeFillPills();
    });
    widget.subscribe('mouse_up', () => {
      interacting = false;
      wakeFillPills();
    });
    widget.subscribe('panes_height_changed', wakeFillPills);
  });
  subscribe(() => chart.onVisibleRangeChanged().subscribe(null, wakeFillPills));
  subscribe(() => chart.onDataLoaded().subscribe(null, wakeFillPills));
  subscribe(() => {
    const timeScale = chart.getTimeScale();
    timeScale.barSpacingChanged().subscribe(null, wakeFillPills);
    timeScale.rightOffsetChanged?.().subscribe(null, wakeFillPills);
  });
  if (!resizeAttached) {
    resizeAttached = true;
    window.addEventListener('resize', wakeFillPills);
  }
  wakeFillPills();
}

/** Sets the markers to draw as pills (empty clears them). */
export function setFillPillMarkers(next: TradeMarker[]): void {
  pillMarkers = next;
  removePills();
  if (!next.length) {
    removeLayer();
    return;
  }
  safeRender();
  wakeFillPills();
}

/** Test-only: stop the loop and drop the layer. */
export function __resetFillPillsForTests(): void {
  if (rafId !== null) cancelAnimationFrame(rafId);
  rafId = null;
  pillMarkers = [];
  reported = false;
  interacting = false;
  activeUntilMs = 0;
  pillsTheme = null;
  removeLayer();
}
