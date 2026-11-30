import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent } from '@testing-library/react-native';
import { withTiming } from 'react-native-reanimated';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { strings } from '../../../../../../locales/i18n';
import MoneyVaultApysChart from './MoneyVaultApysChart';
import { MoneyEarningsViewTestIds } from './MoneyEarningsView.testIds';
import type { MoneyVaultApysChartModel } from './MoneyVaultApysChart.types';

jest.mock('react-native-reanimated', () => {
  const mockReanimated = jest.requireActual('react-native-reanimated/mock');

  return {
    ...mockReanimated,
    useAnimatedProps: jest.fn((updater) => updater()),
    useSharedValue: jest.fn((value) => ({ value })),
    withTiming: jest.fn((value) => value),
  };
});

const createModel = (): MoneyVaultApysChartModel => ({
  points: [
    { timestamp: '2026-11-01T00:00:00.000Z', apyPercent: 5 },
    { timestamp: '2026-11-02T00:00:00.000Z', apyPercent: 6 },
    { timestamp: '2026-11-03T00:00:00.000Z', apyPercent: 7 },
  ],
  minApyPercent: 5,
  maxApyPercent: 7,
  currentApyPercent: 7.2,
});

const createGestureEvent = (locationX: number) => ({
  nativeEvent: { locationX },
  touchHistory: {
    indexOfSingleActiveTouch: 0,
    mostRecentTimeStamp: 1,
    numberActiveTouches: 1,
    touchBank: [
      {
        touchActive: true,
        startPageX: locationX,
        startPageY: 0,
        startTimeStamp: 1,
        currentPageX: locationX,
        currentPageY: 0,
        currentTimeStamp: 1,
        previousPageX: locationX,
        previousPageY: 0,
        previousTimeStamp: 1,
      },
    ],
  },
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

  it('shows only the selector line during scrub and restores the latest marker on release', () => {
    const { getByTestId, queryByTestId } = renderWithProvider(
      <MoneyVaultApysChart model={createModel()} />,
    );
    const plot = getByTestId(MoneyEarningsViewTestIds.APY_CHART_PLOT);

    act(() => {
      plot.props.onResponderGrant(createGestureEvent(0), {});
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
      plot.props.onResponderRelease(createGestureEvent(0), {});
    });
    expect(
      getByTestId(MoneyEarningsViewTestIds.APY_CHART_MARKER).props.cx,
    ).toBe(304);
    expect(
      queryByTestId(MoneyEarningsViewTestIds.APY_CHART_SELECTOR_LINE),
    ).not.toBeOnTheScreen();
  });

  it('exposes adjustable accessibility actions and announces selected points', () => {
    const announceForAccessibility = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
    const { getByTestId } = renderWithProvider(
      <MoneyVaultApysChart model={createModel()} />,
    );
    const chart = getByTestId(MoneyEarningsViewTestIds.APY_CHART);

    expect(chart.props.accessibilityRole).toBe('adjustable');
    expect(chart.props.accessibilityActions).toEqual(
      expect.arrayContaining([
        {
          name: 'increment',
          label: strings('money.earnings.apy_accessibility_increment'),
        },
        {
          name: 'decrement',
          label: strings('money.earnings.apy_accessibility_decrement'),
        },
        {
          name: 'activate',
          label: strings('money.earnings.apy_accessibility_reset'),
        },
      ]),
    );

    act(() => {
      chart.props.onAccessibilityAction({
        nativeEvent: { actionName: 'decrement' },
      });
    });

    expect(chart.props.accessibilityLabel).toContain('6% APY');
    expect(announceForAccessibility).toHaveBeenLastCalledWith(
      chart.props.accessibilityLabel,
    );

    act(() => {
      chart.props.onAccessibilityAction({
        nativeEvent: { actionName: 'activate' },
      });
    });

    expect(chart.props.accessibilityLabel).toContain('7.2% APY');
    expect(announceForAccessibility).toHaveBeenLastCalledWith(
      strings('money.earnings.apy_current_accessibility', {
        percentage: 7.2,
      }),
    );
  });
});
