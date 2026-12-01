// SPIKE(P0) — ASSETS-4102: social follower markers rendered with native
// TradingView bar marks (the alternative engine to the DOM avatar overlay in
// PR #39841). Same RN data, bottom sheet and navigation; only the engine
// differs.
//
// APIs (verified against v30.1.0 typings):
// - DatafeedConfiguration.supports_marks + IDatafeedChartApi.getMarks
//   (onDataCallback once per call; max 10 marks per bar; mark.time = bar time
//   in unix SECONDS).
// - IChartWidgetApi.refreshMarks() re-requests bar + timescale marks.
// - widget.subscribe('onMarkClick', (markId) => …).
// - featureset `two_character_bar_marks_labels` (default: 1-char labels).

import { postToRN, reportErrorToRN } from '../core/bridge';
import { containingBarIndex } from '../core/chartCoordinates';
import { onDataLifecycle } from '../core/dataLifecycle';
import { isSameResolution } from '../core/resolution';
import {
  getCurrentResolution,
  getOhlcvData,
  getTheme,
  getWidget,
  isChartReady,
} from '../core/state';
import type {
  ChartTheme,
  OHLCVBar,
  SymbolInfo,
  TVActiveChart,
  TVChartingLibraryWidget,
  TVMark,
  TVMarkClickSubscriber,
  TVResolution,
} from '../core/types';
import { registerHandler } from '../messages/handler';
import {
  setReservedTopPx,
  TV_MAX_PANE_TOP_MARGIN,
} from '../widget/paneMargins';
import {
  getClusterComposite,
  getFaceComposite,
  type ClusterSpec,
  type FaceSpec,
} from './faceComposite';
import type {
  AvatarMarker,
  SetAvatarMarkersPayload,
} from '../messages/contract';

// ----- Toggles + tweakables --------------------------------------------------

/** SPIKE(P0) inject synthetic trades on a few recent bars for design review. */
export const SPIKE_DEMO_EXTRA = false;

/** Max image (face) marks per bar. TV caps a bar at 10 marks — set to 12 to see the cap. */
export const SPIKE_MAX_FACES = 3;
/** Mark diameter floor (px). TV may grow it to fit the label. */
export const SPIKE_MIN_SIZE = 22;
export const SPIKE_BORDER_WIDTH = 2;
export const SPIKE_HOVERED_BORDER_WIDTH = 3;
/** Debounce for refreshMarks after data / marker updates. */
const REFRESH_DEBOUNCE_MS = 100;
/** Count label cap (2 chars). */
export const SPIKE_COUNT_LABEL_CAP = 99;
/**
 * Smallest minSize headroom may shrink marks to so a full stack fits under
 * the top-margin cap on short panes. TV hides labels below 14px, and the
 * label font is max(10, size/2) bold, so 16 still fits "99".
 */
export const SPIKE_MIN_SIZE_FLOOR = 16;
const TWO_CHAR_LABELS_FEATURE = 'two_character_bar_marks_labels';

// ----- Option A: cluster composite ------------------------------------------
// TV v30.1.0 has no knob to overlap stacked marks: _calculateY uses
// step = max(1.4 * minSize, barSpacing + 4) per mark (its own minSize, the
// rendered size never enters), and the stack order is assigned per bar. So a
// multi-trade group is drawn as ONE mark whose image is a canvas composite of
// up to 3 vertically overlapping faces + the count disc (faceComposite.ts).
// SPIKE(P0): possibly can be removed after DS confirmation
export const SPIKE_CLUSTER_COMPOSITE = true;
/**
 * Cluster mark minSize (px). The column (3 faces at a 17/28 step + count
 * disc) is ~2.7 face diameters tall and must fit TV's circular clip, so a
 * 52px mark gives ~18px faces (single marks are 22px).
 *
 * Gap: TV v30.1.0 puts the first mark's centre 0.85 * step above the bar
 * high (step = max(1.4 * minSize, barSpacing + 4)) and there is NO mark
 * option / featureset to change it: on narrow bars the empty space between
 * the high and the bottom of the mark is 0.69 * minSize (36px at 52).
 */
// SPIKE(P0): possibly can be removed after DS confirmation
export const SPIKE_CLUSTER_MIN_SIZE = 52;
/** Smallest cluster mark size headroom may shrink to on short panes. */
// SPIKE(P0): possibly can be removed after DS confirmation
export const SPIKE_CLUSTER_MIN_SIZE_FLOOR = 40;
/**
 * TV ring width for cluster marks. TV floors the ring at 1 device px
 * (Bi: max(1, round(dpr * bw))) and colours it from `color.border`, which is
 * transparent here, so the circle never shows.
 */
