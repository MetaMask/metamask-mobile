import React, { useMemo, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import {
  Box,
  FontWeight,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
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
/** Keeps the dashed target line above 3:1 contrast in both themes. */
const TARGET_LINE_OPACITY = 0.75;

const TONE_TEXT_COLOR: Record<UpDownChartTone, TextColor> = {
  success: TextColor.SuccessDefault,
  error: TextColor.ErrorDefault,
  neutral: TextColor.TextAlternative,
};

interface UpDownChartProps {
  /**
   * The live series (60-second average), oldest first. Keep the identity
   * while the data is the same (`useChartValues`): the chart is memoised
   * on it.
   */
  values: readonly number[];
  /** The price to beat; undefined while it is not set (no target line). */
  priceToBeat: number | undefined;
  /** The text of the pill on the target line. */
  deltaLabel: string | undefined;
  /**
   * A neutral note shown in place of the target pill when there is none:
   * why no line shows, or that the target is not set yet.
   */
  caption?: string;
  /** Which side of the target the price is on. */
  tone: UpDownChartTone;
  /**
   * The price is not live (delayed, paused or the round ended): the line,
   * the end dot and the pill go grey and the dot loses its halo.
   */
  isMuted?: boolean;
  /** No frame has arrived yet. */
  isLoading: boolean;
  /** What a screen reader says for the chart: the price against the target. */
  accessibilityLabel: string;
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
 * target line and the caption; with no points only the target line and the
 * caption show. For a screen reader it is one element with a label; the
 * drawing is hidden.
 */
const UpDownChartView = ({
  values,
  priceToBeat,
  deltaLabel,
  caption,
  tone,
  isMuted = false,
  isLoading,
  accessibilityLabel,
  testID,
}: UpDownChartProps) => {
  const tw = useTailwind();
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

  const shownTone = isMuted ? 'neutral' : tone;
  const lineColor = {
    success: colors.success.default,
    error: colors.error.default,
    neutral: colors.icon.alternative,
  }[shownTone];
  const { path, end, targetY } = geometry;
  const pillText = targetY !== undefined && deltaLabel ? deltaLabel : caption;
  const pillCenterY = targetY ?? UP_DOWN_CHART_HEIGHT / 2;
  const pillTop = Math.min(
    UP_DOWN_CHART_HEIGHT - TARGET_PILL_HEIGHT,
    Math.max(0, pillCenterY - TARGET_PILL_HEIGHT / 2),
  );
  const isDeltaPill = pillText === deltaLabel && deltaLabel !== undefined;

  const isSkeleton = isLoading && values.length === 0;

  // The frame is measured while the skeleton shows, so the first data draws
  // at once, with no blank frame.
  return (
    <Box
      testID={testID}
      onLayout={handleLayout}
      style={{ height: UP_DOWN_CHART_HEIGHT }}
      accessible
      accessibilityLabel={
        isSkeleton
          ? strings('predict_next.up_down.chart_loading_accessibility_label')
          : accessibilityLabel
      }
    >
      {isSkeleton ? (
        <Box testID={testID ? `${testID}-skeleton` : undefined}>
          <Skeleton height={UP_DOWN_CHART_HEIGHT} width="100%" />
        </Box>
      ) : null}
      {!isSkeleton && width > 0 ? (
        <>
          <Svg
            width={width}
            height={UP_DOWN_CHART_HEIGHT}
            style={tw.style('absolute')}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            {targetY === undefined ? null : (
              <Line
                x1={0}
                x2={width - CARD_INSET}
                y1={targetY}
                y2={targetY}
                stroke={colors.icon.alternative}
                strokeDasharray="3,4"
                strokeWidth={1}
                opacity={TARGET_LINE_OPACITY}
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
                {isMuted ? null : (
                  <Circle
                    cx={end.x}
                    cy={end.y}
                    r={END_HALO_RADIUS}
                    fill={lineColor}
                    opacity={0.2}
                  />
                )}
                <Circle
                  cx={end.x}
                  cy={end.y}
                  r={END_DOT_RADIUS}
                  fill={lineColor}
                />
              </>
            ) : null}
          </Svg>
          {pillText ? (
            <Box
              pointerEvents="none"
              className="absolute inset-x-0 mx-4 items-center"
              style={{ top: pillTop }}
            >
              <Box
                className="min-h-5 items-center justify-center rounded-full border border-muted bg-elevated1 px-2"
                testID={
                  testID
                    ? `${testID}-${isDeltaPill ? 'delta' : 'caption'}`
                    : undefined
                }
              >
                <Text
                  variant={TextVariant.BodyXs}
                  fontWeight={FontWeight.Regular}
                  color={
                    isDeltaPill
                      ? TONE_TEXT_COLOR[shownTone]
                      : TextColor.TextAlternative
                  }
                  numberOfLines={1}
                >
                  {pillText}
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
 * Memoised: it re-renders only when the series, the price to beat, the
 * texts, the tone or the loading and muted states change, not on the card's
 * other updates.
 */
export const UpDownChart = React.memo(UpDownChartView);
