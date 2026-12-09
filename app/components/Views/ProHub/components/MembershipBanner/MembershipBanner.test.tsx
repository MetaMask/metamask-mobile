import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import {
  CANCEL_TYPES,
  PAYMENT_TYPES,
  PRODUCT_TYPES,
  RECURRING_INTERVALS,
  SUBSCRIPTION_STATUSES,
  type Subscription,
} from '@metamask/subscription-controller';
import I18n, { strings } from '../../../../../../locales/i18n';
import { ProHubTestIds } from '../../ProHub.testIds';
import MembershipBanner from './MembershipBanner';
import {
  getMembershipBannerModel,
  MembershipAlertAction,
  MembershipStatusKind,
} from './MembershipBanner.utils';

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
  currentPeriodEnd: '2026-10-12T12:00:00.000Z',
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

const renderBanner = (
  subscription: Subscription,
  onAction = jest.fn(),
  { rate }: { rate?: string } = { rate: '7.1%' },
) => {
  const model = getMembershipBannerModel(subscription);

  return {
    ...render(
      <MembershipBanner model={model} onAction={onAction} rate={rate} />,
    ),
    onAction,
  };
};

describe('MembershipBanner', () => {
  const originalLocale = I18n.locale;

  beforeEach(() => {
    I18n.locale = 'en';
  });

  afterEach(() => {
    I18n.locale = originalLocale;
  });

  it('renders nothing for Active with no alert', () => {
    const { queryByTestId } = renderBanner(createSubscription());

    expect(queryByTestId(ProHubTestIds.MEMBERSHIP_BANNER)).toBeNull();
    expect(
      queryByTestId(
        ProHubTestIds.MEMBERSHIP_ALERT_BANNER(MembershipStatusKind.Overdue),
      ),
    ).toBeNull();
  });

  it('renders only the resume failure when there is no alert', () => {
    const model = getMembershipBannerModel(createSubscription());

    const { getByTestId, queryByTestId } = render(
      <MembershipBanner
        model={model}
        onAction={jest.fn()}
        actionErrorMessage={strings('pro_hub.membership.resume_failed')}
      />,
    );

    expect(
      getByTestId(ProHubTestIds.MEMBERSHIP_RESUME_ERROR),
    ).toHaveTextContent(strings('pro_hub.membership.resume_failed'));
    expect(
      queryByTestId(
        ProHubTestIds.MEMBERSHIP_ALERT_BANNER(MembershipStatusKind.Active),
      ),
    ).toBeNull();
  });

  it('renders Active with the cancelled alert while a period-end cancel can be resumed', () => {
    const onAction = jest.fn();
    const { getByTestId } = renderBanner(
      createSubscription({
        cancelAtPeriodEnd: true,
        currentPeriodEnd: '2099-01-15T12:00:00.000Z',
      }),
      onAction,
    );

    expect(
      getByTestId(
        ProHubTestIds.MEMBERSHIP_ALERT_BANNER(MembershipStatusKind.Active),
      ),
    ).toHaveTextContent(
      strings('pro_hub.membership_alert.pending_cancel.description', {
        date: 'Jan 15, 2099',
        rate: '7.1%',
      }),
      { exact: false },
    );

    expect(
      getByTestId(
        ProHubTestIds.MEMBERSHIP_ALERT_ACTION(MembershipStatusKind.Active),
      ),
    ).toHaveTextContent(
      strings('pro_hub.membership_alert.pending_cancel.action'),
    );

    fireEvent.press(
      getByTestId(
        ProHubTestIds.MEMBERSHIP_ALERT_ACTION(MembershipStatusKind.Active),
      ),
    );

    expect(onAction).toHaveBeenCalledWith(MembershipAlertAction.Resume);
  });

  it('disables resume and shows the failure while uncancel is in flight', () => {
    const onAction = jest.fn();
    const model = getMembershipBannerModel(
      createSubscription({
        cancelAtPeriodEnd: true,
        currentPeriodEnd: '2099-01-15T12:00:00.000Z',
      }),
    );

    const { getByTestId } = render(
      <MembershipBanner
        model={model}
        onAction={onAction}
        isActionBusy
        actionErrorMessage={strings('pro_hub.membership.resume_failed')}
      />,
    );

    const action = getByTestId(
      ProHubTestIds.MEMBERSHIP_ALERT_ACTION(MembershipStatusKind.Active),
    );

    expect(action.props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: true, busy: true }),
    );
    expect(
      getByTestId(ProHubTestIds.MEMBERSHIP_RESUME_ERROR),
    ).toHaveTextContent(strings('pro_hub.membership.resume_failed'));
    expect(getByTestId(ProHubTestIds.MEMBERSHIP_RESUME_ERROR).props).toEqual(
      expect.objectContaining({
        accessibilityRole: 'alert',
        accessibilityLiveRegion: 'polite',
      }),
    );
  });

  it('shows only the spinner on the resume button while uncancel is in flight', () => {
    const model = getMembershipBannerModel(
      createSubscription({
        cancelAtPeriodEnd: true,
        currentPeriodEnd: '2099-01-15T12:00:00.000Z',
      }),
    );

    const { queryByText } = render(
      <MembershipBanner model={model} onAction={jest.fn()} isActionBusy />,
    );

    expect(
      queryByText(strings('pro_hub.membership.resume_in_progress')),
    ).toBeNull();
  });

  it('disables Add funds and shows it as busy while checking the balance', () => {
    const model = getMembershipBannerModel(
      createSubscription({ status: SUBSCRIPTION_STATUSES.pastDue }),
    );
    const { getByTestId } = render(
      <MembershipBanner model={model} onAction={jest.fn()} isActionBusy />,
    );

    expect(
      getByTestId(
        ProHubTestIds.MEMBERSHIP_ALERT_ACTION(MembershipStatusKind.Overdue),
      ).props.accessibilityState,
    ).toEqual(expect.objectContaining({ disabled: true, busy: true }));
  });

  it('renders Overdue with the payment-failed alert', () => {
    const onAction = jest.fn();
    const { getByTestId } = renderBanner(
      createSubscription({ status: SUBSCRIPTION_STATUSES.pastDue }),
      onAction,
    );

    expect(
      getByTestId(
        ProHubTestIds.MEMBERSHIP_ALERT_BANNER(MembershipStatusKind.Overdue),
      ),
    ).toHaveTextContent(
      strings('pro_hub.membership_alert.payment_failed.title'),
      {
        exact: false,
      },
    );
    expect(
      getByTestId(
        ProHubTestIds.MEMBERSHIP_ALERT_ACTION(MembershipStatusKind.Overdue),
      ),
    ).toHaveTextContent(
      strings('pro_hub.membership_alert.payment_failed.action'),
    );

    fireEvent.press(
      getByTestId(
        ProHubTestIds.MEMBERSHIP_ALERT_ACTION(MembershipStatusKind.Overdue),
      ),
    );

    expect(onAction).toHaveBeenCalledWith(MembershipAlertAction.AddFunds);
  });

  it('renders Deactivated with the inactive alert', () => {
    const { getByTestId } = renderBanner(
      createSubscription({ status: SUBSCRIPTION_STATUSES.paused }),
    );

    expect(
      getByTestId(
        ProHubTestIds.MEMBERSHIP_ALERT_BANNER(MembershipStatusKind.Deactivated),
      ),
    ).toHaveTextContent(strings('pro_hub.membership_alert.inactive.title'), {
      exact: false,
    });
  });

  it('renders the awaiting-funds title with the due date', () => {
    const { getByTestId } = renderBanner(
      createSubscription({ status: SUBSCRIPTION_STATUSES.awaitingFunds }),
    );

    expect(
      getByTestId(
        ProHubTestIds.MEMBERSHIP_ALERT_BANNER(MembershipStatusKind.Active),
      ),
    ).toHaveTextContent(
      strings('pro_hub.membership_alert.low_balance.title', {
        date: 'Oct 12, 2026',
      }),
      { exact: false },
    );
  });

  it('renders Cancelled with the renew-before date', () => {
    const { getByTestId } = renderBanner(
      createSubscription({ status: SUBSCRIPTION_STATUSES.canceled }),
    );

    expect(
      getByTestId(
        ProHubTestIds.MEMBERSHIP_ALERT_BANNER(MembershipStatusKind.Cancelled),
      ),
    ).toHaveTextContent(
      strings('pro_hub.membership_alert.cancelled.description', {
        date: 'Oct 12, 2026',
        rate: '7.1%',
      }),
      { exact: false },
    );
    expect(
      getByTestId(
        ProHubTestIds.MEMBERSHIP_ALERT_ACTION(MembershipStatusKind.Cancelled),
      ),
    ).toHaveTextContent(strings('pro_hub.membership_alert.cancelled.action'));
  });

  it('names no rate in the renew text when the rate is not loaded', () => {
    const { getByTestId } = renderBanner(
      createSubscription({ status: SUBSCRIPTION_STATUSES.canceled }),
      jest.fn(),
      {},
    );

    expect(
      getByTestId(
        ProHubTestIds.MEMBERSHIP_ALERT_BANNER(MembershipStatusKind.Cancelled),
      ),
    ).toHaveTextContent(
      strings('pro_hub.membership_alert.cancelled.description_no_rate', {
        date: 'Oct 12, 2026',
      }),
      { exact: false },
    );
  });

  it('names no rate in the resume text when the rate is not loaded', () => {
    const { getByTestId } = renderBanner(
      createSubscription({
        cancelAtPeriodEnd: true,
        currentPeriodEnd: '2099-01-15T12:00:00.000Z',
      }),
      jest.fn(),
      {},
    );

    expect(
      getByTestId(
        ProHubTestIds.MEMBERSHIP_ALERT_BANNER(MembershipStatusKind.Active),
      ),
    ).toHaveTextContent(
      strings('pro_hub.membership_alert.pending_cancel.description_no_rate', {
        date: 'Jan 15, 2099',
      }),
      { exact: false },
    );
  });
});