// SPIKE(P0): possibly can be removed after DS confirmation
export const SPIKE_CLUSTER_BORDER_WIDTH = 0;
/** TV paints mark fill/ring with plain canvas styles, so rgba alpha 0 works. */
const TRANSPARENT = 'rgba(0,0,0,0)';
/**
 * TV's built-in mark tooltip (opens on tap). v30.1.0 only shows it when
 * `Mark.text` is non-empty (`_tooltipProps`: text ? {text} : null), so false
 * sends '' and taps go straight to onMarkClick -> RN sheet.
 */
export const SPIKE_SHOW_TV_TOOLTIP = false;

function tooltipText(text: string): string {
  return SPIKE_SHOW_TV_TOOLTIP ? text : '';
}

// ----- Headroom (TV bar-marks layout, read from the v30.1.0 bundle) ---------
// TV does NOT include bar marks in the price-scale auto-scale range (the marks
// source inherits DataSource.autoScaleInfo -> null) and there is no option for
// it, so we reserve the stack height through paneMargins.setReservedTopPx.
// TV layout per bar ("up" marks, order k = 0..n-1, k=0 nearest the bar):
//   size   = max(7, minSize, 0.8 * barSpacing)
//   step   = max(1.4 * minSize, barSpacing + 4)   (centre-to-centre)
//   centre = high - step * (k + 0.6) - 0.25 * step
// so the gap between stacked marks is step - size (= 0.4 * minSize ≈ 8.8px at
// minSize 22 while bars are narrow).
/** TV: centre-to-centre step = max(STEP_FACTOR * minSize, barSpacing + STEP_BAR_PAD). */
export const SPIKE_MARK_STEP_FACTOR = 1.4;
export const SPIKE_MARK_STEP_BAR_PAD_PX = 4;
/** TV: first mark centre sits (0.6 + 0.25) steps above the bar high. */
export const SPIKE_MARK_FIRST_OFFSET_STEPS = 0.85;
/** TV: mark diameter grows to 0.8 * barSpacing on wide bars. */
export const SPIKE_MARK_SIZE_BAR_FACTOR = 0.8;
/** Extra px above the top mark (hover border + breathing room). */
export const SPIKE_MARK_TOP_PAD_PX = 4;
/** Max marks stacked on one bar (faces + count mark). */
export const SPIKE_MAX_STACK = SPIKE_MAX_FACES + 1;
/**
 * Cap (%) for the reserved top margin = TradingView's own hard limit. v30.1.0
 * `PriceScale.setMargins` throws RangeError('invalid margin') for top > 30,
 * so the previous 75% cap made every override above 30% silently fail: the
 * pane kept its old margin and the marks clipped at the top. fitMinSize
 * shrinks marks to fit this budget instead.
 */
export const SPIKE_MAX_TOP_MARGIN_PERCENT = TV_MAX_PANE_TOP_MARGIN;

// ----- Grouping ---------------------------------------------------------------
// Strict per-candle grouping (TV-compatible): a group = every trade snapped to
// ONE candle at the current resolution, which matches how TV v30.1.0 stacks
// marks (getPlatesViewData: order = perBar[index][up|down]++). Groups on
// neighbouring candles render side by side. Zoom never changes the groups
// (only the barSpacing-driven minSize / headroom refit runs); an interval
// change yields new groups naturally (new candles).

const LOG_PREFIX = '[SPIKE_MARKS]';
/** Max per-bar diagnostic lines per getMarks call. */
const MAX_BAR_LOG_LINES = 12;

// ----- Store ----------------------------------------------------------------

let markers: AvatarMarker[] = [];
let avatars: Record<string, string> = {};
/** Mark id -> marker ids of the whole bar (what a tap reports). */
const tradeIdsByMarkId = new Map<string, string[]>();
let clickAttached = false;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
let headroomTimer: ReturnType<typeof setTimeout> | null = null;
/** minSize the marks are built with (headroom may shrink it on short panes). */
let effectiveMinSize = SPIKE_MIN_SIZE;
/** minSize the last marks were built with (refresh marks when it changes). */
let lastBuiltMinSize = SPIKE_MIN_SIZE;
/** Cluster mark minSize (headroom may shrink it on short panes). */
let effectiveClusterMinSize = SPIKE_CLUSTER_MIN_SIZE;
/** Cluster minSize the last marks were built with. */
let lastBuiltClusterMinSize = SPIKE_CLUSTER_MIN_SIZE;

/** A trade bucketed onto a bar. `postId` is the id posted to RN on tap. */
interface SpikeTrade {
  marker: AvatarMarker;
  postId: string;
}

function log(message: string): void {
  // eslint-disable-next-line no-console
  console.log(`${LOG_PREFIX} ${message}`);
  postToRN('DEBUG', { message: `${LOG_PREFIX} ${message}` });
}

// ----- Pure helpers (unit-tested) -------------------------------------------

export function markIdOf(
  resolution: string,
  barSec: number,
  slot: number | 'n',
): string {
  return `${resolution}|${barSec}|${slot}`;
}

/**
 * Count-mark label: the TOTAL trades in the group (faces included), like the
 * DOM overlay's countBadgeLabel. No '+', capped at 99 (TV labels are max 2
 * chars with `two_character_bar_marks_labels`).
 */
