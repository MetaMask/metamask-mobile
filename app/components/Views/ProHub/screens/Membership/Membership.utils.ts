import {
  PAYMENT_TYPES,
  PRODUCT_TYPES,
  RECURRING_INTERVALS,
  SUBSCRIPTION_STATUSES,
  type Currency,
  type Subscription,
} from '@metamask/subscription-controller';
import { strings } from '../../../../../../locales/i18n';
import { isMoneyAccountPlusFreeTrial } from '../../../../../selectors/subscriptionController';
import { formatSubscriptionFiat } from '../../../../../util/subscription/formatSubscriptionFiat';
import {
  formatSubscriptionPeriodEnd,
  isMembershipPeriodEnded,
  isPeriodEndCancellationPending,
} from '../../ProHub.utils';
import { MEMBERSHIP_UNAVAILABLE_VALUE } from './Membership.constants';

/**
 * True for a plan that is overdue, paused, or unpaid while its period end is
 * still ahead. Such a plan will not renew on `currentPeriodEnd`, so the
 * date is the last day of access, not a charge day.
 *
 * @param subscription - Money Account Plus subscription, when one exists.
 * @param now - Clock used to compare `currentPeriodEnd`.
 * @returns Whether the plan stops at a future period end without renewing.
 */
const isNonRenewingPeriodAhead = (
  subscription: Subscription | undefined,
  now: Date,
): boolean => {
  const status = subscription?.status;
  const isNonRenewingStatus =
    status === SUBSCRIPTION_STATUSES.pastDue ||
    status === SUBSCRIPTION_STATUSES.paused ||
    status === SUBSCRIPTION_STATUSES.unpaid;
  const periodEnd = subscription?.currentPeriodEnd;
  if (!isNonRenewingStatus || !periodEnd) {
    return false;
  }

  const parsedPeriodEnd = new Date(periodEnd);
  if (Number.isNaN(parsedPeriodEnd.getTime())) {
    return false;
  }

  return parsedPeriodEnd.getTime() > now.getTime();
};

/**
 * Locale key for the date row. A period that has already ended says
 * "Ended on", even if it was never cancelled. A cancel that is still
 * scheduled, or an overdue, paused, or unpaid plan with a future period end,
 * says "Ends on". A free trial says "Billed on". Otherwise the row says
 * "Renews on".
 *
 * @param subscription - Money Account Plus subscription, when one exists.
 * @param now - Clock used to compare `currentPeriodEnd`.
 * @returns The translation key for the date row label.
 */
export const getRenewalRowLabelKey = (
  subscription: Subscription | undefined,
  now: Date = new Date(),
): string => {
  if (isMembershipPeriodEnded(subscription, now)) {
    return 'pro_hub.membership.ended_on';
  }
  if (
    isPeriodEndCancellationPending(subscription, now) ||
    isNonRenewingPeriodAhead(subscription, now)
  ) {
    return 'pro_hub.membership.ends_on';
  }
  if (isMoneyAccountPlusFreeTrial(subscription)) {
    return 'pro_hub.membership.billed_on';
  }
  return 'pro_hub.membership.renews_on';
};

export interface MembershipPricing {
  status: 'ready' | 'unavailable' | 'malformed';
  monthly?: {
    amount: number;
    currency: Currency;
  };
}

export interface MembershipDetails {
  plan: string;
  total: string;
  totalOriginal?: string;
  savingsNote?: string;
  trialLabel?: string;
  payingWith: string;
  renewsOn: string;
}

/**
 * Formats the date shown on the row labelled by `getRenewalRowLabelKey`.
 *
 * "Renews on" and "Billed on" name the charge day, which is `currentPeriodEnd`
 * itself. "Ends on" and "Ended on" name the last day of access, one millisecond
 * earlier. Pinned to en-US so the row keeps the designed "Oct 8, 2026" order
 * rather than following the device locale.
 *
 * @param subscription - Money Account Plus subscription.
 * @param now - Clock used to pick the row label.
 * @returns The formatted date, or the unavailable placeholder.
 */
const formatRenewalDate = (subscription: Subscription, now: Date): string => {
  const labelKey = getRenewalRowLabelKey(subscription, now);
  const isEndOfAccessRow =
    labelKey === 'pro_hub.membership.ends_on' ||
    labelKey === 'pro_hub.membership.ended_on';

  return (
    formatSubscriptionPeriodEnd(subscription.currentPeriodEnd, {
      locale: 'en-US',
      exclusivePeriodEnd: isEndOfAccessRow,
    }) ?? MEMBERSHIP_UNAVAILABLE_VALUE
  );
};

