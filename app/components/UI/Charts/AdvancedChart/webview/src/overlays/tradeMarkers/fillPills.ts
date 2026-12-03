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
import { findNearestBarIndex } from './index';
import { getPlotWidth, priceToY } from './markerHitTest';
import { getLabelledMarkers, onLabelledMarkersChanged } from './state';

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
 * Merges markers whose candles are closer than `minGap` px into one stack,
 * centred on the cluster and anchored above its highest candle.
 */
export function clusterMarkers(
  items: readonly PlacedMarker[],
  minGap: number,
): PillStack[] {
  const sorted = [...items].sort((a, b) => a.x - b.x);
  const stacks: PillStack[] = [];
  let cluster: PlacedMarker[] = [];
  const flush = () => {
    if (!cluster.length) return;
    const markers = cluster.map((c) => c.marker);
    stacks.push({
      x: (cluster[0].x + cluster[cluster.length - 1].x) / 2,
      highY: Math.min(...cluster.map((c) => c.highY)),
      markers: [
        ...markers.filter((m) => m.intent !== 'exit'),
        ...markers.filter((m) => m.intent === 'exit'),
      ],
    });
    cluster = [];
  };
  for (const item of sorted) {
    if (cluster.length && item.x - cluster[0].x >= minGap) flush();
    cluster.push(item);
  }
  flush();
  return stacks;
}

let rafId: number | null = null;
let layer: HTMLDivElement | null = null;
let signature = '';
/** Markers snapped to their candle index; rebuilt when markers or data change. */
let snapped: { marker: TradeMarker; index: number }[] = [];
let snappedKey: { markers: unknown; data: unknown; length: number } | null =
  null;

function getContainer(): HTMLElement | null {
  return document.getElementById('tv_chart_container');
}

function ensureLayer(): HTMLDivElement | null {
  if (layer?.isConnected) return layer;
  const container = getContainer();
  if (!container) return null;
  const existing = document.getElementById(LAYER_ID);
  existing?.remove();
  const div = document.createElement('div');
  div.id = LAYER_ID;
  div.style.cssText =
    'position:absolute;top:0;left:0;right:0;bottom:0;overflow:hidden;' +
    'pointer-events:none;z-index:4;';
  container.appendChild(div);
  layer = div;
  return div;
}

function removeLayer(): void {
  layer?.remove();
  layer = null;
  signature = '';
}

function getActiveChart(): TVActiveChart | null {
  const widget = getWidget();
  if (!widget || !isChartReady()) return null;
  try {
    return widget.activeChart() ?? null;
  } catch {
    return null;
  }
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

function createPill(
  marker: TradeMarker,
  color: string,
  textColor: string,
  left: number,
  top: number,
  slot: number,
): HTMLDivElement {
  const pill = document.createElement('div');
  pill.textContent = marker.label ?? '';
  pill.style.cssText =
    `position:absolute;left:${left}px;top:${top}px;` +
    `width:${PILL_SIZE}px;height:${PILL_SIZE}px;border-radius:50%;` +
    `background:${color};color:${textColor};font:700 11px/${PILL_SIZE}px sans-serif;` +
    'text-align:center;box-shadow:0 0 0 1.5px rgba(0,0,0,0.6);' +
    `z-index:${1000 - slot};`;
  return pill;
}

function refreshSnapped(markers: TradeMarker[], data: OHLCVBar[]): void {
  if (
    snappedKey?.markers === markers &&
    snappedKey.data === data &&
    snappedKey.length === data.length
  ) {
    return;
  }
  snappedKey = { markers, data, length: data.length };
  snapped = markers
    .map((marker) => ({
      marker,
      index: findNearestBarIndex(data, marker.time),
    }))
    .filter(({ index }) => index >= 0);
  signature = '';
}

function render(): void {
  const chart = getActiveChart();
  const theme = getTheme();
  if (!chart || !theme) return;
  const data = getOhlcvData();
  refreshSnapped(getLabelledMarkers(), data);

  const price = getVisiblePriceRange(chart);
  const plotW = getPlotWidth(chart);
  const scale = chart.getTimeScale();
  const spacing = scale.barSpacing();
  const offset = scale.rightOffset();
  if (!price || plotW <= 0 || spacing <= 0) return;

  const nextSignature = [
    plotW,
    spacing,
    offset,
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
  for (const { marker, index } of snapped) {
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
      target.appendChild(
        createPill(
          marker,
          color,
          textColor,
          stack.x - PILL_SIZE / 2,
          stack.highY - PILL_GAP - PILL_SIZE - slot * PILL_STEP,
          slot,
        ),
      );
    });
  }
}

function frame(): void {
  rafId = null;
  if (!getLabelledMarkers().length) {
    removeLayer();
    return;
  }
  try {
    render();
  } catch {
    // Drawing is best effort; try again next frame.
  }
  rafId = requestAnimationFrame(frame);
}

function start(): void {
  signature = '';
  if (!getLabelledMarkers().length) {
    removeLayer();
    return;
  }
  rafId ??= requestAnimationFrame(frame);
}

/** Wires the pill overlay to labelled-marker updates. Called once from bootstrap. */
export function registerFillPillOverlay(): void {
  onLabelledMarkersChanged(start);
}

/** Test-only: stop the loop and drop the layer. */
export function __resetFillPillsForTests(): void {
  if (rafId !== null) cancelAnimationFrame(rafId);
  rafId = null;
  snapped = [];
  snappedKey = null;
  removeLayer();
  onLabelledMarkersChanged(null);
}
