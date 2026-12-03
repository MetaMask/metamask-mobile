import { useEffect, useRef } from 'react';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import type { AvatarMarker } from '../../AdvancedChart/AdvancedChart.types';
import {
  filterMarkersInWindow,
  type ChartTimeWindow,
} from '../countMarkersInWindow';
import type {
  CandleAvatarMarkerEntry,
  CandleAvatarMarkerLookup,
} from '../mapFollowingPositionsToCandleAvatarMarkers';
import {
  summarizeMarkerEntries,
  type ChartSocialMarkersChartContext,
} from './chartSocialMarkersEvents';

export interface UseChartSocialMarkersViewedOptions {
  /** Markers the chart can draw for the token (ms timestamps). */
  markers: readonly AvatarMarker[];
  /** Every trade the API returned for the token, any time. */
  totalMarkerCount: number;
  /**
   * True once the positions loaded (even with no trades). Nothing is sent
   * when markers are off or the request failed.
   */
  hasLoadedMarkers: boolean;
  /** Marker id to its trade, for the trader and buy / sell counts. */
  byId: CandleAvatarMarkerLookup;
  /** True once the chart and the followed positions have both loaded. */
  isReady: boolean;
  /** The time window the chart shows when it loads. */
  timeWindow: ChartTimeWindow;
  /** Chart mode and active timeframe; one check per distinct value. */
  context: ChartSocialMarkersChartContext;
}

const contextKey = ({
  chart_type: chartType,
  chart_timeframe: timeframe,
  chart_granularity: granularity,
}: ChartSocialMarkersChartContext): string =>
  `${chartType}|${timeframe ?? ''}|${granularity ?? ''}`;

/**
 * Sends Chart Social Markers Viewed with the followed-trader trades in the
 * chart's load window: on first load and after each chart type or timeframe
 * switch. Each chart type + timeframe is sent once per mount (the token
 * details visit), as soon as it is ready, even when no trade is in the window:
 * `marker_count` 0 with `total_marker_count` > 0 means the trades fall outside
 * this timeframe, both 0 means the API returned none. Markers that arrive
 * later, and scroll-back or zoom, are ignored.
 *
 * @param options - Markers, readiness, load window and chart context.
 */
export const useChartSocialMarkersViewed = ({
  markers,
  totalMarkerCount,
  hasLoadedMarkers,
  byId,
  isReady,
  timeWindow,
  context,
}: UseChartSocialMarkersViewedOptions): void => {
  const analytics = useAnalytics();
  const checkedKeysRef = useRef(new Set<string>());
  const key = contextKey(context);
  const { fromMs, toMs } = timeWindow;

  useEffect(() => {
    // Off, offline or failed: nothing to report. Once page 1 lands, later
    // pages for an already-sent timeframe are ignored.
    if (!isReady || !hasLoadedMarkers || checkedKeysRef.current.has(key)) {
      return;
    }
    checkedKeysRef.current.add(key);

    const entries = filterMarkersInWindow(markers, { fromMs, toMs })
      .map(({ id }) => byId[id])
      .filter((entry): entry is CandleAvatarMarkerEntry => Boolean(entry));

    analytics.trackEvent(
      analytics
        .createEventBuilder(MetaMetricsEvents.CHART_SOCIAL_MARKERS_VIEWED)
        .addProperties({
          ...context,
          ...summarizeMarkerEntries(entries),
          total_marker_count: totalMarkerCount,
        })
        .build(),
    );
  }, [
    isReady,
    hasLoadedMarkers,
    totalMarkerCount,
    key,
    markers,
    byId,
    fromMs,
    toMs,
    context,
    analytics,
  ]);
};
