import { useEffect, useRef } from 'react';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import type { AvatarMarker } from '../../AdvancedChart/AdvancedChart.types';
import {
  countMarkersInWindow,
  type ChartTimeWindow,
} from '../countMarkersInWindow';
import {
  definedTokenContext,
  type ChartSocialMarkersChartContext,
  type ChartSocialMarkersTokenContext,
  type ChartSocialMarkersViewedProperties,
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
  /** True once the chart and the followed positions have both loaded. */
  isReady: boolean;
  /** The time window the chart shows when it loads. */
  timeWindow: ChartTimeWindow;
  /** Chart mode and active timeframe; one check per distinct value. */
  context: ChartSocialMarkersChartContext;
  /** Chain and asset id of the chart's token. */
  token?: ChartSocialMarkersTokenContext;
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
  isReady,
  timeWindow,
  context,
  token,
}: UseChartSocialMarkersViewedOptions): void => {
  const analytics = useAnalytics();
  const checkedKeysRef = useRef(new Set<string>());
  const key = contextKey(context);
  const { fromMs, toMs } = timeWindow;
  const chainId = token?.chain_id;
  const assetId = token?.asset_id;

  useEffect(() => {
    // Off, offline or failed: nothing to report. Once page 1 lands, later
    // pages for an already-sent timeframe are ignored.
    if (!isReady || !hasLoadedMarkers || checkedKeysRef.current.has(key)) {
      return;
    }
    checkedKeysRef.current.add(key);

    const properties: ChartSocialMarkersViewedProperties = {
      ...definedTokenContext({ chain_id: chainId, asset_id: assetId }),
      ...context,
      marker_count: countMarkersInWindow(markers, { fromMs, toMs }),
      total_marker_count: totalMarkerCount,
    };
    analytics.trackEvent(
      analytics
        .createEventBuilder(MetaMetricsEvents.CHART_SOCIAL_MARKERS_VIEWED)
        .addProperties(properties)
        .build(),
    );
  }, [
    isReady,
    hasLoadedMarkers,
    totalMarkerCount,
    key,
    markers,
    fromMs,
    toMs,
    context,
    chainId,
    assetId,
    analytics,
  ]);
};