const formatPaymentMethod = (
  subscription: Subscription,
): MembershipDetails['payingWith'] => {
  const { paymentMethod } = subscription;
  if (paymentMethod.type === PAYMENT_TYPES.byCard) {
    if (!paymentMethod.card) {
      return MEMBERSHIP_UNAVAILABLE_VALUE;
    }
    const brand = paymentMethod.card.displayBrand || paymentMethod.card.brand;
    return `${brand.toUpperCase()} •••• ${paymentMethod.card.last4}`;
  }

  // Crypto subscriptions are always funded from the Money account, so the
  // account is shown rather than the token it is settled in.
  return strings('pro_hub.membership.money_account');
};

const getAnnualSavings = (
  subscription: Subscription,
  plusPricing: MembershipPricing,
  annualAmount: number,
): Pick<MembershipDetails, 'totalOriginal' | 'savingsNote'> => {
  if (
    subscription.interval !== RECURRING_INTERVALS.year ||
    plusPricing.status !== 'ready' ||
    plusPricing.monthly === undefined
  ) {
    return {};
  }

  const originalAmount = plusPricing.monthly.amount * 12;
  const savedAmount = originalAmount - annualAmount;
  if (savedAmount <= 0) {
    return {};
  }

  return {
    totalOriginal: formatSubscriptionFiat(
      originalAmount,
      plusPricing.monthly.currency,
    ),
    savingsNote: strings('pro_hub.membership.saved_per_year', {
      amount: formatSubscriptionFiat(savedAmount, plusPricing.monthly.currency),
    }),
  };
};

/**
 * Label for the free trial tag. Only a plan that is in its trial shows it.
 * A trial that is still `provisional` counts, the same as the hub banner.
 *
 * @param subscription - Active Money Account Plus subscription.
 * @returns The trial label, or undefined when there is no trial.
 */
const getTrialLabel = (subscription: Subscription): string | undefined => {
  if (
    !isMoneyAccountPlusFreeTrial(subscription) ||
    !subscription.trialPeriodDays
  ) {
    return undefined;
  }

  return strings('pro_subscription.plans.trial', {
    days: subscription.trialPeriodDays,
  });
};

/**
 * Maps SubscriptionController state to values displayed by the Membership
 * screen. Earnings are not part of SubscriptionController state.
 *
 * @param subscription - Active Money Account Plus subscription.
 * @param plusPricing - Current Money Account Plus pricing.
 * @param now - Clock used to pick the date row label.
 * @returns Display-ready membership values.
 */
export const getMembershipDetails = (
  subscription: Subscription | undefined,
  plusPricing: MembershipPricing,
  now: Date = new Date(),
): MembershipDetails => {
  if (subscription === undefined) {
    return {
      plan: MEMBERSHIP_UNAVAILABLE_VALUE,
      total: MEMBERSHIP_UNAVAILABLE_VALUE,
      payingWith: MEMBERSHIP_UNAVAILABLE_VALUE,
      renewsOn: MEMBERSHIP_UNAVAILABLE_VALUE,
    };
  }

  const plusProduct = subscription.products.find(
    (product) => product.name === PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
  );
  const intervalLabel =
    subscription.interval === RECURRING_INTERVALS.year
      ? strings('pro_subscription.plans.annual.label')
      : strings('pro_subscription.plans.monthly.label');
  const total =
    plusProduct === undefined
      ? MEMBERSHIP_UNAVAILABLE_VALUE
      : formatSubscriptionFiat(
          plusProduct.unitAmount / 10 ** plusProduct.unitDecimals,
          plusProduct.currency,
        );
  const annualSavings =
    plusProduct === undefined
      ? {}
      : getAnnualSavings(
          subscription,
          plusPricing,
          plusProduct.unitAmount / 10 ** plusProduct.unitDecimals,
        );

  return {
    plan: intervalLabel,
    total,
    payingWith: formatPaymentMethod(subscription),
    renewsOn: formatRenewalDate(subscription, now),
    trialLabel: getTrialLabel(subscription),
    ...annualSavings,
  };
};
