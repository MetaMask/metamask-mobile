import React, { useState } from 'react';
import { type LayoutChangeEvent } from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '#app/components/hooks/useFormatters';
import { InlineInfo } from '#app/components/UI/InlineInfo/InlineInfo';
import FireSvg from '#app/features/Collectibles/assets/fire.svg';
import { EpicHuntInfoContent } from '#app/features/Collectibles/components/EpicHuntInfoContent';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';
import { useCollectiblesPacks } from '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesPacks';
import { useCollectiblesPackTypeEpicIntervals } from '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesPackTypeEpicIntervals';
import { useCollectiblesPackTypeStats } from '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesPackTypeStats';
import { usePackType } from '#app/features/Collectibles/hooks/collectibles-api/usePackType';
import { usdFromBaseUnits } from '#app/features/Collectibles/providers/pack-partner/utils/format';
import { getAveragePullsPerEpic } from '#app/features/Collectibles/utils/epicOdds';
import { openingsFrom } from '#app/features/Collectibles/utils/packOpenings';
import { PullIntervalsChart } from '#app/features/Collectibles/components/packs/PullIntervalsChart';

interface Props {
  packType: string;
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

export function PullIntervalsSection({ packType }: Props) {
  const tw = useTailwind();
  const { formatCurrency, formatNumber } = useFormatters();
  const [avgLabelWidth, setAvgLabelWidth] = useState(0);

  const { data: packDetails } = usePackType(packType);
  const { data: stats } = useCollectiblesPackTypeStats({ packType });
  const { data: intervalsData } = useCollectiblesPackTypeEpicIntervals({
    packType,
    limit: intervalsLimit,
  });
  const { data: lastEpicData } = useCollectiblesPacks({
    packType,
    rarity: 'epic',
    sort: 'openedAt',
    order: 'desc',
    limit: 1,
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
  } else if (packDetails?.odds.epic) {
    average = getAveragePullsPerEpic(packDetails.odds.epic);
  }

  if (currentCount == null || average === undefined) {
    return null;
  }

  const lastEpicInsuredValue = openingsFrom(lastEpicData)[0]?.card.insuredValue;
  const lastEpicValueUsd =
    lastEpicInsuredValue != null
      ? usdFromBaseUnits(lastEpicInsuredValue)
      : null;

  const completedCounts = completed.map(({ pullCount }) => pullCount);
  const rawScaleMax = Math.max(3 * average, currentCount, 1);
  const step = scaleStep(rawScaleMax);
  const scaleMax = Math.ceil(rawScaleMax / step) * step;
  const fillRatio = Math.min(currentCount / scaleMax, 1);
  const avgRatio = Math.min(average / scaleMax, 1);

  return (
    <Box className="gap-4 px-4" testID={collectiblesTestIds.packDetailEpicHunt}>
      <Text variant={TextVariant.HeadingMd} accessibilityRole="header">
        {strings('collectibles.pack_detail.epic_hunt')}
      </Text>

      <Box className="items-start gap-1">
        <Box className="flex-row items-center gap-2">
          <FireSvg
            width={flameSize}
            height={flameSize}
            color={tw.color('accent01-normal')}
            name="fire"
          />
          <Text variant={TextVariant.DisplayLg}>
            {formatNumber(currentCount)}
          </Text>
        </Box>

        <InlineInfo
          title={strings('collectibles.epic_hunt.how_it_works')}
          ctaLabel={strings('collectibles.epic_hunt.got_it')}
          content={<EpicHuntInfoContent />}
        >
          {strings('collectibles.pack_detail.epic_hunt_since')}
        </InlineInfo>
      </Box>

      <Box className="gap-2">
        <Box
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={strings(
            'collectibles.pack_detail.epic_hunt_since',
          )}
          accessibilityValue={{
            min: 0,
            max: scaleMax,
            now: currentCount,
          }}
          className="h-2 justify-center"
        >
          <Box className="h-2 overflow-hidden rounded-full bg-background-muted">
            <Box
              className="h-full rounded-full bg-success-default"
              style={{ width: `${fillRatio * 100}%` }}
            />
          </Box>
          <Box
            className="absolute -top-1 h-4 w-0.5 rounded-full bg-icon-default"
            style={{ left: `${avgRatio * 100}%` }}
          />
        </Box>

        <Box className="min-h-5 flex-row justify-between">
          <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
            {formatNumber(0)}
          </Text>
          <Box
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
          </Box>
          <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
            {formatNumber(scaleMax)}
          </Text>
        </Box>
      </Box>

      {completed.length ? (
        <Box className="gap-3">
          <Text variant={TextVariant.HeadingSm} accessibilityRole="header">
            {strings('collectibles.pack_detail.epic_hunt_chart_title', {
              count: completed.length,
            })}
          </Text>

          <PullIntervalsChart
            intervals={[...completed].reverse()}
            currentCount={currentCount}
            average={average}
          />

          <Box className="flex-row flex-wrap items-center gap-1">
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
          </Box>
        </Box>
      ) : null}
    </Box>
  );
}
