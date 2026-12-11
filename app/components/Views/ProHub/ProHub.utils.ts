import {
  CANCEL_TYPES,
  INVOICE_PAYMENT_STATUSES,
  PRODUCT_TYPES,
  RECURRING_INTERVALS,
  type Subscription,
} from '@metamask/subscription-controller';
import I18n from '../../../../locales/i18n';
import {
  getIntlDateTimeFormatter,
  getIntlNumberFormatter,
} from '../../../util/intl';
import { isConfirmedSubscriptionStatus } from '../../../util/subscription/moneyAccountPlusStatus';

/**
 * Whether a period-end cancellation is still inside its end date.
 *
 * This is the date-row check. It does not ask whether Resume is offered, so
 * a past-due, paused, unpaid, or awaiting-funds plan that is still scheduled
 * to end keeps "Ends on".
 *
 * @param subscription - Money Account Plus subscription, when one exists.
 * @param now - Clock used to compare `currentPeriodEnd`.
 * @returns True when `cancelAtPeriodEnd` is set and the period end is ahead.
 */
export const isPeriodEndCancellationPending = (
  subscription: Subscription | undefined,
  now: Date = new Date(),
): boolean => {
  const periodEnd = subscription?.currentPeriodEnd;
  if (subscription?.cancelAtPeriodEnd !== true || !periodEnd) {
    return false;
  }

  const parsedPeriodEnd = new Date(periodEnd);
  if (Number.isNaN(parsedPeriodEnd.getTime())) {
    return false;
  }

  return parsedPeriodEnd.getTime() > now.getTime();
};

/**
 * Whether the membership period has already reached its end date.
 *
 * `currentPeriodEnd` is the exclusive renewal instant, so the period has
 * ended once `now` reaches it. Any status can be past its end date, for
 * example a past-due, paused, or unpaid plan that never renewed.
 *
 * @param subscription - Money Account Plus subscription, when one exists.
 * @param now - Clock used to compare `currentPeriodEnd`.
 * @returns True when `currentPeriodEnd` is set and is not after `now`.
 */
export const isMembershipPeriodEnded = (
  subscription: Subscription | undefined,
  now: Date = new Date(),
): boolean => {
  const periodEnd = subscription?.currentPeriodEnd;
  if (!periodEnd) {
    return false;
  }

  const parsedPeriodEnd = new Date(periodEnd);
  if (Number.isNaN(parsedPeriodEnd.getTime())) {
    return false;
  }

  return parsedPeriodEnd.getTime() <= now.getTime();
};

/**
 * Whether a pending period-end cancellation can still be reversed.
 *
 * Resume stays available only for an active or trialing plan whose latest
 * invoice has not failed, while the period-end cancellation is still open.
 * Past due, paused, unpaid, and awaiting-funds plans keep their payment
 * state. A missing or past period end means uncancel would fail.
 *
 * @param subscription - Money Account Plus subscription, when one exists.
 * @param now - Clock used to compare `currentPeriodEnd`.
 * @returns True when the membership row should offer resume.
 */
export const canResumeMembership = (
  subscription: Subscription | undefined,
  now: Date = new Date(),
): boolean => {
  if (!subscription) {
    return false;
  }

  if (
    !isConfirmedSubscriptionStatus(subscription.status) ||
    subscription.lastInvoice?.status === INVOICE_PAYMENT_STATUSES.FAILED
  ) {
    return false;
  }

  return isPeriodEndCancellationPending(subscription, now);
};

export const MembershipManageAction = {
  Resume: 'resume',
  Cancel: 'cancel',
  CancelBlocked: 'cancel_blocked',
  Hidden: 'hidden',
} as const;

/**
 * Whether the server currently refuses cancellation for this membership.
 *
 * `not_allowed` and `not_allowed_pending_verification` both mean the Cancel
 * action cannot be sent, so the row is shown disabled instead.
 *
 * @param subscription - Money Account Plus subscription, when one exists.
 * @returns True when cancellation is blocked.
 */
export const isCancelBlocked = (
  subscription: Subscription | undefined,
): boolean =>
  subscription?.cancelType === CANCEL_TYPES.NOT_ALLOWED ||
  subscription?.cancelType === CANCEL_TYPES.NOT_ALLOWED_PENDING_VERIFICATION;

export type MembershipManageAction =
  (typeof MembershipManageAction)[keyof typeof MembershipManageAction];

/**
 * Which manage row the Membership screen should show.
 *
 * Resume while a period-end cancellation can still be reversed. Hide the row
 * once that window has closed, and while a payment problem blocks resume.
 * When the server refuses cancellation, show the Cancel row disabled.
 * Otherwise offer cancel.
 *
 * @param subscription - Money Account Plus subscription, when one exists.
 * @param now - Clock used to compare `currentPeriodEnd`.
 * @returns The manage-row action for this subscription.
 */
export const getMembershipManageAction = (
  subscription: Subscription | undefined,
  now: Date = new Date(),
): MembershipManageAction => {
  if (canResumeMembership(subscription, now)) {
    return MembershipManageAction.Resume;
  }

  if (subscription?.cancelAtPeriodEnd === true) {
    return MembershipManageAction.Hidden;
  }

  if (isCancelBlocked(subscription)) {
    return MembershipManageAction.CancelBlocked;
  }

  return MembershipManageAction.Cancel;
};

