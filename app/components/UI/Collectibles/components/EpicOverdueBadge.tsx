import React from 'react';
import {
  FontWeight,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { getFormatters, useFormatters } from '../../../hooks/useFormatters';
import { collectiblesTestIds } from '../Collectibles.testIds';
import {
  EpicHuntGaugeTier,
  getEpicHuntGaugeStyle,
} from '../utils/epicHuntGauge';
import { CapsuleGlass } from '../../primitives/CapsuleGlass';
import { View } from '../../primitives/View';
import { useTheme } from '../../../../util/theme';
import FireFillSvg from '../../../../images/fire-fill.svg';

export function getEpicOverdueLabel(value: number) {
  return strings('collectibles.epic_hunt.gauge_label', {
    value: getFormatters().formatNumber(value, { signDisplay: 'exceptZero' }),
  });
}

interface Props {
  code: string;
  value: number;
  ratio: number;
}

export function EpicOverdueBadge({ code, value, ratio }: Props) {
  const { formatNumber } = useFormatters();
  const { colors } = useTheme();
  const label = formatNumber(value, { signDisplay: 'exceptZero' });
  const { flameCount, tier } = getEpicHuntGaugeStyle(ratio);

  const color =
    tier === EpicHuntGaugeTier.WellOverdue
      ? colors.error.default
      : tier === EpicHuntGaugeTier.BelowAverage
        ? colors.success.default
        : colors.warning.default;

  return (
    <View
      accessible
      accessibilityLabel={strings('collectibles.epic_hunt.gauge_label', {
        value: label,
      })}
      testID={collectiblesTestIds.epicHuntGauge(code)}
    >
      <CapsuleGlass className="h-6 flex-row items-center gap-0.5 px-2">
        <Text
          variant={TextVariant.BodyXs}
          fontWeight={FontWeight.Medium}
          style={{ color }}
        >
          {label}
        </Text>
        {Array.from({ length: flameCount }, (_, i) => (
          <FireFillSvg
            key={i}
            width={12}
            height={12}
            color={color}
            name="fire-fill"
          />
        ))}
      </CapsuleGlass>
    </View>
  );
}
