// Builds the CHART_LAYOUT_SETTLED payload: the time span of the bars on
// screen once the chart has laid out.
//
// CHART_LAYOUT_SETTLED only fires on widget ready and after a full OHLCV load
// (first load, series switch), never on pan or pinch, so RN gets the span the
// user sees on load and ignores later scrolls.

import { getOhlcvData, getWidget } from '../core/state';
import {
  chartRawTimeToUnixMs,
  getApproxBarDurationSec,
} from '../core/timeUtils';
import type { ChartLayoutSettledPayload } from '../messages/contract';

/**
 * Reads the first and last bars on screen from TradingView
 * (`getVisibleBarsRange`, bar open times in Unix seconds, without the empty
 * right offset).
 *
 * `visibleToMs` is the end of the last visible bar (its open time plus one bar
 * duration, minus 1 ms), so trades inside the live candle are counted.
 *
 * @returns The visible span in Unix ms, or `{}` when it can't be read.
 */
export function buildLayoutSettledPayload(): ChartLayoutSettledPayload {
  try {
    const chart = getWidget()?.activeChart();
    const range = chart?.getVisibleBarsRange?.();
    if (!range) return {};
    const fromMs = chartRawTimeToUnixMs(range.from);
    const lastBarOpenMs = chartRawTimeToUnixMs(range.to);
    if (fromMs === null || lastBarOpenMs === null || lastBarOpenMs < fromMs) {
      return {};
    }
    const barDurationMs = getApproxBarDurationSec(getOhlcvData()) * 1000;
    return {
      visibleFromMs: fromMs,
      visibleToMs: lastBarOpenMs + barDurationMs - 1,
    };
  } catch {
    // Chart not ready or the range is not available yet.
    return {};
  }
}
