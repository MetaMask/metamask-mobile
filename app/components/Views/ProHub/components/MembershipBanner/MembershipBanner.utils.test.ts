import {
  BannerAlertSeverity,
  IconColor,
} from '@metamask/design-system-react-native';
import {
  CANCEL_TYPES,
  PAYMENT_TYPES,
  PRODUCT_TYPES,
  RECURRING_INTERVALS,
  INVOICE_PAYMENT_STATUSES,
  REFUND_STATUSES,
  SUBSCRIPTION_STATUSES,
  type Subscription,
  type SubscriptionRefund,
} from '@metamask/subscription-controller';
import I18n from '../../../../../../locales/i18n';
import {
  getMembershipBannerModel,
  MembershipAlertAction,
  MembershipStatusKind,
} from './MembershipBanner.utils';

const PERIOD_END = '2026-10-12T12:00:00.000Z';

const createSubscription = (
  overrides: Partial<Subscription> = {},
): Subscription => ({
  id: 'sub-plus',
  products: [
    {
      name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
      currency: 'usd',
      unitAmount: 500,
      unitDecimals: 2,
    },
  ],
  currentPeriodStart: '2026-09-12T12:00:00.000Z',
  currentPeriodEnd: PERIOD_END,
  status: SUBSCRIPTION_STATUSES.active,
  interval: RECURRING_INTERVALS.month,
  paymentMethod: {
    type: PAYMENT_TYPES.byCard,
    card: { brand: 'visa', displayBrand: 'visa', last4: '4242' },
  },
  cancelType: CANCEL_TYPES.ALLOWED_AT_PERIOD_END,
  isEligibleForSupport: true,
  ...overrides,
});

