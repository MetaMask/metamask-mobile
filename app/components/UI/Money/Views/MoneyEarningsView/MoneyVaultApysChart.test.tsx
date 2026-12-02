import React from 'react';
import { act, fireEvent } from '@testing-library/react-native';
import { Skeleton } from '@metamask/design-system-react-native';
import { useAnimatedProps, withTiming } from 'react-native-reanimated';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { strings } from '../../../../../../locales/i18n';
import MoneyVaultApysChart, {
  MoneyVaultApysChartSkeleton,
} from './MoneyVaultApysChart';
import { MoneyEarningsViewTestIds } from './MoneyEarningsView.testIds';
import type { MoneyVaultApysChartModel } from './MoneyVaultApysChart.types';
import {
  createChartGestureEvent,
  createMoneyVaultApyChartPoints,
} from './EarningsChart.testUtils';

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

  it('disables loading skeleton animations when animations are disabled', () => {
    const { UNSAFE_getAllByType: getAllByType } = renderWithProvider(
      <MoneyVaultApysChartSkeleton animationsEnabled={false} />,
    );

    expect(getAllByType(Skeleton).map(({ props }) => props.autoPlay)).toEqual([
      false,
      false,
      false,
    ]);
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

  it('renders final line and marker values without starting animation when disabled', () => {
    const useAnimatedPropsMock = jest.mocked(useAnimatedProps);
    const withTimingMock = jest.mocked(withTiming);
    const { getByTestId } = renderWithProvider(
      <MoneyVaultApysChart model={createModel()} animationsEnabled={false} />,
    );

    expect(withTimingMock).not.toHaveBeenCalled();
    expect(useAnimatedPropsMock.mock.results[1]?.value).toEqual(
      expect.objectContaining({ opacity: 0.2 }),
    );
    expect(useAnimatedPropsMock.mock.results[2]?.value).toEqual(
      expect.objectContaining({ opacity: 1 }),
    );
    expect(
      getByTestId(MoneyEarningsViewTestIds.APY_CHART_MARKER),
    ).toBeOnTheScreen();
  });

  it('shows only the selector line during scrub and restores the latest marker on release', () => {
    const { getByTestId, queryByTestId } = renderWithProvider(
      <MoneyVaultApysChart model={createModel()} />,
    );
    const plot = getByTestId(MoneyEarningsViewTestIds.APY_CHART_PLOT);

    act(() => {
      plot.props.onResponderGrant(createChartGestureEvent(0), {});
    });
    expect(
      queryByTestId(MoneyEarningsViewTestIds.APY_CHART_MARKER),
    ).not.toBeOnTheScreen();
    expect(
      queryByTestId(MoneyEarningsViewTestIds.APY_CHART_MARKER_INNER),
    ).not.toBeOnTheScreen();
    expect(
      getByTestId(MoneyEarningsViewTestIds.APY_CHART_SELECTOR_LINE).props,
    ).toEqual(
      expect.objectContaining({
        x1: 0,
        x2: 0,
        y1: 0,
        y2: 160,
        strokeWidth: 1,
      }),
    );

    act(() => {
      plot.props.onResponderRelease(createChartGestureEvent(0), {});
    });
    expect(
      getByTestId(MoneyEarningsViewTestIds.APY_CHART_MARKER).props.cx,
    ).toBe(304);
    expect(
      queryByTestId(MoneyEarningsViewTestIds.APY_CHART_SELECTOR_LINE),
    ).not.toBeOnTheScreen();
  });
});
