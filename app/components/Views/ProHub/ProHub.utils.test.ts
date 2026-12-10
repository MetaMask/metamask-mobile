import {
  CANCEL_TYPES,
  INVOICE_PAYMENT_STATUSES,
  PAYMENT_TYPES,
  PRODUCT_TYPES,
  RECURRING_INTERVALS,
  SUBSCRIPTION_STATUSES,
  type Subscription,
} from '@metamask/subscription-controller';
import I18n from '../../../../locales/i18n';
import {
  canResumeMembership,
  formatMemberSince,
  formatSignedEarnings,
  formatUsd,
  formatWholeUsd,
  formatGroupedNumber,
  hasPositiveEarnings,
  formatSubscriptionPeriodEnd,
  getAnnualMembershipPrice,
  getMembershipManageAction,
  isCancelBlocked,
  isMembershipPeriodEnded,
  isPeriodEndCancellationPending,
  MembershipManageAction,
} from './ProHub.utils';

describe('hasPositiveEarnings', () => {
  it.each(['$192.34', '+$192.34', '<$0.01', '$1,000.00'])(
    'returns true for %s',
    (input) => {
      expect(hasPositiveEarnings(input)).toBe(true);
    },
  );

  it.each(['$0.00', '+$0.00', '—', ''])('returns false for %s', (input) => {
    expect(hasPositiveEarnings(input)).toBe(false);
  });
});

describe('formatSignedEarnings', () => {
  it.each([
    ['$192.34', '+$192.34'],
    ['$1,000.00', '+$1,000.00'],
    ['$0.01', '+$0.01'],
  ])('adds a plus to %s', (input, expected) => {
    expect(formatSignedEarnings(input)).toBe(expected);
  });

  it.each(['$0.00', '—', '<$0.01'])('leaves %s without a sign', (input) => {
    expect(formatSignedEarnings(input)).toBe(input);
  });
});

describe('formatSubscriptionPeriodEnd', () => {
  const originalLocale = I18n.locale;

  afterEach(() => {
    I18n.locale = originalLocale;
  });

  it.each([
    ['2027-07-20T00:00:00.000Z', 'Jul 19, 2027'],
    ['2027-07-20T12:00:00.000Z', 'Jul 20, 2027'],
    ['2026-09-15T12:00:00.000Z', 'Sep 15, 2026'],
    ['2026-10-04T12:00:00.000Z', 'Oct 4, 2026'],
    ['2026-12-05T02:00:00.000Z', 'Dec 5, 2026'],
    ['2026-08-01T00:00:00.000Z', 'Jul 31, 2026'],
  ])('formats %s as the last included UTC day %s', (timestamp, expected) => {
    I18n.locale = 'en';

    expect(formatSubscriptionPeriodEnd(timestamp)).toBe(expected);
  });

  it('formats in the app language rather than English only', () => {
    I18n.locale = 'es';

    expect(formatSubscriptionPeriodEnd('2027-07-20T12:00:00.000Z')).toBe(
      '20 jul 2027',
    );
  });

  it('uses the UTC day even when the device calendar day differs', () => {
    // Jest runs with TZ=America/Toronto. 02:00 UTC is still the previous
    // evening there, while the exclusive end is still Jul 20 in UTC.
    I18n.locale = 'en';

    expect(formatSubscriptionPeriodEnd('2027-07-20T02:00:00.000Z')).toBe(
      'Jul 20, 2027',
    );
  });

  it('keeps a fallback timestamp on its own UTC day', () => {
    I18n.locale = 'en';

    expect(
      formatSubscriptionPeriodEnd('2026-09-20T12:00:00.000Z', {
        exclusivePeriodEnd: false,
      }),
    ).toBe('Sep 20, 2026');
  });

  it('shows the charge day for a midnight UTC renewal when exclusivePeriodEnd is false', () => {
    I18n.locale = 'en';

    expect(
      formatSubscriptionPeriodEnd('2027-07-20T00:00:00.000Z', {
        exclusivePeriodEnd: false,
      }),
    ).toBe('Jul 20, 2027');
  });

  it('returns undefined for a missing timestamp', () => {
    expect(formatSubscriptionPeriodEnd(undefined)).toBeUndefined();
  });

  it('returns undefined for an unparseable timestamp', () => {
    expect(formatSubscriptionPeriodEnd('not-a-date')).toBeUndefined();
  });
});

