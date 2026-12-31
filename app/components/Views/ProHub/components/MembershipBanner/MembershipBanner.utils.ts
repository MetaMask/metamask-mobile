import {
  BannerAlertSeverity,
  IconColor,
} from '@metamask/design-system-react-native';
import {
  INVOICE_PAYMENT_STATUSES,
  REFUND_STATUSES,
  SUBSCRIPTION_STATUSES,
  type Subscription,
  type SubscriptionRefund,
} from '@metamask/subscription-controller';
import { isMoneyAccountPlusFreeTrial } from '../../../../../selectors/subscriptionController';
import {
  isActiveSubscriptionStatus,
  isDeactivatedSubscriptionStatus,
} from '../../../../../util/subscription/moneyAccountPlusStatus';
import {
  canResumeMembership,
  formatSubscriptionPeriodEnd,
} from '../../ProHub.utils';
import {
  formatRefundAmount,
  formatRefundReference,
  formatWithdrawalDate,
} from '../../screens/WithdrawFromContract/WithdrawFromContract.utils';

export const MembershipStatusKind = {
  Active: 'active',
  FreeTrial: 'freeTrial',
  Overdue: 'overdue',
  Deactivated: 'deactivated',
  Cancelled: 'cancelled',
  /** The user withdrew from the contract and asked for a refund. */
  Withdrawn: 'withdrawn',
  Unavailable: 'unavailable',
} as const;

export type MembershipStatusKind =
  (typeof MembershipStatusKind)[keyof typeof MembershipStatusKind];

export const MembershipAlertAction = {
  AddFunds: 'addFunds',
  Renew: 'renew',
  /** Uncancel a period-end cancellation that is still inside its resume window. */
  Resume: 'resume',
  /** Open the receipt of a withdrawal. */
  ViewWithdrawal: 'viewWithdrawal',
  ContactSupport: 'contactSupport',
} as const;

export type MembershipAlertAction =
  (typeof MembershipAlertAction)[keyof typeof MembershipAlertAction];

export interface MembershipAlert {
  severity: BannerAlertSeverity;
  titleKey: string;
  /** Omitted when there is no second line, so the title is not repeated. */
  descriptionKey?: string;
  /** Shared by the title and description. Either string may use `{{date}}`. */
  descriptionValues?: Record<string, string>;
  actionKey: string;
  action: MembershipAlertAction;
}

export interface MembershipBannerModel {
  statusKind: MembershipStatusKind;
  statusKey: string;
  /** Present with the alert. Active has neither, so the icon is hidden. */
  iconColor?: IconColor;
  /** Present for Overdue, Deactivated, and Cancelled. Active has no alert. */
  alert?: MembershipAlert;
}

const ACTIVE_MODEL: MembershipBannerModel = {
  statusKind: MembershipStatusKind.Active,
  statusKey: 'pro_hub.membership_status.active',
};

const FREE_TRIAL_MODEL: MembershipBannerModel = {
  statusKind: MembershipStatusKind.FreeTrial,
  statusKey: 'pro_hub.membership_status.free_trial',
};

const UNAVAILABLE_MODEL: MembershipBannerModel = {
  statusKind: MembershipStatusKind.Unavailable,
  statusKey: 'pro_hub.membership_status.unavailable',
};

const overdueAlert = (): MembershipAlert => ({
  severity: BannerAlertSeverity.Danger,
  titleKey: 'pro_hub.membership_alert.payment_failed.title',
  descriptionKey: 'pro_hub.membership_alert.payment_failed.description',
  actionKey: 'pro_hub.membership_alert.payment_failed.action',
  action: MembershipAlertAction.AddFunds,
});

const deactivatedAlert = (): MembershipAlert => ({
  severity: BannerAlertSeverity.Danger,
  titleKey: 'pro_hub.membership_alert.inactive.title',
  descriptionKey: 'pro_hub.membership_alert.inactive.description',
  actionKey: 'pro_hub.membership_alert.inactive.action',
  action: MembershipAlertAction.AddFunds,
});

const cancelledAlert = (
  date: string | undefined,
  exclusivePeriodEnd = true,
): MembershipAlert => {
  const formattedDate = formatSubscriptionPeriodEnd(date, {
    exclusivePeriodEnd,
  });

  return {
    severity: BannerAlertSeverity.Warning,
    titleKey: 'pro_hub.membership_alert.cancelled.title',
    descriptionKey: formattedDate
      ? 'pro_hub.membership_alert.cancelled.description'
      : undefined,
    descriptionValues: formattedDate ? { date: formattedDate } : undefined,
    actionKey: 'pro_hub.membership_alert.cancelled.action',
    action: MembershipAlertAction.Renew,
  };
};

