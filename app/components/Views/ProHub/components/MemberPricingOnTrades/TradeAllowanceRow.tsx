import React, { useCallback, useMemo } from 'react';
import { strings } from '../../../../../../locales/i18n';
import {
  TRADE_ALLOWANCE_KINDS,
  type TradeAllowanceItem,
} from '../../ProHub.constants';
import BenefitRow from '../BenefitRow';
import { MemberPricingOnTradesTestIds } from './MemberPricingOnTrades.testIds';

interface TradeAllowanceRowProps {
  item: TradeAllowanceItem;
  /** Opens the savings screen for this allowance. */
  onPress?: (id: TradeAllowanceItem['id']) => void;
}

/**
 * Formats a USD amount. Unused rows show whole amounts without cents, such
 * as `$500`. Used rows always show cents, such as `$240.86`.
 */
const formatCurrencyAmount = (
  amount: number,
  alwaysShowCents = false,
): string => {
  const fixed = amount.toFixed(2);
  const [whole, cents] = fixed.split('.');
  // Group digits by hand. Some JS engines ignore the locale in `toLocaleString`.
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const hasCents = alwaysShowCents || !Number.isInteger(amount);

  return strings('pro_hub.member_pricing.allowance_currency', {
    amount: hasCents ? `${grouped}.${cents}` : grouped,
  });
};

/** Amount spent this period. An exhausted meter counts as fully spent. */
const getUsed = (item: TradeAllowanceItem): number =>
  item.exhausted ? Math.max(item.used, item.allowance) : item.used;

/** Count shown in the used label. It never goes above the allowance. */
const getShownUsed = (item: TradeAllowanceItem): number =>
  Math.min(getUsed(item), item.allowance);

const formatUsedValue = (item: TradeAllowanceItem): string => {
  const used = getShownUsed(item);

  return item.kind === TRADE_ALLOWANCE_KINDS.CURRENCY
    ? formatCurrencyAmount(used, true)
    : String(used);
};

const formatTotalValue = (item: TradeAllowanceItem): string => {
  if (item.kind === TRADE_ALLOWANCE_KINDS.CURRENCY) {
    return formatCurrencyAmount(item.allowance, true);
  }

  const countKey =
    item.allowance === 1
      ? 'pro_hub.member_pricing.total_count_one'
      : 'pro_hub.member_pricing.total_count_other';

  return strings(countKey, { count: item.allowance });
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

const TradeAllowanceRow = ({ item, onPress }: TradeAllowanceRowProps) => {
  const progressPercent = useMemo(() => calculateProgressPercent(item), [item]);
  const label = strings(`pro_hub.member_pricing.${item.id}.label`);
  const hasUsage = getUsed(item) > 0;
  const handlePress = useCallback(() => onPress?.(item.id), [item.id, onPress]);

  return (
    <BenefitRow
      title={label}
      progressPercent={progressPercent}
      used={hasUsage ? formatUsedValue(item) : formatAvailableValue(item)}
      total={hasUsage ? formatTotalValue(item) : undefined}
      onPress={onPress ? handlePress : undefined}
      linkTestID={MemberPricingOnTradesTestIds.ROW_LINK(item.id)}
      accessibilityRange={{ max: item.allowance, now: getShownUsed(item) }}
      testID={MemberPricingOnTradesTestIds.ROW(item.id)}
      progressTestID={MemberPricingOnTradesTestIds.PROGRESS(item.id)}
      progressFillTestID={MemberPricingOnTradesTestIds.PROGRESS_FILL(item.id)}
      usedTestID={MemberPricingOnTradesTestIds.VALUE(item.id)}
    />
  );
};

export default TradeAllowanceRow;
