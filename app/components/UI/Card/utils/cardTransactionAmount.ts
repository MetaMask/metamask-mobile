import BigNumber from 'bignumber.js';
import type { CardTransactionAmount } from '../../../../core/Engine/controllers/card-controller/provider-types';
import { isCryptoDisplayCurrency } from '../../../../util/isCryptoDisplayCurrency';
import { INTL_CURRENCY_CODE } from '../../../../util/subscription/formatSubscriptionFiat';
import { getAppLocale, getFormatters } from '../../../hooks/useFormatters';
import { moneyFormatUsd } from '../../Money/utils/moneyFormatFiat';
import { formatCardRawBalance } from '../util/formatCardTokenBalance';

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
  // Only Money activity shows this fee, so it matches Money's en-US headline.
  if (num < 0.01) {
    return '<$0.01';
  }
  return moneyFormatUsd(new BigNumber(num));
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

  // API data: the currency can be missing despite the type.
  const currency = amount.currency?.toUpperCase() ?? '';

  // Format the absolute value and apply our own debit/credit sign.
  if (!INTL_CURRENCY_CODE.test(currency) || isCryptoDisplayCurrency(currency)) {
    // Token codes like USDC or ETH: keep the decimals the API sent, even as a number.
    const unsigned = String(amount.value).trim().replace(/^[-+]/u, '');
    return `${sign}${formatCardRawBalance(unsigned, amount.currency ?? '')}`;
  }

  const formatted = getFormatters(getAppLocale()).formatCurrency(
    Math.abs(numericValue),
    currency,
    { currencyDisplay: 'narrowSymbol' },
  );
  return `${sign}${formatted}`;
}
