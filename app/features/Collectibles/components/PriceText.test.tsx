import React from 'react';
import { screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { getFormatters } from '#app/components/hooks/useFormatters';
import { formatPackPrice, PriceText } from './PriceText';

const { formatCurrency } = getFormatters();

describe('formatPackPrice', () => {
  it.each([
    ['25000000', 25],
    [25_500_000n, 25.5],
    ['1', 0.000001],
    ['0', 0],
  ])('formats %s USDC base units as USD', (baseUnits, usd) => {
    expect(formatPackPrice(baseUnits)).toBe(
      formatCurrency(usd, 'USD', { maximumFractionDigits: 6 }),
    );
  });

  it('keeps cents on whole dollar prices', () => {
    expect(formatPackPrice('25000000')).toMatch(/25\.00$/u);
  });
});

describe('PriceText', () => {
  it('renders the formatted pack price', () => {
    render(<PriceText usdcBaseUnits="1234567" />);

    expect(screen.getByText(formatPackPrice('1234567'))).toBeOnTheScreen();
  });
});
