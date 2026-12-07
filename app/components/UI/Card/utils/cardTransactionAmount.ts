import type { CardTransactionAmount } from '../../../../core/Engine/controllers/card-controller/provider-types';
import { INTL_CURRENCY_CODE } from '../../../../util/subscription/formatSubscriptionFiat';
import { getAppLocale, getFormatters } from '../../../hooks/useFormatters';

const TWO_DECIMALS = { minimumFractionDigits: 2, maximumFractionDigits: 2 };

export function formatNetworkFeeLabel(
  feeAmount?: CardTransactionAmount,
  assetSymbol?: string,
): string | undefined {
  if (!feeAmount) {
    return undefined;
  }
  const symbol = assetSymbol || feeAmount.currency;
  const num = parseFloat(feeAmount.value);
  if (!Number.isFinite(num)) {
    return `${feeAmount.value} ${symbol}`;
  }
  const { formatToken } = getFormatters(getAppLocale());
  // Zero and negative fees also show the floor.
  if (num < 0.01) {
    return `<${formatToken(0.01, symbol, TWO_DECIMALS)}`;
  }
  return formatToken(num, symbol, { ...TWO_DECIMALS, useGrouping: false });
}

export function formatNetworkFeeUsd(
  feeAmount?: CardTransactionAmount,
): string | undefined {
  if (!feeAmount) {
    return undefined;
  }
  const num = parseFloat(feeAmount.value);
  if (!Number.isFinite(num)) {
    return `${feeAmount.value} USD`;
  }
  const { formatCurrency } = getFormatters(getAppLocale());
  if (num < 0.01) {
    return `<${formatCurrency(0.01, 'USD')}`;
  }
  return formatCurrency(num, 'USD');
}

export function formatCardAmount(
  amount: CardTransactionAmount,
  isDebit?: boolean,
): string {
  const numericValue = Number(amount.value);
  const sign = isDebit === undefined ? '' : isDebit ? '-' : '+';

  if (!Number.isFinite(numericValue)) {
    const fallback = `${amount.value} ${amount.currency}`;
    return isDebit === undefined ? fallback : `${sign}${fallback}`;
  }

  // The shared formatters drop a code Intl rejects, so keep the raw amount.
  if (!INTL_CURRENCY_CODE.test(amount.currency.toUpperCase())) {
    return `${sign}${amount.value} ${amount.currency}`;
  }

  // Format the absolute value and apply our own debit/credit sign.
  const formatted = getFormatters(getAppLocale()).formatCurrency(
    Math.abs(numericValue),
    amount.currency.toUpperCase(),
    { currencyDisplay: 'narrowSymbol' },
  );
  return `${sign}${formatted}`;
}
