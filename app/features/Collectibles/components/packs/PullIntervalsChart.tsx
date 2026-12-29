import React from 'react';
import { View } from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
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
const minBarHeight = 2;

export function PullIntervalsChart({
  intervals,
  currentCount,
  average,
}: Props) {
  const { style } = useTailwind();
  const aboveAverageBarStyle = style('flex-1 rounded-t bg-success-default');
  const belowAverageBarStyle = style('flex-1 rounded-t bg-icon-muted');

  const counts = intervals.map(({ pullCount }) => pullCount);
  const hasNow = currentCount != null;
  const maxCount = Math.max(average, currentCount ?? 0, ...counts, 1);

  const barHeight = (count: number) =>
    Math.max(
      (Math.max(count, 0) / maxCount) * (chartHeight - topInset),
      minBarHeight,
    );

  const averageBottom =
    (Math.max(average, 0) / maxCount) * (chartHeight - topInset);
  const nowHeight = hasNow ? barHeight(currentCount) : 0;

  return (
    <Box className="w-full">
      <Box
        accessible
        accessibilityRole="image"
        accessibilityLabel={strings(
          'collectibles.pack_detail.epic_hunt_chart_summary',
          {
            current: currentCount ?? 0,
            average,
          },
        )}
        className="relative w-full flex-row items-end gap-1"
        style={{ height: chartHeight }}
      >
        {counts.map((count, index) => (
          <View
            key={intervals[index].startPackId}
            style={[
              count >= average ? aboveAverageBarStyle : belowAverageBarStyle,
              { height: barHeight(count) },
            ]}
          />
        ))}

        {hasNow ? (
          <Box
            className="flex-1 rounded-t border border-dashed border-success-default bg-success-muted"
            style={{ height: nowHeight }}
          />
        ) : null}

        <Box
          pointerEvents="none"
          className="absolute inset-x-0 h-px overflow-hidden"
          style={{ bottom: averageBottom }}
        >
          <Box className="h-0.5 border border-dashed border-muted" />
        </Box>

        {hasNow ? (
          <Text
            variant={TextVariant.BodyXs}
            className="absolute right-0 text-success-default"
            style={{ bottom: nowHeight + 4 }}
          >
            {currentCount}
          </Text>
        ) : null}
      </Box>

      <Box className="mt-2 flex-row justify-between">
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
      </Box>
    </Box>
  );
}
