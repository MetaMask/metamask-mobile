import React from 'react';
import { KeyValueRow, Text } from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { View } from '#app/components/UI/primitives/View';
import { useFormatters } from '#app/components/hooks/useFormatters';
import { gaugeRatioThresholds } from '#app/features/Collectibles/Collectibles.constants';
import { FlameCounter } from '#app/features/Collectibles/components/FlameCounter';
import { getAveragePullsPerEpic } from '#app/features/Collectibles/utils/epicOdds';

const exampleAveragePulls = getAveragePullsPerEpic(0.01);

const examples = [
  { label: strings('collectibles.epic_hunt.below_average'), value: -6 },
  { label: strings('collectibles.epic_hunt.at_average'), value: 0 },
  { label: strings('collectibles.epic_hunt.just_past_average'), value: 1 },
  { label: strings('collectibles.epic_hunt.well_past_average'), value: 6 },
  { label: strings('collectibles.epic_hunt.far_past_average'), value: 50 },
];

export function PackOddsContent() {
  const { formatNumber } = useFormatters();

  return (
    <View className="gap-4">
      <Text>{strings('collectibles.epic_hunt.info_ranking')}</Text>

      <Text className="text-alternative">
        {strings('collectibles.epic_hunt.info_independent')}
      </Text>

      <View>
        {examples.map(({ label, value }) => (
          <KeyValueRow
            key={label}
            className="px-0"
            keyLabel={label}
            value={
              <FlameCounter
                value={(exampleAveragePulls + value) / exampleAveragePulls}
                displayText={formatNumber(value, {
                  signDisplay: 'exceptZero',
                })}
                thresholds={gaugeRatioThresholds}
              />
            }
          />
        ))}
      </View>
    </View>
  );
}