export interface FormatSubscriptionPeriodEndOptions {
  /** App language. Defaults to the current locale. */
  locale?: string;
  /**
   * Defaults to true, which shows the last day of access. Use this for
   * end-of-access wording ("Ends on", "Ended on", "Resume before"). Pass false
   * for a renewal or reset, where `timestamp` is the charge day itself. A
   * timestamp that is not a period end, such as `canceledAt`, should also pass
   * false.
   */
  exclusivePeriodEnd?: boolean;
}

/**
 * Adds a leading plus to a formatted earnings amount, as the Pro Hub design
 * shows (`+$192.34`). A zero amount, a sub-cent amount, and the failed-amount
 * placeholder have no sign, because they are not earnings to celebrate.
 *
 * @param formattedAmount - A formatted USD amount such as `$12.50`.
 * @returns The amount with a leading plus, or the input when it has no sign.
 */
export const formatSignedEarnings = (formattedAmount: string): string =>
  /^\$(?!0\.00$)/.test(formattedAmount)
    ? `+${formattedAmount}`
    : formattedAmount;

/**
 * Whether a formatted earnings amount is above zero.
 *
 * `$0.00` and the failure dash are not above zero. `$12.50`, `+$12.50`, and
 * `<$0.01` are.
 *
 * @param formattedAmount - Amount text, such as `$12.50` or `—`.
 * @returns True when the amount is above zero.
 */
export const hasPositiveEarnings = (formattedAmount: string): boolean =>
  /^\+?<?\$(?!0\.00$)/.test(formattedAmount);

/**
 * Formats a subscription date as one UTC calendar day.
 *
 * `currentPeriodEnd` is the exclusive start of the next period. By default
 * this moves back one millisecond, so it shows the last day of access. A
 * renewal or reset must pass `exclusivePeriodEnd: false` to show the charge day.
 *
 * @param timestamp - ISO 8601 timestamp from the Plus subscription.
 * @param options - Locale and which day to show for the timestamp.
 * @returns e.g. `Jul 19, 2027` for `2027-07-20T00:00:00.000Z`, or `Jul 20, 2027` for `2027-07-20T12:00:00.000Z`. Undefined when missing or unparseable.
 */
export const formatSubscriptionPeriodEnd = (
  timestamp: string | undefined,
  options: FormatSubscriptionPeriodEndOptions = {},
): string | undefined => {
  if (!timestamp) {
    return undefined;
  }

  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return undefined;
  }

  if (options.exclusivePeriodEnd !== false) {
    date.setTime(date.getTime() - 1);
  }

  return getIntlDateTimeFormatter(options.locale ?? I18n.locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
};

/**
 * Formats the month and year a member joined, such as `January 2027`.
 *
 * The subscription has no join date. The trial start is the first date we
 * know, so it wins over the start of the current billing period.
 *
 * @param subscription - Money Account Plus subscription, when one exists.
 * @returns The month and year, or undefined when no valid date exists.
 */
export const formatMemberSince = (
  subscription: Subscription | undefined,
): string | undefined => {
  const timestamp =
    subscription?.trialStart ?? subscription?.currentPeriodStart;
  const date = timestamp ? new Date(timestamp) : undefined;

  if (!date || Number.isNaN(date.getTime())) {
    return undefined;
  }

  return getIntlDateTimeFormatter(I18n.locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
};

/**
 * Formats a number with thousands separators for the app language.
 *
 * @param amount - The number to format, such as `16384.3`.
 * @param fractionDigits - Fixed digits after the decimal separator.
 * @returns e.g. `16,384.30` for `2` digits in English.
 */
export const formatGroupedNumber = (
  amount: number,
  fractionDigits: 0 | 2,
): string =>
  getIntlNumberFormatter(I18n.locale, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(amount);

const formatUsdAmount = (amount: number, fractionDigits: 0 | 2): string =>
  getIntlNumberFormatter(I18n.locale, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(amount);

/**
 * Formats a USD amount without cents and with thousands separators.
 *
 * @param amount - Amount in USD, such as `12000`.
 * @returns e.g. `$12,000`.
 */
export const formatWholeUsd = (amount: number): string =>
  formatUsdAmount(Math.round(amount), 0);

/**
 * Formats a USD amount with cents and thousands separators.
 *
 * @param amount - Amount in USD, such as `16384.34`.
 * @returns e.g. `$16,384.34`.
 */
export const formatUsd = (amount: number): string => formatUsdAmount(amount, 2);

const MONTHS_PER_YEAR = 12;

/**
 * What the user pays for Money Account Plus over one year on their current
 * plan, in USD. This is not the price of the annual plan: a monthly member
 * pays 12 monthly charges a year, so monthly plans are multiplied by 12.
 * Returns undefined when the subscription or its Plus product is missing.
 */
export const getAnnualMembershipPrice = (
  subscription: Subscription | undefined,
): number | undefined => {
  if (!subscription) {
    return undefined;
  }

  const plusProduct = subscription.products?.find(
    (product) => product.name === PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
  );
  if (!plusProduct) {
    return undefined;
  }

  const amount = plusProduct.unitAmount / 10 ** plusProduct.unitDecimals;
  if (!Number.isFinite(amount) || amount <= 0) {
    return undefined;
  }

  if (subscription.interval === RECURRING_INTERVALS.year) {
    return amount;
  }
  if (subscription.interval === RECURRING_INTERVALS.month) {
    return amount * MONTHS_PER_YEAR;
  }

  return undefined;
};