export function countLabel(n: number): string {
  if (!Number.isFinite(n) || n < 1) return '';
  return String(Math.min(SPIKE_COUNT_LABEL_CAP, Math.floor(n)));
}

function initialsOf(name: string | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  const first = parts[0][0] ?? '';
  const second = parts.length > 1 ? (parts[1][0] ?? '') : '';
  return (first + second).toUpperCase() || '?';
}

function traderKeyOf(marker: AvatarMarker): string {
  return marker.traderName ?? marker.avatarUrl ?? `id:${String(marker.id)}`;
}

function sideText(marker: AvatarMarker): string {
  return marker.intent === 'enter' ? 'bought' : 'sold';
}

/** Most recent distinct traders, newest first, capped at `max`. */
export function pickFaceTrades(
  trades: readonly SpikeTrade[],
  max: number,
): SpikeTrade[] {
  const picked: SpikeTrade[] = [];
  const seen = new Set<string>();
  for (let i = trades.length - 1; i >= 0 && picked.length < max; i--) {
    const key = traderKeyOf(trades[i].marker);
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(trades[i]);
  }
  return picked;
}

/**
 * Snaps trades to bar times (seconds) on the loaded series: one bucket per
 * candle. Trades more than one bar outside the loaded range are dropped
 * (otherwise they'd pile up on the edge bar).
 */
export function bucketTradesByBar(
  trades: readonly SpikeTrade[],
  data: readonly OHLCVBar[],
): Map<number, SpikeTrade[]> {
  const buckets = new Map<number, SpikeTrade[]>();
  if (!data.length) return buckets;
  const barMs =
    data.length > 1 ? Math.abs(data[1].time - data[0].time) : 60_000;
  const maxMs = (data.at(-1)?.time ?? 0) + barMs;
  for (const trade of trades) {
    const t = trade.marker.time;
    if (!Number.isFinite(t) || t >= maxMs) continue;
    // Bar that CONTAINS the trade (bar time = open), not the nearest one.
    const idx = containingBarIndex(data, t);
    if (idx < 0) continue;
    const barSec = Math.floor(data[idx].time / 1000);
    const bucket = buckets.get(barSec);
    if (bucket) bucket.push(trade);
    else buckets.set(barSec, [trade]);
  }
  // Oldest -> newest (pickFaceTrades reads newest from the end).
  for (const bucket of buckets.values()) {
    bucket.sort((a, b) => a.marker.time - b.marker.time);
  }
  return buckets;
}

/** Face composite inputs for a trade (avatar or initials + direction). */
function faceSpecOf(
  m: AvatarMarker,
  theme: ChartTheme,
  avatarTable: Readonly<Record<string, string>>,
  markPx: number,
): FaceSpec {
  const src = resolveImage(m.avatarUrl, avatarTable);
  const initials = initialsOf(m.traderName);
  return {
    avatarKey: src ? `img:${m.avatarUrl ?? ''}` : `ini:${initials}`,
    direction: m.intent === 'enter' ? 'buy' : 'sell',
    src,
    initials,
    initialsBg: theme.primaryColor,
    initialsColor: theme.textColor,
    buyColor: theme.successColor,
    sellColor: theme.errorColor,
    // Same as the overlay badge border (theme.backgroundColor: dark in dark mode).
    outlineColor: theme.backgroundColor,
    markPx,
  };
}

export interface BuildMarksResult {
  marks: TVMark[];
  tradeIdsByMarkId: Map<string, string[]>;
}

