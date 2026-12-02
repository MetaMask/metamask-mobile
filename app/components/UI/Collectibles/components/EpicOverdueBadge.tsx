import React from 'react';
import Svg, { Path } from 'react-native-svg';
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

const FIRE_COLOR = '#fa7000';
const FIRE_ICON_SIZE = 12;

function FireFill() {
  return (
    <Svg
      viewBox="0 0 256 256"
      width={FIRE_ICON_SIZE}
      height={FIRE_ICON_SIZE}
    >
      <Path
        d="M216,144a88,88,0,0,1-176,0c0-27.92,11-56.47,32.66-84.85a8,8,0,0,1,11.93-.89l24.12,23.41,22-60.41a8,8,0,0,1,12.63-3.41C165.21,36,216,84.55,216,144Z"
        fill={FIRE_COLOR}
      />
    </Svg>
  );
}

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
        <Text
          variant={TextVariant.BodyXs}
          fontWeight={FontWeight.Medium}
          color={color}
        >
          {label}
        </Text>
        {Array.from({ length: flameCount }, (_, i) => (
          <FireFill key={i} />
        ))}
      </CapsuleGlass>
    </View>
  );
}
