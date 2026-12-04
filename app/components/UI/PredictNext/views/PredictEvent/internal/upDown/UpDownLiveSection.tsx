import React, { useEffect, useMemo, useState } from 'react';
import { useNetworkTier } from '../../../../../../../hooks/useNetworkTier';
import {
  useLiveIndexSeries,
  useLiveWindowAllowed,
  type PredictEventLiveWindow,
} from '../../../../events/window';
import type { PredictEvent } from '../../../../types';
import {
  getCoinAccentColor,
  getUpDownChartState,
  parseWindowNumber,
  toLivelinePoints,
} from './upDownModel';
import { UpDownLiveChart } from './UpDownLiveChart';
import { UpDownPriceSummary } from './UpDownPriceSummary';

export interface UpDownLiveSectionProps {
  event: Pick<PredictEvent, 'id' | 'venueId'>;
  liveWindow: PredictEventLiveWindow;
  /** The window is over (the close time passed, or the Market stopped). */
  isOver: boolean;
  /** The Market has a result: release any live watch while keeping the last data. */
  isResolved: boolean;
  /** The window was already over when the screen opened: hold no watch. */
  isEndedOnOpen: boolean;
  chartHeight: number;
  isStaticChart: boolean;
}

/**
 * The part of the page that follows the live series: the two prices and the
 * chart. It owns the series hook, so a flush (up to 4 a second) re-renders
 * only these two children, not the positions or the buy bar.
 */
export const UpDownLiveSection = React.memo(
  ({
    event,
    liveWindow,
    isOver,
    isResolved,
    isEndedOnOpen,
    chartHeight,
    isStaticChart,
  }: UpDownLiveSectionProps) => {
    const { window: windowInfo, startsAt, endsAt } = liveWindow;
    const networkTier = useNetworkTier();
    const isWatchAllowed = useLiveWindowAllowed();
    // Once the series is final the server has released the window. A watch
    // started again (focus came back, or the network returned) gets no frames
    // and would drop the points held here.
    const [hasSeriesEnded, setHasSeriesEnded] = useState(false);
    const series = useLiveIndexSeries(event.venueId, event.id, {
      enabled:
        isWatchAllowed && !isEndedOnOpen && !isResolved && !hasSeriesEnded,
      // A window that has not opened has no series yet. Wait for its open
      // time instead of counting "no live data" answers as errors.
      opensAt: startsAt,
    });

    useEffect(() => {
      if (series.status === 'final') {
        setHasSeriesEnded(true);
      }
    }, [series.status]);

    const data = useMemo(
      () => toLivelinePoints(series.points),
      [series.points],
    );
    const chartState = isEndedOnOpen
      ? 'empty'
      : getUpDownChartState({
          isWatchAllowed,
          isOffline: networkTier === 'NONE',
          status: series.status,
          pointCount: data.length,
          isOver,
        });
    // After the close only Kalshi's settled price is the Final price: the
    // series' own settlement average can disagree with the result.
    const summaryPrice = isOver
      ? (windowInfo.settledPrice ?? undefined)
      : series.latest?.average60s;
    const chartValue = isOver
      ? (parseWindowNumber(windowInfo.settledPrice) ??
        data[data.length - 1]?.value)
      : parseWindowNumber(series.latest?.average60s);
    const accentColor = getCoinAccentColor(windowInfo.coin);

    return (
      <>
        <UpDownPriceSummary
          window={windowInfo}
          price={summaryPrice}
          isOver={isOver}
          isPriceLoading={!isOver && chartState === 'loading'}
          accentColor={accentColor}
        />
        <UpDownLiveChart
          state={chartState}
          data={data}
          value={chartValue}
          priceToBeat={parseWindowNumber(windowInfo.priceToBeat)}
          startsAt={startsAt}
          endsAt={endsAt}
          color={accentColor}
          height={chartHeight}
          isStatic={isStaticChart}
        />
      </>
    );
  },
);
