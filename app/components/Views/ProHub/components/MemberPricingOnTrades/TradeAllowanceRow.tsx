import React, { useMemo } from 'react';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import {
  TRADE_ALLOWANCE_KINDS,
  type TradeAllowanceItem,
} from '../../ProHub.constants';
import { MemberPricingOnTradesTestIds } from './MemberPricingOnTrades.testIds';

interface TradeAllowanceRowProps {
  item: TradeAllowanceItem;
}

/** Whole amounts show without cents, such as `$500`. Others keep two decimals. */
const formatCurrencyAmount = (amount: number): string =>
  strings('pro_hub.member_pricing.allowance_currency', {
    amount: amount.toLocaleString('en-US', {
      minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
      maximumFractionDigits: 2,
    }),
  });

/** Amount the member can still use in this period. It is never below zero. */
const getRemaining = (item: TradeAllowanceItem): number =>
  item.exhausted ? 0 : Math.max(0, item.allowance - item.used);

const formatAvailableValue = (item: TradeAllowanceItem): string => {
  const remaining = getRemaining(item);

  if (item.kind === TRADE_ALLOWANCE_KINDS.CURRENCY) {
    return strings('pro_hub.member_pricing.available_currency', {
      amount: formatCurrencyAmount(remaining),
    });
  }

  const countKey =
    remaining === 1
      ? 'pro_hub.member_pricing.available_count_one'
      : 'pro_hub.member_pricing.available_count_other';

  return strings(countKey, { count: remaining });
};

/**
 * Fill percent for the allowance bar. A full bar means the whole allowance is
 * still available.
 *
 * A spent or exhausted allowance empties the bar. Some spend keeps the bar
 * under 100, so cents of spend cannot draw a full bar. Some allowance left
 * keeps the bar at 1 or more, so it stays visible.
 */
const calculateProgressPercent = (item: TradeAllowanceItem): number => {
  if (item.allowance <= 0) {
    return 0;
  }

  const remaining = getRemaining(item);

  if (remaining <= 0) {
    return 0;
  }

  const percent = Math.round((remaining / item.allowance) * 100);

  if (item.used > 0) {
    return Math.min(99, Math.max(1, percent));
  }

  return Math.max(1, percent);
};

const TradeAllowanceRow = ({ item }: TradeAllowanceRowProps) => {
  const progressPercent = useMemo(() => calculateProgressPercent(item), [item]);
  const labelKey = `pro_hub.member_pricing.${item.id}.label`;
  const label = strings(labelKey);

  return (
    <Box className="gap-y-4" testID={MemberPricingOnTradesTestIds.ROW(item.id)}>
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        justifyContent={BoxJustifyContent.Between}
      >
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          className="gap-x-1"
        >
          <Text variant={TextVariant.HeadingMd} color={TextColor.TextDefault}>
            {label}
          </Text>
          <Icon
            name={IconName.ArrowRight}
            size={IconSize.Lg}
            color={IconColor.IconAlternative}
          />
        </Box>
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={TextColor.SuccessDefault}
        >
          {formatAvailableValue(item)}
        </Text>
      </Box>

      <Box
        className="h-3 overflow-hidden rounded-full bg-muted"
        testID={MemberPricingOnTradesTestIds.PROGRESS(item.id)}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        accessibilityValue={{
          min: 0,
          max: item.allowance,
          now: getRemaining(item),
        }}
      >
        <Box
          className="h-full rounded-full bg-icon-default"
          style={{ width: `${progressPercent}%` }}
          testID={MemberPricingOnTradesTestIds.PROGRESS_FILL(item.id)}
        />
      </Box>
    </Box>
  );
};

export default TradeAllowanceRow;
