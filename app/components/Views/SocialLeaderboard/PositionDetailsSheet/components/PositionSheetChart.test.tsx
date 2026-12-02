import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, type TextStyle, type ViewStyle } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import {
  fireGestureHandler,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import type { SharedValue } from 'react-native-reanimated';
import type { TokenPrice } from '../../../../hooks/useTokenHistoricalPrices';
import { PositionDetailsSheetSelectorsIDs } from '../PositionDetailsSheet.testIds';
import type { PositionSheetMarker } from '../hooks/usePositionSheetData';
import {
  ImpactMoment,
  playImpact,
  playSelection,
} from '../../../../../util/haptics';
import { mockTheme } from '../../../../../util/theme';
import { PriceAxisSelectorsIDs } from '../../../../UI/Charts/PriceAxis';
import {
  formatSheetAxisMarketCap,
  formatSheetAxisPrice,
} from '../utils/axisLabels';
import PositionSheetChart, { SCRUB_LONG_PRESS_MS } from './PositionSheetChart';

jest.mock('../../../../../util/haptics');

const PRICES: TokenPrice[] = [
  ['1', 100],
  ['2', 110],
  ['3', 105],
  ['4', 120],
];

const MARKER: PositionSheetMarker = {
  id: '0xenter-0',
  index: 1,
  intent: 'enter',
  timestampMs: 2,
  actionLabel: 'Opened',
  valueLabel: '+$1,250.00',
  isValuePositive: true,
};

const lineProgress = { value: 1 } as SharedValue<number>;

const renderChart = (
  props: Partial<React.ComponentProps<typeof PositionSheetChart>> = {},
) => {
  const onScrub = jest.fn();
  render(
    <PositionSheetChart
      prices={PRICES}
      isLoading={false}
      isTrendPositive
      markers={[MARKER]}
      timeAxisLabels={['Mon', 'Wed', 'Fri', 'Sun']}
      lineProgress={lineProgress}
      overlayStyle={undefined}
      onScrub={onScrub}
      {...props}
    />,
  );
  fireEvent(
    screen.getByTestId(PositionDetailsSheetSelectorsIDs.CHART),
    'layout',
    {
      nativeEvent: { layout: { width: 300, height: 280 } },
    },
  );
  return { onScrub };
};

/** SVG text lands in a nested TSpan's `content` prop, not in children. */
const axisLabels = (): string[] =>
  screen
    .getByTestId(PriceAxisSelectorsIDs.CONTAINER)
    .findAll(
      (node) =>
        typeof node.type === 'string' && typeof node.props.content === 'string',
    )
    .map((node) => node.props.content);

const PRICE_AXIS = { multiplier: 1, formatLabel: formatSheetAxisPrice };

describe('PositionSheetChart', () => {
  describe('price axis', () => {
    it('labels the price range in the header format', () => {
      renderChart({ axis: PRICE_AXIS });

      expect(axisLabels()).toEqual(['$100', '$105', '$110', '$115', '$120']);
    });

    it('labels round market caps in market-cap mode', () => {
      renderChart({
        axis: { multiplier: 10_000, formatLabel: formatSheetAxisMarketCap },
      });

      expect(axisLabels()).toEqual([
        '$1M',
        '$1.05M',
        '$1.1M',
        '$1.15M',
        '$1.2M',
      ]);
    });

    it('ends the line before the labels so the last fill clears them', () => {
      renderChart({
        axis: PRICE_AXIS,
        markers: [{ ...MARKER, id: '0xlast', index: PRICES.length - 1 }],
      });

      const lastMarker = StyleSheet.flatten(
        screen.getByTestId(
          `${PositionDetailsSheetSelectorsIDs.CHART_MARKER}-0xlast`,
        ).props.style,
      ) as ViewStyle;

      expect(Number(lastMarker.left)).toBeLessThan(300 - 16 * 2 - 8);
    });

    it('draws no axis without an axis config', () => {
      renderChart();

      expect(
        screen.queryByTestId(PriceAxisSelectorsIDs.CONTAINER),
      ).not.toBeOnTheScreen();
    });
  });

  it('draws the line and a marker per fill', () => {
    renderChart();

    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.CHART_LINE),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(
        `${PositionDetailsSheetSelectorsIDs.CHART_MARKER}-${MARKER.id}`,
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText('Wed')).toBeOnTheScreen();
    expect(
      StyleSheet.flatten(
        screen.getByTestId(
          `${PositionDetailsSheetSelectorsIDs.CHART_MARKER}-${MARKER.id}`,
        ).props.style,
      ).borderWidth,
    ).toBeUndefined();

    const markerStyle = StyleSheet.flatten(
      screen.getByTestId(
        `${PositionDetailsSheetSelectorsIDs.CHART_MARKER}-${MARKER.id}`,
      ).props.style,
    ) as ViewStyle;
    const outlineStyle = StyleSheet.flatten(
      screen.getByTestId(
        `${PositionDetailsSheetSelectorsIDs.CHART_MARKER}-outline-${MARKER.id}`,
      ).props.style,
    ) as ViewStyle;

    expect(outlineStyle.width).toBe(20);
    expect(outlineStyle.height).toBe(20);
    expect(outlineStyle.backgroundColor).toBe(
      mockTheme.colors.background.elevated1,
    );
    expect(outlineStyle.left).toBe(Number(markerStyle.left) - 2);
    expect(outlineStyle.top).toBe(Number(markerStyle.top) - 2);
  });

  it('shows a retry instead of the skeleton when prices fail', () => {
    const onRetry = jest.fn();
    renderChart({ isLoading: true, isError: true, onRetry });

    expect(
      screen.queryByTestId(PositionDetailsSheetSelectorsIDs.CHART_LOADING),
    ).toBeNull();
    fireEvent.press(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.CHART_RETRY),
    );
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows the skeleton while prices load', () => {
    renderChart({ isLoading: true });

    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.CHART_LOADING),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PositionDetailsSheetSelectorsIDs.CHART_LINE),
    ).toBeNull();
  });

  it('draws nothing with fewer than two points', () => {
    renderChart({ prices: [PRICES[0]] });

    expect(
      screen.queryByTestId(PositionDetailsSheetSelectorsIDs.CHART_LINE),
    ).toBeNull();
  });

  it('reports the scrubbed point and clears it on release', () => {
    const { onScrub } = renderChart();

    act(() => {
      fireGestureHandler(
        getByGestureTestId(PositionDetailsSheetSelectorsIDs.CHART_SCRUB),
        [{ x: 100 }, { x: 200 }],
      );
    });

    expect(onScrub).toHaveBeenCalledWith(PRICES[1]);
    expect(onScrub).toHaveBeenCalledWith(PRICES[2]);
    expect(onScrub).toHaveBeenLastCalledWith(null);
  });

  it('starts scrubbing only after a brief long press', () => {
    renderChart();

    const gesture = getByGestureTestId(
      PositionDetailsSheetSelectorsIDs.CHART_SCRUB,
    );

    expect(gesture.config.activateAfterLongPress).toBe(SCRUB_LONG_PRESS_MS);
    expect(SCRUB_LONG_PRESS_MS).toBe(200);
  });

  it('taps once when scrubbing starts and ticks once per fill crossed', () => {
    jest.mocked(playImpact).mockClear();
    jest.mocked(playSelection).mockClear();
    renderChart();

    act(() => {
      fireGestureHandler(
        getByGestureTestId(PositionDetailsSheetSelectorsIDs.CHART_SCRUB),
        [{ x: 100 }, { x: 102 }, { x: 200 }],
      );
    });

    expect(playImpact).toHaveBeenCalledTimes(1);
    expect(playImpact).toHaveBeenCalledWith(ImpactMoment.ChartCrosshair);
    expect(playSelection).toHaveBeenCalledTimes(1);
  });

  it('pins the tooltip on the scrubbed fill and colors an exit amount', () => {
    const pan = Gesture.Pan.bind(Gesture);
    const spy = jest.spyOn(Gesture, 'Pan').mockImplementation(((
      ...args: Parameters<typeof Gesture.Pan>
    ) => {
      const gesture = pan(...args);
      const register = gesture.onFinalize.bind(gesture);
      gesture.onFinalize = ((...finalizeArgs: unknown[]) => {
        if (typeof finalizeArgs[0] === 'function') {
          return register(() => undefined);
        }
        return register(...(finalizeArgs as Parameters<typeof register>));
      }) as typeof gesture.onFinalize;
      return gesture;
    }) as typeof Gesture.Pan);

    try {
      const exitMarker: PositionSheetMarker = {
        ...MARKER,
        id: '0xexit-1',
        index: 2,
        intent: 'exit',
        actionLabel: 'Closed',
        valueLabel: '-$40.00',
        isValuePositive: false,
      };
      renderChart({ markers: [MARKER, exitMarker] });

      const scrubAt = (markerId: string) => {
        const style = StyleSheet.flatten(
          screen.getByTestId(
            `${PositionDetailsSheetSelectorsIDs.CHART_MARKER}-${markerId}`,
          ).props.style,
        );
        act(() => {
          fireGestureHandler(
            getByGestureTestId(PositionDetailsSheetSelectorsIDs.CHART_SCRUB),
            [{ x: Number(style.left) + Number(style.width) / 2 }],
          );
        });
      };

      const tooltipFrame = { width: 140, height: 52, x: 0, y: 0 };
      const markerSize = 16;
      const markerRingSize = 24;
      const tooltipGap = 8;
      const tooltipEdgeInset = 8;
      const chartWidth = 300;

      const expectPinnedTooltip = (markerId: string) => {
        const markerStyle = StyleSheet.flatten(
          screen.getByTestId(
            `${PositionDetailsSheetSelectorsIDs.CHART_MARKER}-${markerId}`,
          ).props.style,
        ) as ViewStyle;
        const pointX = Number(markerStyle.left) + markerSize / 2;
        const pointY = Number(markerStyle.top) + markerSize / 2;
        const unclampedLeft = pointX - tooltipFrame.width / 2;
        const tooltip = screen.getByTestId(
          PositionDetailsSheetSelectorsIDs.CHART_TOOLTIP,
        );
        const hidden = StyleSheet.flatten(tooltip.props.style) as ViewStyle;

        expect(hidden.opacity).toBe(0);

        fireEvent(tooltip, 'layout', { nativeEvent: { layout: tooltipFrame } });

        const pinned = StyleSheet.flatten(
          screen.getByTestId(PositionDetailsSheetSelectorsIDs.CHART_TOOLTIP)
            .props.style,
        ) as ViewStyle;

        expect(pinned.opacity).toBe(1);
        expect(pinned.left).toBe(
          Math.min(
            Math.max(unclampedLeft, tooltipEdgeInset),
            Math.max(
              chartWidth - tooltipFrame.width - tooltipEdgeInset,
              tooltipEdgeInset,
            ),
          ),
        );
        expect(pinned.top).toBe(
          Math.max(
            pointY - markerRingSize / 2 - tooltipGap - tooltipFrame.height,
            0,
          ),
        );
      };

      const amountColor = (label: string) =>
        (StyleSheet.flatten(screen.getByText(label).props.style) as TextStyle)
          .color;
      const markerColor = (markerId: string) =>
        (
          StyleSheet.flatten(
            screen.getByTestId(
              `${PositionDetailsSheetSelectorsIDs.CHART_MARKER}-${markerId}`,
            ).props.style,
          ) as ViewStyle
        ).backgroundColor;

      scrubAt(MARKER.id);
      expect(screen.getByText('Opened')).toBeOnTheScreen();
      expect(screen.getByText('+$1,250.00')).toBeOnTheScreen();
      expect(amountColor('+$1,250.00')).toBe(markerColor(MARKER.id));
      expect(
        screen.getByTestId(
          `${PositionDetailsSheetSelectorsIDs.CHART_MARKER}-ring-${MARKER.id}`,
        ),
      ).toBeOnTheScreen();
      expectPinnedTooltip(MARKER.id);

      scrubAt(exitMarker.id);
      expect(screen.getByText('Closed')).toBeOnTheScreen();
      expect(screen.getByText('-$40.00')).toBeOnTheScreen();
      expect(amountColor('-$40.00')).toBe(markerColor(exitMarker.id));
      expect(
        screen.getByTestId(
          `${PositionDetailsSheetSelectorsIDs.CHART_MARKER}-ring-${exitMarker.id}`,
        ),
      ).toBeOnTheScreen();
      expectPinnedTooltip(exitMarker.id);
    } finally {
      spy.mockRestore();
    }
  });
});
