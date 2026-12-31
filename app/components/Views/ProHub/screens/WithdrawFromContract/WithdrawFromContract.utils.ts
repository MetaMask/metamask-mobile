import type {
  RefundEligibilityResponse,
  Subscription,
  SubscriptionRefund,
} from '@metamask/subscription-controller';
import { formatSubscriptionFiat } from '../../../../../util/subscription/formatSubscriptionFiat';
import {
  REFUND_REFERENCE_FULL_MAX_LENGTH,
  REFUND_REFERENCE_VISIBLE_CHARS,
} from './WithdrawFromContract.constants';

/**
 * Masks a refund ID for display: first 4 characters, `***`, last 4 characters.
 * Short IDs are returned as they are.
 *
 * @param id - Full refund ID.
 * @returns The ID to show on screen. Copy the full ID, not this value.
 */
export const formatRefundReference = (id: string): string => {
  if (id.length <= REFUND_REFERENCE_FULL_MAX_LENGTH) {
    return id;
  }
  return `${id.slice(0, REFUND_REFERENCE_VISIBLE_CHARS)}***${id.slice(
    -REFUND_REFERENCE_VISIBLE_CHARS,
  )}`;
};

/**
 * Formats an amount in the smallest currency unit, for example cents.
 *
 * @param unitAmount - Amount in the smallest unit.
 * @param unitDecimals - Decimals of `unitAmount`.
 * @param currency - ISO-4217 currency code.
 * @returns Localized amount, or an empty string when the amount is not finite.
 */
export const formatRefundUnitAmount = (
  unitAmount: number,
  unitDecimals: number,
  currency: string,
): string => formatSubscriptionFiat(unitAmount / 10 ** unitDecimals, currency);

/**
 * Formats the refund amount of an eligibility preview.
 *
 * @param eligibility - Eligibility preview.
 * @returns Localized amount, or undefined when the amount is not known.
 */
export const formatEligibilityAmount = (
  eligibility: Pick<
    RefundEligibilityResponse,
    'unitAmount' | 'unitDecimals' | 'currency'
  >,
): string | undefined =>
  eligibility.unitAmount === null || eligibility.currency === null
    ? undefined
    : formatRefundUnitAmount(
        eligibility.unitAmount,
        eligibility.unitDecimals,
        eligibility.currency,
      );

/**
 * Formats the amount of a stored refund.
 *
 * @param refund - Refund of a withdrawn subscription.
 * @returns Localized amount.
 */
export const formatRefundAmount = (
  refund: Pick<SubscriptionRefund, 'unitAmount' | 'unitDecimals' | 'currency'>,
): string =>
  formatRefundUnitAmount(
    refund.unitAmount,
    refund.unitDecimals,
    refund.currency,
  );

/**
 * The contract date: when the subscription was created. Falls back to the
 * start of the current period.
 *
 * @param subscription - Plus subscription, when one exists.
 * @returns ISO date string, or undefined.
 */
export const getSubscribedOnDate = (
  subscription:
    | Pick<Subscription, 'createdAt' | 'currentPeriodStart'>
    | undefined,
): string | undefined =>
  subscription?.createdAt ?? subscription?.currentPeriodStart;

const DATE_FORMAT: Intl.DateTimeFormatOptions = {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
};

const DATE_TIME_FORMAT: Intl.DateTimeFormatOptions = {
  ...DATE_FORMAT,
  hour: 'numeric',
  minute: '2-digit',
};

/**
 * Formats an ISO date for the withdrawal screens.
 *
 * @param value - ISO date string or Date.
 * @param withTime - Add the time of day.
 * @param locale - Locale to use.
 * @returns Formatted date, or undefined when the value is not a valid date.
 */
export const formatWithdrawalDate = (
  value: string | Date | undefined,
  withTime = false,
  locale = 'en-US',
): string | undefined => {
  if (value === undefined) {
    return undefined;
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return undefined;
  }
  return new Intl.DateTimeFormat(
    locale,
    withTime ? DATE_TIME_FORMAT : DATE_FORMAT,
  ).format(date);
};
