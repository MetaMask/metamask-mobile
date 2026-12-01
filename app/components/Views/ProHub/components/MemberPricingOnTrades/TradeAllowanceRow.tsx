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

/** Amount spent this period. An exhausted meter counts as fully spent. */
const getUsed = (item: TradeAllowanceItem): number =>
  item.exhausted ? Math.max(item.used, item.allowance) : item.used;

/** Count shown in the used label. It never goes above the allowance. */
const getShownUsed = (item: TradeAllowanceItem): number =>
  Math.min(getUsed(item), item.allowance);

const formatUsedValue = (item: TradeAllowanceItem): string => {
  const used = getShownUsed(item);

  if (item.kind === TRADE_ALLOWANCE_KINDS.CURRENCY) {
    return strings('pro_hub.member_pricing.used_currency', {
      amount: formatCurrencyAmount(used),
    });
  }

  const countKey =
    used === 1
      ? 'pro_hub.member_pricing.used_count_one'
      : 'pro_hub.member_pricing.used_count_other';

  return strings(countKey, { count: used });
};

const formatAvailableValue = (item: TradeAllowanceItem): string => {
  if (item.kind === TRADE_ALLOWANCE_KINDS.CURRENCY) {
    return strings('pro_hub.member_pricing.available_currency', {
      amount: formatCurrencyAmount(item.allowance),
    });
  }

  const countKey =
    item.allowance === 1
      ? 'pro_hub.member_pricing.available_count_one'
      : 'pro_hub.member_pricing.available_count_other';

  return strings(countKey, { count: item.allowance });
};

/**
 * Fill percent for the allowance bar. An empty bar means nothing is used.
 *
 * A full or exhausted amount fills the bar, matching the text. Spend below
 * the allowance rounds to the nearest percent, then stops at 99 so cents
 * just under the cap cannot draw a full bar. Rounding keeps a bar under 1%
 * visible.
 */
const calculateProgressPercent = (item: TradeAllowanceItem): number => {
  if (item.allowance <= 0) {
    return 0;
  }

  const used = getUsed(item);

  if (used >= item.allowance) {
    return 100;
  }

  if (used <= 0) {
    return 0;
  }

  return Math.min(99, Math.max(1, Math.round((used / item.allowance) * 100)));
};

const TradeAllowanceRow = ({ item }: TradeAllowanceRowProps) => {
  const progressPercent = useMemo(() => calculateProgressPercent(item), [item]);
  const labelKey = `pro_hub.member_pricing.${item.id}.label`;
  const label = strings(labelKey);
  const hasUsage = getUsed(item) > 0;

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
          color={hasUsage ? TextColor.SuccessDefault : TextColor.TextDefault}
          testID={MemberPricingOnTradesTestIds.VALUE(item.id)}
        >
          {hasUsage ? formatUsedValue(item) : formatAvailableValue(item)}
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
          now: getShownUsed(item),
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