const createSubscription = (
  overrides: Partial<Subscription> = {},
): Subscription => ({
  id: 'money-account-plus-subscription',
  products: [
    {
      name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
      currency: 'usd',
      unitAmount: 9900,
      unitDecimals: 2,
    },
  ],
  currentPeriodStart: '2026-07-20T00:00:00.000Z',
  currentPeriodEnd: '2027-07-20T00:00:00.000Z',
  status: SUBSCRIPTION_STATUSES.active,
  interval: RECURRING_INTERVALS.year,
  paymentMethod: {
    type: PAYMENT_TYPES.byCard,
    card: {
      brand: 'visa',
      displayBrand: 'visa',
      last4: '4242',
    },
  },
  cancelType: CANCEL_TYPES.ALLOWED_AT_PERIOD_END,
  isEligibleForSupport: true,
  ...overrides,
});

describe('isPeriodEndCancellationPending', () => {
  const now = new Date('2026-10-07T00:00:00.000Z');

  it('is true for a payment-problem plan whose period end is still ahead', () => {
    const subscription = createSubscription({
      status: SUBSCRIPTION_STATUSES.pastDue,
      cancelAtPeriodEnd: true,
      currentPeriodEnd: '2027-07-20T00:00:00.000Z',
    });

    expect(isPeriodEndCancellationPending(subscription, now)).toBe(true);
  });

  it('is false when the period end is already past', () => {
    const subscription = createSubscription({
      status: SUBSCRIPTION_STATUSES.pastDue,
      cancelAtPeriodEnd: true,
      currentPeriodEnd: '2026-10-06T00:00:00.000Z',
    });

    expect(isPeriodEndCancellationPending(subscription, now)).toBe(false);
  });
});

describe('isMembershipPeriodEnded', () => {
  const now = new Date('2026-10-07T00:00:00.000Z');

  it.each([
    SUBSCRIPTION_STATUSES.active,
    SUBSCRIPTION_STATUSES.pastDue,
    SUBSCRIPTION_STATUSES.unpaid,
    SUBSCRIPTION_STATUSES.paused,
  ])('is true for a %s plan whose period end has passed', (status) => {
    const subscription = createSubscription({
      status,
      currentPeriodEnd: '2026-10-06T00:00:00.000Z',
    });

    expect(isMembershipPeriodEnded(subscription, now)).toBe(true);
  });

  it('is true when the period end is exactly now', () => {
    const subscription = createSubscription({
      currentPeriodEnd: now.toISOString(),
    });

    expect(isMembershipPeriodEnded(subscription, now)).toBe(true);
  });

  it('is false while the period end is still ahead', () => {
    const subscription = createSubscription({
      status: SUBSCRIPTION_STATUSES.unpaid,
      currentPeriodEnd: '2027-07-20T00:00:00.000Z',
    });

    expect(isMembershipPeriodEnded(subscription, now)).toBe(false);
  });

  it('is false when there is no period end or it cannot be parsed', () => {
    expect(
      isMembershipPeriodEnded(
        createSubscription({ currentPeriodEnd: undefined }),
        now,
      ),
    ).toBe(false);
    expect(
      isMembershipPeriodEnded(
        createSubscription({ currentPeriodEnd: 'not-a-date' }),
        now,
      ),
    ).toBe(false);
    expect(isMembershipPeriodEnded(undefined, now)).toBe(false);
  });
});

describe('canResumeMembership', () => {
  const now = new Date('2026-10-07T00:00:00.000Z');

  it('is true when cancellation is pending and the period end is still ahead', () => {
    const subscription = createSubscription({
      cancelAtPeriodEnd: true,
      currentPeriodEnd: '2027-07-20T00:00:00.000Z',
    });

    expect(canResumeMembership(subscription, now)).toBe(true);
  });

  it('is false when the period end is already past', () => {
    const subscription = createSubscription({
      cancelAtPeriodEnd: true,
      currentPeriodEnd: '2026-10-06T00:00:00.000Z',
    });

    expect(canResumeMembership(subscription, now)).toBe(false);
  });

  it('is false when the period end is exactly now', () => {
    const subscription = createSubscription({
      cancelAtPeriodEnd: true,
      currentPeriodEnd: now.toISOString(),
    });

    expect(canResumeMembership(subscription, now)).toBe(false);
  });

  it('is false when the period end is missing', () => {
    const subscription = createSubscription({
      cancelAtPeriodEnd: true,
      currentPeriodEnd: undefined,
    });

    expect(canResumeMembership(subscription, now)).toBe(false);
  });

  it('is false when the period end is not a date', () => {
    const subscription = createSubscription({
      cancelAtPeriodEnd: true,
      currentPeriodEnd: 'not-a-date',
    });

    expect(canResumeMembership(subscription, now)).toBe(false);
  });

  it.each([
    SUBSCRIPTION_STATUSES.pastDue,
    SUBSCRIPTION_STATUSES.paused,
    SUBSCRIPTION_STATUSES.unpaid,
    SUBSCRIPTION_STATUSES.awaitingFunds,
    SUBSCRIPTION_STATUSES.provisional,
  ])('is false for a %s plan even when the period end is ahead', (status) => {
    const subscription = createSubscription({
      status,
      cancelAtPeriodEnd: true,
      currentPeriodEnd: '2027-07-20T00:00:00.000Z',
    });

    expect(canResumeMembership(subscription, now)).toBe(false);
  });

  it('is false when the latest invoice failed', () => {
    const subscription = createSubscription({
      cancelAtPeriodEnd: true,
      currentPeriodEnd: '2027-07-20T00:00:00.000Z',
      lastInvoice: {
        id: 'inv-failed',
        status: INVOICE_PAYMENT_STATUSES.FAILED,
      },
    });

    expect(canResumeMembership(subscription, now)).toBe(false);
  });

  it('is false for a canceled subscription that is not pending period-end cancellation', () => {
    const subscription = createSubscription({
      status: SUBSCRIPTION_STATUSES.canceled,
      cancelAtPeriodEnd: false,
      currentPeriodEnd: '2027-07-20T00:00:00.000Z',
    });

    expect(canResumeMembership(subscription, now)).toBe(false);
  });

  it('is false when there is no subscription', () => {
    expect(canResumeMembership(undefined, now)).toBe(false);
  });
});

