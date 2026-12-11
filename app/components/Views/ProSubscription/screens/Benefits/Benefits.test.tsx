import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, render, fireEvent, waitFor } from '@testing-library/react-native';
import {
  PRODUCT_TYPES,
  RECURRING_INTERVALS,
} from '@metamask/subscription-controller';
import { BottomSheet } from '@metamask/design-system-react-native';
import useMoneyPremiumVaultRate from '../../../../UI/Money/hooks/useMoneyPremiumVaultRate';
import Benefits from './Benefits';
import { BenefitsTestIds } from './Benefits.testIds';
import { PLANS, SPLASH_BENEFITS, type PlanId } from './Benefits.constants';
import I18n, { strings } from '../../../../../../locales/i18n';
import { useSubscriptionPricing } from './hooks/useSubscriptionPricing';
import { useMoneyAccountPlusTrialEligibility } from './hooks/useMoneyAccountPlusTrialEligibility';
import { useStartProSubscription } from '../../hooks/useStartProSubscription';
import { SUBSCRIPTION_ALREADY_STARTING_MESSAGE } from '../../hooks/isSubscriptionAlreadyStartingError';
import { StartProSubscriptionOutcome } from '../../utils/proSubscriptionPaymentStatus';
import { formatSubscriptionFiat } from '../../../../../util/subscription/formatSubscriptionFiat';
import type {
  MoneyAccountPlusPricingView,
  PlanPricingView,
} from './utils/mapMoneyAccountPlusPricing';

jest.mock('./hooks/useSubscriptionPricing', () => ({
  useSubscriptionPricing: jest.fn(),
}));