/** Builds TV bar marks for every bar in [fromSec, toSec]. */
export function buildMarks(params: {
  trades: readonly SpikeTrade[];
  data: readonly OHLCVBar[];
  resolution: string;
  fromSec: number;
  toSec: number;
  theme: ChartTheme;
  avatarTable: Readonly<Record<string, string>>;
  maxFaces?: number;
  /** Mark minSize (headroom may shrink it). Default SPIKE_MIN_SIZE. */
  minSize?: number;
  /**
   * Avatar + direction-badge composite for a face, or null (not ready / no
   * canvas) -> plain avatar or TV initials. See faceComposite.ts.
   */
  faceImage?: (spec: FaceSpec) => string | null;
  /** SPIKE(P0) option A: one composite mark per multi-trade group. */
  clusterComposite?: boolean;
  /** Cluster mark minSize (headroom may shrink it). */
  clusterMinSize?: number;
  /** Vertical cluster composite, or null (pending) -> plain count disc. */
  clusterImage?: (spec: ClusterSpec) => string | null;
}): BuildMarksResult {
  const { theme, avatarTable, resolution } = params;
  const maxFaces = params.maxFaces ?? SPIKE_MAX_FACES;
  const minSize = params.minSize ?? SPIKE_MIN_SIZE;
  const marks: TVMark[] = [];
  const idsByMark = new Map<string, string[]>();
  const buckets = bucketTradesByBar(params.trades, params.data);

  const clusterMode = params.clusterComposite ?? false;
  const clusterSize = params.clusterMinSize ?? SPIKE_CLUSTER_MIN_SIZE;

  for (const [barSec, trades] of buckets) {
    if (barSec < params.fromSec || barSec > params.toSec) continue;
    const barIds = Array.from(new Set(trades.map((t) => t.postId)));
    const faces = pickFaceTrades(trades, maxFaces);

    // SPIKE(P0): possibly can be removed after DS confirmation
    // Option A: one mark per multi-trade group, imageUrl = vertical cluster.
    if (clusterMode && trades.length > 1) {
      const id = markIdOf(resolution, barSec, 'c');
      idsByMark.set(id, barIds);
      const label =
        trades.length > faces.length ? countLabel(trades.length) : '';
      const clusterMarkPx = clusterSize - SPIKE_CLUSTER_BORDER_WIDTH;
      const composite = params.clusterImage?.({
        // Bottom -> top = oldest -> newest (overlay fan: left -> right).
        faces: faces
          .slice()
          .reverse()
          .map((f) => faceSpecOf(f.marker, theme, avatarTable, 0)),
        countLabel: label,
        countBg: theme.backgroundColor,
        countBorder: theme.borderColor,
        countText: theme.textColor,
        haloColor: theme.backgroundColor,
        markPx: clusterMarkPx,
      });
      const names = Array.from(
        new Set(trades.map((t) => t.marker.traderName ?? 'Trader')),
      );
      marks.push({
        id,
        time: barSec,
        // Ready: transparent disc + ring so only the composite shows.
        // Pending: a plain count disc (replaced by the next batched refresh).
        color: composite
          ? { border: TRANSPARENT, background: TRANSPARENT }
          : { border: theme.borderColor, background: theme.backgroundColor },
        text: tooltipText(`${trades.length} trades: ${names.join(', ')}`),
        label: countLabel(trades.length),
        labelFontColor: theme.textColor,
        minSize: composite ? clusterSize : minSize,
        borderWidth: composite
          ? SPIKE_CLUSTER_BORDER_WIDTH
          : SPIKE_BORDER_WIDTH,
        hoveredBorderWidth: composite
          ? SPIKE_CLUSTER_BORDER_WIDTH
          : SPIKE_HOVERED_BORDER_WIDTH,
        ...(composite ? { imageUrl: composite } : {}),
      });
      continue;
    }

    faces.forEach((face, slot) => {
      const m = face.marker;
      const sideColor =
        m.intent === 'enter' ? theme.successColor : theme.errorColor;
      const spec = faceSpecOf(
        m,
        theme,
        avatarTable,
        // Image circle diameter TV maps the image onto (size - borderWidth).
        minSize - SPIKE_BORDER_WIDTH,
      );
      const { src } = spec;
      const label = spec.initials;
      const composite = params.faceImage?.(spec);
      const imageUrl = composite ?? src;
      const id = markIdOf(resolution, barSec, slot);
      idsByMark.set(id, barIds);
      marks.push({
        id,
        time: barSec,
        color: {
          border: sideColor,
          background: imageUrl ? theme.backgroundColor : theme.primaryColor,
        },
        text: tooltipText(`${m.traderName ?? 'Trader'} ${sideText(m)}`),
        label,
        labelFontColor: theme.textColor,
        minSize,
        borderWidth: SPIKE_BORDER_WIDTH,
        hoveredBorderWidth: SPIKE_HOVERED_BORDER_WIDTH,
        ...(imageUrl ? { imageUrl } : {}),
      });
    });

    if (trades.length > faces.length) {
      const id = markIdOf(resolution, barSec, 'n');
      idsByMark.set(id, barIds);
      const names = Array.from(
        new Set(trades.map((t) => t.marker.traderName ?? 'Trader')),
      );
      marks.push({
        id,
        time: barSec,
        color: { border: theme.borderColor, background: theme.backgroundColor },
        text: tooltipText(`${trades.length} trades: ${names.join(', ')}`),
        label: countLabel(trades.length),
        labelFontColor: theme.textColor,
        minSize,
        borderWidth: SPIKE_BORDER_WIDTH,
        hoveredBorderWidth: SPIKE_HOVERED_BORDER_WIDTH,
      });
    }
  }
  return { marks, tradeIdsByMarkId: idsByMark };
}

/** Number of marks buildMarks stacks on a bar with these trades. */
function stackSizeOf(trades: readonly SpikeTrade[], maxFaces: number): number {
  const faces = pickFaceTrades(trades, maxFaces).length;
  return faces + (trades.length > faces ? 1 : 0);
}

/** Tallest mark stack (count) over every loaded bar, capped at SPIKE_MAX_STACK. */
export function maxStackSize(
  trades: readonly SpikeTrade[],
  data: readonly OHLCVBar[],
  maxFaces: number = SPIKE_MAX_FACES,
): number {
  let max = 0;
  for (const bucket of bucketTradesByBar(trades, data).values()) {
    max = Math.max(max, stackSizeOf(bucket, maxFaces));
  }
  return Math.min(max, maxFaces + 1);
}

