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
  signed: boolean;
}

function resolveFlameDisplay(
  score: number,
  thresholds: readonly number[],
  displayNumber?: number,
): FlameDisplay {
  if (thresholds.length === 1) {
    const showFlame = score >= thresholds[0];
    return {
      intensity: showFlame ? 'warning' : 'default',
      showFlame,
      signed: false,
    };
  }

  const low = thresholds[0];
  const high = thresholds[thresholds.length - 1];
  const atAverageGauge =
    displayNumber === 0 || Math.abs(score - low) < gaugeRatioTolerance;

  if (atAverageGauge) {
    return {
      intensity: 'warning',
      showFlame: true,
      signed: true,
    };
  }
  if (score < low) {
    return {
      intensity: 'muted',
      showFlame: false,
      signed: true,
    };
  }
  if (score >= high) {
    return {
      intensity: 'error',
      showFlame: true,
      signed: true,
    };
  }
  return {
    intensity: 'warning',
    showFlame: true,
    signed: true,
  };
}

const compactIconSize = 12;
const regularIconSize = 16;

interface Props {
  display?: number | string;
  value: number;
  thresholds: readonly number[];
  compact?: boolean;
  testID?: string;
  accessibilityLabel?: (formattedValue: string) => string;
}

function formatDisplayText(
  display: number | string | undefined,
  value: number,
  signed: boolean,
  formatNumber: (n: number) => string,
) {
  if (typeof display === 'string') {
    return display;
  }

  const displayed = display ?? value;
  if (!signed) {
    return formatNumber(displayed);
  }
  if (displayed > 0) {
    return `+${formatNumber(displayed)}`;
  }
  return formatNumber(displayed);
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
  display,
  value,
  thresholds,
  compact,
  testID,
  accessibilityLabel,
}: Props) {
  const displayNumber = typeof display === 'number' ? display : undefined;
  const { intensity, showFlame, signed } = resolveFlameDisplay(
    value,
    thresholds,
    displayNumber,
  );
  const iconSize = compact ? compactIconSize : regularIconSize;
  const textVariant = compact ? TextVariant.BodyXs : TextVariant.BodySm;
  const tw = useTailwind();
  const { formatNumber } = useFormatters();
  const displayText = formatDisplayText(
    display,
    value,
    signed,
    formatNumber,
  );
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
