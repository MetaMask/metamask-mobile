import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { lightTheme } from '@metamask/design-tokens';
import type {
  PredictDecimal,
  PredictEntityId,
  PredictMarket,
} from '../../types';
import { MarketGroupCardTestIds as TestIds } from './MarketGroupCard.testIds';
import { strings } from '../../../../../../locales/i18n';
import { TotalMarketGroupCard } from './TotalMarketGroupCard';

const GROUP = 'KXNFLTOTAL-26OCT29CARGB:total';

const market: PredictMarket = {
  id: 'TOTAL228' as PredictEntityId,
  question: 'Over 228.5 points?',
  status: 'active',
  group: {
    key: GROUP,
    groupType: 'marketSelector',
    marketType: 'total',
    option: { type: 'number', value: 228.5 },
  },
  outcomes: [
    {
      id: 'TOTAL228:yes' as PredictEntityId,
      side: 'yes',
      label: 'Over',
      askPrice: '0.48' as PredictDecimal,
    },
    {
      id: 'TOTAL228:no' as PredictEntityId,
      side: 'no',
      label: 'Under',
      askPrice: '0.52' as PredictDecimal,
    },
  ],
};

describe('TotalMarketGroupCard', () => {
  beforeEach(() => {
    render(
      <TotalMarketGroupCard
        groupKey={GROUP}
        markets={[market]}
        selectedMarket={market}
        onSelectMarket={jest.fn()}
        onOutcomeRulesPress={jest.fn()}
      />,
    );
  });

  it('has no header without a title', () => {
    expect(screen.queryByTestId(TestIds.title(GROUP))).not.toBeOnTheScreen();
  });

  it('opens the line rules from both Outcome labels without a title', () => {
    const onRulesPress = jest.fn();
    const withRules = { ...market, rules: 'Resolves on the final score.' };
    screen.rerender(
      <TotalMarketGroupCard
        groupKey={GROUP}
        markets={[withRules]}
        selectedMarket={withRules}
        onSelectMarket={jest.fn()}
        onOutcomeRulesPress={onRulesPress}
      />,
    );

    const over = screen.getByRole('button', { name: 'Over' });
    fireEvent.press(over);
    fireEvent.press(screen.getByRole('button', { name: 'Under' }));

    expect(onRulesPress).toHaveBeenCalledTimes(2);
    expect(onRulesPress).toHaveBeenNthCalledWith(1, withRules);
    expect(onRulesPress).toHaveBeenNthCalledWith(2, withRules);
    expect(over).toHaveProp(
      'accessibilityHint',
      strings('predict.rules.market_accessibility_label'),
    );
  });

  it('keeps the Outcome labels plain when the line has no rules', () => {
    expect(
      screen.queryByRole('button', { name: 'Over' }),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByRole('button', { name: 'Under' }),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByHintText(
        strings('predict.rules.market_accessibility_label'),
      ),
    ).not.toBeOnTheScreen();
  });

  it('shows a given title', () => {
    screen.rerender(
      <TotalMarketGroupCard
        title="Total points"
        groupKey={GROUP}
        markets={[market]}
        selectedMarket={market}
        onSelectMarket={jest.fn()}
        onRulesPress={jest.fn()}
      />,
    );

    expect(screen.getByTestId(TestIds.title(GROUP))).toHaveTextContent(
      'Total points',
    );
  });

  it('keeps the existing title trigger separate from the Outcome labels', () => {
    const withRules = { ...market, rules: 'Resolves on the final score.' };
    const onRulesPress = jest.fn();
    screen.rerender(
      <TotalMarketGroupCard
        title="Total points"
        groupKey={GROUP}
        markets={[withRules]}
        selectedMarket={withRules}
        onSelectMarket={jest.fn()}
        onRulesPress={onRulesPress}
      />,
    );

    const title = screen.getByTestId(TestIds.title(GROUP));
    fireEvent.press(title);
    fireEvent.press(screen.getByTestId(TestIds.label(GROUP, market.id, 'yes')));
    fireEvent.press(screen.getByTestId(TestIds.label(GROUP, market.id, 'no')));

    expect(title).toHaveProp('accessibilityRole', 'button');
    expect(onRulesPress).toHaveBeenCalledTimes(1);
    expect(onRulesPress).toHaveBeenCalledWith(withRules);
  });

  it('keeps the title inert when there is no rules handler', () => {
    const withRules = { ...market, rules: 'Resolves on the final score.' };
    screen.rerender(
      <TotalMarketGroupCard
        title="Total points"
        groupKey={GROUP}
        markets={[withRules]}
        selectedMarket={withRules}
        onSelectMarket={jest.fn()}
      />,
    );

    expect(screen.getByTestId(TestIds.title(GROUP))).not.toHaveProp(
      'accessibilityRole',
      'button',
    );
  });

  it('shows Over and Under with the prefixed line', () => {
    expect(
      screen.getByTestId(TestIds.row(GROUP, market.id, 'yes')),
    ).toHaveTextContent(/Over.*O 228\.5.*48¢/);
    expect(
      screen.getByTestId(TestIds.row(GROUP, market.id, 'no')),
    ).toHaveTextContent(/Under.*U 228\.5.*52¢/);
  });

  it('colors Over with success and Under with error', () => {
    expect(
      screen.getByTestId(TestIds.quoteBar(GROUP, market.id, 'yes')),
    ).toHaveStyle({ backgroundColor: lightTheme.colors.success.default });
    expect(screen.getByText('48¢')).toHaveStyle({
      color: lightTheme.colors.success.default,
    });
    expect(
      screen.getByTestId(TestIds.quoteBar(GROUP, market.id, 'no')),
    ).toHaveStyle({ backgroundColor: lightTheme.colors.error.default });
    expect(screen.getByText('52¢')).toHaveStyle({
      color: lightTheme.colors.error.default,
    });
  });
});
