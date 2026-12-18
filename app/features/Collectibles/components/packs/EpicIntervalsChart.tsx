import React, { useState } from 'react';
import { type LayoutChangeEvent } from 'react-native';
import Svg, { G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { View } from '#app/components/UI/primitives/View';
import type { CollectiblesEpicInterval } from '#app/features/Collectibles/services/clients/CollectiblesApi.types';

interface Props {
  /** Completed intervals, oldest first. */
  intervals: CollectiblesEpicInterval[];
  /** Packs opened since the last Epic; drawn as the trailing "Now" bar. */
  currentCount: number | null;
  average: number;
}

const chartHeight = 150;
const topInset = 20;
const barRadius = 4;
const barGapRatio = 0.45;
const labelFontSize = 12;

/** Bar with rounded top corners and a square bottom. */
function barPath(x: number, y: number, width: number, height: number) {
  const radius = Math.min(barRadius, width / 2, height);
  const bottom = y + height;
  return [
    'M',
    x,
    bottom,
    'L',
    x,
    y + radius,
    'Q',
    x,
    y,
    x + radius,
    y,
    'L',
    x + width - radius,
    y,
    'Q',
    x + width,
    y,
    x + width,
    y + radius,
    'L',
    x + width,
    bottom,
    'Z',
  ].join(' ');
}

export function EpicIntervalsChart({
  intervals,
  currentCount,
  average,
}: Props) {
  const tw = useTailwind();
  const [width, setWidth] = useState(0);

  function onLayout({ nativeEvent }: LayoutChangeEvent) {
    setWidth(nativeEvent.layout.width);
  }

  const counts = intervals.map(({ pullCount }) => pullCount);
  const hasNow = currentCount != null;
  const slotCount = counts.length + (hasNow ? 1 : 0);
  const maxCount = Math.max(average, currentCount ?? 0, ...counts, 1);

  const slotWidth = slotCount ? width / slotCount : 0;
  const barWidth = slotWidth / (1 + barGapRatio);
  const barOffset = (slotWidth - barWidth) / 2;

  function barHeight(count: number) {
    return (Math.max(count, 0) / maxCount) * (chartHeight - topInset);
  }

  const averageY = chartHeight - barHeight(average);
  const lime = tw.color('success-default');
  const mutedBar = tw.color('icon-muted');
  const nowX = counts.length * slotWidth + barOffset;
  const nowY = chartHeight - barHeight(currentCount ?? 0);

  return (
    <View className="w-full">
      <View onLayout={onLayout} className="w-full">
        {width > 0 && slotCount > 0 ? (
          <Svg width={width} height={chartHeight}>
            {counts.map((count, index) => {
              const height = Math.max(barHeight(count), 2);
              return (
                <Path
                  key={intervals[index].startPackId}
                  d={barPath(
                    index * slotWidth + barOffset,
                    chartHeight - height,
                    barWidth,
                    height,
                  )}
                  fill={count >= average ? lime : mutedBar}
                />
              );
            })}

            <Line
              x1={0}
              x2={width}
              y1={averageY}
              y2={averageY}
              stroke={tw.color('text-alternative')}
              strokeWidth={1}
              strokeDasharray="2 3"
            />

            {hasNow ? (
              <G>
                <Rect
                  x={nowX}
                  y={nowY}
                  width={barWidth}
                  height={Math.max(chartHeight - nowY, 2)}
                  rx={barRadius}
                  fill={tw.color('success-muted')}
                  stroke={lime}
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                <SvgText
                  x={nowX + barWidth / 2}
                  y={Math.max(nowY - 6, labelFontSize)}
                  fill={lime}
                  fontSize={labelFontSize}
                  textAnchor="middle"
                >
                  {currentCount}
                </SvgText>
              </G>
            ) : null}
          </Svg>
        ) : (
          <View style={{ height: chartHeight }} />
        )}
      </View>

      <View className="mt-2 flex-row justify-between">
        <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
          {strings('collectibles.pack_detail.epic_hunt_chart_start', {
            count: intervals.length,
          })}
        </Text>
        {hasNow ? (
          <Text variant={TextVariant.BodySm}>
            {strings('collectibles.pack_detail.epic_hunt_chart_now')}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
