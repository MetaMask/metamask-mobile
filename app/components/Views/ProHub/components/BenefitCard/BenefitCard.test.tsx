import React from 'react';
import { render } from '@testing-library/react-native';
import BenefitCard from './BenefitCard';

const TEST_ID = 'benefit-card';

describe('BenefitCard', () => {
  it('shows the title, the rate, and the earnings', () => {
    const { getByTestId } = render(
      <BenefitCard
        title="Money"
        rate="7% APY"
        earnings="+$690.88"
        testID={TEST_ID}
      />,
    );

    expect(getByTestId(`${TEST_ID}-title`)).toHaveTextContent('Money');
    expect(getByTestId(`${TEST_ID}-rate`)).toHaveTextContent('7% APY');
    expect(getByTestId(`${TEST_ID}-earnings`)).toHaveTextContent('+$690.88');
  });

  it('shows a lock and hides the earnings when locked', () => {
    const { getByTestId, queryByTestId } = render(
      <BenefitCard
        title="Card"
        rate="4% Back"
        earnings="+$420.88"
        isLocked
        lockLabel="Locked during free trial"
        testID={TEST_ID}
      />,
    );

    expect(getByTestId(`${TEST_ID}-lock`)).toHaveProp(
      'accessibilityLabel',
      'Locked during free trial',
    );
    expect(queryByTestId(`${TEST_ID}-earnings`)).toBeNull();
  });

  it('renders when the shape is flipped', () => {
    const { getByTestId } = render(
      <BenefitCard
        title="Card"
        rate="4% Back"
        earnings="+$420.88"
        isFlipped
        testID={TEST_ID}
      />,
    );

    expect(getByTestId(TEST_ID)).toBeOnTheScreen();
  });
});
