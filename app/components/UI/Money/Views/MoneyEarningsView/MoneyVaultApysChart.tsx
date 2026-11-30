import React, {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AccessibilityInfo, type LayoutChangeEvent } from 'react-native';
import {
  ClipPath,
  Circle,
  Defs,
  Line,
  Path,
  RadialGradient,
  Rect,
  Stop,
  Svg,
} from 'react-native-svg';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedProps,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import {
  Box,
  Skeleton,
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
const APY_CHART_RIGHT_PADDING = 16;
const APY_CHART_MARKER_OUTER_RADIUS = 12;
const APY_CHART_MARKER_INNER_RADIUS = 4;
const APY_CHART_MARKER_VERTICAL_OVERFLOW = APY_CHART_MARKER_OUTER_RADIUS;
const APY_CHART_RENDER_HEIGHT =
  APY_CHART_HEIGHT + APY_CHART_MARKER_VERTICAL_OVERFLOW * 2;
const APY_CHART_MARKER_PULSE_DURATION = 3000;
const APY_CHART_LINE_DRAW_DURATION = 850;
const APY_CHART_MARKER_REVEAL_DURATION = 150;
const APY_CHART_MARKER_MIN_OPACITY = 0.2;
const AXIS_LABEL_COUNT = 2;
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedRect = Animated.createAnimatedComponent(Rect);

export const MoneyVaultApysChartSkeleton = (): React.ReactElement => (
  <Box
    testID={MoneyEarningsViewTestIds.APY_CHART_LOADING}
    style={{ height: APY_CHART_CONTAINER_HEIGHT }}
    accessible={false}
  >
    <Skeleton
      height={APY_CHART_RENDER_HEIGHT}
      twClassName="absolute left-0 right-12 top-0 rounded-md"
      accessible={false}
    />
    <Box twClassName="absolute right-0 top-3 h-40 w-12" accessible={false}>
      <Skeleton
        twClassName="absolute right-0 top-0 h-4 w-10 rounded-md"
        accessible={false}
      />
      <Skeleton
        twClassName="absolute bottom-0 right-0 h-4 w-10 rounded-md"
        accessible={false}
      />
    </Box>
  </Box>
);

interface MoneyVaultApysChartProps {
  model: MoneyVaultApysChartModel;
  onActiveIndexChange?: (index: number | null) => void;
  setScrollEnabled?: (enabled: boolean) => void;
  isScreenTransitionComplete?: boolean;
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
  isScreenTransitionComplete = true,
}: MoneyVaultApysChartProps): React.ReactElement => {
  const { colors } = useTheme();
  const locale = I18n.locale;
  const lineClipId = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [plotWidth, setPlotWidth] = useState(0);
  const chartWidth = plotWidth || DEFAULT_PLOT_WIDTH;
  const effectivePlotWidth = Math.max(chartWidth - APY_CHART_RIGHT_PADDING, 0);
  const {
    activeIndex,
    panHandlers,
    resetSelection,
    selectNext,
    selectPrevious,
  } = useMoneyVaultApysChartInteraction({
    points: model.points,
    plotWidth: effectivePlotWidth,
    onActiveIndexChange,
    setScrollEnabled,
  });

  const geometry = useMemo(
    () =>
      getApyChartGeometry(model.points, effectivePlotWidth, APY_CHART_HEIGHT),
    [effectivePlotWidth, model.points],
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
  const isLatestMarkerVisible =
    activeIndex === null && selectedCoordinate !== undefined;
  const hasLineAnimationStartedRef = useRef(false);
  const lineRevealWidth = useSharedValue(0);
  const lineRevealAnimatedProps = useAnimatedProps(() => ({
    width: lineRevealWidth.value,
  }));
  const markerReveal = useSharedValue(0);
  const markerPulse = useSharedValue(0);
  const markerAnimatedProps = useAnimatedProps(() => ({
    opacity:
      markerReveal.value *
      (APY_CHART_MARKER_MIN_OPACITY +
        markerPulse.value * (1 - APY_CHART_MARKER_MIN_OPACITY)),
  }));
  const markerInnerAnimatedProps = useAnimatedProps(() => ({
    opacity: markerReveal.value,
  }));
  const accessibilityLabel =
    activeIndex === null && model.currentApyPercent !== undefined
      ? strings('money.earnings.apy_current_accessibility', {
          percentage: model.currentApyPercent,
        })
      : (getPointAccessibilityLabel(selectedPoint, locale) ??
        strings('money.earnings.apy_chart_accessibility'));

  useEffect(() => {
    if (!isScreenTransitionComplete || !path || plotWidth <= 0) {
      return;
    }

    if (hasLineAnimationStartedRef.current) {
      cancelAnimation(lineRevealWidth);
      cancelAnimation(markerReveal);
      lineRevealWidth.value = effectivePlotWidth;
      markerReveal.value = 1;
      return;
    }

    hasLineAnimationStartedRef.current = true;
    lineRevealWidth.value = withTiming(
      effectivePlotWidth,
      {
        duration: APY_CHART_LINE_DRAW_DURATION,
        easing: Easing.out(Easing.cubic),
        reduceMotion: ReduceMotion.System,
      },
      (finished) => {
        'worklet';

        if (finished) {
          markerReveal.value = withTiming(1, {
            duration: APY_CHART_MARKER_REVEAL_DURATION,
            easing: Easing.out(Easing.cubic),
            reduceMotion: ReduceMotion.System,
          });
        }
      },
    );
  }, [
    effectivePlotWidth,
    isScreenTransitionComplete,
    lineRevealWidth,
    markerReveal,
    path,
    plotWidth,
  ]);

  useEffect(
    () => () => {
      cancelAnimation(lineRevealWidth);
      cancelAnimation(markerReveal);
    },
    [lineRevealWidth, markerReveal],
  );

  useEffect(() => {
    if (activeIndex !== null && selectedPoint) {
      AccessibilityInfo.announceForAccessibility(accessibilityLabel);
    }
  }, [accessibilityLabel, activeIndex, selectedPoint]);

  useEffect(() => {
    cancelAnimation(markerPulse);
    markerPulse.value = 0;

    if (isScreenTransitionComplete && isLatestMarkerVisible) {
      markerPulse.value = withRepeat(
        withTiming(1, {
          duration: APY_CHART_MARKER_PULSE_DURATION,
          easing: Easing.inOut(Easing.ease),
        }),
        -1,
        true,
        undefined,
        ReduceMotion.System,
      );
    }

    return () => cancelAnimation(markerPulse);
  }, [isLatestMarkerVisible, isScreenTransitionComplete, markerPulse]);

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
        style={{ height: APY_CHART_RENDER_HEIGHT }}
        onLayout={handlePlotLayout}
      >
        <Svg
          width="100%"
          height={APY_CHART_RENDER_HEIGHT}
          viewBox={`0 -${APY_CHART_MARKER_VERTICAL_OVERFLOW} ${chartWidth} ${APY_CHART_RENDER_HEIGHT}`}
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
          <Defs>
            <ClipPath id={lineClipId}>
              <AnimatedRect
                x={0}
                y={-APY_CHART_MARKER_VERTICAL_OVERFLOW}
                height={APY_CHART_RENDER_HEIGHT}
                animatedProps={lineRevealAnimatedProps}
              />
            </ClipPath>
            <RadialGradient
              id="apy-latest-marker-gradient"
              cx="50%"
              cy="50%"
              r="50%"
              fx="50%"
              fy="50%"
            >
              <Stop
                offset="0%"
                stopColor={colors.success.default}
                stopOpacity={0.45}
              />
              <Stop
                offset="65%"
                stopColor={colors.success.default}
                stopOpacity={0.22}
              />
              <Stop
                offset="85%"
                stopColor={colors.success.default}
                stopOpacity={0.06}
              />
              <Stop
                offset="100%"
                stopColor={colors.success.default}
                stopOpacity={0.18}
              />
            </RadialGradient>
          </Defs>
          {path ? (
            <Path
              testID={MoneyEarningsViewTestIds.APY_CHART_LINE}
              d={path}
              fill="none"
              stroke={colors.success.default}
              strokeWidth={2}
              strokeLinecap="round"
              clipPath={`url(#${lineClipId})`}
              accessible={false}
            />
          ) : null}
          {activeIndex !== null && selectedCoordinate ? (
            <Line
              testID={MoneyEarningsViewTestIds.APY_CHART_SELECTOR_LINE}
              x1={selectedCoordinate.x}
              x2={selectedCoordinate.x}
              y1={0}
              y2={APY_CHART_HEIGHT}
              stroke={colors.text.default}
              strokeWidth={1}
              accessible={false}
            />
          ) : null}
          {activeIndex === null && selectedCoordinate ? (
            <>
              <AnimatedCircle
                testID={MoneyEarningsViewTestIds.APY_CHART_MARKER}
                cx={selectedCoordinate.x}
                cy={selectedCoordinate.y}
                r={APY_CHART_MARKER_OUTER_RADIUS}
                fill="url(#apy-latest-marker-gradient)"
                animatedProps={markerAnimatedProps}
                accessible={false}
              />
              <AnimatedCircle
                testID={MoneyEarningsViewTestIds.APY_CHART_MARKER_INNER}
                cx={selectedCoordinate.x}
                cy={selectedCoordinate.y}
                r={APY_CHART_MARKER_INNER_RADIUS}
                fill={colors.success.default}
                animatedProps={markerInnerAnimatedProps}
                accessible={false}
              />
            </>
          ) : null}
        </Svg>
      </Box>
      <Box
        twClassName="absolute right-0 w-12"
        style={{
          top: APY_CHART_MARKER_VERTICAL_OVERFLOW,
          height: APY_CHART_HEIGHT,
        }}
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
