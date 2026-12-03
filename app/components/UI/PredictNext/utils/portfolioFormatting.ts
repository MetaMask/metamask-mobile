import BigNumber from 'bignumber.js';
import { strings } from '../../../../../locales/i18n';
import type { PredictPortfolioSummary } from '../types';

export { formatSharesAmount } from './formatShares';

/** Formats a non-negative decimal-string amount as USD, e.g. "1250.45" → "$1,250.45". */
export const formatUsdAmount = (value: string): string => {
  const amount = new BigNumber(value);
  return `$${amount.toFormat(2, BigNumber.ROUND_HALF_UP)}`;
};

/** Formats a signed decimal-string amount as USD with an explicit sign, e.g.
 * "-1.25" → "-$1.25". A value that rounds to zero is unsigned: "$0.00". */
export const formatSignedUsdAmount = (value: string): string => {
  const amount = new BigNumber(value).decimalPlaces(2, BigNumber.ROUND_HALF_UP);
  if (amount.isZero()) {
    return '$0.00';
  }
  return amount.isNegative()
    ? `-$${amount.abs().toFormat(2)}`
    : `+$${amount.toFormat(2)}`;
};

/** Formats a signed percent-unit decimal string, e.g. "-24.05" → "-24.05%".
 * A value that rounds to zero is unsigned: "0.00%". */
export const formatSignedPercent = (value: string): string => {
  const percent = new BigNumber(value).decimalPlaces(
    2,
    BigNumber.ROUND_HALF_UP,
  );
  if (percent.isZero()) {
    return '0.00%';
  }
  return `${percent.isNegative() ? '-' : '+'}${percent.abs().toFixed(2)}%`;
};

/** A Summary's unrealized PnL amount, with its percent only when the backend
 * sent one: a zero cost basis has no percent, and none is invented. */
export const formatUnrealizedPnl = ({
  unrealizedPnl,
  unrealizedPnlPercent,
}: Pick<
  PredictPortfolioSummary,
  'unrealizedPnl' | 'unrealizedPnlPercent'
>): string => {
  const amount = formatSignedUsdAmount(unrealizedPnl);
  return unrealizedPnlPercent === undefined
    ? amount
    : strings('predict_next.portfolio.pnl_with_percent', {
        amount,
        percent: formatSignedPercent(unrealizedPnlPercent),
      });
};

/** Text tone for a signed PnL amount: neutral when it rounds to zero. */
export const pnlToneClassName = (value: string): string => {
  const amount = new BigNumber(value).decimalPlaces(2, BigNumber.ROUND_HALF_UP);
  if (amount.isZero()) {
    return 'text-alternative';
  }
  return amount.isNegative() ? 'text-error-default' : 'text-success-default';
};

/** Whether a decimal-string amount is non-zero, for omitting empty financial values. */
export const isNonZeroAmount = (value: string): boolean =>
  !new BigNumber(value).isZero();

/**
 * Formats Settlement proceeds: signed when won ("+$41.50"), plain when the
 * Market settled against the Position ("$0.00") so a loss is not colored as a win.
 */
export const formatSettlementProceeds = (value: string): string => {
  if (isNonZeroAmount(value)) {
    return formatSignedUsdAmount(value);
  }
  return formatUsdAmount(value);
};

const timestampFormat = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

const dateFormat = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});

/** Formats an ISO timestamp as a calendar date, e.g. "Aug 27, 2026". */
export const formatActivityDate = (timestamp: string): string =>
  dateFormat.format(new Date(timestamp));

/** Formats an ISO timestamp for an Activity row, e.g. "Mar 5, 2:45 PM". */
export const formatActivityTimestamp = (timestamp: string): string =>
  timestampFormat.format(new Date(timestamp));
