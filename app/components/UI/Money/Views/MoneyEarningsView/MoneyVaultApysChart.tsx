import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, type LayoutChangeEvent } from 'react-native';
import { Circle, Line, Path, Svg } from 'react-native-svg';
import {
  Box,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import I18n, { strings } from '../../../../../../locales/i18n';
import { useTheme } from '../../../../../util/theme';
import { MoneyEarningsViewTestIds } from './MoneyEarningsView.testIds';
import type {
  MoneyVaultApysChartModel,
  MoneyVaultApysChartPoint,
} from './MoneyVaultApysChart.types';
import {
  formatApyDate,
  getApyChartGeometry,
  getApyChartPath,
} from './MoneyVaultApysChart.utils';
import useMoneyVaultApysChartInteraction from './useMoneyVaultApysChartInteraction';

const APY_CHART_HEIGHT = 160;
const APY_CHART_CONTAINER_HEIGHT = 200;
const DEFAULT_PLOT_WIDTH = 320;
const AXIS_LABEL_COUNT = 2;

interface MoneyVaultApysChartProps {
  model: MoneyVaultApysChartModel;
  onActiveIndexChange?: (index: number | null) => void;
  setScrollEnabled?: (enabled: boolean) => void;
}

const getPointAccessibilityLabel = (
  point: MoneyVaultApysChartPoint | undefined,
  locale: string,
): string | undefined => {
  if (!point) {
    return undefined;
  }

  const date = formatApyDate(point.timestamp, locale);
  return date
    ? strings('money.earnings.apy_point_accessibility', {
        percentage: point.apyPercent,
        date,
      })
    : undefined;
};

const MoneyVaultApysChart = ({
  model,
  onActiveIndexChange,
  setScrollEnabled,
}: MoneyVaultApysChartProps): React.ReactElement => {
  const { colors } = useTheme();
  const locale = I18n.locale;
  const [plotWidth, setPlotWidth] = useState(0);
  const chartWidth = plotWidth || DEFAULT_PLOT_WIDTH;
  const {
    activeIndex,
    panHandlers,
    resetSelection,
    selectNext,
    selectPrevious,
  } = useMoneyVaultApysChartInteraction({
    points: model.points,
    plotWidth: chartWidth,
    onActiveIndexChange,
    setScrollEnabled,
  });

  const geometry = useMemo(
    () => getApyChartGeometry(model.points, chartWidth, APY_CHART_HEIGHT),
    [chartWidth, model.points],
  );
  const path = useMemo(
    () => getApyChartPath(geometry?.coordinates ?? []),
    [geometry?.coordinates],
  );
  const selectedPoint =
    activeIndex === null
      ? model.points[model.points.length - 1]
      : model.points[activeIndex];
  const selectedCoordinate =
    geometry === undefined
      ? undefined
      : geometry.coordinates[activeIndex ?? geometry.coordinates.length - 1];
  const accessibilityLabel =
    activeIndex === null && model.currentApyPercent !== undefined
      ? strings('money.earnings.apy_current_accessibility', {
          percentage: model.currentApyPercent,
        })
      : (getPointAccessibilityLabel(selectedPoint, locale) ??
        strings('money.earnings.apy_chart_accessibility'));

  useEffect(() => {
    if (activeIndex !== null && selectedPoint) {
      AccessibilityInfo.announceForAccessibility(accessibilityLabel);
    }
  }, [accessibilityLabel, activeIndex, selectedPoint]);

  const handlePlotLayout = useCallback((event: LayoutChangeEvent): void => {
    setPlotWidth(event.nativeEvent.layout.width);
  }, []);

  const handleAccessibilityAction = useCallback(
    (event: {
      nativeEvent: {
        actionName: string;
      };
    }): void => {
      switch (event.nativeEvent.actionName) {
        case 'increment':
          selectNext();
          break;
        case 'decrement':
          selectPrevious();
          break;
        case 'activate':
          resetSelection();
          AccessibilityInfo.announceForAccessibility(
            model.currentApyPercent === undefined
              ? strings('money.earnings.apy_accessibility_reset')
              : strings('money.earnings.apy_current_accessibility', {
                  percentage: model.currentApyPercent,
                }),
          );
          break;
      }
    },
    [model.currentApyPercent, resetSelection, selectNext, selectPrevious],
  );

  return (
    <Box
      testID={MoneyEarningsViewTestIds.APY_CHART}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{
        min: 0,
        max: Math.max(model.points.length - 1, 0),
        now: Math.max(activeIndex ?? model.points.length - 1, 0),
        text: accessibilityLabel,
      }}
      accessibilityActions={[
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
      ]}
      onAccessibilityAction={handleAccessibilityAction}
      style={{ height: APY_CHART_CONTAINER_HEIGHT }}
    >
      <Box
        {...panHandlers}
        testID={MoneyEarningsViewTestIds.APY_CHART_PLOT}
        accessible={false}
        twClassName="absolute left-0 right-12 top-0"
        style={{ height: APY_CHART_HEIGHT }}
        onLayout={handlePlotLayout}
      >
        <Svg
          width="100%"
          height={APY_CHART_HEIGHT}
          viewBox={`0 0 ${chartWidth} ${APY_CHART_HEIGHT}`}
          accessible={false}
        >
          {[0, 1].map((index) => (
            <Line
              key={`apy-gridline-${index}`}
              testID={MoneyEarningsViewTestIds.APY_CHART_GRIDLINE(index)}
              x1={0}
              x2={chartWidth}
              y1={index === 0 ? 0 : APY_CHART_HEIGHT}
              y2={index === 0 ? 0 : APY_CHART_HEIGHT}
              stroke={colors.border.muted}
              strokeWidth={1}
              accessible={false}
            />
          ))}
          {path ? (
            <Path
              testID={MoneyEarningsViewTestIds.APY_CHART_LINE}
              d={path}
              fill="none"
              stroke={colors.success.default}
              strokeWidth={2}
              strokeLinecap="round"
              accessible={false}
            />
          ) : null}
          {selectedCoordinate ? (
            <Circle
              testID={MoneyEarningsViewTestIds.APY_CHART_MARKER}
              cx={selectedCoordinate.x}
              cy={selectedCoordinate.y}
              r={4}
              fill={colors.success.default}
              stroke={colors.background.default}
              strokeWidth={2}
              accessible={false}
            />
          ) : null}
        </Svg>
      </Box>
      <Box
        twClassName="absolute right-0 top-0 w-12"
        style={{ height: APY_CHART_HEIGHT }}
        accessible={false}
      >
        {[model.maxApyPercent, model.minApyPercent]
          .slice(0, AXIS_LABEL_COUNT)
          .map((percentage, index) => (
            <Text
              key={`apy-axis-label-${index}`}
              testID={MoneyEarningsViewTestIds.APY_CHART_AXIS_LABEL(index)}
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
              twClassName={`absolute right-0 text-right ${
                index === 0 ? '-top-3' : '-bottom-3'
              }`}
              numberOfLines={1}
              accessible={false}
            >
              {strings('money.earnings.apy_axis_label', { percentage })}
            </Text>
          ))}
      </Box>
    </Box>
  );
};

export default MoneyVaultApysChart;
