import React, { memo } from 'react';
import {
  Box,
  BoxFlexDirection,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { getFormatters } from '../../../../hooks/useFormatters';
import { formatSignedPercent } from '../../../AssetOverview/Price/liveBalanceFormat';
import type { TokenPerformance } from '../../hooks/useTokenPerformance';
import { TokenDetailsIds } from '../../testIds';

const MISSING_VALUE_LABEL = '—';

const PERFORMANCE_VALUE_TEST_ID_PREFIX =
  'token-details-overview-tab-performance-value';

const COMPACT_PERCENT_THRESHOLD = 1000;

interface PerformanceCellProps {
  label: string;
  value: number | null;
  isFirstCell: boolean;
  testID: string;
}

const formatPerformanceValue = (value: number): string => {
  if (Math.abs(value) >= COMPACT_PERCENT_THRESHOLD) {
    const { formatNumber } = getFormatters();
    const compactValue = formatNumber(Math.abs(value), {
      notation: 'compact',
      maximumFractionDigits: 1,
    });
    // Percent + compact together come out 100x too small on iOS (client-utils
    // Hermes fallback skips the percent scale), so wrap a plain compact number
    // in the app language's percent pattern instead. The sign goes in front so
    // Turkish reads `+%12,3 Mn`, like the smaller cells (`+%5,25`).
    const sign = value < 0 ? '-' : '+';
    return `${sign}${formatNumber(0.01, { style: 'percent' }).replace('1', compactValue)}`;
  }
  return formatSignedPercent(value);
};

const PerformanceCell = ({
  label,
  value,
  isFirstCell,
  testID,
}: PerformanceCellProps) => {
  const hasValue = value !== null;

  return (
    <Box
      className={`flex-1 items-center px-0.5 py-2 ${
        isFirstCell ? '' : 'border-l border-muted'
      }`}
    >
      <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
        {label}
      </Text>
      <Text
        variant={TextVariant.BodySm}
        fontWeight={FontWeight.Medium}
        color={
          !hasValue || value === 0
            ? TextColor.TextAlternative
            : value > 0
              ? TextColor.SuccessDefault
              : TextColor.ErrorDefault
        }
        style={{ fontVariant: ['tabular-nums'] }}
        numberOfLines={1}
        testID={testID}
      >
        {hasValue ? formatPerformanceValue(value) : MISSING_VALUE_LABEL}
      </Text>
    </Box>
  );
};

export interface PerformanceSectionProps {
  performance: TokenPerformance;
}

const PerformanceSection = memo(({ performance }: PerformanceSectionProps) => {
  const cells: PerformanceCellProps[] = [
    {
      label: '5m',
      value: performance.fiveMinute,
      isFirstCell: true,
      testID: `${PERFORMANCE_VALUE_TEST_ID_PREFIX}-5m`,
    },
    {
      label: '1h',
      value: performance.oneHour,
      isFirstCell: false,
      testID: `${PERFORMANCE_VALUE_TEST_ID_PREFIX}-1h`,
    },
    {
      label: '4h',
      value: performance.fourHour,
      isFirstCell: false,
      testID: `${PERFORMANCE_VALUE_TEST_ID_PREFIX}-4h`,
    },
    {
      label: '24h',
      value: performance.twentyFourHour,
      isFirstCell: false,
      testID: `${PERFORMANCE_VALUE_TEST_ID_PREFIX}-24h`,
    },
  ];

  return (
    <Box testID={TokenDetailsIds.overview.performance}>
      <Text
        variant={TextVariant.HeadingMd}
        fontWeight={FontWeight.Bold}
        color={TextColor.TextDefault}
        className="mb-3"
      >
        {strings('token_details_v1.performance.title')}
      </Text>
      <Box
        flexDirection={BoxFlexDirection.Row}
        className="rounded-2xl border border-muted"
      >
        {cells.map((cell) => (
          <PerformanceCell key={cell.label} {...cell} />
        ))}
      </Box>
    </Box>
  );
});

PerformanceSection.displayName = 'PerformanceSection';

export default PerformanceSection;