describe('getMembershipManageAction', () => {
  const now = new Date('2026-10-07T00:00:00.000Z');

  it('returns resume while a period-end cancellation can still be reversed', () => {
    const subscription = createSubscription({
      cancelAtPeriodEnd: true,
      currentPeriodEnd: '2027-07-20T00:00:00.000Z',
    });

    expect(getMembershipManageAction(subscription, now)).toBe(
      MembershipManageAction.Resume,
    );
  });

  it('returns hidden once the resume window has closed', () => {
    const subscription = createSubscription({
      cancelAtPeriodEnd: true,
      currentPeriodEnd: '2026-10-06T00:00:00.000Z',
    });

    expect(getMembershipManageAction(subscription, now)).toBe(
      MembershipManageAction.Hidden,
    );
  });

  it('hides resume when a past-due plan is also scheduled to cancel', () => {
    const subscription = createSubscription({
      status: SUBSCRIPTION_STATUSES.pastDue,
      cancelAtPeriodEnd: true,
      currentPeriodEnd: '2027-07-20T00:00:00.000Z',
    });

    expect(getMembershipManageAction(subscription, now)).toBe(
      MembershipManageAction.Hidden,
    );
  });

  it('returns cancel when the subscription is not pending cancellation', () => {
    expect(getMembershipManageAction(createSubscription(), now)).toBe(
      MembershipManageAction.Cancel,
    );
  });

  it('returns cancel when there is no subscription', () => {
    expect(getMembershipManageAction(undefined, now)).toBe(
      MembershipManageAction.Cancel,
    );
  });

  it.each([CANCEL_TYPES.ALLOWED_AT_PERIOD_END, CANCEL_TYPES.ALLOWED_IMMEDIATE])(
    'returns cancel when cancelType is %s',
    (cancelType) => {
      expect(
        getMembershipManageAction(createSubscription({ cancelType }), now),
      ).toBe(MembershipManageAction.Cancel);
    },
  );

  it.each([
    CANCEL_TYPES.NOT_ALLOWED,
    CANCEL_TYPES.NOT_ALLOWED_PENDING_VERIFICATION,
  ])('returns cancel blocked when cancelType is %s', (cancelType) => {
    expect(
      getMembershipManageAction(createSubscription({ cancelType }), now),
    ).toBe(MembershipManageAction.CancelBlocked);
  });

  it('returns hidden for a pending period-end cancellation even when cancel is blocked', () => {
    const subscription = createSubscription({
      cancelAtPeriodEnd: true,
      currentPeriodEnd: '2026-10-06T00:00:00.000Z',
      cancelType: CANCEL_TYPES.NOT_ALLOWED,
    });

    expect(getMembershipManageAction(subscription, now)).toBe(
      MembershipManageAction.Hidden,
    );
  });
});

describe('isCancelBlocked', () => {
  it.each([
    [CANCEL_TYPES.NOT_ALLOWED, true],
    [CANCEL_TYPES.NOT_ALLOWED_PENDING_VERIFICATION, true],
    [CANCEL_TYPES.ALLOWED_AT_PERIOD_END, false],
    [CANCEL_TYPES.ALLOWED_IMMEDIATE, false],
  ])('is %s -> %s', (cancelType, expected) => {
    expect(isCancelBlocked(createSubscription({ cancelType }))).toBe(expected);
  });

  it('is false when there is no subscription', () => {
    expect(isCancelBlocked(undefined)).toBe(false);
  });
});