describe('getMembershipBannerModel', () => {
  const originalLocale = I18n.locale;

  beforeEach(() => {
    I18n.locale = 'en';
  });

  afterEach(() => {
    I18n.locale = originalLocale;
  });

  it('shows Active with no alert for an active plan', () => {
    const subscription = createSubscription({
      status: SUBSCRIPTION_STATUSES.active,
      trialPeriodDays: 14,
      trialEnd: '2026-10-04T12:00:00.000Z',
    });

    const model = getMembershipBannerModel(subscription);

    expect(model).toEqual({
      statusKind: MembershipStatusKind.Active,
      statusKey: 'pro_hub.membership_status.active',
    });
  });

  it('keeps Active and shows the cancelled alert while a period-end cancel can be resumed', () => {
    const subscription = createSubscription({
      status: SUBSCRIPTION_STATUSES.active,
      cancelAtPeriodEnd: true,
      currentPeriodEnd: '2099-01-15T12:00:00.000Z',
    });

    const model = getMembershipBannerModel(subscription);

    expect(model.statusKind).toBe(MembershipStatusKind.Active);
    expect(model.statusKey).toBe('pro_hub.membership_status.active');
    expect(model.iconColor).toBe(IconColor.WarningDefault);
    expect(model.alert).toEqual({
      severity: BannerAlertSeverity.Warning,
      titleKey: 'pro_hub.membership_alert.cancelled.title',
      descriptionKey: 'pro_hub.membership_alert.pending_cancel.description',
      descriptionValues: { date: 'Jan 15, 2099' },
      actionKey: 'pro_hub.membership_alert.pending_cancel.action',
      action: MembershipAlertAction.Resume,
    });
  });

  it('keeps Active and shows the cancelled alert when a trial is pending period-end cancellation', () => {
    const subscription = createSubscription({
      status: SUBSCRIPTION_STATUSES.trialing,
      trialPeriodDays: 14,
      cancelAtPeriodEnd: true,
      currentPeriodEnd: '2099-01-15T12:00:00.000Z',
    });

    const model = getMembershipBannerModel(subscription);

    expect(model.statusKind).toBe(MembershipStatusKind.Active);
    expect(model.alert?.titleKey).toBe(
      'pro_hub.membership_alert.cancelled.title',
    );
    expect(model.alert?.descriptionKey).toBe(
      'pro_hub.membership_alert.pending_cancel.description',
    );
    expect(model.alert?.action).toBe(MembershipAlertAction.Resume);
  });

  it.each([
    SUBSCRIPTION_STATUSES.pastDue,
    SUBSCRIPTION_STATUSES.paused,
    SUBSCRIPTION_STATUSES.unpaid,
    SUBSCRIPTION_STATUSES.awaitingFunds,
  ])(
    'shows the pending-cancel alert with Resume for a scheduled %s cancel',
    (status) => {
      const model = getMembershipBannerModel(
        createSubscription({
          status,
          cancelAtPeriodEnd: true,
          currentPeriodEnd: '2099-01-15T12:00:00.000Z',
        }),
      );

      expect(model.statusKind).toBe(MembershipStatusKind.Active);
      expect(model.alert?.titleKey).toBe(
        'pro_hub.membership_alert.cancelled.title',
      );
      expect(model.alert?.action).toBe(MembershipAlertAction.Resume);
    },
  );

  it('shows the pending-cancel alert with Resume when an active plan with a failed invoice is scheduled to cancel', () => {
    const model = getMembershipBannerModel(
      createSubscription({
        status: SUBSCRIPTION_STATUSES.active,
        cancelAtPeriodEnd: true,
        currentPeriodEnd: '2099-01-15T12:00:00.000Z',
        lastInvoice: {
          id: 'inv-failed',
          status: INVOICE_PAYMENT_STATUSES.FAILED,
        },
      }),
    );

    expect(model.statusKind).toBe(MembershipStatusKind.Active);
    expect(model.alert?.titleKey).toBe(
      'pro_hub.membership_alert.cancelled.title',
    );
    expect(model.alert?.action).toBe(MembershipAlertAction.Resume);
  });

  it('shows Active with no alert when a period-end cancel can no longer be resumed', () => {
    const subscription = createSubscription({
      status: SUBSCRIPTION_STATUSES.active,
      cancelAtPeriodEnd: true,
      currentPeriodEnd: '2020-01-01T12:00:00.000Z',
    });

    const model = getMembershipBannerModel(subscription);

    expect(model).toEqual({
      statusKind: MembershipStatusKind.Active,
      statusKey: 'pro_hub.membership_status.active',
    });
  });

  it('shows Active with no alert for a provisional plan that is not a trial', () => {
    const model = getMembershipBannerModel(
      createSubscription({ status: SUBSCRIPTION_STATUSES.provisional }),
    );

    expect(model).toEqual({
      statusKind: MembershipStatusKind.Active,
      statusKey: 'pro_hub.membership_status.active',
    });
  });

  it('shows Free trial with no alert for a provisional plan that still has trial days', () => {
    const model = getMembershipBannerModel(
      createSubscription({
        status: SUBSCRIPTION_STATUSES.provisional,
        trialPeriodDays: 14,
      }),
    );

    expect(model).toEqual({
      statusKind: MembershipStatusKind.FreeTrial,
      statusKey: 'pro_hub.membership_status.free_trial',
    });
  });

  it('shows Free trial with no alert for a trialing plan', () => {
    const model = getMembershipBannerModel(
      createSubscription({
        status: SUBSCRIPTION_STATUSES.trialing,
        trialPeriodDays: 14,
        trialEnd: '2026-10-04T12:00:00.000Z',
      }),
    );

    expect(model).toEqual({
      statusKind: MembershipStatusKind.FreeTrial,
      statusKey: 'pro_hub.membership_status.free_trial',
    });
  });

  it('shows Unavailable when no subscription has loaded', () => {
    expect(getMembershipBannerModel()).toEqual({
      statusKind: MembershipStatusKind.Unavailable,
      statusKey: 'pro_hub.membership_status.unavailable',
    });
  });

  it.each([
    SUBSCRIPTION_STATUSES.incomplete,
    SUBSCRIPTION_STATUSES.incompleteExpired,
  ])('shows Unavailable for an unmapped %s plan', (status) => {
    const model = getMembershipBannerModel(createSubscription({ status }));

    expect(model).toEqual({
      statusKind: MembershipStatusKind.Unavailable,
      statusKey: 'pro_hub.membership_status.unavailable',
    });
  });

  it('shows Overdue and the payment-failed alert for a past-due plan', () => {
    const subscription = createSubscription({
      status: SUBSCRIPTION_STATUSES.pastDue,
    });

    const model = getMembershipBannerModel(subscription);

    expect(model.statusKind).toBe(MembershipStatusKind.Overdue);
    expect(model.statusKey).toBe('pro_hub.membership_status.overdue');
    expect(model.iconColor).toBe(IconColor.ErrorDefault);
    expect(model.alert).toEqual({
      severity: BannerAlertSeverity.Danger,
      titleKey: 'pro_hub.membership_alert.payment_failed.title',
      descriptionKey: 'pro_hub.membership_alert.payment_failed.description',
      actionKey: 'pro_hub.membership_alert.payment_failed.action',
      action: MembershipAlertAction.AddFunds,
    });
  });

  it.each([SUBSCRIPTION_STATUSES.paused, SUBSCRIPTION_STATUSES.unpaid])(
    'shows Deactivated and the inactive alert for a %s plan',
    (status) => {
      const subscription = createSubscription({ status });

      const model = getMembershipBannerModel(subscription);

      expect(model.statusKind).toBe(MembershipStatusKind.Deactivated);
      expect(model.statusKey).toBe('pro_hub.membership_status.deactivated');
      expect(model.iconColor).toBe(IconColor.ErrorDefault);
      expect(model.alert).toEqual({
        severity: BannerAlertSeverity.Danger,
        titleKey: 'pro_hub.membership_alert.inactive.title',
        descriptionKey: 'pro_hub.membership_alert.inactive.description',
        actionKey: 'pro_hub.membership_alert.inactive.action',
        action: MembershipAlertAction.AddFunds,
      });
    },
  );

  it('shows Cancelled and the renew-before date for a canceled plan', () => {
    const subscription = createSubscription({
      status: SUBSCRIPTION_STATUSES.canceled,
      canceledAt: '2026-09-20T12:00:00.000Z',
    });

    const model = getMembershipBannerModel(subscription);

    expect(model.statusKind).toBe(MembershipStatusKind.Cancelled);
    expect(model.statusKey).toBe('pro_hub.membership_status.cancelled');
    expect(model.iconColor).toBe(IconColor.WarningDefault);
    expect(model.alert).toEqual({
      severity: BannerAlertSeverity.Warning,
      titleKey: 'pro_hub.membership_alert.cancelled.title',
      descriptionKey: 'pro_hub.membership_alert.cancelled.description',
      descriptionValues: { date: 'Oct 12, 2026' },
      actionKey: 'pro_hub.membership_alert.cancelled.action',
      action: MembershipAlertAction.Renew,
    });
  });

  it('uses canceledAt when a cancelled plan has no period end', () => {
    const subscription = createSubscription({
      status: SUBSCRIPTION_STATUSES.canceled,
      currentPeriodEnd: undefined,
      canceledAt: '2026-09-20T12:00:00.000Z',
    });

    const model = getMembershipBannerModel(subscription);

    expect(model.alert?.descriptionKey).toBe(
      'pro_hub.membership_alert.cancelled.description',
    );
    expect(model.alert?.descriptionValues).toEqual({ date: 'Sep 20, 2026' });
  });

  it('omits the cancelled description when the plan has no date', () => {
    const subscription = createSubscription({
      status: SUBSCRIPTION_STATUSES.canceled,
      currentPeriodEnd: undefined,
      canceledAt: undefined,
    });

    const model = getMembershipBannerModel(subscription);

    expect(model.alert?.titleKey).toBe(
      'pro_hub.membership_alert.cancelled.title',
    );
    expect(model.alert?.descriptionKey).toBeUndefined();
    expect(model.alert?.descriptionValues).toBeUndefined();
  });

  it('shows the renewal-failed alert when the latest invoice failed', () => {
    const subscription = createSubscription({
      lastInvoice: {
        id: 'inv-failed',
        status: INVOICE_PAYMENT_STATUSES.FAILED,
      },
    });

    const model = getMembershipBannerModel(subscription);

    expect(model.statusKind).toBe(MembershipStatusKind.Active);
    expect(model.iconColor).toBe(IconColor.WarningDefault);
    expect(model.alert?.titleKey).toBe(
      'pro_hub.membership_alert.renewal_failed.title',
    );
    expect(model.alert?.action).toBe(MembershipAlertAction.AddFunds);
  });

  it('uses endDate when an awaiting-funds plan has no period end', () => {
    const subscription = createSubscription({
      status: SUBSCRIPTION_STATUSES.awaitingFunds,
      currentPeriodEnd: undefined,
      endDate: '2026-11-01T12:00:00.000Z',
    });

    const model = getMembershipBannerModel(subscription);

    expect(model.alert?.titleKey).toBe(
      'pro_hub.membership_alert.low_balance.title',
    );
    expect(model.alert?.descriptionValues).toEqual({ date: 'Nov 1, 2026' });
  });

  it('uses the description as the title when an awaiting-funds plan has no date', () => {
    const subscription = createSubscription({
      status: SUBSCRIPTION_STATUSES.awaitingFunds,
      currentPeriodEnd: undefined,
      endDate: undefined,
    });

    const model = getMembershipBannerModel(subscription);

    expect(model.alert?.titleKey).toBe(
      'pro_hub.membership_alert.low_balance.title_no_date',
    );
    expect(model.alert?.descriptionKey).toBe(
      'pro_hub.membership_alert.low_balance.description_no_date',
    );
    expect(model.alert?.descriptionValues).toBeUndefined();
  });

  it('shows the add-funds alert while a plan is waiting for funds', () => {
    const subscription = createSubscription({
      status: SUBSCRIPTION_STATUSES.awaitingFunds,
    });

    const model = getMembershipBannerModel(subscription);

    expect(model.statusKind).toBe(MembershipStatusKind.Active);
    expect(model.iconColor).toBe(IconColor.PrimaryDefault);
    expect(model.alert).toEqual({
      severity: BannerAlertSeverity.Info,
      titleKey: 'pro_hub.membership_alert.low_balance.title',
      descriptionKey: 'pro_hub.membership_alert.low_balance.description',
      descriptionValues: { date: 'Oct 12, 2026' },
      actionKey: 'pro_hub.membership_alert.low_balance.action',
      action: MembershipAlertAction.AddFunds,
    });
  });
  describe('withdrawn subscription', () => {
    const withdrawnSubscription = createSubscription({
      status: SUBSCRIPTION_STATUSES.canceled,
      refundRequestedAt: '2026-09-20T12:00:00.000Z',
    });
    const refundWith = (
      status: (typeof REFUND_STATUSES)[keyof typeof REFUND_STATUSES],
    ): SubscriptionRefund => ({
      id: '3f1c2d4e-5a6b-4c7d-8e9f-0123456789ab',
      status,
      unitAmount: 4999,
      unitDecimals: 2,
      currency: 'usd',
      requestedAt: '2026-09-20T12:00:00.000Z',
      statusUpdatedAt: '2026-09-20T12:00:00.000Z',
      deadline: '2026-10-04T12:00:00.000Z',
      confirmationFileUrl: null,
    });
    const withdrawn = (
      status: (typeof REFUND_STATUSES)[keyof typeof REFUND_STATUSES],
    ) => getMembershipBannerModel(withdrawnSubscription, refundWith(status));

    it.each([REFUND_STATUSES.PENDING, REFUND_STATUSES.PROCESSING])(
      'shows the pending refund with the deadline and reference for %s',
      (status) => {
        const model = withdrawn(status);

        expect(model.statusKind).toBe(MembershipStatusKind.Withdrawn);
        expect(model.statusKey).toBe('pro_hub.membership_status.deactivated');
        expect(model.alert).toEqual({
          severity: BannerAlertSeverity.Info,
          titleKey: 'pro_hub.membership_alert.withdrawn.title',
          descriptionKey:
            'pro_hub.membership_alert.withdrawn.pending_description',
          descriptionValues: {
            amount: '$49.99',
            reference: '3f1c***89ab',
            date: 'Oct 4, 2026',
          },
          actionKey: 'pro_hub.membership_alert.withdrawn.details_action',
          action: MembershipAlertAction.ViewWithdrawal,
        });
      },
    );

    it('shows a sent refund', () => {
      const model = withdrawn(REFUND_STATUSES.SUCCEEDED);

      expect(model.alert).toMatchObject({
        severity: BannerAlertSeverity.Info,
        descriptionKey:
          'pro_hub.membership_alert.withdrawn.succeeded_description',
        descriptionValues: { amount: '$49.99' },
        action: MembershipAlertAction.ViewWithdrawal,
      });
    });

    it('asks the user to contact support when the refund failed', () => {
      const model = withdrawn(REFUND_STATUSES.FAILED);

      expect(model.iconColor).toBe(IconColor.ErrorDefault);
      expect(model.alert).toMatchObject({
        severity: BannerAlertSeverity.Danger,
        titleKey: 'pro_hub.membership_alert.withdrawn.failed_title',
        action: MembershipAlertAction.ContactSupport,
      });
    });

    it('beats the canceled model', () => {
      expect(withdrawn(REFUND_STATUSES.PENDING).statusKind).not.toBe(
        MembershipStatusKind.Cancelled,
      );
    });

    it('shows the withdrawn status without an alert until the refund loads', () => {
      const model = getMembershipBannerModel(withdrawnSubscription);

      expect(model.statusKind).toBe(MembershipStatusKind.Withdrawn);
      expect(model.alert).toBeUndefined();
    });
  });
});
