import React from 'react';
import { strings } from '../../../../../../locales/i18n';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import MoneyVaultApysChartRangeSelector, {
  MONEY_VAULT_APYS_CHART_RANGES,
} from './MoneyVaultApysChartRangeSelector';
import { MoneyEarningsViewTestIds } from './MoneyEarningsView.testIds';

describe('MoneyVaultApysChartRangeSelector', () => {
  // Selection and press behavior are covered through real state in the
  // component-view test; this narrow contract exhaustively checks label mapping.
  it('renders every localized APY range label', () => {
    const { getByTestId } = renderWithProvider(
      <MoneyVaultApysChartRangeSelector
        selectedRange="1M"
        onRangeChange={jest.fn()}
      />,
    );

    expect(
      getByTestId(MoneyEarningsViewTestIds.APY_RANGE_SELECTOR),
    ).toBeOnTheScreen();

    MONEY_VAULT_APYS_CHART_RANGES.forEach((range) => {
      const labelKey =
        range === 'All'
          ? 'money.earnings.range_1y'
          : `money.earnings.range_${range.toLowerCase()}`;
      const option = getByTestId(
        MoneyEarningsViewTestIds.APY_RANGE_OPTION(range),
      );

      expect(option).toBeOnTheScreen();
      expect(option).toHaveTextContent(strings(labelKey));
    });
  });
});
