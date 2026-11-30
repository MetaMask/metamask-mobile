import React, { useMemo, useState } from 'react';
import { StyleSheet, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import {
  Box,
  FontWeight,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTheme } from '../../../../../util/theme';
import { buildWindowChart } from '../window';

export type UpDownChartTone = 'success' | 'error' | 'neutral';

export const UP_DOWN_CHART_HEIGHT = 72;
/** The card's side padding: the target line and the end dot stay inside it. */
const CARD_INSET = 16;
const PADDING_Y = 8;
const END_DOT_RADIUS = 4;
const END_HALO_RADIUS = 8;
const TARGET_PILL_HEIGHT = 20;

const styles = StyleSheet.create({
  layer: { position: 'absolute' },
});

const TONE_TEXT_COLOR: Record<UpDownChartTone, TextColor> = {
  success: TextColor.SuccessDefault,
  error: TextColor.ErrorDefault,
  neutral: TextColor.TextAlternative,
};

interface UpDownChartProps {
  /**
   * The live series (60-second average), oldest first. Keep the identity
   * while the data is the same (`usePointValues`): the chart is memoised
   * on it.
   */
  values: readonly number[];
  /** The price to beat; undefined while it is not set (no target line). */
  priceToBeat: number | undefined;
  /** The text of the pill on the target line. */
  deltaLabel: string | undefined;
  /** Which side of the target the price is on. */
  tone: UpDownChartTone;
  /** No frame has arrived yet. */
  isLoading: boolean;
  testID?: string;
}

/**
 * The live chart of an Up/Down card: a plain straight line over the points
 * (x by index, so it fills the width), a dashed target line at the price to
 * beat with the gap in a pill on it, and an end dot with a halo. The line and
 * the dot take the colour of the side of the target the price is on.
 *
 * It is static between series updates: the path is memoised from the series,
 * and nothing animates, so it adds no timer and no frame work of its own. A
 * series update is at most one per `LIVE_INDEX_FLUSH_INTERVAL_MS`.
 *
 * Gaps: loading shows a skeleton; no price to beat shows the line with no
 * target line and no pill; with no points only the target line shows.
 */
const UpDownChartView = ({
  values,
  priceToBeat,
  deltaLabel,
  tone,
  isLoading,
  testID,
}: UpDownChartProps) => {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const handleLayout = (event: LayoutChangeEvent) => {
    const next = Math.round(event.nativeEvent.layout.width);
    setWidth((current) => (current === next ? current : next));
  };

  const geometry = useMemo(
    () =>
      buildWindowChart({
        values,
        target: priceToBeat,
        width,
        height: UP_DOWN_CHART_HEIGHT,
        paddingY: PADDING_Y,
        paddingRight: CARD_INSET + END_HALO_RADIUS,
      }),
    [values, priceToBeat, width],
  );

  const lineColor = {
    success: colors.success.default,
    error: colors.error.default,
    neutral: colors.icon.alternative,
  }[tone];
  const { path, end, targetY } = geometry;
  const pillTop =
    targetY === undefined
      ? 0
      : Math.min(
          UP_DOWN_CHART_HEIGHT - TARGET_PILL_HEIGHT,
          Math.max(0, targetY - TARGET_PILL_HEIGHT / 2),
        );

  const isSkeleton = isLoading && values.length === 0;

  // The frame is measured while the skeleton shows, so the first data draws
  // at once, with no blank frame.
  return (
    <Box
      testID={testID}
      onLayout={handleLayout}
      style={{ height: UP_DOWN_CHART_HEIGHT }}
    >
      {isSkeleton ? (
        <Box testID={testID ? `${testID}-skeleton` : undefined}>
          <Skeleton height={UP_DOWN_CHART_HEIGHT} width="100%" />
        </Box>
      ) : null}
      {!isSkeleton && width > 0 ? (
        <>
          <Svg width={width} height={UP_DOWN_CHART_HEIGHT} style={styles.layer}>
            {targetY === undefined ? null : (
              <Line
                x1={0}
                x2={width - CARD_INSET}
                y1={targetY}
                y2={targetY}
                stroke={colors.icon.alternative}
                strokeDasharray="3,4"
                strokeWidth={1}
                opacity={0.5}
              />
            )}
            {path ? (
              <Path
                d={path}
                stroke={lineColor}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            ) : null}
            {end ? (
              <>
                <Circle
                  cx={end.x}
                  cy={end.y}
                  r={END_HALO_RADIUS}
                  fill={lineColor}
                  opacity={0.2}
                />
                <Circle
                  cx={end.x}
                  cy={end.y}
                  r={END_DOT_RADIUS}
                  fill={lineColor}
                />
              </>
            ) : null}
          </Svg>
          {targetY !== undefined && deltaLabel ? (
            <Box
              pointerEvents="none"
              twClassName="absolute inset-x-0 items-center"
              style={{ top: pillTop }}
            >
              <Box
                twClassName="h-5 items-center justify-center rounded-full border border-muted bg-default px-2"
                testID={testID ? `${testID}-delta` : undefined}
              >
                <Text
                  variant={TextVariant.BodyXs}
                  fontWeight={FontWeight.Regular}
                  color={TONE_TEXT_COLOR[tone]}
                >
                  {deltaLabel}
                </Text>
              </Box>
            </Box>
          ) : null}
        </>
      ) : null}
    </Box>
  );
};

/**
 * Memoised: it re-renders only when the series, the price to beat, the gap
 * text, the tone or the loading state changes, not on the card's other
 * updates.
 */
export const UpDownChart = React.memo(UpDownChartView);