/**
 * Px from the bar high to the top edge of a stack of `count` marks, using
 * TV's bar-marks layout (see constants above). 0 when there are no marks.
 */
export function markStackHeightPx(
  count: number,
  barSpacing: number,
  minSize: number = SPIKE_MIN_SIZE,
): number {
  if (!(count > 0)) return 0;
  const bs = Number.isFinite(barSpacing) && barSpacing > 0 ? barSpacing : 0;
  const size = Math.max(7, minSize, SPIKE_MARK_SIZE_BAR_FACTOR * bs);
  const step = Math.max(
    SPIKE_MARK_STEP_FACTOR * minSize,
    bs + SPIKE_MARK_STEP_BAR_PAD_PX,
  );
  const topCentre = step * (count - 1 + SPIKE_MARK_FIRST_OFFSET_STEPS);
  return Math.ceil(topCentre + size / 2 + SPIKE_MARK_TOP_PAD_PX);
}

function readBarSpacing(chart: TVActiveChart): number {
  try {
    const bs = chart.getTimeScale().barSpacing?.();
    return typeof bs === 'number' && Number.isFinite(bs) ? bs : 0;
  } catch {
    return 0;
  }
}

function readPaneHeight(chart: TVActiveChart): number {
  try {
    const h = chart.getPanes?.()?.[0]?.getHeight();
    return typeof h === 'number' && Number.isFinite(h) && h > 0 ? h : 0;
  } catch {
    return 0;
  }
}

/**
 * Largest mark minSize in [SPIKE_MIN_SIZE_FLOOR, SPIKE_MIN_SIZE] whose stack
 * of `count` marks fits in `maxPercent` of a `paneHeight` px pane. On a short
 * pane the 75% cap would otherwise clip the top of the stack. Unknown pane
 * height -> SPIKE_MIN_SIZE.
 */
export function fitMinSize(
  count: number,
  barSpacing: number,
  paneHeight: number,
  maxPercent: number = SPIKE_MAX_TOP_MARGIN_PERCENT,
  maxSize: number = SPIKE_MIN_SIZE,
  floor: number = SPIKE_MIN_SIZE_FLOOR,
): number {
  if (!(paneHeight > 0) || !(count > 0)) return maxSize;
  const budget = (paneHeight * maxPercent) / 100;
  for (let s = maxSize; s > floor; s--) {
    if (markStackHeightPx(count, barSpacing, s) <= budget) return s;
  }
  return floor;
}

/** True when any group (bucket) holds more than one trade. */
function hasMultiTradeGroup(
  trades: readonly SpikeTrade[],
  data: readonly OHLCVBar[],
): boolean {
  for (const b of bucketTradesByBar(trades, data).values()) {
    if (b.length > 1) return true;
  }
  return false;
}

/**
 * Headroom px + fitted sizes. Separate marks: tallest stack of minSize marks.
 * Cluster composite: ONE mark per bar -> max(single face mark, cluster mark).
 */
// SPIKE(P0): possibly can be removed after DS confirmation
export function computeSpikeHeadroom(params: {
  trades: readonly SpikeTrade[];
  data: readonly OHLCVBar[];
  barSpacing: number;
  paneHeight: number;
  clusterComposite: boolean;
}): { px: number; minSize: number; clusterMinSize: number } {
  const { trades, data, barSpacing, paneHeight } = params;
  if (!params.clusterComposite) {
    const count = maxStackSize(trades, data, SPIKE_MAX_FACES);
    const minSize = fitMinSize(count, barSpacing, paneHeight);
    return {
      px: markStackHeightPx(count, barSpacing, minSize),
      minSize,
      clusterMinSize: SPIKE_CLUSTER_MIN_SIZE,
    };
  }
  const any = maxStackSize(trades, data, SPIKE_MAX_FACES) > 0;
  const multi = hasMultiTradeGroup(trades, data);
  const minSize = fitMinSize(any ? 1 : 0, barSpacing, paneHeight);
  const clusterMinSize = fitMinSize(
    multi ? 1 : 0,
    barSpacing,
    paneHeight,
    SPIKE_MAX_TOP_MARGIN_PERCENT,
    SPIKE_CLUSTER_MIN_SIZE,
    SPIKE_CLUSTER_MIN_SIZE_FLOOR,
  );
  return {
    px: Math.max(
      any ? markStackHeightPx(1, barSpacing, minSize) : 0,
      multi ? markStackHeightPx(1, barSpacing, clusterMinSize) : 0,
    ),
    minSize,
    clusterMinSize,
  };
}

/**
 * Reserves (or releases) top headroom for the tallest mark stack through the
 * shared paneMargins mechanism. Cheap: paneMargins only writes on change.
 */
