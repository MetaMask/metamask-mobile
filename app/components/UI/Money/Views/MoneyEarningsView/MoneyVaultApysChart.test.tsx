import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import { withTiming } from 'react-native-reanimated';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { strings } from '../../../../../../locales/i18n';
import MoneyVaultApysChart from './MoneyVaultApysChart';
import { MoneyEarningsViewTestIds } from './MoneyEarningsView.testIds';
import type { MoneyVaultApysChartModel } from './MoneyVaultApysChart.types';
import { createMoneyVaultApyChartPoints } from './EarningsChart.testUtils';

jest.mock('react-native-reanimated', () => {
  const { createReanimatedChartMock } = jest.requireActual<
    typeof import('./EarningsChart.testUtils')
  >('./EarningsChart.testUtils');

  return createReanimatedChartMock();
});

const createModel = (): MoneyVaultApysChartModel => ({
  points: createMoneyVaultApyChartPoints(),
  minApyPercent: 5,
  maxApyPercent: 7,
  currentApyPercent: 7.2,
});

describe('MoneyVaultApysChart', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders one line path, two gridlines, axis labels, and latest marker', () => {
    const { getByTestId, queryByTestId } = renderWithProvider(
      <MoneyVaultApysChart model={createModel()} />,
    );

    const line = getByTestId(MoneyEarningsViewTestIds.APY_CHART_LINE);
    expect(line).toBeOnTheScreen();
    expect(line.props.d).toMatch(/^M /);
    expect(
      getByTestId(MoneyEarningsViewTestIds.APY_CHART_GRIDLINE(0)),
    ).toBeOnTheScreen();
    expect(
      getByTestId(MoneyEarningsViewTestIds.APY_CHART_GRIDLINE(1)),
    ).toBeOnTheScreen();
    expect(
      getByTestId(MoneyEarningsViewTestIds.APY_CHART_AXIS_LABEL(0)),
    ).toHaveTextContent(
      strings('money.earnings.apy_axis_label', { percentage: 7 }),
    );
    expect(
      getByTestId(MoneyEarningsViewTestIds.APY_CHART_AXIS_LABEL(1)),
    ).toHaveTextContent(
      strings('money.earnings.apy_axis_label', { percentage: 5 }),
    );
    expect(
      getByTestId(MoneyEarningsViewTestIds.APY_CHART_MARKER).props.cx,
    ).toBe(304);
    expect(getByTestId(MoneyEarningsViewTestIds.APY_CHART_MARKER).props.r).toBe(
      12,
    );
    expect(
      getByTestId(MoneyEarningsViewTestIds.APY_CHART_MARKER).props.fill
        .brushRef,
    ).toBe('apy-latest-marker-gradient');
    expect(
      getByTestId(MoneyEarningsViewTestIds.APY_CHART_MARKER_INNER).props.r,
    ).toBe(4);
    expect(
      queryByTestId(MoneyEarningsViewTestIds.APY_CHART_SELECTOR_LINE),
    ).not.toBeOnTheScreen();
  });

  it('starts animations after the screen transition completes', () => {
    const withTimingMock = jest.mocked(withTiming);
    const { getByTestId, rerender } = renderWithProvider(
      <MoneyVaultApysChart
        model={createModel()}
        isScreenTransitionComplete={false}
      />,
    );

    fireEvent(getByTestId(MoneyEarningsViewTestIds.APY_CHART_PLOT), 'layout', {
      nativeEvent: { layout: { width: 320 } },
    });

    expect(withTimingMock).not.toHaveBeenCalled();

    rerender(
      <MoneyVaultApysChart model={createModel()} isScreenTransitionComplete />,
    );

    expect(withTimingMock).toHaveBeenCalled();
  });
});
