import React, { useMemo } from 'react';
import {
  Box,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../../locales/i18n';
import { LivelineChart } from '../../../../../Charts/LivelineChart';
import type { LivelinePoint } from '../../../../../Charts/LivelineChart/LivelineChart.types';
import {
  UP_DOWN_CHART_MIN_POINTS,
  getUpDownChartWindowSecs,
  getUpDownLivelineProps,
  type UpDownChartState,
} from './upDownModel';
import { UpDownStaticChart } from './UpDownStaticChart';
import { UpDownEventBodyTestIds } from './UpDownEventBody.testIds';

export interface UpDownLiveChartProps {
  state: UpDownChartState;
  /** The current window's series, oldest first. */
  data: LivelinePoint[];
  /** The newest value: the end of the line. */
  value: number | undefined;
  priceToBeat: number | undefined;
  startsAt: string;
  endsAt: string;
  color: string;
  height: number;
  /** LOW hardware: the static chart, with no animation loop. */
  isStatic: boolean;
}

/**
 * The full live chart of an Up/Down window: the shared LivelineChart, with
 * the look of the Polymarket Up/Down chart and a reference line at the price
 * to beat, over the current window only (no range chips).
 *
 * - Loading: a skeleton of the chart's size.
 * - Disconnected: the Polymarket connection message in the chart's place. The live watch goes on underneath, so the chart returns when data flows.
 * - Stale: the last data, paused, with a "delayed" note.
 * - Ended: the last data, paused. Nothing when there is no data.
 * - LOW hardware: the static chart in the card's look, so no animation loop runs.
 *
 * Memoised: the page re-renders on prices and Positions, and LivelineChart
 * serialises its props for the WebView on each render.
 */
export const UpDownLiveChart = React.memo(
  ({
    state,
    data,
    value,
    priceToBeat,
    startsAt,
    endsAt,
    color,
    height,
    isStatic,
  }: UpDownLiveChartProps) => {
    const newestTime = data.length > 0 ? data[data.length - 1].time : undefined;
    const windowSecs = getUpDownChartWindowSecs(startsAt, endsAt, newestTime);
    const lineValue =
      value ?? (data.length > 0 ? data[data.length - 1].value : undefined);
    const isPaused = state !== 'live';
    const targetLabel = strings('predict_next.up_down.chart_target');
    const chartProps = useMemo(
      () =>
        isStatic || lineValue === undefined
          ? undefined
          : getUpDownLivelineProps({
              data,
              value: lineValue,
              priceToBeat,
              windowSecs,
              color,
              height,
              isPaused,
              targetLabel,
            }),
      [
        color,
        data,
        height,
        isPaused,
        isStatic,
        lineValue,
        priceToBeat,
        targetLabel,
        windowSecs,
      ],
    );

    if (state === 'empty') {
      return null;
    }

    if (state === 'loading') {
      return (
        <Box
          accessible
          accessibilityLabel={strings(
            'predict_next.up_down.chart_loading_accessibility_label',
          )}
          testID={UpDownEventBodyTestIds.CHART_SKELETON}
        >
          <Skeleton height={height} width="100%" />
        </Box>
      );
    }

    if (state === 'paused' && data.length < UP_DOWN_CHART_MIN_POINTS) {
      return (
        <Box
          style={{ height }}
          className="items-center justify-center px-8"
          testID={UpDownEventBodyTestIds.CHART_PAUSED}
        >
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {strings('predict_next.up_down.chart_paused')}
          </Text>
        </Box>
      );
    }

    if (
      state === 'disconnected' ||
      (!isStatic && chartProps === undefined) ||
      (isStatic && lineValue === undefined)
    ) {
      return (
        <Box
          style={{ height }}
          className="items-center justify-center gap-2 px-8"
          testID={UpDownEventBodyTestIds.CHART_DISCONNECTED}
        >
          <Icon
            name={IconName.WifiOff}
            size={IconSize.Xl}
            color={IconColor.IconMuted}
          />
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {strings('predict_next.up_down.chart_disconnected')}
          </Text>
        </Box>
      );
    }

    return (
      <Box testID={UpDownEventBodyTestIds.CHART}>
        {state === 'stale' ? (
          <Text
            variant={TextVariant.BodyXs}
            color={TextColor.TextAlternative}
            testID={UpDownEventBodyTestIds.CHART_STALE}
          >
            {strings('predict_next.up_down.chart_stale')}
          </Text>
        ) : null}
        {isStatic ? (
          <UpDownStaticChart
            data={data}
            value={lineValue}
            priceToBeat={priceToBeat}
            color={color}
            height={height}
            testID={UpDownEventBodyTestIds.CHART_STATIC}
          />
        ) : chartProps ? (
          // The chart's WebView would take the swipe: let the page scroll.
          <Box testID={UpDownEventBodyTestIds.CHART_LIVE} pointerEvents="none">
            <LivelineChart height={height} {...chartProps} />
          </Box>
        ) : null}
      </Box>
    );
  },
);