describe('formatMemberSince', () => {
  const originalLocale = I18n.locale;

  beforeEach(() => {
    I18n.locale = 'en';
  });

  afterEach(() => {
    I18n.locale = originalLocale;
  });

  it('formats the month and year of the current period start', () => {
    const subscription = createSubscription({
      currentPeriodStart: '2027-01-15T10:00:00.000Z',
    });

    expect(formatMemberSince(subscription)).toBe('January 2027');
  });

  it('prefers the trial start over the current period start', () => {
    const subscription = createSubscription({
      trialStart: '2026-11-30T12:00:00.000Z',
      currentPeriodStart: '2027-01-15T10:00:00.000Z',
    });

    expect(formatMemberSince(subscription)).toBe('November 2026');
  });

  it('uses UTC so a month start does not slip to the month before', () => {
    const subscription = createSubscription({
      currentPeriodStart: '2027-02-01T00:00:00.000Z',
    });

    expect(formatMemberSince(subscription)).toBe('February 2027');
  });

  it('returns undefined without a subscription', () => {
    expect(formatMemberSince(undefined)).toBeUndefined();
  });

  it('returns undefined for an unparseable date', () => {
    const subscription = createSubscription({
      currentPeriodStart: 'not-a-date',
    });

    expect(formatMemberSince(subscription)).toBeUndefined();
  });
});

describe('formatGroupedNumber', () => {
  it('groups thousands without a currency symbol', () => {
    expect(formatGroupedNumber(1234567, 0)).toBe('1,234,567');
    expect(formatGroupedNumber(16384, 0)).toBe('16,384');
    expect(formatGroupedNumber(999, 0)).toBe('999');
  });

  it('shows fixed cents', () => {
    expect(formatGroupedNumber(500, 2)).toBe('500.00');
    expect(formatGroupedNumber(16384.3, 2)).toBe('16,384.30');
  });

  it('follows the app language', () => {
    const originalLocale = I18n.locale;
    I18n.locale = 'de';

    try {
      expect(formatGroupedNumber(16384.3, 2)).toBe('16.384,30');
    } finally {
      I18n.locale = originalLocale;
    }
  });
});

describe('formatWholeUsd', () => {
  it('shows small amounts without separators', () => {
    expect(formatWholeUsd(500)).toBe('$500');
  });

  it('groups thousands', () => {
    expect(formatWholeUsd(1000)).toBe('$1,000');
    expect(formatWholeUsd(12000)).toBe('$12,000');
  });

  it('rounds to whole dollars', () => {
    expect(formatWholeUsd(1000.6)).toBe('$1,001');
  });
});

describe('formatUsd', () => {
  it.each([
    [0, '$0.00'],
    [885, '$885.00'],
    [16384.34, '$16,384.34'],
    [1234567.891, '$1,234,567.89'],
    [-12.5, '-$12.50'],
  ])('formats %s as %s', (amount, expected) => {
    expect(formatUsd(amount)).toBe(expected);
  });

  it('shows two decimals', () => {
    expect(formatUsd(60.48)).toBe('$60.48');
  });

  it('groups thousands with two decimals', () => {
    expect(formatUsd(12000)).toBe('$12,000.00');
    expect(formatUsd(1234567.5)).toBe('$1,234,567.50');
  });
});

describe('getAnnualMembershipPrice', () => {
  const makeSubscription = (
    overrides: Partial<Subscription> = {},
  ): Subscription =>
    ({
      id: 'sub_1',
      products: [
        {
          name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
          currency: 'usd',
          unitAmount: 6195,
          unitDecimals: 2,
        },
      ],
      currentPeriodStart: '2026-01-01T00:00:00.000Z',
      currentPeriodEnd: '2027-01-01T00:00:00.000Z',
      status: SUBSCRIPTION_STATUSES.active,
      interval: RECURRING_INTERVALS.year,
      paymentMethod: { type: PAYMENT_TYPES.byCard },
      isEligibleForSupport: true,
      ...overrides,
    }) as Subscription;

  it('returns the annual price as-is', () => {
    expect(getAnnualMembershipPrice(makeSubscription())).toBe(61.95);
  });

  it('multiplies a monthly price by 12', () => {
    const subscription = makeSubscription({
      interval: RECURRING_INTERVALS.month,
      products: [
        {
          name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
          currency: 'usd',
          unitAmount: 999,
          unitDecimals: 2,
        },
      ],
    });

    expect(getAnnualMembershipPrice(subscription)).toBeCloseTo(119.88, 2);
  });

  it('returns undefined when subscription or Plus product is missing', () => {
    expect(getAnnualMembershipPrice(undefined)).toBeUndefined();
    expect(
      getAnnualMembershipPrice(makeSubscription({ products: [] })),
    ).toBeUndefined();
  });
});
