import React from 'react';
import { PanResponder, StyleSheet } from 'react-native';
import { fireEvent } from '@testing-library/react-native';
import { withTiming } from 'react-native-reanimated';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import type { EarningsPoint } from './earningsHistory';
import EarningsChartPlot from './EarningsChartPlot';
import { createEarningsPoint } from './EarningsChart.testUtils';
import { MoneyEarningsViewTestIds } from './MoneyEarningsView.testIds';

jest.mock('react-native-reanimated', () => {
  const { createReanimatedChartMock } = jest.requireActual<
    typeof import('./EarningsChart.testUtils')
  >('./EarningsChart.testUtils');

  return {
    ...createReanimatedChartMock(),
    interpolate: jest.fn(
      (
        value: number,
        inputRange: readonly number[],
        outputRange: readonly number[],
      ) =>
        value <= inputRange[0]
          ? outputRange[0]
          : outputRange[outputRange.length - 1],
    ),
  };
});

const createPanResponder = (): ReturnType<typeof PanResponder.create> =>
  PanResponder.create({});

const renderPlot = ({
  points = [
    createEarningsPoint({
      start: '2026-11-09T00:00:00.000Z',
      amountUsd: 2,
    }),
    createEarningsPoint({
      start: '2026-11-10T00:00:00.000Z',
      amountUsd: 0,
    }),
    createEarningsPoint({
      start: '2026-11-11T00:00:00.000Z',
      amountUsd: null,
      available: false,
    }),
  ],
  activeIndex = null,
  onPointPressIn = jest.fn(),
  onPointPressOut = jest.fn(),
  onPlotLayout = jest.fn(),
  setScrollEnabled = jest.fn(),
  xAxisLabels = ['Nov 9', 'Nov 10', 'Nov 11'],
  yAxisValuesUsd = [2, 1],
  isScreenTransitionComplete = true,
  shouldAnimateRange = true,
  animationsEnabled = true,
}: {
  points?: EarningsPoint[];
  activeIndex?: number | null;
  onPointPressIn?: (index: number, point: EarningsPoint) => void;
  onPointPressOut?: () => void;
  onPlotLayout?: (width: number) => void;
  setScrollEnabled?: (enabled: boolean) => void;
  xAxisLabels?: string[];
  yAxisValuesUsd?: number[];
  isScreenTransitionComplete?: boolean;
  shouldAnimateRange?: boolean;
  animationsEnabled?: boolean;
} = {}) => {
  const plotProps = {
    points,
    chartAmountsUsd: points.map(({ amountUsd }) => amountUsd),
    xAxisLabels,
    yAxisValuesUsd,
    chartMaximumUsd: 2,
    activeIndex,
    locale: 'en-US',
    panResponder: createPanResponder(),
    onPointPressIn,
    onPointPressOut,
    onPlotLayout,
    setScrollEnabled,
    isScreenTransitionComplete,
    shouldAnimateRange,
    animationsEnabled,
  };
  const renderResult = renderWithProvider(
    <EarningsChartPlot {...plotProps} />,
    { state: { engine: { backgroundState: {} } } },
  );
  return renderResult;
};

