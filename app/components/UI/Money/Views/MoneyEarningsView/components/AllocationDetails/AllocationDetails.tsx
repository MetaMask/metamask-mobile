import React from 'react';
import {
  Box,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import type {
  ApyHistoryResponse,
  VaultCompositionResponse,
} from '@metamask/money-account-api-data-service';
import { strings } from '../../../../../../../../locales/i18n';
import { parseApy, toApyPercent } from '../../../../utils/apy';
import { AllocationDetailsTestIds } from './AllocationDetails.testIds';

const getApyValue = (parsedApy: number | undefined): string => {
  if (parsedApy === undefined) {
    return strings('money.earnings.unavailable');
  }

  if (parsedApy === 0) {
    return strings('money.earnings.allocation_details.average_apy_zero');
  }

  return strings('money.earnings.allocation_details.average_apy_value', {
    value: toApyPercent(parsedApy),
  });
};

const getPercentageDisplayCopy = (
  percentage: number | undefined,
  valueKey:
    | 'incentives_rate_value'
    | 'platform_fee_value'
    | 'performance_fee_value',
): string =>
  percentage === undefined
    ? strings('money.earnings.unavailable')
    : strings(`money.earnings.allocation_details.${valueKey}`, {
        value: percentage,
      });

interface AllocationDetailsProps {
  animationsEnabled?: boolean;
  composition?: VaultCompositionResponse;
  historicalApyData?: ApyHistoryResponse;
  isApyLoading?: boolean;
  isCompositionLoading?: boolean;
}

const AllocationDetails = ({
  animationsEnabled = true,
  composition,
  historicalApyData,
  isApyLoading = false,
  isCompositionLoading = false,
}: AllocationDetailsProps): React.ReactElement => {
  const historicalVault = historicalApyData?.vaults[0];
  const averageApy =
    historicalVault?.periods['30d'].status === 'available'
      ? historicalVault.periods['30d'].average_apy
      : null;
  const parsedApy = parseApy(averageApy);
  const apyValue = getApyValue(parsedApy);
  const apyColor =
    parsedApy !== undefined && parsedApy > 0
      ? TextColor.SuccessDefault
      : TextColor.TextDefault;
  const parsedIncentivesRate =
    composition?.yield_breakdown.status === 'available'
      ? parseApy(composition.yield_breakdown.incentives_residual_rate)
      : undefined;
  const incentivesRate = getPercentageDisplayCopy(
    toApyPercent(parsedIncentivesRate),
    'incentives_rate_value',
  );
  const platformFee = getPercentageDisplayCopy(
    composition
      ? toApyPercent(composition.fees.platform_fee_bps / 10_000)
      : undefined,
    'platform_fee_value',
  );
  const performanceFeePercent = composition
    ? (composition.fees.performance_fee_bps /
        (10_000 + composition.fees.performance_fee_bps)) *
      100
    : undefined;
  const performanceFee = getPercentageDisplayCopy(
    performanceFeePercent === undefined
      ? undefined
      : toApyPercent(performanceFeePercent / 100),
    'performance_fee_value',
  );

  const details: {
    key: string;
    label: string;
    value: string;
    color?: TextColor;
    isLoading?: boolean;
  }[] = [
    {
      key: 'vault',
      label: strings('money.earnings.allocation_details.vault'),
      value: strings('money.earnings.allocation_details.vault_value'),
    },
    {
      key: 'base-asset',
      label: strings('money.earnings.allocation_details.base_asset'),
      value: strings('money.earnings.allocation_details.base_asset_value'),
    },
    {
      key: 'average-apy',
      label: strings('money.earnings.allocation_details.average_apy'),
      value: apyValue,
      color: apyColor,
      isLoading: isApyLoading,
    },
    {
      key: 'incentives-rate',
      label: strings('money.earnings.allocation_details.incentives_rate'),
      value: incentivesRate,
      isLoading: isCompositionLoading,
    },
    {
      key: 'platform-fee',
      label: strings('money.earnings.allocation_details.platform_fee'),
      value: platformFee,
      isLoading: isCompositionLoading,
    },
    {
      key: 'performance-fee',
      label: strings('money.earnings.allocation_details.performance_fee'),
      value: performanceFee,
      isLoading: isCompositionLoading,
    },
    {
      key: 'lockup-period',
      label: strings('money.earnings.allocation_details.lockup_period'),
      value: strings('money.earnings.allocation_details.lockup_period_value'),
    },
    {
      key: 'managed-by',
      label: strings('money.earnings.allocation_details.managed_by'),
      value: strings('money.earnings.allocation_details.managed_by_value'),
    },
    {
      key: 'monitored-by',
      label: strings('money.earnings.allocation_details.monitored_by'),
      value: strings('money.earnings.allocation_details.monitored_by_value'),
    },
  ];

  return (
    <Box
      testID={AllocationDetailsTestIds.CONTAINER}
      accessible={false}
      className="w-full"
    >
      <Text
        testID={AllocationDetailsTestIds.HEADER}
        variant={TextVariant.HeadingMd}
      >
        {strings('money.earnings.allocation_details.title')}
      </Text>
      <Box accessible={false}>
        {details.map(
          ({ key, label, value, color, isLoading: detailIsLoading }, index) => (
            <Box
              key={key}
              className={`flex-row items-center ${index === 0 ? 'pt-6' : 'pt-8'}`}
            >
              <Text
                testID={AllocationDetailsTestIds.LABEL(key)}
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
                className="min-w-0 flex-1"
              >
                {label}
              </Text>
              {detailIsLoading ? (
                <Skeleton
                  testID={AllocationDetailsTestIds.VALUE(key)}
                  width="75"
                  height={18}
                  accessible={false}
                  className="ml-auto rounded-md"
                  autoPlay={animationsEnabled}
                />
              ) : (
                <Text
                  testID={AllocationDetailsTestIds.VALUE(key)}
                  variant={TextVariant.BodyMd}
                  color={color ?? TextColor.TextDefault}
                  className="flex-1 text-right"
                  numberOfLines={1}
                >
                  {value}
                </Text>
              )}
            </Box>
          ),
        )}
      </Box>
    </Box>
  );
};

export default AllocationDetails;
