import React, { useRef, useState } from 'react';
import { type LayoutChangeEvent } from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '#app/components/hooks/useFormatters';
import { Pressable } from '#app/components/UI/primitives/Pressable';
import { View } from '#app/components/UI/primitives/View';
import FireSvg from '#app/features/Collectibles/assets/fire.svg';
import { EpicHuntInfoSheet } from '#app/features/Collectibles/components/EpicHuntInfoSheet';
import type { SheetRef } from '#app/features/Collectibles/components/Sheet';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';
import { useCollectiblesPackTypeEpicIntervals } from '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesPackTypeEpicIntervals';
import { useCollectiblesPackTypeStats } from '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesPackTypeStats';
import { getAveragePullsPerEpic } from '#app/features/Collectibles/utils/epicOdds';
import { EpicIntervalsChart } from '#app/features/Collectibles/components/packs/EpicIntervalsChart';

interface Props {
  packType: string;
  /** Epic odds of the pack, used for the average until an interval completes. */
  epicOdds?: number;
  /** USD value of the last Epic card, when known. */
  lastEpicValueUsd?: number | null;
}

// Ongoing interval plus the last 20 completed ones.
const intervalsLimit = 21;
const completedIntervalsShown = 20;
const flameSize = 32;

function scaleStep(value: number) {
  if (value >= 100) {
    return 50;
  }
  return value >= 20 ? 10 : 5;
}

export function PackEpicHuntSection({
  packType,
  epicOdds,
  lastEpicValueUsd,
}: Props) {
  const tw = useTailwind();
  const { formatCurrency, formatNumber } = useFormatters();
  const infoSheetRef = useRef<SheetRef>(null);
  const [avgLabelWidth, setAvgLabelWidth] = useState(0);

  const { data: stats } = useCollectiblesPackTypeStats({ packType });
  const { data: intervalsData } = useCollectiblesPackTypeEpicIntervals({
    packType,
    limit: intervalsLimit,
  });

  function onAvgLabelLayout({ nativeEvent }: LayoutChangeEvent) {
    setAvgLabelWidth(nativeEvent.layout.width);
  }

  const items = intervalsData?.items ?? [];
  const ongoing = items.find(({ status }) => status === 'ongoing');
  const completed = items
    .filter(({ status }) => status === 'completed')
    .slice(0, completedIntervalsShown);

  const currentCount = stats?.pulledSinceLastEpic ?? ongoing?.pullCount ?? null;

  let average: number | undefined;
  if (completed.length) {
    const total = completed.reduce((sum, { pullCount }) => sum + pullCount, 0);
    average = Math.round(total / completed.length);
  } else if (epicOdds) {
    average = getAveragePullsPerEpic(epicOdds);
  }

  if (currentCount == null || !average) {
    return null;
  }

  const completedCounts = completed.map(({ pullCount }) => pullCount);
  const rawScaleMax = Math.max(3 * average, currentCount);
  const step = scaleStep(rawScaleMax);
  const scaleMax = Math.ceil(rawScaleMax / step) * step;
  const fillRatio = Math.min(currentCount / scaleMax, 1);
  const avgRatio = Math.min(average / scaleMax, 1);

  return (
    <View
      className="gap-4 px-4"
      testID={collectiblesTestIds.packDetailEpicHunt}
    >
      <Text variant={TextVariant.HeadingMd} accessibilityRole="header">
        {strings('collectibles.pack_detail.epic_hunt')}
      </Text>

      <View className="gap-1">
        <View className="flex-row items-center gap-2">
          <FireSvg
            width={flameSize}
            height={flameSize}
            color={tw.color('accent01-normal')}
            name="fire"
          />
          <Text variant={TextVariant.DisplayLg}>
            {formatNumber(currentCount)}
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityHint={strings('collectibles.epic_hunt.info')}
          className="self-start border-b border-dotted border-muted"
          hitSlop={8}
          onPress={() => infoSheetRef.current?.present()}
        >
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {strings('collectibles.pack_detail.epic_hunt_since')}
          </Text>
        </Pressable>
      </View>

      <View className="gap-2">
        <View className="h-2 justify-center">
          <View className="h-2 overflow-hidden rounded-full bg-background-muted">
            <View
              className="h-full rounded-full bg-success-default"
              style={{ width: `${fillRatio * 100}%` }}
            />
          </View>
          <View
            className="absolute -top-1 h-4 w-0.5 rounded-full bg-icon-default"
            style={{ left: `${avgRatio * 100}%` }}
          />
        </View>

        <View className="h-5">
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            className="absolute left-0"
          >
            {formatNumber(0)}
          </Text>
          <View
            className="absolute"
            onLayout={onAvgLabelLayout}
            style={{
              left: `${avgRatio * 100}%`,
              transform: [{ translateX: -avgLabelWidth / 2 }],
            }}
          >
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
            >
              {strings('collectibles.pack_detail.epic_hunt_average', {
                count: formatNumber(average),
              })}
            </Text>
          </View>
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            className="absolute right-0"
          >
            {formatNumber(scaleMax)}
          </Text>
        </View>
      </View>

      {completed.length ? (
        <View className="gap-3">
          <Text variant={TextVariant.HeadingSm}>
            {strings('collectibles.pack_detail.epic_hunt_chart_title', {
              count: completed.length,
            })}
          </Text>

          <EpicIntervalsChart
            intervals={[...completed].reverse()}
            currentCount={currentCount}
            average={average}
          />

          <View className="flex-row flex-wrap items-center gap-1">
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
            >
              {strings('collectibles.pack_detail.epic_hunt_shortest')}
            </Text>
            <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Bold}>
              {formatNumber(Math.min(...completedCounts))}
            </Text>
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
            >
              {'• ' + strings('collectibles.pack_detail.epic_hunt_longest')}
            </Text>
            <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Bold}>
              {formatNumber(Math.max(...completedCounts))}
            </Text>
            {lastEpicValueUsd != null ? (
              <>
                <Text
                  variant={TextVariant.BodyMd}
                  color={TextColor.TextAlternative}
                >
                  {'• ' + strings('collectibles.pack_detail.epic_hunt_last')}
                </Text>
                <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Bold}>
                  {formatCurrency(lastEpicValueUsd, 'USD', {
                    maximumFractionDigits: 0,
                  })}
                </Text>
              </>
            ) : null}
          </View>
        </View>
      ) : null}

      <EpicHuntInfoSheet ref={infoSheetRef} />
    </View>
  );
}
