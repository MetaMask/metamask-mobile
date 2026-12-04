import React from 'react';
import { type ViewStyle } from 'react-native';
import { render, fireEvent, renderHook } from '@testing-library/react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import PlanSelectorCard from './PlanSelectorCard';
import { BenefitsTestIds } from '../Benefits.testIds';
import { ORANGE_LIME, type PlanOption } from '../Benefits.constants';
import type { PlanSelectorCardCopy } from '../utils/getMoneyAccountPlusPricingCopy';
import { strings } from '../../../../../../../locales/i18n';

const ANNUAL_PLAN: PlanOption = {
  id: 'annual',
  label: 'pro_subscription.plans.annual.label',
  price: 'pro_subscription.plans.annual.price',
  ctaLabel: 'pro_subscription.plans.annual.cta',
};

const MONTHLY_PLAN: PlanOption = {
  id: 'monthly',
  label: 'pro_subscription.plans.monthly.label',
  price: 'pro_subscription.plans.monthly.price',
  ctaLabel: 'pro_subscription.plans.monthly.cta',
};

const PRICE_COPY: PlanSelectorCardCopy = { price: '$49.99/year' };

const renderCard = ({
  plan = ANNUAL_PLAN,
  copy = PRICE_COPY,
  isSelected = false,
  isDisabled = false,
  onPress = jest.fn(),
}: {
  plan?: PlanOption;
  copy?: PlanSelectorCardCopy;
  isSelected?: boolean;
  isDisabled?: boolean;
  onPress?: (planId: PlanOption['id']) => void;
} = {}) => {
  const card = (
    <PlanSelectorCard
      plan={plan}
      copy={copy}
      isSelected={isSelected}
      isDisabled={isDisabled}
      onPress={onPress}
    />
  );

  const view = render(card);

  return { ...view, onPress };
};

/** Token colors resolved by the preset, so assertions stay theme-agnostic. */
const useIndicatorColors = () => {
  const { result } = renderHook(() => useTailwind());
  const tw = result.current;
  return {
    iconDefault: (tw.style('bg-icon-default') as ViewStyle).backgroundColor,
    muted: (tw.style('bg-background-muted') as ViewStyle).backgroundColor,
  };
};

