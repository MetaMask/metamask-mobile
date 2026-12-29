// Pixel coordinates for DOM overlays drawn on top of the TradingView chart.
//
// The Advanced Charts version we load (v30.1.0) has no public time→pixel or
// price→pixel converter:
//   - ITimeScaleApi exposes barSpacing(), rightOffset(), width() and only the
//     reverse coordinateToTime(x).
//     https://www.tradingview.com/charting-library-docs/v30/api/interfaces/Charting_Library.ITimeScaleApi
//   - IPriceScaleApi exposes getVisiblePriceRange(), getMode(), isInverted()
//     but no priceToCoordinate().
//     https://www.tradingview.com/charting-library-docs/v30/api/interfaces/Charting_Library.IPriceScaleApi
//
// So X and Y are derived here from those documented values, and this is the
// ONLY place that does so. After a library upgrade that ships
// timeToCoordinate / priceToCoordinate, swap the bodies of `barIndexToX` /
// `priceToY` and every overlay picks it up.

import { PRICE_SCALE_MODE_LOG } from './constants';
import type { OHLCVBar, TVActiveChart } from '../../core/types';

/** Continuous time-scale geometry, updated every frame during pan/zoom. */
export interface TimeScaleGeometry {
  /** Pixels per bar. */
  barSpacing: number;
  /** Bars of empty space right of the last bar. */
  rightOffset: number;
  /** Plot width (px), excluding the price axis. */
  width: number;
}

/**
 * Reads `barSpacing()`, `rightOffset()` and `width()` once. Returns null when
 * any is unavailable or not a usable number.
 */
export function getTimeScaleGeometry(
  chart: TVActiveChart,
): TimeScaleGeometry | null {
  try {
    const ts = chart.getTimeScale();
    const barSpacing = ts.barSpacing?.();
    const rightOffset = ts.rightOffset?.() ?? 0;
    const width = ts.width?.();
    if (
      barSpacing === undefined ||
      width === undefined ||
      !(barSpacing > 0) ||
      !(width > 0) ||
      !Number.isFinite(rightOffset)
    ) {
      return null;
    }
    return { barSpacing, rightOffset, width };
  } catch {
    return null;
  }
}

/**
 * Center X (px from the plot's left edge) of bar `barIdx` in a series whose
 * last bar is `lastIndex`. TradingView lays bars out by index from the right
 * edge: `rightOffset` empty bars, then the last bar, and so on. May be < 0 or
 * > width when the bar is scrolled off screen.
 */
export function barIndexToX(
  geometry: TimeScaleGeometry,
  barIdx: number,
  lastIndex: number,
): number {
  const barsFromRightEdge = geometry.rightOffset + (lastIndex - barIdx) + 0.5;
  return geometry.width - barsFromRightEdge * geometry.barSpacing;
}

/**
 * Index of the bar whose period CONTAINS `tMs`: the last bar with
 * `time <= tMs` (OHLCV `time` is the bar open). -1 when there is no data, `tMs`
 * is not finite, or it is before the first loaded bar. Times past the last
 * bar map to the last (live) bar.
 */
export function containingBarIndex(
  data: readonly OHLCVBar[],
  tMs: number,
): number {
  if (!data.length || !Number.isFinite(tMs) || tMs < data[0].time) return -1;
  let lo = 0;
  let hi = data.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (data[mid].time <= tMs) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * Y (px from the main pane top) for `price`, honouring linear, log and
 * inverted price scales. Returns null when the pane, scale, range or height
 * is unavailable.
 */
export function priceToY(chart: TVActiveChart, price: number): number | null {
  if (!Number.isFinite(price)) return null;
  try {
    const pane = chart.getPanes?.()[0];
    const scale = pane?.getMainSourcePriceScale();
    const range = scale?.getVisiblePriceRange();
    const height = pane?.getHeight();
    if (!scale || !range || !height || height <= 0) return null;

    let lo = Math.min(range.from, range.to);
    let hi = Math.max(range.from, range.to);
    let p = price;
    if (scale.getMode?.() === PRICE_SCALE_MODE_LOG) {
      if (lo <= 0 || p <= 0) return null;
      lo = Math.log(lo);
      hi = Math.log(hi);
      p = Math.log(p);
    }
    if (!(hi > lo)) return height / 2;

    const fromTop = (hi - p) / (hi - lo);
    return (scale.isInverted?.() ? 1 - fromTop : fromTop) * height;
  } catch {
    return null;
  }
}
