import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import {
  CANCEL_TYPES,
  PAYMENT_TYPES,
  PRODUCT_TYPES,
  RECURRING_INTERVALS,
  SUBSCRIPTION_STATUSES,
  type Subscription,
} from '@metamask/subscription-controller';
import Membership from './Membership';
import { MembershipTestIds } from './Membership.testIds';
import { ResumeMembershipSheetTestIds } from '../../components/ResumeMembershipSheet';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import type { RootState } from '../../../../../reducers';
import configureStore from '../../../../../util/test/configureStore';
import { formatSubscriptionFiat } from '../../../../../util/subscription/formatSubscriptionFiat';

// ─── Navigation ───────────────────────────────────────────────────────────────

let mockGoBack: jest.Mock;
let mockNavigate: jest.Mock;
const mockUnCancelSubscription = jest.fn();
const mockGetBillingPortalUrl = jest.fn();
const mockLoggerError = jest.fn();
const mockUseProHubTotalEarnings = jest.fn();
const BILLING_PORTAL_URL = 'https://billing.stripe.com/p/session/test';

const mockUseRefundEligibility = jest.fn();
const mockTrackWithdrawEvent = jest.fn();

jest.mock('../../hooks/useRefundEligibility', () => ({
  useRefundEligibility: () => mockUseRefundEligibility(),
}));

jest.mock('../../hooks/useWithdrawAnalytics', () => ({
  ...jest.requireActual('../../hooks/useWithdrawAnalytics'),
  useWithdrawAnalytics: () => ({ trackWithdrawEvent: mockTrackWithdrawEvent }),
}));

jest.mock('../../hooks/useProHubTotalEarnings', () => ({
  useProHubTotalEarnings: () => mockUseProHubTotalEarnings(),
}));

jest.mock('../../../../UI/Money/hooks/useMoneyPremiumVaultRate', () => ({
  __esModule: true,
  default: () => ({ ratePercentFormatted: '7%' }),
}));

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({ goBack: mockGoBack, navigate: mockNavigate }),
  };
});

// ─── Tailwind ─────────────────────────────────────────────────────────────────

jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      SubscriptionController: {
        unCancelSubscription: (...args: unknown[]) =>
          mockUnCancelSubscription(...args),
        getBillingPortalUrl: (...args: unknown[]) =>
          mockGetBillingPortalUrl(...args),
      },
    },
  },
}));

jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: {
    error: (...args: unknown[]) => mockLoggerError(...args),
  },
}));

jest.mock('@metamask/design-system-twrnc-preset', () => ({
  useTailwind: () => ({
    style: (..._args: unknown[]) => ({}),
  }),
}));

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Escapes all regex special characters so a plain string can be used
 * as a partial-match pattern inside toHaveTextContent().
 */
const toRegex = (s: string) =>
  new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

const subscription: Subscription = {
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
};

const createStoreState = (
  membershipSubscription: Subscription | null = subscription,
) =>
  ({
    engine: {
      backgroundState: {
        SubscriptionController: {
          subscriptions:
            membershipSubscription === null ? [] : [membershipSubscription],
          trialedProducts: [],
        },
      },
    },
  }) as unknown as RootState;

const renderMembership = (
  membershipSubscription: Subscription | null = subscription,
) =>
  render(
    <Provider store={configureStore(createStoreState(membershipSubscription))}>
      <Membership />
    </Provider>,
  );

// ─── Suite ────────────────────────────────────────────────────────────────────