describe('PlanSelectorCard', () => {
  it('renders the plan label and price', () => {
    const { getByText, getByTestId } = renderCard();

    expect(
      getByText(strings('pro_subscription.plans.annual.label')),
    ).toBeOnTheScreen();
    expect(
      getByTestId(BenefitsTestIds.PLAN_CARD_PRICE('annual')),
    ).toHaveTextContent('$49.99/year');
  });

  it('renders the savings badge and sub price from copy', () => {
    const { getByTestId } = renderCard({
      copy: {
        price: '$49.99/year',
        subPrice: '$4.17/month',
        savingsBadge: 'Save 16%',
      },
    });

    expect(
      getByTestId(BenefitsTestIds.PLAN_CARD_SAVINGS_BADGE('annual')),
    ).toHaveTextContent('Save 16%');
    expect(
      getByTestId(BenefitsTestIds.PLAN_CARD_SUB_PRICE('annual')),
    ).toHaveTextContent('$4.17/month');
    expect(getByTestId(BenefitsTestIds.PLAN_CARD('annual'))).toHaveProp(
      'accessibilityLabel',
      `${strings('pro_subscription.plans.annual.label')}, Save 16%, $49.99/year, $4.17/month`,
    );
  });

  it('renders a trial banner on the selected monthly plan', () => {
    const { getByTestId } = renderCard({
      plan: MONTHLY_PLAN,
      isSelected: true,
      copy: {
        price: '$4.99/month',
        trialLabel: '7 day free trial',
      },
    });

    expect(
      getByTestId(BenefitsTestIds.PLAN_CARD_TRIAL('monthly')),
    ).toHaveTextContent('7 day free trial');
    expect(getByTestId(BenefitsTestIds.PLAN_CARD('monthly'))).toHaveProp(
      'accessibilityLabel',
      `7 day free trial, ${strings('pro_subscription.plans.monthly.label')}, $4.99/month`,
    );
  });

  it('renders a trial banner on the selected annual plan', () => {
    const { getByTestId } = renderCard({
      isSelected: true,
      copy: {
        price: '$49.99/year',
        trialLabel: '7 day free trial',
      },
    });

    expect(
      getByTestId(BenefitsTestIds.PLAN_CARD_TRIAL('annual')),
    ).toHaveTextContent('7 day free trial');
    expect(getByTestId(BenefitsTestIds.PLAN_CARD('annual'))).toHaveProp(
      'accessibilityLabel',
      `7 day free trial, ${strings('pro_subscription.plans.annual.label')}, $49.99/year`,
    );
  });

  it.each([
    ['annual', ANNUAL_PLAN],
    ['monthly', MONTHLY_PLAN],
  ])('hides the trial banner when the %s plan is unselected', (id, plan) => {
    const { queryByTestId } = renderCard({
      plan,
      isSelected: false,
      copy: { price: '$4.99/month', trialLabel: '7 day free trial' },
    });

    expect(queryByTestId(BenefitsTestIds.PLAN_CARD_TRIAL(id))).toBeNull();
  });

  it('omits the savings badge, sub price, and trial label when copy has none', () => {
    const { queryByTestId } = renderCard();

    expect(
      queryByTestId(BenefitsTestIds.PLAN_CARD_SAVINGS_BADGE('annual')),
    ).toBeNull();
    expect(
      queryByTestId(BenefitsTestIds.PLAN_CARD_SUB_PRICE('annual')),
    ).toBeNull();
    expect(queryByTestId(BenefitsTestIds.PLAN_CARD_TRIAL('annual'))).toBeNull();
  });

  it('reports its selection state for assistive tech', () => {
    const { getByTestId } = renderCard({ isSelected: true });

    expect(getByTestId(BenefitsTestIds.PLAN_CARD('annual'))).toBeChecked();
  });

  it('reports an unselected state for assistive tech', () => {
    const { getByTestId } = renderCard();

    expect(getByTestId(BenefitsTestIds.PLAN_CARD('annual'))).not.toBeChecked();
  });

  it('calls onPress with the plan id', () => {
    const { getByTestId, onPress } = renderCard();

    fireEvent.press(getByTestId(BenefitsTestIds.PLAN_CARD('annual')));

    expect(onPress).toHaveBeenCalledWith('annual');
  });

  it('does not call onPress when the card is disabled', () => {
    const { getByTestId, onPress } = renderCard({ isDisabled: true });

    fireEvent.press(getByTestId(BenefitsTestIds.PLAN_CARD('annual')));

    expect(onPress).not.toHaveBeenCalled();
    expect(getByTestId(BenefitsTestIds.PLAN_CARD('annual'))).toHaveProp(
      'accessibilityState',
      expect.objectContaining({ disabled: true }),
    );
    expect(getByTestId(BenefitsTestIds.PLAN_CARD('annual'))).toHaveStyle({
      opacity: 0.5,
    });
  });

  it('keeps full opacity when the card is enabled', () => {
    const { getByTestId } = renderCard();

    expect(getByTestId(BenefitsTestIds.PLAN_CARD('annual'))).not.toHaveStyle({
      opacity: 0.5,
    });
  });

  describe('radio indicator', () => {
    it('fills with the brand lime when selected', () => {
      const { getByTestId } = renderCard({ isSelected: true });

      expect(
        getByTestId(BenefitsTestIds.PLAN_CARD_RADIO('annual')),
      ).toHaveStyle({ backgroundColor: ORANGE_LIME });
    });

    it('fills with the muted background when unselected', () => {
      const { muted } = useIndicatorColors();

      const { getByTestId } = renderCard();

      expect(
        getByTestId(BenefitsTestIds.PLAN_CARD_RADIO('annual')),
      ).toHaveStyle({ backgroundColor: muted });
    });
  });

  describe('trial banner', () => {
    it('fills with the default icon color when the plan is selected', () => {
      const { iconDefault } = useIndicatorColors();

      const { getByTestId } = renderCard({
        isSelected: true,
        copy: { price: '$49.99/year', trialLabel: '7 day free trial' },
      });

      expect(
        getByTestId(BenefitsTestIds.PLAN_CARD_TRIAL('annual')),
      ).toHaveStyle({ backgroundColor: iconDefault });
    });
  });
});
