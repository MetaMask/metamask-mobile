// Labelled trade-marker overlay: draws round B / S pills above the candle of
// each marker (e.g. Perps order fills). Pills are plain DOM nodes inside
// #tv_chart_container (TradingView's own marks can't overlap), placed from the
// time scale's bar spacing and the main price scale. A requestAnimationFrame
// loop redraws them when that geometry changes, only while markers exist.
//
// Pills that would overlap sideways are merged into one vertical stack with
// 50% overlap: buys nearest the candle (in front), sells above (behind).

import {
  getOhlcvData,
  getTheme,
  getWidget,
  isChartReady,
} from '../../core/state';
import type { OHLCVBar, TVActiveChart } from '../../core/types';
import type { TradeMarker } from '../../messages/contract';
import { reportErrorToRN } from '../../core/bridge';
import { getPlotWidth, priceToY } from './markerHitTest';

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
let signature = '';
let reported = false;
let pillMarkers: TradeMarker[] = [];

function ensureLayer(): HTMLDivElement | null {
  if (layer?.isConnected) return layer;
  const container = document.getElementById('tv_chart_container');
  if (!container) return null;
  layer = document.createElement('div');
  layer.id = LAYER_ID;
  layer.style.cssText =
    'position:absolute;top:0;left:0;right:0;bottom:0;overflow:hidden;' +
    'pointer-events:none;z-index:4;';
  container.appendChild(layer);
  return layer;
}

function removeLayer(): void {
  layer?.remove();
  layer = null;
  signature = '';
}

function getVisiblePriceRange(
  chart: TVActiveChart,
): { lo: number; hi: number; paneHeight: number } | null {
  try {
    const pane = chart.getPanes?.()[0];
    const range = pane?.getMainSourcePriceScale()?.getVisiblePriceRange();
    if (!pane || range?.from === undefined || range?.to === undefined) {
      return null;
    }
    return {
      lo: Math.min(range.from, range.to),
      hi: Math.max(range.from, range.to),
      paneHeight: pane.getHeight(),
    };
  } catch {
    return null;
  }
}

/**
 * Index of the candle that contains `timeMs`, or -1 when it falls before the
 * first loaded candle or after the last one (older fills than the loaded
 * history must not pile onto the first candle).
 */
export function findContainingBarIndex(
  data: readonly OHLCVBar[],
  timeMs: number,
): number {
  const last = data.at(-1);
  if (!last || !Number.isFinite(timeMs) || timeMs < data[0].time) {
    return -1;
  }
  const prev = data.at(-2);
  const barMs = prev ? last.time - prev.time : Infinity;
  if (timeMs >= last.time + barMs) return -1;
  let lo = 0;
  let hi = data.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (data[mid].time <= timeMs) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function render(): void {
  const theme = getTheme();
  const chart = isChartReady() ? getWidget()?.activeChart() : null;
  if (!chart || !theme) return;
  const data = getOhlcvData();

  const price = getVisiblePriceRange(chart);
  const plotW = getPlotWidth(chart);
  const scale = chart.getTimeScale();
  const spacing = scale.barSpacing?.() ?? 0;
  const offset = scale.rightOffset?.() ?? 0;
  if (!price || plotW <= 0 || spacing <= 0) return;

  const nextSignature = [
    plotW,
    spacing,
    offset,
    data[0]?.time,
    data.length,
    data.at(-1)?.high,
    price.lo,
    price.hi,
    price.paneHeight,
  ].join('|');
  if (nextSignature === signature) return;
  signature = nextSignature;

  const target = ensureLayer();
  if (!target) return;
  target.textContent = '';

  // The last bar sits `rightOffset` bars (+ half a bar) from the right edge,
  // and bars are `barSpacing` px apart.
  const placed: PlacedMarker[] = [];
  for (const marker of pillMarkers) {
    const index = findContainingBarIndex(data, marker.time);
    if (index < 0) continue;
    const high = Number(data[index].high);
    const x = plotW - (offset + (data.length - 1 - index) + 0.5) * spacing;
    if (x < 0 || x > plotW || high < price.lo || high > price.hi) continue;
    const highY = priceToY(chart, high);
    if (highY !== null) placed.push({ marker, x, highY });
  }

  for (const stack of clusterMarkers(placed, PILL_SIZE)) {
    stack.markers.forEach((marker, slot) => {
      const isSell = marker.intent === 'exit';
      const color = isSell ? theme.errorColor : theme.successColor;
      const textColor =
        (isSell ? theme.errorInverseColor : theme.successInverseColor) ??
        'white';
      const left = stack.x - PILL_SIZE / 2;
      const top = stack.highY - PILL_GAP - PILL_SIZE - slot * PILL_STEP;
      const pill = document.createElement('div');
      pill.textContent = marker.label ?? '';
      // z-index puts the lower slots (buys) in front of the sells above them.
      pill.style.cssText =
        `position:absolute;left:${left}px;top:${top}px;` +
        `width:${PILL_SIZE}px;height:${PILL_SIZE}px;border-radius:50%;` +
        `background:${color};color:${textColor};` +
        `font:700 11px/${PILL_SIZE}px sans-serif;text-align:center;` +
        `box-shadow:0 0 0 1.5px ${theme.backgroundColor};z-index:${1000 - slot};`;
      target.appendChild(pill);
    });
  }
}

function frame(): void {
  rafId = null;
  if (!pillMarkers.length) return;
  try {
    render();
  } catch (error) {
    // Best effort: retry next frame, but report only the first failure.
    if (!reported) {
      reported = true;
      reportErrorToRN(error);
    }
  }
  rafId = requestAnimationFrame(frame);
}

/** Sets the markers to draw as pills (empty clears them). */
export function setFillPillMarkers(next: TradeMarker[]): void {
  pillMarkers = next;
  signature = '';
  if (!next.length) removeLayer();
  else rafId ??= requestAnimationFrame(frame);
}

/** Test-only: stop the loop and drop the layer. */
export function __resetFillPillsForTests(): void {
  if (rafId !== null) cancelAnimationFrame(rafId);
  rafId = null;
  pillMarkers = [];
  reported = false;
  removeLayer();
}