const withdrawnAlert = (refund: SubscriptionRefund): MembershipAlert => {
  const amount = formatRefundAmount(refund);

  if (refund.status === REFUND_STATUSES.FAILED) {
    return {
      severity: BannerAlertSeverity.Danger,
      titleKey: 'pro_hub.membership_alert.withdrawn.failed_title',
      descriptionKey: 'pro_hub.membership_alert.withdrawn.failed_description',
      descriptionValues: { amount },
      actionKey: 'pro_hub.membership_alert.withdrawn.support_action',
      action: MembershipAlertAction.ContactSupport,
    };
  }

  if (refund.status === REFUND_STATUSES.SUCCEEDED) {
    return {
      severity: BannerAlertSeverity.Info,
      titleKey: 'pro_hub.membership_alert.withdrawn.title',
      descriptionKey:
        'pro_hub.membership_alert.withdrawn.succeeded_description',
      descriptionValues: { amount },
      actionKey: 'pro_hub.membership_alert.withdrawn.details_action',
      action: MembershipAlertAction.ViewWithdrawal,
    };
  }

  // pending and processing
  const date = formatWithdrawalDate(refund.deadline);
  return {
    severity: BannerAlertSeverity.Info,
    titleKey: 'pro_hub.membership_alert.withdrawn.title',
    descriptionKey: date
      ? 'pro_hub.membership_alert.withdrawn.pending_description'
      : 'pro_hub.membership_alert.withdrawn.pending_description_no_date',
    descriptionValues: {
      amount,
      reference: formatRefundReference(refund.id),
      ...(date ? { date } : {}),
    },
    actionKey: 'pro_hub.membership_alert.withdrawn.details_action',
    action: MembershipAlertAction.ViewWithdrawal,
  };
};

const addFundsAlert = (
  date: string | undefined,
  exclusivePeriodEnd = true,
): MembershipAlert => {
  const formattedDate = formatSubscriptionPeriodEnd(date, {
    exclusivePeriodEnd,
  });

  return {
    severity: BannerAlertSeverity.Info,
    titleKey: formattedDate
      ? 'pro_hub.membership_alert.low_balance.title'
      : 'pro_hub.membership_alert.low_balance.title_no_date',
    descriptionKey: formattedDate
      ? 'pro_hub.membership_alert.low_balance.description'
      : 'pro_hub.membership_alert.low_balance.description_no_date',
    descriptionValues: formattedDate ? { date: formattedDate } : undefined,
    actionKey: 'pro_hub.membership_alert.low_balance.action',
    action: MembershipAlertAction.AddFunds,
  };
};

const renewalFailedAlert = (): MembershipAlert => ({
  severity: BannerAlertSeverity.Warning,
  titleKey: 'pro_hub.membership_alert.renewal_failed.title',
  descriptionKey: 'pro_hub.membership_alert.renewal_failed.description',
  actionKey: 'pro_hub.membership_alert.renewal_failed.action',
  action: MembershipAlertAction.AddFunds,
});

const activeModel = (subscription: Subscription): MembershipBannerModel => {
  if (subscription.status === SUBSCRIPTION_STATUSES.awaitingFunds) {
    return {
      ...ACTIVE_MODEL,
      iconColor: IconColor.PrimaryDefault,
      alert: addFundsAlert(
        subscription.currentPeriodEnd || subscription.endDate,
        Boolean(subscription.currentPeriodEnd),
      ),
    };
  }

  if (
    isActiveSubscriptionStatus(subscription.status) &&
    subscription.lastInvoice?.status === INVOICE_PAYMENT_STATUSES.FAILED
  ) {
    return {
      ...ACTIVE_MODEL,
      iconColor: IconColor.WarningDefault,
      alert: renewalFailedAlert(),
    };
  }

  return ACTIVE_MODEL;
};

/**
 * Cancelled title, with resume copy instead of the renew description.
 *
 * Renew opens the subscription screen. A period-end cancel is still active,
 * so that screen sends the user back here. Resume uncancels in place.
 */
const pendingCancellationAlert = (
  date: string | undefined,
): MembershipAlert => {
  const alert = cancelledAlert(date);

  return {
    ...alert,
    descriptionKey: alert.descriptionKey
      ? 'pro_hub.membership_alert.pending_cancel.description'
      : undefined,
    actionKey: 'pro_hub.membership_alert.pending_cancel.action',
    action: MembershipAlertAction.Resume,
  };
};

