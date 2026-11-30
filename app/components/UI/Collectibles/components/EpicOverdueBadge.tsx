import React from 'react';
import {
  FontWeight,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { getFormatters } from '../../../hooks/useFormatters';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { CapsuleGlass } from '../../primitives/CapsuleGlass';
import { View } from '../../primitives/View';

function formatOverdue(value: number) {
  return getFormatters().formatNumber(value, { signDisplay: 'exceptZero' });
}

export function getEpicOverdueLabel(value: number) {
  return strings('collectibles.epic_hunt.gauge_label', {
    value: formatOverdue(value),
  });
}

interface Props {
  code: string;
  value: number;
}

export function EpicOverdueBadge({ code, value }: Props) {
  return (
    <View testID={collectiblesTestIds.epicHuntGauge(code)}>
      <CapsuleGlass className="h-6 px-2">
        <Text variant={TextVariant.BodyXs} fontWeight={FontWeight.Medium}>
          {formatOverdue(value)}
        </Text>
      </CapsuleGlass>
    </View>
  );
}