describe('Membership', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseRefundEligibility.mockReturnValue({
      data: { eligible: true, windowEndsAt: null },
    });
    mockGoBack = jest.fn();
    mockNavigate = jest.fn();
    mockUnCancelSubscription.mockResolvedValue(undefined);
    mockGetBillingPortalUrl.mockResolvedValue({ url: BILLING_PORTAL_URL });
    mockUseProHubTotalEarnings.mockReturnValue({
      amount: '$0.00',
      isLoading: false,
    });
  });

  // ── Rendering ──────────────────────────────────────────────────────────────

  describe('Rendering', () => {
    it('renders the container', () => {
      const { getByTestId } = renderMembership();

      expect(getByTestId(MembershipTestIds.CONTAINER)).toBeOnTheScreen();
    });

    it('renders the back button', () => {
      const { getByTestId } = renderMembership();

      expect(getByTestId(MembershipTestIds.BACK_BUTTON)).toBeOnTheScreen();
    });

    it('renders the header title from i18n', () => {
      const { getByTestId } = renderMembership();

      expect(getByTestId(MembershipTestIds.HEADER_TITLE)).toHaveTextContent(
        strings('pro_hub.membership.header_title'),
      );
    });

    it('marks every section heading as a header for screen readers', () => {
      const { getByText } = renderMembership();

      [
        'pro_hub.membership.title',
        'pro_hub.membership.payment_details',
        'pro_hub.membership.manage',
      ].forEach((key) => {
        expect(getByText(strings(key)).props.accessibilityRole).toBe('header');
      });
    });

    it('renders the title from i18n', () => {
      const { getByTestId } = renderMembership();

      expect(getByTestId(MembershipTestIds.TITLE)).toHaveTextContent(
        strings('pro_hub.membership.title'),
      );
    });
  });

  // ── Stats section ──────────────────────────────────────────────────────────

  describe('stats section', () => {
    it('renders the stats section', () => {
      const { getByTestId } = renderMembership();

      expect(getByTestId(MembershipTestIds.STATS_SECTION)).toBeOnTheScreen();
    });

    it('renders the status row as Active for an active plan', () => {
      const { getByTestId } = renderMembership();

      expect(getByTestId(MembershipTestIds.STATUS_ROW)).toHaveTextContent(
        toRegex(strings('pro_hub.membership_status.active')),
      );
    });

    it('renders the status row as Inactive for an inactive plan', () => {
      const { getByTestId } = renderMembership({
        ...subscription,
        status: SUBSCRIPTION_STATUSES.unpaid,
      });

      expect(getByTestId(MembershipTestIds.STATUS_ROW)).toHaveTextContent(
        toRegex(strings('pro_hub.membership_status.deactivated')),
      );
    });

    it('renders the annual plan from SubscriptionController state', () => {
      const { getByTestId } = renderMembership();

      expect(getByTestId(MembershipTestIds.PLAN_ROW)).toHaveTextContent(
        toRegex(strings('pro_subscription.plans.annual.label')),
      );
    });

    it('renders the trial label as the plan value while the plan is in a trial', () => {
      const { getByTestId } = renderMembership({
        ...subscription,
        status: SUBSCRIPTION_STATUSES.trialing,
        trialPeriodDays: 14,
      });

      expect(getByTestId(MembershipTestIds.PLAN_ROW)).toHaveTextContent(
        toRegex(strings('pro_subscription.plans.trial', { days: 14 })),
      );
    });

    it('renders the membership value from Pro Hub total earnings', () => {
      mockUseProHubTotalEarnings.mockReturnValue({
        amount: '$20.00',
        isLoading: false,
      });

      const { getByTestId } = renderMembership();
      const membershipValueRow = getByTestId(
        MembershipTestIds.LIFETIME_EARNINGS_ROW,
      );

      expect(membershipValueRow).toHaveTextContent(
        toRegex(strings('pro_hub.membership.membership_value')),
      );
      expect(membershipValueRow).toHaveTextContent(toRegex('$20.00'));
    });

    it('renders the membership value placeholder when earnings are unavailable', () => {
      mockUseProHubTotalEarnings.mockReturnValue({
        amount: '—',
        isLoading: false,
      });

      const { getByTestId } = renderMembership();
      const membershipValueRow = getByTestId(
        MembershipTestIds.LIFETIME_EARNINGS_ROW,
      );

      expect(membershipValueRow).toHaveTextContent(toRegex('—'));
    });
  });

  // ── Payment details section ────────────────────────────────────────────────

  describe('payment details section', () => {
    it('renders the payment section', () => {
      const { getByTestId } = renderMembership();

      expect(getByTestId(MembershipTestIds.PAYMENT_SECTION)).toBeOnTheScreen();
    });

    it('renders the payment details heading from i18n', () => {
      // Use getByText to target the exact Text node, not the whole section container.
      const { getByText } = renderMembership();

      expect(
        getByText(strings('pro_hub.membership.payment_details')),
      ).toBeOnTheScreen();
    });

    it('renders the total row with only the plan price', () => {
      const { getByTestId } = renderMembership();
      const totalRow = getByTestId(MembershipTestIds.TOTAL_ROW);

      expect(totalRow).toHaveTextContent(
        toRegex(formatSubscriptionFiat(99, 'usd')),
      );
    });

    it('renders the paying with row with payment method', () => {
      const { getByTestId } = renderMembership();

      expect(getByTestId(MembershipTestIds.PAYING_WITH_ROW)).toHaveTextContent(
        toRegex('VISA •••• 4242'),
      );
    });

    it('hides the money icon beside a card payment', () => {
      const { queryByTestId } = renderMembership();

      expect(
        queryByTestId(MembershipTestIds.PAYING_WITH_MONEY_ICON),
      ).toBeNull();
    });

    it('shows the money icon beside a Money account payment', () => {
      const { getByTestId } = renderMembership({
        ...subscription,
        paymentMethod: {
          type: PAYMENT_TYPES.byCrypto,
          crypto: {
            payerAddress: '0x1111111111111111111111111111111111111111',
            chainId: '0x1',
            tokenSymbol: 'USDC',
          },
        },
      });

      expect(getByTestId(MembershipTestIds.PAYING_WITH_ROW)).toHaveTextContent(
        toRegex(strings('pro_hub.membership.money_account')),
      );
      expect(
        getByTestId(MembershipTestIds.PAYING_WITH_MONEY_ICON),
      ).toBeOnTheScreen();
    });

    it('hides the money icon when membership data is unavailable', () => {
      const { getByTestId, queryByTestId } = renderMembership(null);

      expect(getByTestId(MembershipTestIds.PAYING_WITH_ROW)).toHaveTextContent(
        toRegex('--'),
      );
      expect(
        queryByTestId(MembershipTestIds.PAYING_WITH_MONEY_ICON),
      ).toBeNull();
    });

    it('renders the renews on row with renewal date', () => {
      // Membership reads new Date(), and test setup only stubs Date.now.
      // After 2027-07-20 this row becomes "Ended on".
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-10-07T00:00:00.000Z'));
      try {
        const { getByTestId } = renderMembership();

        expect(getByTestId(MembershipTestIds.RENEWS_ON_ROW)).toHaveTextContent(
          toRegex(strings('pro_hub.membership.renews_on')),
        );
        expect(getByTestId(MembershipTestIds.RENEWS_ON_ROW)).toHaveTextContent(
          toRegex('Jul 20, 2027'),
        );
      } finally {
        jest.useRealTimers();
        Date.now = jest.fn(() => 123);
      }
    });

    it.each([
      SUBSCRIPTION_STATUSES.unpaid,
      SUBSCRIPTION_STATUSES.paused,
      SUBSCRIPTION_STATUSES.pastDue,
    ])(
      'says Ended on, not Renews on, for a %s plan whose period has passed',
      (status) => {
        const { getByTestId } = renderMembership({
          ...subscription,
          status,
          currentPeriodEnd: '2020-01-15T12:00:00.000Z',
        });

        const endedRow = getByTestId(MembershipTestIds.RENEWS_ON_ROW);
        expect(endedRow).toHaveTextContent(
          toRegex(strings('pro_hub.membership.ended_on')),
        );
        expect(endedRow).toHaveTextContent(toRegex('Jan 15, 2020'));
        expect(endedRow).not.toHaveTextContent(
          strings('pro_hub.membership.renews_on'),
        );
      },
    );
  });

  // ── Manage section ─────────────────────────────────────────────────────────

  describe('manage section', () => {
    it('renders the manage section', () => {
      const { getByTestId } = renderMembership();

      expect(getByTestId(MembershipTestIds.MANAGE_SECTION)).toBeOnTheScreen();
    });

    it('renders the manage section heading from i18n', () => {
      // Use getByText to target the exact Text node, not the whole section container.
      const { getByText } = renderMembership();

      expect(getByText(strings('pro_hub.membership.manage'))).toBeOnTheScreen();
    });

    it('renders the invoices row with correct label', () => {
      const { getByTestId } = renderMembership();

      expect(getByTestId(MembershipTestIds.INVOICES_ROW)).toHaveTextContent(
        strings('pro_hub.membership.invoices'),
      );
    });

    it('renders the withdraw from contract row with its description', () => {
      const { getByTestId } = renderMembership();
      const withdrawRow = getByTestId(
        MembershipTestIds.WITHDRAW_FROM_CONTRACT_ROW,
      );

      expect(withdrawRow).toHaveTextContent(
        toRegex(strings('pro_hub.membership.withdraw_from_contract')),
      );
      expect(withdrawRow).toHaveTextContent(
        toRegex(
          strings('pro_hub.membership.withdraw_from_contract_description'),
        ),
      );
    });

    it('hides the withdraw row when the user is not eligible', () => {
      mockUseRefundEligibility.mockReturnValue({
        data: { eligible: false, windowEndsAt: null },
      });
      const { queryByTestId } = renderMembership();

      expect(
        queryByTestId(MembershipTestIds.WITHDRAW_FROM_CONTRACT_ROW),
      ).toBeNull();
    });

    it('hides the withdraw row while eligibility is not loaded', () => {
      mockUseRefundEligibility.mockReturnValue({ data: undefined });
      const { queryByTestId } = renderMembership();

      expect(
        queryByTestId(MembershipTestIds.WITHDRAW_FROM_CONTRACT_ROW),
      ).toBeNull();
    });

    it('tracks that the withdraw row was viewed', () => {
      renderMembership();

      expect(mockTrackWithdrawEvent).toHaveBeenCalledWith('row_viewed', {});
    });

    it('navigates to WithdrawFromContract when pressing the withdraw row', () => {
      const { getByTestId } = renderMembership();

      fireEvent.press(
        getByTestId(MembershipTestIds.WITHDRAW_FROM_CONTRACT_ROW),
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.PRO_HUB.WITHDRAW_FROM_CONTRACT,
      );
    });

    it('renders the cancel membership row with correct label', () => {
      const { getByTestId } = renderMembership();

      expect(
        getByTestId(MembershipTestIds.CANCEL_MEMBERSHIP_ROW),
      ).toHaveTextContent(strings('pro_hub.membership.cancel_membership'));
    });

    it.each([
      CANCEL_TYPES.NOT_ALLOWED,
      CANCEL_TYPES.NOT_ALLOWED_PENDING_VERIFICATION,
    ])(
      'renders the cancel row disabled with a not allowed message when cancelType is %s',
      (cancelType) => {
        const { getByTestId, queryByTestId } = renderMembership({
          ...subscription,
          cancelType,
        });

        const cancelRow = getByTestId(MembershipTestIds.CANCEL_MEMBERSHIP_ROW);
        expect(cancelRow).toHaveTextContent(
          strings('pro_hub.membership.cancel_membership'),
          { exact: false },
        );
        expect(cancelRow.props.accessibilityState).toEqual(
          expect.objectContaining({ disabled: true }),
        );
        expect(
          getByTestId(MembershipTestIds.CANCEL_NOT_ALLOWED),
        ).toHaveTextContent(strings('pro_hub.membership.cancel_not_allowed'));
        expect(
          queryByTestId(MembershipTestIds.RESUME_MEMBERSHIP_ROW),
        ).toBeNull();
      },
    );

    it('does not show a not allowed message when cancellation is allowed', () => {
      const { queryByTestId } = renderMembership();

      expect(queryByTestId(MembershipTestIds.CANCEL_NOT_ALLOWED)).toBeNull();
    });
  });

  // ── Navigation ─────────────────────────────────────────────────────────────

  describe('navigation', () => {
    it('navigates to CancelMembership when cancel membership row is pressed', () => {
      const { getByTestId } = renderMembership();

      fireEvent.press(getByTestId(MembershipTestIds.CANCEL_MEMBERSHIP_ROW));

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.PRO_HUB.CANCEL_MEMBERSHIP,
      );
    });

    it('opens the Stripe billing portal in the in-app webview when invoices is pressed', async () => {
      const { getByTestId, queryByTestId } = renderMembership();

      fireEvent.press(getByTestId(MembershipTestIds.INVOICES_ROW));

      await waitFor(() =>
        expect(mockGetBillingPortalUrl).toHaveBeenCalledTimes(1),
      );
      expect(mockNavigate).toHaveBeenCalledWith(Routes.WEBVIEW.MAIN, {
        screen: Routes.WEBVIEW.SIMPLE,
        params: {
          url: BILLING_PORTAL_URL,
          title: strings('pro_hub.membership.invoices'),
          hideShareButton: true,
          useGlassHeader: true,
        },
      });
      expect(queryByTestId(MembershipTestIds.INVOICES_ERROR)).toBeNull();
    });

    it('shows an error and does not open a URL when the portal request fails', async () => {
      mockGetBillingPortalUrl.mockRejectedValueOnce(
        new Error('request failed'),
      );
      const { getByTestId } = renderMembership();

      fireEvent.press(getByTestId(MembershipTestIds.INVOICES_ROW));

      await waitFor(() =>
        expect(getByTestId(MembershipTestIds.INVOICES_ERROR)).toHaveTextContent(
          strings('pro_hub.membership.invoices_failed'),
        ),
      );
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockLoggerError).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          tags: {
            feature: 'money_account_plus',
            operation: 'get_billing_portal_url',
          },
        }),
      );
    });

    it('shows an error when the billing portal URL is not https', async () => {
      mockGetBillingPortalUrl.mockResolvedValueOnce({
        url: 'http://billing.stripe.com/p/session/test',
      });
      const { getByTestId } = renderMembership();

      fireEvent.press(getByTestId(MembershipTestIds.INVOICES_ROW));

      await waitFor(() =>
        expect(getByTestId(MembershipTestIds.INVOICES_ERROR)).toHaveTextContent(
          strings('pro_hub.membership.invoices_failed'),
        ),
      );
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('logs open failures under the open_billing_portal tag, not the request tag', async () => {
      mockNavigate.mockImplementationOnce(() => {
        throw new Error('no handler');
      });
      const { getByTestId } = renderMembership();

      fireEvent.press(getByTestId(MembershipTestIds.INVOICES_ROW));

      await waitFor(() =>
        expect(getByTestId(MembershipTestIds.INVOICES_ERROR)).toHaveTextContent(
          strings('pro_hub.membership.invoices_failed'),
        ),
      );
      expect(mockGetBillingPortalUrl).toHaveBeenCalledTimes(1);
      expect(mockLoggerError).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          tags: {
            feature: 'money_account_plus',
            operation: 'open_billing_portal',
          },
        }),
      );
    });

    it('does not request the portal again while the first request is in flight', async () => {
      let resolvePortal: (value: { url: string }) => void = () => undefined;
      mockGetBillingPortalUrl.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolvePortal = resolve;
          }),
      );
      const { getByTestId } = renderMembership();

      fireEvent.press(getByTestId(MembershipTestIds.INVOICES_ROW));
      fireEvent.press(getByTestId(MembershipTestIds.INVOICES_ROW));

      await waitFor(() => {
        expect(
          getByTestId(MembershipTestIds.INVOICES_ROW).props.accessibilityState,
        ).toEqual({
          disabled: true,
          busy: true,
        });
      });
      expect(mockGetBillingPortalUrl).toHaveBeenCalledTimes(1);

      resolvePortal({ url: BILLING_PORTAL_URL });

      await waitFor(() =>
        expect(mockNavigate).toHaveBeenCalledWith(
          Routes.WEBVIEW.MAIN,
          expect.objectContaining({
            params: expect.objectContaining({ url: BILLING_PORTAL_URL }),
          }),
        ),
      );
    });

    it('does not navigate when the disabled cancel row is pressed', () => {
      const { getByTestId } = renderMembership({
        ...subscription,
        cancelType: CANCEL_TYPES.NOT_ALLOWED,
      });

      fireEvent.press(getByTestId(MembershipTestIds.CANCEL_MEMBERSHIP_ROW));

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('does not navigate before any row is pressed', () => {
      renderMembership();

      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  // ── Back button ───────────────────────────────────────────────────────────

  describe('back button', () => {
    it('calls navigation.goBack when pressed', () => {
      const { getByTestId } = renderMembership();

      fireEvent.press(getByTestId(MembershipTestIds.BACK_BUTTON));

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('does not call navigation.goBack before the button is pressed', () => {
      renderMembership();

      expect(mockGoBack).not.toHaveBeenCalled();
    });
  });

  describe('resume membership', () => {
    let announceSpy: jest.SpyInstance;

    const pendingCancellation: Subscription = {
      ...subscription,
      cancelAtPeriodEnd: true,
      // Date.now is stubbed to 123 in test setup. Resume compares new Date().
      currentPeriodEnd: new Date(
        new Date().getTime() + 24 * 60 * 60 * 1000,
      ).toISOString(),
    };

    beforeEach(() => {
      announceSpy = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    });

    afterEach(() => {
      announceSpy.mockRestore();
    });

    it('does not announce resuming membership before resume starts', () => {
      renderMembership(pendingCancellation);

      expect(announceSpy).not.toHaveBeenCalledWith(
        strings('pro_hub.membership.resume_in_progress'),
      );
    });

    it('shows Ends on while a period-end cancellation is scheduled', () => {
      const { getByTestId } = renderMembership(pendingCancellation);

      const renewsOnRow = getByTestId(MembershipTestIds.RENEWS_ON_ROW);

      expect(renewsOnRow).toHaveTextContent(toRegex('Ends on'));
      expect(renewsOnRow).not.toHaveTextContent('pro_hub.membership.ends_on');
    });

    it('shows resume and uncancels the subscription when the period end is still ahead', async () => {
      const { getByTestId, queryByTestId } =
        renderMembership(pendingCancellation);

      expect(queryByTestId(MembershipTestIds.CANCEL_MEMBERSHIP_ROW)).toBeNull();
      expect(
        getByTestId(MembershipTestIds.RESUME_MEMBERSHIP_ROW),
      ).toHaveTextContent(strings('pro_hub.membership.resume_membership'));
      fireEvent.press(getByTestId(MembershipTestIds.RESUME_MEMBERSHIP_ROW));

      await waitFor(() =>
        expect(mockUnCancelSubscription).toHaveBeenCalledWith({
          subscriptionId: pendingCancellation.id,
        }),
      );
      expect(announceSpy).toHaveBeenCalledWith(
        strings('pro_hub.membership.resume_in_progress'),
      );
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('marks the resume row busy and announces while uncancel is in flight', async () => {
      let resolveUncancel: () => void = () => undefined;
      mockUnCancelSubscription.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            resolveUncancel = resolve;
          }),
      );
      const { getByTestId } = renderMembership(pendingCancellation);

      fireEvent.press(getByTestId(MembershipTestIds.RESUME_MEMBERSHIP_ROW));

      await waitFor(() => {
        expect(
          getByTestId(MembershipTestIds.RESUME_MEMBERSHIP_ROW).props
            .accessibilityState,
        ).toEqual({
          disabled: true,
          busy: true,
        });
      });
      expect(announceSpy).toHaveBeenCalledWith(
        strings('pro_hub.membership.resume_in_progress'),
      );

      resolveUncancel();

      await waitFor(() => {
        expect(
          getByTestId(MembershipTestIds.RESUME_MEMBERSHIP_ROW).props
            .accessibilityState,
        ).toEqual({
          disabled: false,
          busy: false,
        });
      });
    });

    it.each([
      SUBSCRIPTION_STATUSES.pastDue,
      SUBSCRIPTION_STATUSES.paused,
      SUBSCRIPTION_STATUSES.unpaid,
    ])(
      'says Ends on with the last day of access for a %s plan whose period end is ahead',
      (status) => {
        const { getByTestId } = renderMembership({
          ...subscription,
          status,
          cancelAtPeriodEnd: false,
          currentPeriodEnd: '2099-07-20T00:00:00.000Z',
        });

        const endsOnRow = getByTestId(MembershipTestIds.RENEWS_ON_ROW);
        expect(endsOnRow).toHaveTextContent(
          toRegex(strings('pro_hub.membership.ends_on')),
        );
        expect(endsOnRow).toHaveTextContent(toRegex('Jul 19, 2099'));
        expect(endsOnRow).not.toHaveTextContent(
          strings('pro_hub.membership.renews_on'),
        );
      },
    );

    it('says Ends on for a past-due plan that is still scheduled to cancel', () => {
      const { getByTestId, queryByTestId } = renderMembership({
        ...pendingCancellation,
        status: SUBSCRIPTION_STATUSES.pastDue,
      });

      const renewsOnRow = getByTestId(MembershipTestIds.RENEWS_ON_ROW);

      expect(renewsOnRow).toHaveTextContent(toRegex('Ends on'));
      expect(renewsOnRow).not.toHaveTextContent('pro_hub.membership.ends_on');
      expect(
        queryByTestId(MembershipTestIds.RESUME_MEMBERSHIP_ROW),
      ).not.toBeNull();
      expect(queryByTestId(MembershipTestIds.CANCEL_MEMBERSHIP_ROW)).toBeNull();
    });

    it('hides the membership action when the period end has passed', () => {
      const { getByTestId, queryByTestId } = renderMembership({
        ...pendingCancellation,
        currentPeriodEnd: '2020-01-01T00:00:00.000Z',
      });

      expect(queryByTestId(MembershipTestIds.RESUME_MEMBERSHIP_ROW)).toBeNull();
      expect(queryByTestId(MembershipTestIds.CANCEL_MEMBERSHIP_ROW)).toBeNull();
      expect(getByTestId(MembershipTestIds.RENEWS_ON_ROW)).toHaveTextContent(
        toRegex(strings('pro_hub.membership.ended_on')),
      );
    });

    it('shows the resume error and does not navigate when uncancel fails', async () => {
      mockUnCancelSubscription.mockRejectedValueOnce(
        new Error('request failed'),
      );
      const { getByTestId } = renderMembership(pendingCancellation);

      fireEvent.press(getByTestId(MembershipTestIds.RESUME_MEMBERSHIP_ROW));

      await waitFor(() =>
        expect(getByTestId(MembershipTestIds.RESUME_ERROR)).toHaveTextContent(
          strings('pro_hub.membership.resume_failed'),
        ),
      );
      expect(getByTestId(MembershipTestIds.RESUME_ERROR).props).toEqual(
        expect.objectContaining({
          accessibilityRole: 'alert',
          accessibilityLiveRegion: 'polite',
        }),
      );
      expect(announceSpy).toHaveBeenCalledWith(
        strings('pro_hub.membership.resume_in_progress'),
      );
      expect(announceSpy).toHaveBeenCalledWith(
        strings('pro_hub.membership.resume_failed'),
      );
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockLoggerError).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          tags: {
            feature: 'money_account_plus',
            operation: 'uncancel_subscription',
          },
        }),
      );
    });

    it('shows the resume confirmation sheet on success and closes it on Let’s go', async () => {
      mockUnCancelSubscription.mockResolvedValueOnce(undefined);
      const { getByTestId, queryByTestId } =
        renderMembership(pendingCancellation);

      expect(
        queryByTestId(ResumeMembershipSheetTestIds.SHEET),
      ).not.toBeOnTheScreen();

      fireEvent.press(getByTestId(MembershipTestIds.RESUME_MEMBERSHIP_ROW));

      await waitFor(() =>
        expect(
          getByTestId(ResumeMembershipSheetTestIds.TITLE),
        ).toHaveTextContent(strings('pro_hub.membership.resume_sheet.title')),
      );

      fireEvent.press(getByTestId(ResumeMembershipSheetTestIds.BUTTON));

      expect(
        queryByTestId(ResumeMembershipSheetTestIds.SHEET),
      ).not.toBeOnTheScreen();
    });
  });
});
