import React, { useEffect, useId, useMemo } from 'react';
import {
  Circle,
  ClipPath,
  Defs,
  G,
  Image as SvgImage,
  Rect,
  Text as SvgText,
} from 'react-native-svg';
import type { TokenPrice } from '../../../../hooks/useTokenHistoricalPrices';
import { useTheme } from '../../../../../util/theme';
import type { AvatarMarker } from '../../AdvancedChart/AdvancedChart.types';
import {
  LINE_AVATAR_RING_WIDTH,
  LINE_AVATAR_SIZE,
  LINE_COUNT_BADGE_CHAR_WIDTH,
  LINE_COUNT_BADGE_FONT_SIZE,
  LINE_COUNT_BADGE_MAX,
  LINE_COUNT_BADGE_OVERHANG_BOTTOM,
  LINE_COUNT_BADGE_OVERHANG_RIGHT,
  LINE_COUNT_BADGE_PADDING_X,
  LINE_COUNT_BADGE_SIZE,
} from '../constants';
import {
  groupLineAvatarMarkers,
  type LineAvatarMarkerGroup,
} from './groupLineAvatarMarkers';
import {
  createLineMarkerProjector,
  type ChartScale,
} from './createLineMarkerProjector';
import { LINE_CHART_AVATAR_MARKER_TEST_ID } from './LineChartAvatarMarkers.testIds';

/** Badge label: the trade count, capped at `99+`. */
export const lineCountLabel = (count: number): string =>
  count > LINE_COUNT_BADGE_MAX ? `${LINE_COUNT_BADGE_MAX}+` : String(count);

const initialOf = (name: string | undefined): string =>
  name?.trim()?.[0]?.toUpperCase() ?? '?';

export interface LineChartAvatarMarkersProps {
  /** Followed-trader trades (ms timestamps), as for the candlestick chart. */
  markers: readonly AvatarMarker[];
  /** Marker `avatarUrl` → resolved `data:` URI; missing keys show initials. */
  avatars: Readonly<Record<string, string>>;
  /** Must match the chart's x-axis: timestamps (true) or point indices. */
  isTimeBased: boolean;
  /** Receives the drawn groups so the chart can hit-test taps against them. */
  onGroupsChange: (groups: LineAvatarMarkerGroup[]) => void;
  /** Buy ring color (defaults to the theme success color). */
  successColor?: string;
  /** Sell ring color (defaults to the theme error color). */
  errorColor?: string;
  // Injected by `react-native-svg-charts` into every chart child.
  x?: ChartScale;
  y?: ChartScale;
  width?: number;
  data?: TokenPrice[];
}

/**
 * SVG decorator for `AreaChart` (react-native-svg-charts): draws followed
 * traders' trades as avatar faces on the line, matching the candlestick
 * overlay (26px face, buy/sell ring, count badge capped at 99+).
 *
 * Nearby trades are grouped by screen distance (see `groupLineAvatarMarkers`)
 * and each group shows its biggest trader. Touch is handled by the chart's
 * PanResponder (`pointerEvents="none"` here), which hit-tests the groups
 * reported through `onGroupsChange`.
 */
const LineChartAvatarMarkers = ({
  markers,
  avatars,
  isTimeBased,
  onGroupsChange,
  successColor,
  errorColor,
  x,
  y,
  width = 0,
  data,
}: LineChartAvatarMarkersProps) => {
  const { colors } = useTheme();
  const clipPrefix = useId().replace(/[^a-zA-Z0-9]/g, '');

  const groups = useMemo(() => {
    if (!x || !y || !data?.length) return [];
    const project = createLineMarkerProjector(data, x, y, isTimeBased);
    return groupLineAvatarMarkers(markers, project, width);
  }, [markers, data, x, y, width, isTimeBased]);

  useEffect(() => {
    onGroupsChange(groups);
  }, [groups, onGroupsChange]);

  useEffect(() => () => onGroupsChange([]), [onGroupsChange]);

  if (!groups.length) return null;

  const outer = LINE_AVATAR_SIZE / 2;
  const inner = outer - LINE_AVATAR_RING_WIDTH;

  return (
    <G pointerEvents="none">
      <Defs>
        {groups.map(({ top, cx, cy }) => (
          <ClipPath key={top.id} id={`${clipPrefix}-${top.id}`}>
            <Circle cx={cx} cy={cy} r={inner} />
          </ClipPath>
        ))}
      </Defs>
      {groups.map(({ top, cx, cy, ids }) => {
        const src = top.avatarUrl ? avatars[top.avatarUrl] : undefined;
        const label = ids.length > 1 ? lineCountLabel(ids.length) : null;
        const badgeWidth = label
          ? Math.max(
              LINE_COUNT_BADGE_SIZE,
              label.length * LINE_COUNT_BADGE_CHAR_WIDTH +
                LINE_COUNT_BADGE_PADDING_X * 2,
            )
          : 0;
        const badgeRight = cx + outer + LINE_COUNT_BADGE_OVERHANG_RIGHT;
        const badgeBottom = cy + outer + LINE_COUNT_BADGE_OVERHANG_BOTTOM;
        return (
          <G key={top.id} testID={LINE_CHART_AVATAR_MARKER_TEST_ID}>
            <Circle cx={cx} cy={cy} r={inner} fill={colors.primary.default} />
            {src ? (
              <SvgImage
                href={src}
                x={cx - inner}
                y={cy - inner}
                width={inner * 2}
                height={inner * 2}
                preserveAspectRatio="xMidYMid slice"
                clipPath={`url(#${clipPrefix}-${top.id})`}
              />
            ) : (
              <SvgText
                x={cx}
                y={cy}
                fill={colors.background.default}
                fontSize={Math.round(LINE_AVATAR_SIZE / 2.4)}
                fontFamily="Inter-SemiBold"
                fontWeight="600"
                textAnchor="middle"
                alignmentBaseline="central"
              >
                {initialOf(top.traderName)}
              </SvgText>
            )}
            <Circle
              cx={cx}
              cy={cy}
              r={outer - LINE_AVATAR_RING_WIDTH / 2}
              fill="none"
              stroke={
                top.intent === 'enter'
                  ? (successColor ?? colors.success.default)
                  : (errorColor ?? colors.error.default)
              }
              strokeWidth={LINE_AVATAR_RING_WIDTH}
            />
            {label && (
              <G>
                <Rect
                  x={badgeRight - badgeWidth + 0.5}
                  y={badgeBottom - LINE_COUNT_BADGE_SIZE + 0.5}
                  width={badgeWidth - 1}
                  height={LINE_COUNT_BADGE_SIZE - 1}
                  rx={(LINE_COUNT_BADGE_SIZE - 1) / 2}
                  fill={colors.background.default}
                  stroke={colors.border.default}
                  strokeWidth={1}
                />
                <SvgText
                  x={badgeRight - badgeWidth / 2}
                  y={badgeBottom - LINE_COUNT_BADGE_SIZE / 2}
                  fill={colors.text.default}
                  fontSize={LINE_COUNT_BADGE_FONT_SIZE}
                  fontFamily="Inter-Medium"
                  fontWeight="500"
                  textAnchor="middle"
                  alignmentBaseline="central"
                >
                  {label}
                </SvgText>
              </G>
            )}
          </G>
        );
      })}
    </G>
  );
};

export default LineChartAvatarMarkers;