/**
 * Active status plus the cancelled alert while a period-end cancel can still
 * be reversed. The membership has not ended, so the label stays Active.
 */
const pendingCancellationModel = (
  subscription: Subscription,
): MembershipBannerModel => ({
  ...ACTIVE_MODEL,
  iconColor: IconColor.WarningDefault,
  alert: pendingCancellationAlert(
    subscription.currentPeriodEnd || subscription.canceledAt,
  ),
});

/**
 * Maps a Money Account Plus subscription onto the Pro Hub status labels.
 *
 * An ended `canceled` plan keeps Renew, which opens the subscription screen.
 * Otherwise, a pending period-end cancellation takes precedence over
 * non-canceled statuses, keeping the label Active with the cancelled alert
 * whose action is Resume. Next, payment states are resolved: `past_due` shows
 * Overdue, `paused` and `unpaid` show Deactivated, and a plan waiting for
 * funds or an active plan whose latest invoice failed shows the add-funds or
 * renewal-failed alert. `trialing` shows Free trial. A `provisional` plan
 * shows Free trial only while `trialPeriodDays` is greater than zero, because
 * a free trial stays provisional until CHOMP moves it to `trialing`. A
 * provisional plan with no trial shows Active, as do `active` and
 * `awaiting_funds`. A missing plan, or a status this screen does not map,
 * shows Unavailable.
 *
 * @param subscription - The displayed Plus subscription. Current wins over the last one.
 * @param refund - The fetched refund of a withdrawn subscription.
 * @returns The status label, icon color, and alert for that status.
 */
export const getMembershipBannerModel = (
  subscription?: Subscription,
  refund?: SubscriptionRefund,
): MembershipBannerModel => {
  if (!subscription) {
    return UNAVAILABLE_MODEL;
  }

  // A withdrawn subscription is already canceled, so this comes first.
  // The state only holds `refundRequestedAt`. The refund details are fetched,
  // so the alert shows once they load.
  if (subscription.refundRequestedAt || refund) {
    return {
      statusKind: MembershipStatusKind.Withdrawn,
      statusKey: 'pro_hub.membership_status.deactivated',
      iconColor:
        refund?.status === REFUND_STATUSES.FAILED
          ? IconColor.ErrorDefault
          : IconColor.PrimaryDefault,
      alert: refund ? withdrawnAlert(refund) : undefined,
    };
  }

  if (subscription.status === SUBSCRIPTION_STATUSES.canceled) {
    return {
      statusKind: MembershipStatusKind.Cancelled,
      statusKey: 'pro_hub.membership_status.cancelled',
      iconColor: IconColor.WarningDefault,
      alert: cancelledAlert(
        subscription.currentPeriodEnd || subscription.canceledAt,
        Boolean(subscription.currentPeriodEnd),
      ),
    };
  }

  if (canResumeMembership(subscription)) {
    return pendingCancellationModel(subscription);
  }

  if (subscription.status === SUBSCRIPTION_STATUSES.pastDue) {
    return {
      statusKind: MembershipStatusKind.Overdue,
      statusKey: 'pro_hub.membership_status.overdue',
      iconColor: IconColor.ErrorDefault,
      alert: overdueAlert(),
    };
  }

  if (isDeactivatedSubscriptionStatus(subscription.status)) {
    return {
      statusKind: MembershipStatusKind.Deactivated,
      statusKey: 'pro_hub.membership_status.deactivated',
      iconColor: IconColor.ErrorDefault,
      alert: deactivatedAlert(),
    };
  }

  if (
    subscription.status === SUBSCRIPTION_STATUSES.awaitingFunds ||
    (subscription.status === SUBSCRIPTION_STATUSES.active &&
      subscription.lastInvoice?.status === INVOICE_PAYMENT_STATUSES.FAILED)
  ) {
    return activeModel(subscription);
  }

  if (isMoneyAccountPlusFreeTrial(subscription)) {
    return FREE_TRIAL_MODEL;
  }

  if (isActiveSubscriptionStatus(subscription.status)) {
    return activeModel(subscription);
  }

  return UNAVAILABLE_MODEL;
};

/**
 * Returns true when the member still has active access (Active or FreeTrial).
 * A period-end cancellation that can still be resumed reports Active.
 * All other states report Inactive / Deactivated.
 */
export const isActiveMembershipStatus = (
  model: MembershipBannerModel,
): boolean =>
  model.statusKind === MembershipStatusKind.Active ||
  model.statusKind === MembershipStatusKind.FreeTrial;
