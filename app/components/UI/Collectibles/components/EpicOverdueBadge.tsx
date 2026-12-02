import React from 'react';
import { Text } from 'react-native';
import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '../../../hooks/useFormatters';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { getEpicHuntGaugeStyle } from '../utils/epicHuntGauge';
import { CapsuleGlass } from '../../primitives/CapsuleGlass';
import { View } from '../../primitives/View';
import FireFillSvg from '../../../../images/fire-fill.svg';

interface Props {
  code: string;
  value: number;
  ratio: number;
}

export function EpicOverdueBadge({ code, value, ratio }: Props) {
  const { formatNumber } = useFormatters();
  const label = formatNumber(value, { signDisplay: 'exceptZero' });
  const { flameCount, color } = getEpicHuntGaugeStyle(ratio);

  return (
    <View
      accessible
      accessibilityLabel={strings('collectibles.epic_hunt.gauge_label', {
        value: label,
      })}
      testID={collectiblesTestIds.epicHuntGauge(code)}
    >
      <CapsuleGlass className="h-6 flex-row items-center gap-0.5 px-2">
        <Text style={{ color, fontSize: 12, fontWeight: '500', lineHeight: 20 }}>
          {label}
        </Text>
        {Array.from({ length: flameCount }, (_, i) => (
          <FireFillSvg key={i} width={12} height={12} color={color} />
        ))}
      </CapsuleGlass>
    </View>
  );
}