export function applySpikeHeadroom(): void {
  const widget = getWidget();
  if (!widget || !isChartReady()) return;
  let chart: TVActiveChart;
  try {
    chart = widget.activeChart();
  } catch (error) {
    reportErrorToRN(error);
    return;
  }
  const h = computeSpikeHeadroom({
    trades: currentTrades(),
    data: getOhlcvData(),
    barSpacing: readBarSpacing(chart),
    paneHeight: readPaneHeight(chart),
    clusterComposite: SPIKE_CLUSTER_COMPOSITE,
  });
  effectiveMinSize = h.minSize;
  effectiveClusterMinSize = h.clusterMinSize;
  // paneMargins caps at TV_MAX_PANE_TOP_MARGIN (= SPIKE_MAX_TOP_MARGIN_PERCENT).
  setReservedTopPx(h.px, chart);
}

function resolveImage(
  url: string | undefined,
  table: Readonly<Record<string, string>>,
): string | null {
  if (!url) return null;
  const fromTable = table[url];
  if (typeof fromTable === 'string' && /^data:image\//i.test(fromTable)) {
    return fromTable;
  }
  return /^data:image\//i.test(url) ? url : null;
}

// ----- Demo data -------------------------------------------------------------

const DEMO_NAMES = [
  'Ava Stone',
  'Ben Ortiz',
  'Cleo Park',
  'Dev Patel',
  'Eli Moss',
  'Fay Lin',
];

/**
 * SPIKE(P0) bars-from-end of the demo candles.
 * `twenty`: 20 trades on ONE candle (3 faces + "20").
 * `adjacent`: 3 ADJACENT candles (n, n+1, n+2): one group per candle, side
 * by side (they collide when zoomed out).
 * `single`: one trade with an avatar; `initials`: one initials-only trade.
 * Fixed offsets 4 | 8,9,10 | 14 | 18.
 */
// SPIKE(P0): possibly can be removed after DS confirmation
export interface DemoTargets {
  twenty: number;
  adjacent: [number, number, number];
  single: number;
  initials: number;
}

export function demoTargetOffsets(): DemoTargets {
  return {
    twenty: 4,
    adjacent: [8, 9, 10],
    single: 14,
    initials: 18,
  };
}

/** SPIKE(P0) furthest demo offset (bars-from-end). */
function demoMaxOffset(t: DemoTargets): number {
  return Math.max(t.twenty, ...t.adjacent, t.single, t.initials);
}

/**
 * Synthetic trades on recent bars (never the live last bar), see
 * demoTargetOffsets. Faces reuse the avatar URLs RN already sent. Taps post a
 * REAL marker id so the existing sheet still opens (with that real trade).
 */
export function buildDemoTrades(
  data: readonly OHLCVBar[],
  realMarkers: readonly AvatarMarker[],
  avatarTable: Readonly<Record<string, string>>,
): SpikeTrade[] {
  const targets = demoTargetOffsets();
  if (data.length < demoMaxOffset(targets) + 2) return [];
  const urls = Object.keys(avatarTable);
  const urlAt = (i: number): string | undefined =>
    urls.length ? urls[i % urls.length] : undefined;
  const fallbackPostId = realMarkers.length
    ? String(realMarkers[realMarkers.length - 1].id)
    : 'spike-demo';
  const out: SpikeTrade[] = [];
  const add = (
    barFromEnd: number,
    n: number,
    traders: number,
    withImage: boolean,
    traderOffset: number = 0,
  ): void => {
    const bar = data[data.length - 1 - barFromEnd];
    for (let i = 0; i < n; i++) {
      const t = (i % traders) + traderOffset;
      out.push({
        postId: fallbackPostId,
        marker: {
          id: `spike-demo-${barFromEnd}-${i}`,
          time: bar.time + i, // inside the bar, ordered
          intent: i % 2 === 0 ? 'enter' : 'exit',
          traderName: DEMO_NAMES[t % DEMO_NAMES.length],
          avatarUrl: withImage ? urlAt(t) : undefined,
        },
      });
    }
  };
  // SPIKE(P0): possibly can be removed after DS confirmation
  add(targets.twenty, 20, 6, true); // 20 trades / 6 traders -> 3 faces + "20"
  // Adjacent candles n, n+1, n+2: 3 groups side by side.
  add(targets.adjacent[0], 2, 2, true, 0); // 2 trades -> 2 faces
  add(targets.adjacent[1], 4, 3, true, 2); // 4 trades -> 3 faces + "4"
  add(targets.adjacent[2], 3, 3, true, 3); // 3 trades -> 3 faces
  add(targets.single, 1, 1, true, 4); // single trade (avatar)
  add(targets.initials, 1, 1, false, 5); // single, initials-only
  return out;
}

// ----- TV wiring -------------------------------------------------------------

function currentTrades(): SpikeTrade[] {
  const real: SpikeTrade[] = markers.map((m) => ({
    marker: m,
    postId: String(m.id),
  }));
  if (!SPIKE_DEMO_EXTRA) return real;
  return real.concat(buildDemoTrades(getOhlcvData(), markers, avatars));
}

