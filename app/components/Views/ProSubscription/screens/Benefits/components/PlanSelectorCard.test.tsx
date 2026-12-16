import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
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

  it('omits the savings badge and sub price when copy has none', () => {
    const { queryByTestId } = renderCard();

    expect(
      queryByTestId(BenefitsTestIds.PLAN_CARD_SAVINGS_BADGE('annual')),
    ).toBeNull();
    expect(
      queryByTestId(BenefitsTestIds.PLAN_CARD_SUB_PRICE('annual')),
    ).toBeNull();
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

    it('is omitted when unselected', () => {
      const { queryByTestId } = renderCard({ isSelected: false });

      expect(
        queryByTestId(BenefitsTestIds.PLAN_CARD_RADIO('annual')),
      ).toBeNull();
    });
  });
});