jest.mock('../../../../UI/Money/hooks/useMoneyPremiumVaultRate', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('./hooks/useMoneyAccountPlusTrialEligibility', () => ({
  useMoneyAccountPlusTrialEligibility: jest.fn(),
}));

jest.mock('../../hooks/useStartProSubscription', () => ({
  useStartProSubscription: jest.fn(),
}));

const mockIsProduction = jest.fn();
jest.mock('../../../../../util/environment', () => ({
  isProduction: () => mockIsProduction(),
}));

const mockUseSubscriptionPricing = jest.mocked(useSubscriptionPricing);
const mockUseMoneyAccountPlusTrialEligibility = jest.mocked(
  useMoneyAccountPlusTrialEligibility,
);
const mockUseStartProSubscription = jest.mocked(useStartProSubscription);
const mockRetry = jest.fn();
const mockStartSubscription = jest.fn<
  Promise<{ outcome: StartProSubscriptionOutcome }>,
  [unknown, { isTrial?: boolean }?]
>();

const MONTHLY_PLAN: PlanPricingView = {
  interval: RECURRING_INTERVALS.month,
  currency: 'usd',
  unitAmount: 499,
  unitDecimals: 2,
  amount: 4.99,
};

const ANNUAL_PLAN: PlanPricingView = {
  interval: RECURRING_INTERVALS.year,
  currency: 'usd',
  unitAmount: 4999,
  unitDecimals: 2,
  amount: 49.99,
};

const READY_PLUS_PRICING: MoneyAccountPlusPricingView = {
  status: 'ready',
  monthly: MONTHLY_PLAN,
  annual: ANNUAL_PLAN,
  savings: {
    amount: 9.89,
    equivalentMonthly: 49.99 / 12,
  },
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

const mockOnSuccess = jest.fn();
const mockOnProcessing = jest.fn();
const mockOnCheckoutStart = jest.fn();
const mockOnCheckoutError = jest.fn();
const mockOnClose = jest.fn();

const mockPricingState = ({
  isLoading = false,
  hasError = false,
  plusPricing = READY_PLUS_PRICING,
}: {
  isLoading?: boolean;
  hasError?: boolean;
  plusPricing?: MoneyAccountPlusPricingView;
} = {}) => {
  mockUseSubscriptionPricing.mockReturnValue({
    plusPricing,
    isLoading,
    hasError,
    retry: mockRetry,
  });
};

const mockStartSubscriptionState = ({
  isSubmitting = false,
  errorMessage = undefined,
}: {
  isSubmitting?: boolean;
  errorMessage?: string;
} = {}) => {
  mockUseStartProSubscription.mockReturnValue({
    startSubscription: mockStartSubscription,
    isSubmitting,
    errorMessage,
  });
};

const renderBenefits = (
  initialPlan?: PlanId,
  onPlanChange?: (planId: PlanId) => void,
) =>
  render(
    <Benefits
      onSuccess={mockOnSuccess}
      onProcessing={mockOnProcessing}
      onCheckoutStart={mockOnCheckoutStart}
      onCheckoutError={mockOnCheckoutError}
      onPlanChange={onPlanChange}
      initialPlan={initialPlan}
      onClose={mockOnClose}
    />,
  );

/** Renders Benefits and opens the plan sheet with the Join Orange button. */
const renderBenefitsWithSheet = (
  initialPlan?: PlanId,
  onPlanChange?: (planId: PlanId) => void,
) => {
  const view = renderBenefits(initialPlan, onPlanChange);
  fireEvent.press(view.getByTestId(BenefitsTestIds.CTA_BUTTON));
  return view;
};

// ─── Suite ───────────────────────────────────────────────────────────────────

const ANNUAL_CHECKOUT_PLAN = {
  planId: 'annual',
  product: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
  interval: RECURRING_INTERVALS.year,
  currency: 'usd',
  unitAmount: 4999,
  unitDecimals: 2,
  amount: 49.99,
};

const MONTHLY_CHECKOUT_PLAN = {
  planId: 'monthly',
  product: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
  interval: RECURRING_INTERVALS.month,
  currency: 'usd',
  unitAmount: 499,
  unitDecimals: 2,
  amount: 4.99,
};

const TRIAL_PRICING: MoneyAccountPlusPricingView = {
  ...READY_PLUS_PRICING,
  monthly: { ...MONTHLY_PLAN, trialPeriodDays: 7 },
  annual: { ...ANNUAL_PLAN, trialPeriodDays: 7 },
};

describe('Benefits', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useMoneyPremiumVaultRate).mockReturnValue({
      ratePercentFormatted: '7.1%',
    } as ReturnType<typeof useMoneyPremiumVaultRate>);
    mockIsProduction.mockReturnValue(false);
    mockStartSubscription.mockResolvedValue({
      outcome: StartProSubscriptionOutcome.Ready,
    });
    mockPricingState();
    mockUseMoneyAccountPlusTrialEligibility.mockReturnValue({
      isEligibleForTrial: false,
      isLoading: false,
    });
    mockStartSubscriptionState();
  });

  describe('Splash', () => {
    it('renders the container, hero, eyebrow, title and body', () => {
      const { getByTestId } = renderBenefits();

      expect(getByTestId(BenefitsTestIds.CONTAINER)).toBeOnTheScreen();
      expect(getByTestId(BenefitsTestIds.HERO)).toBeOnTheScreen();
      expect(getByTestId(BenefitsTestIds.EYEBROW)).toHaveTextContent(
        strings('pro_subscription.splash.eyebrow'),
      );
      expect(getByTestId(BenefitsTestIds.TITLE)).toHaveTextContent(
        strings('pro_subscription.splash.title'),
      );
      expect(getByTestId(BenefitsTestIds.BODY)).toHaveTextContent(
        strings('pro_subscription.splash.body'),
      );
    });

    it('marks the splash title as a header for screen readers', () => {
      const { getByTestId } = renderBenefits();

      expect(getByTestId(BenefitsTestIds.TITLE).props.accessibilityRole).toBe(
        'header',
      );
    });

    it('shows the live premium rate in the member rate benefit', () => {
      jest.mocked(useMoneyPremiumVaultRate).mockReturnValue({
        ratePercentFormatted: '6.8%',
      } as ReturnType<typeof useMoneyPremiumVaultRate>);
      const { getByText } = renderBenefits();

      expect(
        getByText(
          strings('pro_subscription.splash.benefits.rate.body', {
            rate: '6.8%',
          }),
        ),
      ).toBeOnTheScreen();
    });

    it('shows the unavailable rate copy when no premium rate is loaded', () => {
      jest.mocked(useMoneyPremiumVaultRate).mockReturnValue({
        ratePercentFormatted: undefined,
      } as ReturnType<typeof useMoneyPremiumVaultRate>);
      const { getByText, queryByText } = renderBenefits();

      expect(
        getByText(
          strings('pro_subscription.splash.benefits.rate.body_unavailable'),
        ),
      ).toBeOnTheScreen();
      expect(queryByText(/APY on MetaMask Money/)).toBeNull();
    });

    it('renders all six benefit rows with title and body', () => {
      const { getByTestId, getByText } = renderBenefits();

      expect(SPLASH_BENEFITS).toHaveLength(6);
      SPLASH_BENEFITS.forEach((benefit) => {
        expect(
          getByTestId(BenefitsTestIds.BENEFIT_ROW(benefit.id)),
        ).toBeOnTheScreen();
        expect(getByText(strings(benefit.title))).toBeOnTheScreen();
        const expectedBody =
          benefit.id === 'rate'
            ? strings(benefit.body, { rate: '7.1%' })
            : strings(benefit.body);
        expect(getByText(expectedBody)).toBeOnTheScreen();
      });
    });

    it('renders the Join MetaMask Orange button when the user is not eligible for a trial', () => {
      const { getByTestId } = renderBenefits();

      expect(getByTestId(BenefitsTestIds.CTA_BUTTON)).toHaveTextContent(
        strings('pro_subscription.join_orange'),
      );
      expect(getByTestId(BenefitsTestIds.CTA_BUTTON)).toHaveTextContent(
        'Join MetaMask Orange',
      );
    });

    it('renders the free trial button when the user is eligible for a trial', () => {
      mockUseMoneyAccountPlusTrialEligibility.mockReturnValue({
        isEligibleForTrial: true,
        isLoading: false,
      });
      mockPricingState({ plusPricing: TRIAL_PRICING });

      const { getByTestId } = renderBenefits();

      expect(getByTestId(BenefitsTestIds.CTA_BUTTON)).toHaveTextContent(
        strings('pro_subscription.plan_sheet.cta_trial', { days: '7' }),
      );
    });

    it('renders the Join MetaMask Orange button while the trial check is loading', () => {
      mockUseMoneyAccountPlusTrialEligibility.mockReturnValue({
        isEligibleForTrial: true,
        isLoading: true,
      });
      mockPricingState({ plusPricing: TRIAL_PRICING });

      const { getByTestId } = renderBenefits();

      expect(getByTestId(BenefitsTestIds.CTA_BUTTON)).toHaveTextContent(
        'Join MetaMask Orange',
      );
    });

    it('renders the Join MetaMask Orange button when pricing has an error even with cached trial data', () => {
      mockUseMoneyAccountPlusTrialEligibility.mockReturnValue({
        isEligibleForTrial: true,
        isLoading: false,
      });
      mockPricingState({ hasError: true, plusPricing: TRIAL_PRICING });

      const { getByTestId } = renderBenefits();

      expect(getByTestId(BenefitsTestIds.CTA_BUTTON)).toHaveTextContent(
        'Join MetaMask Orange',
      );
    });

    it('calls onClose when the close button is pressed', () => {
      const { getByTestId } = renderBenefits();

      fireEvent.press(getByTestId(BenefitsTestIds.CLOSE_BUTTON));

      expect(mockOnClose).toHaveBeenCalledTimes(1);
    });

    it('ignores the close button while the plan sheet is open', () => {
      const { getByTestId } = renderBenefitsWithSheet();

      fireEvent.press(getByTestId(BenefitsTestIds.CLOSE_BUTTON));

      expect(mockOnClose).not.toHaveBeenCalled();
    });

    it('ignores the close button while checkout is submitting', () => {
      mockStartSubscriptionState({ isSubmitting: true });
      const { getByTestId } = renderBenefits();

      fireEvent.press(getByTestId(BenefitsTestIds.CLOSE_BUTTON));

      expect(mockOnClose).not.toHaveBeenCalled();
    });

    it('does not show the plan sheet until Join Orange is pressed', () => {
      const { queryByTestId } = renderBenefits();

      expect(queryByTestId(BenefitsTestIds.PLAN_SHEET)).toBeNull();
      expect(queryByTestId(BenefitsTestIds.PLAN_CARD('annual'))).toBeNull();
    });

    it('does not start checkout when Join Orange is pressed', () => {
      const { getByTestId } = renderBenefits();

      fireEvent.press(getByTestId(BenefitsTestIds.CTA_BUTTON));

      expect(mockOnCheckoutStart).not.toHaveBeenCalled();
      expect(mockStartSubscription).not.toHaveBeenCalled();
    });
  });

  describe('Plan sheet', () => {
    it('opens with the title and subtitle when Join Orange is pressed', () => {
      const { getByTestId } = renderBenefitsWithSheet();

      expect(getByTestId(BenefitsTestIds.PLAN_SHEET)).toBeOnTheScreen();
      expect(getByTestId(BenefitsTestIds.PLAN_SHEET_TITLE)).toHaveTextContent(
        strings('pro_subscription.plan_sheet.title'),
      );
      expect(
        getByTestId(BenefitsTestIds.PLAN_SHEET_SUBTITLE),
      ).toHaveTextContent(strings('pro_subscription.plan_sheet.subtitle'));
    });

    it('closes when the sheet fires onClose', () => {
      const { getByTestId, queryByTestId } = renderBenefitsWithSheet();

      fireEvent(getByTestId(BenefitsTestIds.PLAN_SHEET), 'close');

      expect(queryByTestId(BenefitsTestIds.PLAN_SHEET)).toBeNull();
    });

    it('renders both plan cards with mapped prices and the savings badge', () => {
      I18n.locale = 'en-US';

      const { getByTestId } = renderBenefitsWithSheet();

      PLANS.forEach((plan) => {
        expect(
          getByTestId(BenefitsTestIds.PLAN_CARD(plan.id)),
        ).toBeOnTheScreen();
      });
      expect(
        getByTestId(BenefitsTestIds.PLAN_CARD_PRICE('monthly')),
      ).toHaveTextContent(
        strings('pro_subscription.plans.monthly.price', {
          price: formatSubscriptionFiat(4.99, 'usd'),
        }),
      );
      expect(
        getByTestId(BenefitsTestIds.PLAN_CARD_PRICE('annual')),
      ).toHaveTextContent(
        strings('pro_subscription.plans.annual.price', {
          price: formatSubscriptionFiat(49.99, 'usd'),
        }),
      );
      expect(
        getByTestId(BenefitsTestIds.PLAN_CARD_SAVINGS_BADGE('annual')),
      ).toHaveTextContent(
        strings('pro_subscription.plans.annual.badge', {
          amount: formatSubscriptionFiat(9.89, 'usd'),
        }),
      );
    });

    it('selects Annual by default and shows the Continue label', () => {
      const { getByTestId } = renderBenefitsWithSheet();

      expect(getByTestId(BenefitsTestIds.PLAN_CARD('annual'))).toBeChecked();
      expect(
        getByTestId(BenefitsTestIds.PLAN_CARD('monthly')),
      ).not.toBeChecked();
      expect(
        getByTestId(BenefitsTestIds.PLAN_SHEET_CTA_BUTTON),
      ).toHaveTextContent(strings('pro_subscription.plan_sheet.continue'));
    });

    it('selects Monthly when its card is pressed and reports the change', () => {
      const onPlanChange = jest.fn();
      const { getByTestId } = renderBenefitsWithSheet(undefined, onPlanChange);

      fireEvent.press(getByTestId(BenefitsTestIds.PLAN_CARD('monthly')));

      expect(getByTestId(BenefitsTestIds.PLAN_CARD('monthly'))).toBeChecked();
      expect(
        getByTestId(BenefitsTestIds.PLAN_CARD('annual')),
      ).not.toBeChecked();
      expect(onPlanChange).toHaveBeenCalledWith('monthly');
    });

    it('pre-selects Monthly when initialPlan is "monthly"', () => {
      const { getByTestId } = renderBenefitsWithSheet('monthly');

      expect(getByTestId(BenefitsTestIds.PLAN_CARD('monthly'))).toBeChecked();
    });

    it('keeps the selected plan locked while the subscription is submitting', () => {
      mockStartSubscriptionState({ isSubmitting: true });
      const onPlanChange = jest.fn();
      const { getByTestId } = renderBenefitsWithSheet(undefined, onPlanChange);

      fireEvent.press(getByTestId(BenefitsTestIds.PLAN_CARD('monthly')));

      expect(getByTestId(BenefitsTestIds.PLAN_CARD('annual'))).toBeChecked();
      expect(
        getByTestId(BenefitsTestIds.PLAN_CARD('monthly')),
      ).not.toBeChecked();
      expect(onPlanChange).not.toHaveBeenCalled();
    });

    it('shows the Continue button as busy while the subscription is submitting', () => {
      mockStartSubscriptionState({ isSubmitting: true });

      const { getByTestId } = renderBenefitsWithSheet();

      expect(getByTestId(BenefitsTestIds.PLAN_SHEET_CTA_BUTTON)).toHaveProp(
        'accessibilityState',
        expect.objectContaining({ busy: true, disabled: true }),
      );
    });
  });

  describe('Stripe test clocks checkbox', () => {
    it('renders the checkbox unchecked in non-production', () => {
      const { getByTestId } = renderBenefitsWithSheet();

      expect(getByTestId(BenefitsTestIds.TEST_CLOCKS_CHECKBOX)).toHaveProp(
        'accessibilityState',
        expect.objectContaining({ checked: false }),
      );
    });

    it('toggles selected state when pressed', () => {
      const { getByTestId } = renderBenefitsWithSheet();

      fireEvent.press(getByTestId(BenefitsTestIds.TEST_CLOCKS_CHECKBOX));

      expect(getByTestId(BenefitsTestIds.TEST_CLOCKS_CHECKBOX)).toHaveProp(
        'accessibilityState',
        expect.objectContaining({ checked: true }),
      );
    });

    it('does not render the checkbox in production', () => {
      mockIsProduction.mockReturnValue(true);

      const { queryByTestId } = renderBenefitsWithSheet();

      expect(queryByTestId(BenefitsTestIds.TEST_CLOCKS_CHECKBOX)).toBeNull();
    });
  });

  describe('Free trial', () => {
    it('shows the trial banner only on the selected plan when the user is eligible', () => {
      mockUseMoneyAccountPlusTrialEligibility.mockReturnValue({
        isEligibleForTrial: true,
        isLoading: false,
      });
      mockPricingState({ plusPricing: TRIAL_PRICING });

      const { getByTestId } = renderBenefitsWithSheet();

      expect(
        getByTestId(BenefitsTestIds.PLAN_SHEET_SUBTITLE),
      ).toHaveTextContent(
        strings('pro_subscription.plan_sheet.subtitle_trial', { days: '7' }),
      );
      expect(
        getByTestId(BenefitsTestIds.PLAN_SHEET_CTA_BUTTON),
      ).toHaveTextContent(
        strings('pro_subscription.plan_sheet.cta_trial', { days: '7' }),
      );

      fireEvent.press(getByTestId(BenefitsTestIds.PLAN_CARD('monthly')));

      expect(
        getByTestId(BenefitsTestIds.PLAN_SHEET_SUBTITLE),
      ).toHaveTextContent(
        strings('pro_subscription.plan_sheet.subtitle_trial', { days: '7' }),
      );
      expect(
        getByTestId(BenefitsTestIds.PLAN_SHEET_CTA_BUTTON),
      ).toHaveTextContent(
        strings('pro_subscription.plan_sheet.cta_trial', { days: '7' }),
      );
    });

    it('keeps the plan cards hidden until the trial check has loaded', () => {
      mockUseMoneyAccountPlusTrialEligibility.mockReturnValue({
        isEligibleForTrial: true,
        isLoading: true,
      });
      mockPricingState({ plusPricing: TRIAL_PRICING });

      const { getByTestId } = renderBenefitsWithSheet();

      expect(getByTestId(BenefitsTestIds.PRICING_LOADING)).toBeOnTheScreen();
      expect(
        getByTestId(BenefitsTestIds.PLAN_SHEET_SUBTITLE),
      ).toHaveTextContent(strings('pro_subscription.plan_sheet.subtitle'));
      expect(
        getByTestId(BenefitsTestIds.PLAN_SHEET_CTA_BUTTON),
      ).toHaveTextContent(strings('pro_subscription.pricing.loading'));
    });

    it('hides trial copy when the user is not eligible', () => {
      mockPricingState({ plusPricing: TRIAL_PRICING });

      const { getByTestId } = renderBenefitsWithSheet();

      expect(
        getByTestId(BenefitsTestIds.PLAN_SHEET_SUBTITLE),
      ).toHaveTextContent(strings('pro_subscription.plan_sheet.subtitle'));
      expect(
        getByTestId(BenefitsTestIds.PLAN_SHEET_CTA_BUTTON),
      ).toHaveTextContent(strings('pro_subscription.plan_sheet.continue'));
    });

    it('hides trial subtitle and CTA when pricing has an error even with cached trial data', () => {
      mockUseMoneyAccountPlusTrialEligibility.mockReturnValue({
        isEligibleForTrial: true,
        isLoading: false,
      });
      mockPricingState({ plusPricing: TRIAL_PRICING, hasError: true });

      const { getByTestId } = renderBenefitsWithSheet();

      expect(getByTestId(BenefitsTestIds.PRICING_ERROR)).toBeOnTheScreen();
      expect(
        getByTestId(BenefitsTestIds.PLAN_SHEET_SUBTITLE),
      ).toHaveTextContent(strings('pro_subscription.plan_sheet.subtitle'));
      expect(
        getByTestId(BenefitsTestIds.PLAN_SHEET_CTA_BUTTON),
      ).toHaveTextContent(strings('pro_subscription.plan_sheet.continue'));
    });
  });

  describe('Checkout', () => {
    it('calls onCheckoutStart before starting the subscription', () => {
      const { getByTestId } = renderBenefitsWithSheet();

      fireEvent.press(getByTestId(BenefitsTestIds.PLAN_SHEET_CTA_BUTTON));

      expect(mockOnCheckoutStart).toHaveBeenCalledTimes(1);
      expect(mockStartSubscription).toHaveBeenCalledTimes(1);
      expect(mockOnCheckoutStart.mock.invocationCallOrder[0]).toBeLessThan(
        mockStartSubscription.mock.invocationCallOrder[0],
      );
    });

    it('calls onCheckoutError when the subscription fails to start', async () => {
      mockStartSubscription.mockRejectedValue(new Error('signing rejected'));
      const { getByTestId } = renderBenefitsWithSheet();

      fireEvent.press(getByTestId(BenefitsTestIds.PLAN_SHEET_CTA_BUTTON));
      await act(async () => {
        await Promise.resolve();
      });

      expect(mockOnCheckoutError).toHaveBeenCalledTimes(1);
      expect(mockOnSuccess).not.toHaveBeenCalled();
    });

    it('does not treat an overlapping start as a checkout failure', async () => {
      let resolveFirst: (value: {
        outcome: StartProSubscriptionOutcome;
      }) => void = () => undefined;
      mockStartSubscription
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveFirst = resolve;
            }),
        )
        .mockRejectedValueOnce(
          new Error(SUBSCRIPTION_ALREADY_STARTING_MESSAGE),
        );
      const { getByTestId } = renderBenefitsWithSheet();
      const cta = getByTestId(BenefitsTestIds.PLAN_SHEET_CTA_BUTTON);

      fireEvent.press(cta);
      fireEvent.press(cta);
      await act(async () => {
        await Promise.resolve();
      });

      expect(mockOnCheckoutStart).toHaveBeenCalledTimes(2);
      expect(mockStartSubscription).toHaveBeenCalledTimes(2);
      expect(mockOnCheckoutError).not.toHaveBeenCalled();
      expect(mockOnSuccess).not.toHaveBeenCalled();

      await act(async () => {
        resolveFirst({ outcome: StartProSubscriptionOutcome.Ready });
      });

      expect(mockOnSuccess).toHaveBeenCalledTimes(1);
      expect(mockOnCheckoutError).not.toHaveBeenCalled();
    });

    it('calls onSuccess with the annual checkout plan by default', async () => {
      const { getByTestId } = renderBenefitsWithSheet();

      fireEvent.press(getByTestId(BenefitsTestIds.PLAN_SHEET_CTA_BUTTON));

      await waitFor(() => expect(mockOnSuccess).toHaveBeenCalledTimes(1));
      expect(mockStartSubscription).toHaveBeenCalledWith(ANNUAL_CHECKOUT_PLAN, {
        isTrial: false,
        enableTestClocks: false,
      });
      expect(mockOnSuccess).toHaveBeenCalledWith(ANNUAL_CHECKOUT_PLAN);
    });

    it('calls onSuccess with the monthly checkout plan after Monthly is selected', async () => {
      const { getByTestId } = renderBenefitsWithSheet();

      fireEvent.press(getByTestId(BenefitsTestIds.PLAN_CARD('monthly')));
      fireEvent.press(getByTestId(BenefitsTestIds.PLAN_SHEET_CTA_BUTTON));

      await waitFor(() => expect(mockOnSuccess).toHaveBeenCalledTimes(1));
      expect(mockStartSubscription).toHaveBeenCalledWith(
        MONTHLY_CHECKOUT_PLAN,
        { isTrial: false, enableTestClocks: false },
      );
      expect(mockOnSuccess).toHaveBeenCalledWith(MONTHLY_CHECKOUT_PLAN);
    });

    it('calls onProcessing and skips the success screen when funding is still in progress', async () => {
      mockStartSubscription.mockResolvedValue({
        outcome: StartProSubscriptionOutcome.Processing,
      });
      const { getByTestId } = renderBenefitsWithSheet();

      fireEvent.press(getByTestId(BenefitsTestIds.PLAN_SHEET_CTA_BUTTON));

      await waitFor(() => expect(mockOnProcessing).toHaveBeenCalledTimes(1));
      expect(mockOnSuccess).not.toHaveBeenCalled();
      expect(mockOnCheckoutError).not.toHaveBeenCalled();
    });

    it('passes isTrial true when the selected plan offers a free trial', async () => {
      mockUseMoneyAccountPlusTrialEligibility.mockReturnValue({
        isEligibleForTrial: true,
        isLoading: false,
      });
      mockPricingState({ plusPricing: TRIAL_PRICING });
      const { getByTestId } = renderBenefitsWithSheet();

      fireEvent.press(getByTestId(BenefitsTestIds.PLAN_SHEET_CTA_BUTTON));

      await waitFor(() =>
        expect(mockStartSubscription).toHaveBeenCalledWith(
          { ...ANNUAL_CHECKOUT_PLAN, trialPeriodDays: 7 },
          { isTrial: true, enableTestClocks: false },
        ),
      );
    });

    it('passes enableTestClocks when the Stripe test clocks checkbox is selected', async () => {
      const { getByTestId } = renderBenefitsWithSheet();

      fireEvent.press(getByTestId(BenefitsTestIds.TEST_CLOCKS_CHECKBOX));
      fireEvent.press(getByTestId(BenefitsTestIds.PLAN_SHEET_CTA_BUTTON));

      await waitFor(() =>
        expect(mockStartSubscription).toHaveBeenCalledWith(
          ANNUAL_CHECKOUT_PLAN,
          { isTrial: false, enableTestClocks: true },
        ),
      );
    });

    it('does not call onSuccess when starting the subscription fails', async () => {
      mockStartSubscription.mockRejectedValue(new Error('start failed'));
      const { getByTestId } = renderBenefitsWithSheet();

      fireEvent.press(getByTestId(BenefitsTestIds.PLAN_SHEET_CTA_BUTTON));

      await waitFor(() =>
        expect(mockStartSubscription).toHaveBeenCalledTimes(1),
      );
      expect(mockOnSuccess).not.toHaveBeenCalled();
    });

    it('reopens the plan sheet when checkout fails after the sheet was dismissed', async () => {
      let rejectStart: (error: Error) => void = () => undefined;
      mockStartSubscription.mockReturnValue(
        new Promise((_resolve, reject) => {
          rejectStart = reject;
        }),
      );
      const view = renderBenefitsWithSheet();
      const { getByTestId, queryByTestId } = view;

      fireEvent.press(getByTestId(BenefitsTestIds.PLAN_SHEET_CTA_BUTTON));
      act(() => {
        view.UNSAFE_getByType(BottomSheet).props.onClose();
      });

      expect(queryByTestId(BenefitsTestIds.PLAN_SHEET)).toBeNull();

      await act(async () => {
        rejectStart(new Error('start failed'));
      });

      expect(getByTestId(BenefitsTestIds.PLAN_SHEET)).toBeOnTheScreen();
      expect(mockOnCheckoutError).toHaveBeenCalledTimes(1);
    });

    it('shows the join error banner in the sheet when starting fails', () => {
      const errorMessage = strings('pro_subscription.join_error');
      mockStartSubscriptionState({ errorMessage });

      const { getByTestId } = renderBenefitsWithSheet();

      expect(getByTestId(BenefitsTestIds.JOIN_ERROR)).toHaveTextContent(
        errorMessage,
      );
    });

    it('announces the join error to screen readers when the banner shows', () => {
      const announceSpy = jest
        .spyOn(AccessibilityInfo, 'announceForAccessibility')
        .mockImplementation(() => undefined);
      const errorMessage = strings('pro_subscription.join_error');
      mockStartSubscriptionState({ errorMessage });

      renderBenefitsWithSheet();

      expect(announceSpy).toHaveBeenCalledWith(errorMessage);
      announceSpy.mockRestore();
    });

    it('does not announce anything when there is no join error', () => {
      const announceSpy = jest
        .spyOn(AccessibilityInfo, 'announceForAccessibility')
        .mockImplementation(() => undefined);

      renderBenefitsWithSheet();

      expect(announceSpy).not.toHaveBeenCalled();
      announceSpy.mockRestore();
    });

    it('shows the insufficient balance message when the join fails on balance', () => {
      const errorMessage = strings('pro_subscription.insufficient_balance');
      mockStartSubscriptionState({ errorMessage });

      const { getByTestId } = renderBenefitsWithSheet();

      expect(getByTestId(BenefitsTestIds.JOIN_ERROR)).toHaveTextContent(
        errorMessage,
      );
    });

    it('does not show the join error banner when there is no error', () => {
      const { queryByTestId } = renderBenefitsWithSheet();

      expect(queryByTestId(BenefitsTestIds.JOIN_ERROR)).toBeNull();
    });
  });

  describe('Pricing fetch states', () => {
    it('shows a plan card skeleton per plan while pricing is fetching', () => {
      mockPricingState({ isLoading: true });

      const { getAllByTestId, getByTestId, queryByTestId } =
        renderBenefitsWithSheet();

      expect(getByTestId(BenefitsTestIds.PRICING_LOADING)).toBeOnTheScreen();
      expect(getAllByTestId(BenefitsTestIds.PLAN_CARD_SKELETON)).toHaveLength(
        PLANS.length,
      );
      expect(queryByTestId(BenefitsTestIds.PLAN_CARD('annual'))).toBeNull();
      expect(queryByTestId(BenefitsTestIds.PRICING_ERROR)).toBeNull();
    });

    it('shows an error and retry control when pricing fetch fails', () => {
      mockPricingState({ hasError: true });

      const { getByTestId, queryByTestId } = renderBenefitsWithSheet();

      expect(getByTestId(BenefitsTestIds.PRICING_ERROR)).toBeOnTheScreen();
      expect(
        getByTestId(BenefitsTestIds.PRICING_RETRY_BUTTON),
      ).toBeOnTheScreen();
      expect(queryByTestId(BenefitsTestIds.PLAN_CARD('annual'))).toBeNull();
    });

    it('calls retry when the retry control is pressed', () => {
      mockPricingState({ hasError: true });

      const { getByTestId } = renderBenefitsWithSheet();

      fireEvent.press(getByTestId(BenefitsTestIds.PRICING_RETRY_BUTTON));

      expect(mockRetry).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['pricing is loading', { isLoading: true }],
      ['pricing failed', { hasError: true }],
      [
        'Plus pricing is unavailable',
        { plusPricing: { status: 'unavailable' } },
      ],
      ['Plus prices are malformed', { plusPricing: { status: 'malformed' } }],
    ] as const)(
      'does not start checkout when Continue is pressed and %s',
      (_label, state) => {
        mockPricingState(state);

        const { getByTestId } = renderBenefitsWithSheet();

        fireEvent.press(getByTestId(BenefitsTestIds.PLAN_SHEET_CTA_BUTTON));

        expect(mockOnCheckoutStart).not.toHaveBeenCalled();
        expect(mockOnSuccess).not.toHaveBeenCalled();
      },
    );

    it('hides the annual card when only monthly pricing is mapped', () => {
      mockPricingState({
        plusPricing: { status: 'ready', monthly: READY_PLUS_PRICING.monthly },
      });

      const { getByTestId, queryByTestId } = renderBenefitsWithSheet();

      expect(
        getByTestId(BenefitsTestIds.PLAN_CARD('monthly')),
      ).toBeOnTheScreen();
      expect(queryByTestId(BenefitsTestIds.PLAN_CARD('annual'))).toBeNull();
      expect(
        queryByTestId(BenefitsTestIds.PLAN_CARD_SAVINGS_BADGE('annual')),
      ).toBeNull();
    });

    it('hides the savings badge when annual savings are undefined', () => {
      mockPricingState({
        plusPricing: {
          status: 'ready',
          monthly: READY_PLUS_PRICING.monthly,
          annual: READY_PLUS_PRICING.annual,
        },
      });

      const { queryByTestId } = renderBenefitsWithSheet();

      expect(
        queryByTestId(BenefitsTestIds.PLAN_CARD_SAVINGS_BADGE('annual')),
      ).toBeNull();
    });

    it('shows unavailable copy when Plus pricing is missing', () => {
      mockPricingState({ plusPricing: { status: 'unavailable' } });

      const { getByTestId, queryByTestId } = renderBenefitsWithSheet();

      expect(
        getByTestId(BenefitsTestIds.PRICING_UNAVAILABLE),
      ).toBeOnTheScreen();
      expect(queryByTestId(BenefitsTestIds.PLAN_CARD('annual'))).toBeNull();
    });

    it('shows malformed copy when Plus prices cannot be read', () => {
      mockPricingState({ plusPricing: { status: 'malformed' } });

      const { getByTestId, queryByTestId } = renderBenefitsWithSheet();

      expect(getByTestId(BenefitsTestIds.PRICING_MALFORMED)).toBeOnTheScreen();
      expect(queryByTestId(BenefitsTestIds.PLAN_CARD('annual'))).toBeNull();
    });
  });
});
