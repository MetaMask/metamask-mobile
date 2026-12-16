import React from 'react';
import {
  Box,
  FontWeight,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useFormatters } from '../../../hooks/useFormatters';
import FireSvg from '../assets/fire.svg';
import { flameColors } from '#app/components/UI/Collectibles/Collectibles.constants';

type Intensity = keyof typeof flameColors | 'default' | 'muted';

const gaugeRatioTolerance = 1e-9;
const compactIconSize = 12;
const regularIconSize = 16;

interface FlameDisplay {
  intensity: Intensity;
  showFlame: boolean;
}

function getFlameValues(
  score: number,
  thresholds: readonly number[],
): FlameDisplay {
  if (thresholds.length === 1) {
    const showFlame = score >= thresholds[0];
    return {
      intensity: showFlame ? 'warm' : 'default',
      showFlame,
    };
  }

  const low = thresholds[0];
  const high = thresholds[thresholds.length - 1];
  const atAverageGauge = Math.abs(score - low) < gaugeRatioTolerance;

  if (atAverageGauge) {
    return {
      intensity: 'warm',
      showFlame: true,
    };
  }
  if (score < low) {
    return {
      intensity: 'muted',
      showFlame: false,
    };
  }
  if (score >= high) {
    return {
      intensity: 'blazing',
      showFlame: true,
    };
  }
  if (thresholds.length > 2 && score >= thresholds[1]) {
    return {
      intensity: 'hot',
      showFlame: true,
    };
  }
  return {
    intensity: 'warm',
    showFlame: true,
  };
}

function getColorClass(intensity: Intensity) {
  switch (intensity) {
    case 'muted':
      return 'text-text-alternative';
    default:
      return 'text-text-default';
  }
}

function getFlameColor(intensity: Intensity) {
  switch (intensity) {
    case 'warm':
    case 'hot':
    case 'blazing':
      return flameColors[intensity];
    default:
      return undefined;
  }
}

interface Props {
  value: number;
  displayText?: string;
  thresholds: readonly number[];
  compact?: boolean;
  testID?: string;
  accessibilityLabel?: (formattedValue: string) => string;
}

export function FlameCounter({
  value,
  displayText,
  thresholds,
  compact,
  testID,
  accessibilityLabel,
}: Props) {
  const { intensity, showFlame } = getFlameValues(value, thresholds);
  const iconSize = compact ? compactIconSize : regularIconSize;
  const textVariant = compact ? TextVariant.BodyXs : TextVariant.BodySm;
  const tw = useTailwind();
  const { formatNumber } = useFormatters();
  const label = displayText ?? formatNumber(value);
  const colorClass = getColorClass(intensity);
  const flameColor = getFlameColor(intensity);
  const color = flameColor ?? tw.color(colorClass);
  const spokenLabel = accessibilityLabel?.(label);

  return (
    <Box
      className="flex-row items-center gap-0.5"
      accessible={Boolean(spokenLabel)}
      accessibilityLabel={spokenLabel}
    >
      {showFlame && color && (
        <FireSvg
          width={iconSize}
          height={iconSize}
          color={color}
          name="fire"
          testID={testID}
        />
      )}

      <Text
        variant={textVariant}
        fontWeight={FontWeight.Medium}
        className={colorClass}
        style={flameColor ? { color: flameColor } : undefined}
      >
        {label}
      </Text>
    </Box>
  );
}