describe('EarningsChartPlot', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders bars, axis labels, gridlines, and unavailable slots', () => {
    const { getByTestId, queryByTestId } = renderPlot();

    expect(getByTestId(MoneyEarningsViewTestIds.CHART)).toBeOnTheScreen();
    expect(
      getByTestId(MoneyEarningsViewTestIds.CHART_SLOT(0)),
    ).toBeOnTheScreen();
    expect(
      getByTestId(MoneyEarningsViewTestIds.CHART_X_LABEL(1)),
    ).toHaveTextContent('Nov 10');
    expect(
      getByTestId(MoneyEarningsViewTestIds.CHART_Y_LABEL(0)),
    ).toHaveTextContent('$2');
    expect(
      getByTestId(MoneyEarningsViewTestIds.CHART_GRIDLINE(1)),
    ).toBeOnTheScreen();
    expect(
      getByTestId(MoneyEarningsViewTestIds.CHART_SLOT(2)).props
        .accessibilityState,
    ).toEqual({ selected: false, disabled: true });
    expect(queryByTestId(MoneyEarningsViewTestIds.CHART_FILL(2))).toBeNull();
  });

  it('keeps bars hidden until the animation starts', () => {
    const { getByTestId } = renderPlot();

    expect(
      StyleSheet.flatten(
        getByTestId(MoneyEarningsViewTestIds.CHART_FILL(0)).props.style,
      ),
    ).toEqual(expect.objectContaining({ height: 0 }));
  });

  it('renders final bar heights without starting animation when disabled', () => {
    const withTimingMock = jest.mocked(withTiming);
    const { getByTestId } = renderPlot({ animationsEnabled: false });

    expect(withTimingMock).not.toHaveBeenCalled();
    expect(
      StyleSheet.flatten(
        getByTestId(MoneyEarningsViewTestIds.CHART_FILL(0)).props.style,
      ),
    ).toEqual(expect.objectContaining({ height: 160 }));
  });

  it('starts one staggered animation for the chart bars', () => {
    const withTimingMock = jest.mocked(withTiming);

    renderPlot();

    expect(withTimingMock).toHaveBeenCalledTimes(1);
    expect(withTimingMock).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ duration: expect.any(Number) }),
    );
  });

  it('waits for the screen transition before starting the bar animation', () => {
    const withTimingMock = jest.mocked(withTiming);

    renderPlot({ isScreenTransitionComplete: false });

    expect(withTimingMock).not.toHaveBeenCalled();
  });

  it('does not animate a range that has already played', () => {
    const withTimingMock = jest.mocked(withTiming);

    renderPlot({ shouldAnimateRange: false });

    expect(withTimingMock).not.toHaveBeenCalled();
  });

  it('avoids duplicate key warnings when axis values repeat', () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation();

    const { getByTestId } = renderPlot({
      xAxisLabels: ['Same', 'Same', 'Same'],
      yAxisValuesUsd: [2, 2],
    });
    const duplicateKeyWarnings = consoleError.mock.calls.filter(([message]) =>
      String(message).includes('same key'),
    );
    consoleError.mockRestore();

    expect(duplicateKeyWarnings).toHaveLength(0);
    expect(
      getByTestId(MoneyEarningsViewTestIds.CHART_X_LABEL(2)),
    ).toBeOnTheScreen();
    expect(
      getByTestId(MoneyEarningsViewTestIds.CHART_Y_LABEL(1)),
    ).toBeOnTheScreen();
  });

  it('dims inactive bars', () => {
    const { getByTestId } = renderPlot({ activeIndex: 0 });

    expect(
      StyleSheet.flatten(
        getByTestId(MoneyEarningsViewTestIds.CHART_FILL(1)).props.style,
      ),
    ).toEqual(expect.objectContaining({ opacity: 0.35 }));
  });

  it('forwards press-in from an unavailable slot', () => {
    const onPointPressIn = jest.fn();
    const { getByTestId } = renderPlot({ onPointPressIn });
    const unavailableSlot = getByTestId(MoneyEarningsViewTestIds.CHART_SLOT(2));

    fireEvent(unavailableSlot, 'pressIn');

    expect(onPointPressIn).toHaveBeenCalledWith(
      2,
      expect.objectContaining({ amountUsd: null }),
    );
  });

  it('forwards point, layout, and touch callbacks', () => {
    const onPointPressIn = jest.fn();
    const onPointPressOut = jest.fn();
    const onPlotLayout = jest.fn();
    const setScrollEnabled = jest.fn();
    const { getByTestId } = renderPlot({
      onPointPressIn,
      onPointPressOut,
      onPlotLayout,
      setScrollEnabled,
    });
    const slot = getByTestId(MoneyEarningsViewTestIds.CHART_SLOT(0));
    const plot = getByTestId(MoneyEarningsViewTestIds.CHART_PLOT);

    fireEvent(slot, 'pressIn');
    fireEvent(slot, 'pressOut');
    plot.props.onLayout?.({
      nativeEvent: { layout: { width: 320 } },
    });
    plot.props.onTouchStart?.();
    plot.props.onTouchEnd?.();

    expect(onPointPressIn).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ amountUsd: 2 }),
    );
    expect(onPointPressOut).toHaveBeenCalledTimes(1);
    expect(onPlotLayout).toHaveBeenCalledWith(320);
    expect(setScrollEnabled).toHaveBeenNthCalledWith(1, false);
    expect(setScrollEnabled).toHaveBeenNthCalledWith(2, true);
  });
});