/** Datafeed `getMarks` implementation. Calls onDataCallback exactly once. */
export function spikeGetMarks(
  _symbolInfo: SymbolInfo,
  from: number,
  to: number,
  onDataCallback: (marks: TVMark[]) => void,
  resolution: TVResolution,
): void {
  let marks: TVMark[] = [];
  try {
    const data = getOhlcvData();
    const theme = getTheme();
    if (!data.length || !theme) {
      log(`getMarks res=${resolution} from=${from} to=${to} -> 0 (no data)`);
    } else if (!isSameResolution(resolution, getCurrentResolution())) {
      // Bars for this resolution aren't loaded yet; the chart's onDataLoaded
      // subscription (attachNativeMarksSpike) refreshes marks once they are.
      log(
        `getMarks res=${resolution} (data=${getCurrentResolution()}) -> 0 (stale)`,
      );
    } else {
      lastBuiltMinSize = effectiveMinSize;
      lastBuiltClusterMinSize = effectiveClusterMinSize;
      const built = buildMarks({
        trades: currentTrades(),
        data,
        resolution,
        fromSec: from,
        toSec: to,
        theme,
        avatarTable: avatars,
        minSize: effectiveMinSize,
        faceImage: (spec) => getFaceComposite(spec, scheduleCompositeRefresh),
        clusterComposite: SPIKE_CLUSTER_COMPOSITE,
        clusterMinSize: effectiveClusterMinSize,
        clusterImage: (spec) =>
          getClusterComposite(spec, scheduleCompositeRefresh),
      });
      marks = built.marks;
      tradeIdsByMarkId.clear();
      for (const [id, ids] of built.tradeIdsByMarkId) {
        tradeIdsByMarkId.set(id, ids);
      }
      log(
        `getMarks res=${resolution} from=${from} to=${to} -> ${marks.length} marks`,
      );
      logMarksDiagnostics(marks, data, from, to);
    }
  } catch (error) {
    reportErrorToRN(error);
    marks = [];
  }
  onDataCallback(marks);
}

/**
 * Temporary diagnostics: marks per bar time, and the demo target bars vs the
 * [from, to] TV asked for.
 */
function logMarksDiagnostics(
  marks: readonly TVMark[],
  data: readonly OHLCVBar[],
  from: number,
  to: number,
): void {
  const perBar = new Map<number, number>();
  for (const m of marks) perBar.set(m.time, (perBar.get(m.time) ?? 0) + 1);
  const lastSec = Math.floor((data.at(-1)?.time ?? 0) / 1000);
  let lines = 0;
  for (const [t, n] of perBar) {
    if (lines++ >= MAX_BAR_LOG_LINES) {
      log(`bar … (+${perBar.size - MAX_BAR_LOG_LINES} more bars)`);
      break;
    }
    log(`bar ${t} -> ${n} marks (${lastSec - t}s before last bar)`);
  }
  if (!SPIKE_DEMO_EXTRA) return;
  const demo = demoTargetOffsets();
  const need = demoMaxOffset(demo) + 2;
  if (data.length < need) {
    log(`demo skipped: only ${data.length} bars loaded (need ${need})`);
    return;
  }
  const offsets: [string, number][] = [
    ['twenty', demo.twenty],
    ...demo.adjacent.map((k, i): [string, number] => [`adj${i}`, k]),
    ['single', demo.single],
    ['initials', demo.initials],
  ];
  const targets = offsets.map(([name, k]) => {
    const t = Math.floor(data[data.length - 1 - k].time / 1000);
    const inRange = t >= from && t <= to;
    return `${name}@${k}th-latest=${t} inRange=${inRange} marks=${perBar.get(t) ?? 0}`;
  });
  log(
    `demo targets [from=${from} to=${to} lastBar=${lastSec}] ${targets.join(' | ')}`,
  );
}

function refreshMarksNow(): void {
  const widget = getWidget();
  if (!widget || !isChartReady()) return;
  applySpikeHeadroom();
  try {
    const chart = widget.activeChart();
    // TV merges getMarks results into a map keyed by id and never drops old
    // ids on refreshMarks, so marks of a previous resolution / shifted demo
    // bar would linger. Clear bar marks (ClearMarksMode.BarMarks) first.
    chart.clearMarks?.(1);
    chart.refreshMarks?.();
  } catch (error) {
    reportErrorToRN(error);
  }
}

function scheduleHeadroom(): void {
  if (headroomTimer) clearTimeout(headroomTimer);
  headroomTimer = setTimeout(() => {
    headroomTimer = null;
    // Grouping is per candle, so zoom / resize only refits headroom + minSize
    // (TV mark size/step depend on barSpacing).
    applySpikeHeadroom();
    // Pane height / spacing shrank the fitted mark size -> rebuild marks.
    if (
      effectiveMinSize !== lastBuiltMinSize ||
      effectiveClusterMinSize !== lastBuiltClusterMinSize
    ) {
      refreshMarksNow();
    }
  }, REFRESH_DEBOUNCE_MS);
}

