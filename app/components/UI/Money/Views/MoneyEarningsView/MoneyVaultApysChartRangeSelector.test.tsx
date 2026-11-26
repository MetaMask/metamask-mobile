import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import { strings } from '../../../../../../locales/i18n';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import MoneyVaultApysChartRangeSelector, {
  MONEY_VAULT_APYS_CHART_RANGES,
} from './MoneyVaultApysChartRangeSelector';
import { MoneyEarningsViewTestIds } from './MoneyEarningsView.testIds';

describe('MoneyVaultApysChartRangeSelector', () => {
  it('renders every localized APY range with selected accessibility state', () => {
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
      expect(option.props.accessibilityState).toEqual(
        expect.objectContaining({ selected: range === '1M' }),
      );
    });
  });

  it('passes a changed range to the callback', () => {
    const onRangeChange = jest.fn();
    const { getByTestId } = renderWithProvider(
      <MoneyVaultApysChartRangeSelector
        selectedRange="1M"
        onRangeChange={onRangeChange}
      />,
    );

    fireEvent.press(
      getByTestId(MoneyEarningsViewTestIds.APY_RANGE_OPTION('3M')),
    );

    expect(onRangeChange).toHaveBeenCalledWith('3M');
  });
});
