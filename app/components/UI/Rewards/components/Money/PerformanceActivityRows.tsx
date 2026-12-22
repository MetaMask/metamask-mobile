import React from 'react';
import {
  AvatarIcon,
  AvatarIconSeverity,
  AvatarIconSize,
  AvatarTokenSize,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontWeight,
  IconColor,
  IconName,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import type {
  CommissionEntryView,
  LedgerEarningEntryDto,
  ReferralLocalizedText,
} from '../../../../../core/Engine/controllers/rewards-money-controller/types';
import {
  creditedBaseUnits,
  isVoidedEarning,
} from '../../utils/earningsSummaryTotals';
import {
  formatMusdBaseUnits,
  formatNumber,
  formatRewardsRelativeDay,
  formatRewardsRelativeTime,
} from '../../utils/formatUtils';
import PositionTokenAvatar from '../../../SocialFeed/components/PositionTokenAvatar';
import { commissionTokenAvatar } from './commissionTokenAvatar';
import { PERFORMANCE_ACTIVITY_TEST_IDS } from './PerformanceActivityRows.testIds';

function copiedTimesLabel(
  localizedText: ReferralLocalizedText,
  copiedTimes: number | null,
): string {
  if (copiedTimes === null || copiedTimes === 1) {
    return localizedText.copiedOnce;
  }
  return localizedText.copiedTimes
    .split('{count}')
    .join(formatNumber(copiedTimes));
}

export const PerformanceCommissionRow: React.FC<{
  item: CommissionEntryView;
  localizedText: ReferralLocalizedText;
}> = ({ item, localizedText }) => {
  const name = item.token.symbol ?? item.token.key;

  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      className="gap-4"
      testID={`${PERFORMANCE_ACTIVITY_TEST_IDS.COMMISSION_ROW}-${item.id}`}
    >
      <PositionTokenAvatar
        position={commissionTokenAvatar(item.token)}
        size={AvatarTokenSize.Lg}
      />
      <Box className="min-w-0 flex-1">
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          numberOfLines={1}
        >
          {name}
        </Text>
        <Text
          variant={TextVariant.BodySm}
          fontWeight={FontWeight.Medium}
          color={TextColor.TextAlternative}
        >
          {formatRewardsRelativeDay(item.day)}
        </Text>
      </Box>
      <Box alignItems={BoxAlignItems.End}>
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={TextColor.SuccessDefault}
        >
          {formatMusdBaseUnits(item.musd_amount, {
            signed: true,
            maximumFractionDigits: 2,
          }) ?? '—'}
        </Text>
        <Text
          variant={TextVariant.BodySm}
          fontWeight={FontWeight.Medium}
          color={TextColor.TextAlternative}
        >
          {copiedTimesLabel(localizedText, item.copied_times)}
        </Text>
      </Box>
    </Box>
  );
};

/**
 * A Predict rebate is the origin type, or a row that still carries a Predict
 * fill. The fill source can be null, and that row would otherwise read as swaps.
 */
function isPredictRebate(item: LedgerEarningEntryDto): boolean {
  return (
    item.earning_origin_type === 'PREDICT_FEE_CASHBACK' ||
    item.predict_source !== null
  );
}

function rebateTitle(
  item: LedgerEarningEntryDto,
  localizedText: ReferralLocalizedText,
): string {
  if (isPredictRebate(item)) {
    return localizedText.rebatePredictions;
  }
  if (item.earning_origin_type === 'PERPS_FEE_CASHBACK') {
    return localizedText.rebatePerps;
  }
  if (item.earning_origin_type === 'SWAPS_FEE_CASHBACK') {
    return localizedText.rebateSwaps;
  }
  return localizedText.rebateSwaps;
}

function rebateIconName(item: LedgerEarningEntryDto): IconName {
  if (isPredictRebate(item)) {
    return IconName.Chart;
  }
  if (item.earning_origin_type === 'PERPS_FEE_CASHBACK') {
    return IconName.Candlestick;
  }
  return IconName.SwapVertical;
}

function rebateAmount(item: LedgerEarningEntryDto): {
  label: string;
  color: TextColor;
  voided: boolean;
} {
  const voided = isVoidedEarning(item.musd_amount, item.voided_musd_amount);
  const units = voided
    ? item.musd_amount
    : creditedBaseUnits(item.musd_amount, item.voided_musd_amount);

  return {
    label:
      formatMusdBaseUnits(units, {
        signed: true,
        maximumFractionDigits: 2,
      }) ?? '—',
    color: voided ? TextColor.TextAlternative : TextColor.SuccessDefault,
    voided,
  };
}

export const PerformanceRebateRow: React.FC<{
  item: LedgerEarningEntryDto;
  localizedText: ReferralLocalizedText;
}> = ({ item, localizedText }) => {
  const amount = rebateAmount(item);

  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      className="gap-3"
      testID={`${PERFORMANCE_ACTIVITY_TEST_IDS.REBATE_ROW}-${item.id}`}
    >
      <AvatarIcon
        iconName={rebateIconName(item)}
        size={AvatarIconSize.Md}
        severity={AvatarIconSeverity.Neutral}
        iconProps={{ color: IconColor.IconAlternative }}
      />
      <Box className="flex-1">
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          className="shrink"
        >
          {rebateTitle(item, localizedText)}
        </Text>
        <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
          {formatRewardsRelativeTime(new Date(item.ledger_timestamp))}
        </Text>
      </Box>
      <Box alignItems={BoxAlignItems.End}>
        <Text variant={TextVariant.BodyMd} color={amount.color}>
          {amount.label}
        </Text>
        {amount.voided ? (
          <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
            {localizedText.voided}
          </Text>
        ) : null}
      </Box>
    </Box>
  );
};