/**
 * Composite decodes finish one by one; coalesce them into a single refresh
 * (trailing debounce) instead of one refreshMarks per face.
 */
function scheduleCompositeRefresh(): void {
  scheduleRefreshMarks();
}

/**
 * Logs (and, if needed, force-enables) `two_character_bar_marks_labels`.
 * TV v30.1.0 reads it per getMarks response (`label.slice(0, 2)` vs
 * `label[0]`), so enabling it late still takes effect on the next refresh.
 */
function ensureTwoCharLabels(widget: TVChartingLibraryWidget): void {
  const api = widget as unknown as {
    getAllFeatures?: () => Record<string, boolean>;
    setFeatureEnabled?: (name: string, enabled: boolean) => void;
  };
  try {
    const enabled = api.getAllFeatures?.()?.[TWO_CHAR_LABELS_FEATURE];
    log(`${TWO_CHAR_LABELS_FEATURE}=${String(enabled)}`);
    if (enabled === false)
      api.setFeatureEnabled?.(TWO_CHAR_LABELS_FEATURE, true);
  } catch (error) {
    reportErrorToRN(error);
  }
}

export function scheduleRefreshMarks(): void {
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    refreshMarksNow();
  }, REFRESH_DEBOUNCE_MS);
}

function handleMarkClick(markId: TVMark['id']): void {
  const id = String(markId);
  let ids = tradeIdsByMarkId.get(id);
  if (!ids) {
    // Map may have been rebuilt for another range: recompute from the id.
    const [resolution, barSecStr] = id.split('|');
    const barSec = Number(barSecStr);
    const theme = getTheme();
    if (theme && Number.isFinite(barSec)) {
      ids = buildMarks({
        trades: currentTrades(),
        data: getOhlcvData(),
        resolution,
        fromSec: barSec,
        toSec: barSec,
        theme,
        avatarTable: avatars,
        clusterComposite: SPIKE_CLUSTER_COMPOSITE,
      }).tradeIdsByMarkId.get(id);
    }
  }
  log(`click ${id} -> ${ids ? ids.join(',') : 'none'}`);
  if (ids?.length) postToRN('AVATAR_MARKER_PRESSED', { ids });
}

/** Attach onMarkClick + data-load refresh. Idempotent. Called from onReady. */
export function attachNativeMarksSpike(
  widget: TVChartingLibraryWidget,
  chart: TVActiveChart,
): void {
  if (clickAttached) return;
  clickAttached = true;
  ensureTwoCharLabels(widget);
  try {
    (widget as unknown as TVMarkClickSubscriber).subscribe(
      'onMarkClick',
      handleMarkClick,
    );
  } catch (error) {
    reportErrorToRN(error);
  }
  try {
    // Fires after every bars load, incl. resolution switches.
    chart.onDataLoaded().subscribe(null, scheduleRefreshMarks);
  } catch (error) {
    reportErrorToRN(error);
  }
  try {
    // Wide bars (zoomed in) grow TV's mark step/size -> re-reserve headroom.
    chart.getTimeScale().barSpacingChanged().subscribe(null, scheduleHeadroom);
    // Pane height drives the px -> % conversion (e.g. volume/indicator panes).
    widget.subscribe('panes_height_changed', scheduleHeadroom);
  } catch (error) {
    reportErrorToRN(error);
  }
  scheduleRefreshMarks();
}

export function handleSpikeSetAvatarMarkers(
  payload: SetAvatarMarkersPayload,
): void {
  markers = payload?.markers ?? [];
  avatars = payload?.avatars ?? {};
  log(
    `SET_AVATAR_MARKERS markers=${markers.length} avatars=${Object.keys(avatars).length}`,
  );
  scheduleRefreshMarks();
}

/** Registers the SET_AVATAR_MARKERS handler (native bar-marks engine). */
export function registerNativeMarksSpike(): void {
  registerHandler('SET_AVATAR_MARKERS', handleSpikeSetAvatarMarkers);
  onDataLifecycle('ohlcvReset', scheduleRefreshMarks);
  onDataLifecycle('ohlcvPrepended', scheduleRefreshMarks);
}

/** Test-only reset. */
export function __resetNativeMarksSpikeForTests(): void {
  markers = [];
  avatars = {};
  tradeIdsByMarkId.clear();
  clickAttached = false;
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = null;
  if (headroomTimer) clearTimeout(headroomTimer);
  headroomTimer = null;
  effectiveMinSize = SPIKE_MIN_SIZE;
  lastBuiltMinSize = SPIKE_MIN_SIZE;
  effectiveClusterMinSize = SPIKE_CLUSTER_MIN_SIZE;
  lastBuiltClusterMinSize = SPIKE_CLUSTER_MIN_SIZE;
}
