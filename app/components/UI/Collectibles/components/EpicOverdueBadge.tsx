import React from 'react';
import {
  FontWeight,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '../../../hooks/useFormatters';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { getEpicHuntGaugeStyle } from '../utils/epicHuntGauge';
import { CapsuleGlass } from '../../primitives/CapsuleGlass';
import { View } from '../../primitives/View';

const FLAMES = ['', '🔥', '🔥🔥', '🔥🔥🔥'] as const;

interface Props {
  code: string;
  value: number;
  ratio: number;
}

export function EpicOverdueBadge({ code, value, ratio }: Props) {
  const { formatNumber } = useFormatters();
  const label = formatNumber(value, { signDisplay: 'exceptZero' });
  const { flameCount, color } = getEpicHuntGaugeStyle(ratio);
  const flames = FLAMES[flameCount];

  return (
    <View
      accessible
      accessibilityLabel={strings('collectibles.epic_hunt.gauge_label', {
        value: label,
      })}
      testID={collectiblesTestIds.epicHuntGauge(code)}
    >
      <CapsuleGlass className="h-6 px-2">
        <Text
          variant={TextVariant.BodyXs}
          fontWeight={FontWeight.Medium}
          color={color}
        >
          {flames ? `${label} ${flames}` : label}
        </Text>
      </CapsuleGlass>
    </View>
  );
}
