import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import MoneyWhatYouGet from './MoneyWhatYouGet';
import { MoneyWhatYouGetTestIds } from './MoneyWhatYouGet.testIds';
import { MoneySectionHeaderTestIds } from '../MoneySectionHeader/MoneySectionHeader.testIds';
import { strings } from '../../../../../../locales/i18n';

describe('MoneyWhatYouGet', () => {
  it('renders the section title', () => {
    const { getByText } = render(<MoneyWhatYouGet apy={4} />);

    expect(getByText(strings('money.what_you_get.title'))).toBeOnTheScreen();
  });

  it('does not render a chevron (section is not tappable)', () => {
    const { queryByTestId } = render(<MoneyWhatYouGet apy={4} />);

    expect(
      queryByTestId(MoneySectionHeaderTestIds.CHEVRON),
    ).not.toBeOnTheScreen();
  });

  it('renders all six benefits', () => {
    const { getByTestId } = render(<MoneyWhatYouGet apy={4} />);

    const container = getByTestId(MoneyWhatYouGetTestIds.CONTAINER);
    expect(container).toHaveTextContent(/Auto-earn/);
    expect(container).toHaveTextContent(/dollar-backed stablecoin/);
    expect(container).toHaveTextContent(/Direct access to your balance/);
    expect(container).toHaveTextContent(
      /Spend at 150M\+ merchants with MetaMask Card/,
    );
    expect(container).not.toHaveTextContent(/mUSD back/);
    expect(container).toHaveTextContent(/Send to any of your wallets/);
    expect(container).toHaveTextContent(/Send and receive funds globally/);
  });

  it('renders the Learn more button when an onLearnMorePress handler is provided', () => {
    const { getByTestId } = render(
      <MoneyWhatYouGet apy={4} onLearnMorePress={jest.fn()} />,
    );

    expect(
      getByTestId(MoneyWhatYouGetTestIds.LEARN_MORE_BUTTON),
    ).toBeOnTheScreen();
  });

  it('omits the Learn more button when no onLearnMorePress handler is provided', () => {
    const { queryByTestId } = render(<MoneyWhatYouGet apy={4} />);

    expect(queryByTestId(MoneyWhatYouGetTestIds.LEARN_MORE_BUTTON)).toBeNull();
  });

  it('calls onLearnMorePress when Learn more is tapped', () => {
    const mockLearnMore = jest.fn();
    const { getByTestId } = render(
      <MoneyWhatYouGet apy={4} onLearnMorePress={mockLearnMore} />,
    );

    fireEvent.press(getByTestId(MoneyWhatYouGetTestIds.LEARN_MORE_BUTTON));

    expect(mockLearnMore).toHaveBeenCalledTimes(1);
  });

  it('renders the inline APY text in the auto-earn benefit when apy is a positive number', () => {
    const { getByText } = render(<MoneyWhatYouGet apy={4} />);

    expect(
      getByText(strings('money.apy_label', { percentage: 4 })),
    ).toBeOnTheScreen();
  });

  it('hides the inline APY text in the auto-earn benefit when apy is undefined', () => {
    const { queryByText } = render(<MoneyWhatYouGet apy={undefined} />);

    expect(
      queryByText(strings('money.apy_label', { percentage: undefined })),
    ).not.toBeOnTheScreen();
  });

  it('renders the inline APY text in the auto-earn benefit when apy is zero', () => {
    const { getByText } = render(<MoneyWhatYouGet apy={0} />);

    expect(
      getByText(strings('money.apy_label', { percentage: 0 })),
    ).toBeOnTheScreen();
  });
});
