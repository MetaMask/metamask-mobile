import React from 'react';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import EarningsMetricHero, {
  type SupportingTextPart,
} from './EarningsMetricHero';

describe('EarningsMetricHero', () => {
  it('renders the label and primary value', () => {
    const { getByText } = renderWithProvider(
      <EarningsMetricHero label="Current APY" value="6.3%" />,
    );

    expect(getByText('Current APY')).toBeOnTheScreen();
    expect(getByText('6.3%')).toBeOnTheScreen();
  });

  it('renders independently styled supporting text segments', () => {
    const supportingText: SupportingTextPart[] = [
      { text: '+0.2%' },
      { text: 'Nov 9 – Nov 16' },
    ];

    const { getByText } = renderWithProvider(
      <EarningsMetricHero
        label="Current APY"
        value="6.3%"
        supportingText={supportingText}
      />,
    );

    expect(getByText('+0.2%')).toBeOnTheScreen();
    expect(getByText('Nov 9 – Nov 16')).toBeOnTheScreen();
  });
});
