import React, { useMemo } from 'react';
import { useNetworkTier } from '../../../../../../../hooks/useNetworkTier';
import {
  useLiveIndexSeries,
  useLiveWindowAllowed,
  type PredictEventLiveWindow,
} from '../../../../events/window';
import type { PredictEvent } from '../../../../types';
import {
  getCoinAccentColor,
  getSettledPrice,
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
    const series = useLiveIndexSeries(event.venueId, event.id, {
      enabled: isWatchAllowed && !isEndedOnOpen && !isResolved,
      // A window that has not opened has no series yet. Wait for its open
      // time instead of counting "no live data" answers as errors.
      opensAt: startsAt,
    });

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
    const summaryPrice = isOver
      ? getSettledPrice(windowInfo.settledPrice, series.latest)
      : series.latest?.average60s;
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
          value={parseWindowNumber(series.latest?.average60s)}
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
