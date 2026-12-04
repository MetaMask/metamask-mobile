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

type FlameCounterIntensity = 'warning' | 'error' | 'default' | 'muted';

const gaugeRatioTolerance = 1e-9;

interface FlameDisplay {
  intensity: FlameCounterIntensity;
  showFlame: boolean;
}

function resolveFlameDisplay(
  score: number,
  thresholds: readonly number[],
): FlameDisplay {
  if (thresholds.length === 1) {
    const showFlame = score >= thresholds[0];
    return {
      intensity: showFlame ? 'warning' : 'default',
      showFlame,
    };
  }

  const low = thresholds[0];
  const high = thresholds[thresholds.length - 1];
  const atAverageGauge = Math.abs(score - low) < gaugeRatioTolerance;

  if (atAverageGauge) {
    return {
      intensity: 'warning',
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
      intensity: 'error',
      showFlame: true,
    };
  }
  return {
    intensity: 'warning',
    showFlame: true,
  };
}

const compactIconSize = 12;
const regularIconSize = 16;

interface Props {
  value: number;
  display?: string;
  thresholds: readonly number[];
  compact?: boolean;
  testID?: string;
  accessibilityLabel?: (formattedValue: string) => string;
}

function intensityColorClass(intensity: FlameCounterIntensity) {
  switch (intensity) {
    case 'muted':
      return 'text-text-alternative';
    case 'warning':
      return 'text-warning-default';
    case 'error':
      return 'text-error-default';
    default:
      return 'text-text-default';
  }
}

export function FlameCounter({
  value,
  display,
  thresholds,
  compact,
  testID,
  accessibilityLabel,
}: Props) {
  const { intensity, showFlame } = resolveFlameDisplay(value, thresholds);
  const iconSize = compact ? compactIconSize : regularIconSize;
  const textVariant = compact ? TextVariant.BodyXs : TextVariant.BodySm;
  const tw = useTailwind();
  const { formatNumber } = useFormatters();
  const displayText = display ?? formatNumber(value);
  const colorClass = intensityColorClass(intensity);
  const color = tw.color(colorClass);
  const spokenLabel = accessibilityLabel?.(displayText);

  return (
    <Box
      className="flex-row items-center gap-0.5"
      accessible={Boolean(spokenLabel)}
      accessibilityLabel={spokenLabel}
    >
      <Text
        variant={textVariant}
        fontWeight={FontWeight.Medium}
        className={colorClass}
      >
        {displayText}
      </Text>
      {showFlame && color && (
        <FireSvg
          width={iconSize}
          height={iconSize}
          color={color}
          name="fire"
          testID={testID}
        />
      )}
    </Box>
  );
}
