import React from 'react';
import {
  FilterButton,
  FilterButtonGroup,
  FilterButtonSize,
  FilterButtonVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { MoneyEarningsViewTestIds } from './MoneyEarningsView.testIds';
import type { MoneyVaultApysChartRange } from './MoneyVaultApysChart.types';

export const MONEY_VAULT_APYS_CHART_RANGES = [
  '1W',
  '1M',
  '3M',
  '6M',
  'All',
] as const satisfies readonly MoneyVaultApysChartRange[];

const RANGE_LABEL_KEYS: Record<MoneyVaultApysChartRange, string> = {
  '1W': 'money.earnings.range_1w',
  '1M': 'money.earnings.range_1m',
  '3M': 'money.earnings.range_3m',
  '6M': 'money.earnings.range_6m',
  All: 'money.earnings.range_1y',
};

interface MoneyVaultApysChartRangeSelectorProps {
  selectedRange: MoneyVaultApysChartRange;
  onRangeChange: (range: MoneyVaultApysChartRange) => void;
}

const MoneyVaultApysChartRangeSelector = ({
  selectedRange,
  onRangeChange,
}: MoneyVaultApysChartRangeSelectorProps): React.ReactElement => (
  <FilterButtonGroup
    value={selectedRange}
    onChange={(range) => onRangeChange(range as MoneyVaultApysChartRange)}
    variant={FilterButtonVariant.Secondary}
    twClassName="w-full justify-between"
    testID={MoneyEarningsViewTestIds.APY_RANGE_SELECTOR}
    accessibilityLabel={strings(
      'money.earnings.apy_range_selector_accessibility',
    )}
    scrollEnabled={false}
  >
    {MONEY_VAULT_APYS_CHART_RANGES.map((range) => {
      const label = strings(RANGE_LABEL_KEYS[range]);
      const isSelected = selectedRange === range;

      return (
        <FilterButton
          key={range}
          value={range}
          size={FilterButtonSize.Sm}
          isSelected={isSelected}
          accessibilityRole="tab"
          accessibilityLabel={label}
          accessibilityState={{ selected: isSelected }}
          testID={MoneyEarningsViewTestIds.APY_RANGE_OPTION(range)}
        >
          {label}
        </FilterButton>
      );
    })}
  </FilterButtonGroup>
);

export default MoneyVaultApysChartRangeSelector;
