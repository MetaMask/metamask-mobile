import type { AvatarMarker } from '../AdvancedChart/AdvancedChart.types';

/** A chart time window in Unix ms. A missing bound is open-ended. */
export interface ChartTimeWindow {
  fromMs?: number;
  toMs?: number;
}

/**
 * The markers whose trade time falls inside `window` (inclusive).
 *
 * @param markers - Avatar markers (ms timestamps).
 * @param window - The time window the chart shows.
 * @returns The markers inside the window, in input order.
 */
export const filterMarkersInWindow = <T extends Pick<AvatarMarker, 'time'>>(
  markers: readonly T[],
  { fromMs, toMs }: ChartTimeWindow,
): T[] =>
  markers.filter(
    ({ time }) =>
      (fromMs === undefined || time >= fromMs) &&
      (toMs === undefined || time <= toMs),
  );

/**
 * Counts the markers whose trade time falls inside `window` (inclusive).
 *
 * @param markers - Avatar markers (ms timestamps).
 * @param window - The time window the chart shows.
 * @returns How many markers the window contains.
 */
export const countMarkersInWindow = (
  markers: readonly Pick<AvatarMarker, 'time'>[],
  window: ChartTimeWindow,
): number => filterMarkersInWindow(markers, window).length;
