import { strings } from '../../../../../../locales/i18n';
import {
  TRADE_ALLOWANCE_KINDS,
  type TradeAllowanceItem,
} from '../../ProHub.constants';
import { formatGroupedNumber } from '../../ProHub.utils';

/**
 * Formats a USD amount. Unused rows show whole amounts without cents, such
 * as `$500`. Used rows always show cents, such as `$240.86`.
 */
export const formatCurrencyAmount = (
  amount: number,
  alwaysShowCents = false,
): string => {
  const hasCents = alwaysShowCents || !Number.isInteger(amount);

  return strings('pro_hub.member_pricing.allowance_currency', {
    amount: formatGroupedNumber(amount, hasCents ? 2 : 0),
  });
};

/** Amount spent this period. An exhausted meter counts as fully spent. */
export const getUsed = (item: TradeAllowanceItem): number =>
  item.exhausted ? Math.max(item.used, item.allowance) : item.used;

/** Count shown in the used label. It never goes above the allowance. */
export const getShownUsed = (item: TradeAllowanceItem): number =>
  Math.min(getUsed(item), item.allowance);

export const formatUsedValue = (item: TradeAllowanceItem): string => {
  const used = getShownUsed(item);

  return item.kind === TRADE_ALLOWANCE_KINDS.CURRENCY
    ? formatCurrencyAmount(used, true)
    : String(used);
};

export const formatTotalValue = (item: TradeAllowanceItem): string => {
  if (item.kind === TRADE_ALLOWANCE_KINDS.CURRENCY) {
    return formatCurrencyAmount(item.allowance, true);
  }

  const countKey =
    item.allowance === 1
      ? 'pro_hub.member_pricing.total_count_one'
      : 'pro_hub.member_pricing.total_count_other';

  return strings(countKey, { count: item.allowance });
};

export const formatAvailableValue = (item: TradeAllowanceItem): string => {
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
 * Fill percent for an allowance bar, from 0 to 100. Use the same rule on every
 * Pro Hub bar so one allowance draws the same bar on every screen.
 *
 * A full or exhausted amount fills the bar, matching the text. Spend below
 * the allowance rounds to the nearest percent, then stops at 99 so cents
 * just under the cap cannot draw a full bar. Rounding keeps a bar under 1%
 * visible.
 */
export const toProgressPercent = (used: number, allowance: number): number => {
  if (allowance <= 0) {
    return 0;
  }

  if (used >= allowance) {
    return 100;
  }

  if (used <= 0) {
    return 0;
  }

  return Math.min(99, Math.max(1, Math.round((used / allowance) * 100)));
};

/** Fill percent for a trade allowance row, using the amount that counts as used. */
export const calculateProgressPercent = (item: TradeAllowanceItem): number =>
  toProgressPercent(getUsed(item), item.allowance);
