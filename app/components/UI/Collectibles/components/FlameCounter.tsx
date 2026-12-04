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

type FlameCounterIntensity =
  | 'warning'
  | 'orange'
  | 'error'
  | 'default'
  | 'muted';

const gaugeRatioTolerance = 1e-9;

interface FlameDisplay {
  intensity: FlameCounterIntensity;
  showFlame: boolean;
  signed: boolean;
}

function resolveFlameDisplay(
  score: number,
  thresholds: readonly number[],
  pullsOver?: number,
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
  const mid = thresholds[1] ?? low;
  const high = thresholds[thresholds.length - 1];
  const atAverageGauge =
    pullsOver === 0 || Math.abs(score - low) < gaugeRatioTolerance;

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
  if (score >= mid) {
    return {
      intensity: 'orange',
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
  label?: number | string;
  value: number;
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
    case 'orange':
      return 'text-accent01-normal';
    case 'error':
      return 'text-error-default';
    default:
      return 'text-text-default';
  }
}

export function FlameCounter({
  label: labelValue,
  value,
  thresholds,
  compact = false,
  testID,
  accessibilityLabel,
}: Props) {
  const pullsOver =
    typeof labelValue === 'number' ? labelValue : undefined;
  const { intensity, showFlame, signed } = resolveFlameDisplay(
    value,
    thresholds,
    pullsOver,
  );
  const iconSize = compact ? compactIconSize : regularIconSize;
  const textVariant = compact ? TextVariant.BodyXs : TextVariant.BodySm;
  const tw = useTailwind();
  const { formatNumber } = useFormatters();
  const label =
    typeof labelValue === 'string'
      ? labelValue
      : (() => {
          const displayed = labelValue ?? value;
          if (!signed) {
            return formatNumber(displayed);
          }
          if (displayed > 0) {
            return `+${formatNumber(displayed)}`;
          }
          return formatNumber(displayed);
        })();
  const colorClass = intensityColorClass(intensity);
  const color = tw.color(colorClass);
  const spokenLabel = accessibilityLabel?.(label);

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
        {label}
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
