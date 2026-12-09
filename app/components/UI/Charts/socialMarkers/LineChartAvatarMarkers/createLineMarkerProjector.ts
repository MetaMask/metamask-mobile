import type { TokenPrice } from '../../../../hooks/useTokenHistoricalPrices';
import type { LineMarkerProjector } from './groupLineAvatarMarkers';

/** d3 scale as injected by `react-native-svg-charts` into chart children. */
export type ChartScale = (value: number) => number;

/** Last index whose timestamp is <= `time` (prices sorted ascending). */
const floorIndex = (prices: readonly TokenPrice[], time: number): number => {
  let lo = 0;
  let hi = prices.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (Number(prices[mid][0]) <= time) lo = mid;
    else hi = mid - 1;
  }
  return lo;
};

/**
 * Builds a trade-time → chart-pixel projector for the line chart. The Y is the
 * line's price at that moment (linear interpolation between the two closest
 * points), so the face sits on the drawn line.
 *
 * `isTimeBased` must match the chart's x-axis: timestamps for 1H…1Y, point
 * indices for ALL (a fractional index is used between points). Trades before
 * the first point are off the chart (null); trades after the last point snap
 * to it, as realtime trades can be newer than the latest price sample.
 */
export function createLineMarkerProjector(
  prices: readonly TokenPrice[],
  x: ChartScale,
  y: ChartScale,
  isTimeBased: boolean,
): LineMarkerProjector {
  const lastIdx = prices.length - 1;
  if (lastIdx < 0) return () => null;
  const firstTs = Number(prices[0][0]);
  const lastTs = Number(prices[lastIdx][0]);

  return (time) => {
    if (!Number.isFinite(time) || time < firstTs) return null;
    if (time >= lastTs) {
      return { x: x(isTimeBased ? lastTs : lastIdx), y: y(prices[lastIdx][1]) };
    }
    const i = floorIndex(prices, time);
    const t0 = Number(prices[i][0]);
    const t1 = Number(prices[i + 1][0]);
    const fraction = t1 > t0 ? (time - t0) / (t1 - t0) : 0;
    const price = prices[i][1] + (prices[i + 1][1] - prices[i][1]) * fraction;
    return { x: x(isTimeBased ? time : i + fraction), y: y(price) };
  };
}
