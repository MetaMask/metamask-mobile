import React from 'react';
import { PanResponder, Pressable } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import { formatSignedUsd } from '../../utils/moneyFormatFiat';
import { isAvailableBucket, type EarningsPoint } from './earningsHistory';
import {
  formatAxisUsd,
  formatPointDateRange,
  getChartBarHeight,
} from './EarningsChart.utils';
import { MoneyEarningsViewTestIds } from './MoneyEarningsView.testIds';

export const EARNINGS_CHART_HEIGHT = 200;
const CHART_LEVEL_IDS = ['maximum', 'midpoint'] as const;
const BAR_ANIMATION_DURATION = 500;
const BAR_ANIMATION_STAGGER = 50;

const AnimatedBox = Animated.createAnimatedComponent(Box);

interface EarningsBarProps {
  barHeight: number;
  animationProgress: SharedValue<number>;
  animationStart: number;
  animationEnd: number;
  shouldAnimate: boolean;
  isSelected: boolean;
  testID: string;
  tw: ReturnType<typeof useTailwind>;
}

const EarningsBar = ({
  barHeight,
  animationProgress,
  animationStart,
  animationEnd,
  shouldAnimate,
  isSelected,
  testID,
  tw,
}: EarningsBarProps): React.ReactElement => {
  const animatedStyle = useAnimatedStyle(() => ({
    height:
      barHeight *
      interpolate(
        animationProgress.value,
        [animationStart, animationEnd],
        [0, 1],
        Extrapolation.CLAMP,
      ),
  }));

  return (
    <AnimatedBox
      testID={testID}
      twClassName="w-1/2 max-w-7 bg-text-default"
      style={[
        tw.style({ height: shouldAnimate ? 0 : barHeight }),
        animatedStyle,
        isSelected ? undefined : tw.style('opacity-35'),
      ]}
    />
  );
};

interface EarningsChartPlotProps {
  points: EarningsPoint[];
  chartAmountsUsd: (number | null)[];
  xAxisLabels: string[];
  yAxisValuesUsd: number[];
  chartMaximumUsd: number;
  activeIndex: number | null;
  locale: string;
  panResponder: ReturnType<typeof PanResponder.create>;
  onPointPressIn: (index: number, point: EarningsPoint) => void;
  onPointPressOut: () => void;
  onPlotLayout: (width: number) => void;
  setScrollEnabled?: (enabled: boolean) => void;
  isScreenTransitionComplete?: boolean;
  shouldAnimateRange?: boolean;
  animationsEnabled?: boolean;
  onAnimationStart?: () => void;
}

const EarningsChartPlot = ({
  points,
  chartAmountsUsd,
  xAxisLabels,
  yAxisValuesUsd,
  chartMaximumUsd,
  activeIndex,
  locale,
  panResponder,
  onPointPressIn,
  onPointPressOut,
  onPlotLayout,
  setScrollEnabled,
  isScreenTransitionComplete = true,
  shouldAnimateRange = true,
  animationsEnabled = true,
  onAnimationStart,
}: EarningsChartPlotProps): React.ReactElement => {
  const tw = useTailwind();
  const shouldAnimate = animationsEnabled && shouldAnimateRange;
  const animationProgress = useSharedValue(shouldAnimate ? 0 : 1);
  const animationTotalDuration =
    BAR_ANIMATION_DURATION +
    Math.max(points.length - 1, 0) * BAR_ANIMATION_STAGGER;

  React.useLayoutEffect(() => {
    if (!animationsEnabled) {
      cancelAnimation(animationProgress);
      animationProgress.value = 1;
      return;
    }

    if (
      !isScreenTransitionComplete ||
      points.length === 0 ||
      !shouldAnimateRange
    ) {
      return;
    }

    onAnimationStart?.();
    animationProgress.value = 0;
    animationProgress.value = withTiming(1, {
      duration: animationTotalDuration,
      easing: Easing.out(Easing.cubic),
    });
  }, [
    animationProgress,
    animationTotalDuration,
    animationsEnabled,
    isScreenTransitionComplete,
    onAnimationStart,
    points.length,
    shouldAnimateRange,
  ]);

  React.useEffect(
    () => () => cancelAnimation(animationProgress),
    [animationProgress],
  );

  return (
    <Box
      className="relative"
      style={{ height: EARNINGS_CHART_HEIGHT }}
      testID={MoneyEarningsViewTestIds.CHART}
    >
      <Box
        {...panResponder.panHandlers}
        testID={MoneyEarningsViewTestIds.CHART_PLOT}
        className="absolute left-0 right-12 top-0 h-40"
        onLayout={({ nativeEvent: { layout } }) => onPlotLayout(layout.width)}
        onTouchStart={() => setScrollEnabled?.(false)}
        onTouchEnd={() => setScrollEnabled?.(true)}
        onTouchCancel={() => setScrollEnabled?.(true)}
      >
        {yAxisValuesUsd.map((_, index) => (
          <Box
            key={`gridline-${CHART_LEVEL_IDS[index]}`}
            testID={MoneyEarningsViewTestIds.CHART_GRIDLINE(index)}
            className={`absolute inset-x-0 h-px bg-border-muted ${
              index === 0 ? 'top-0' : 'top-1/2'
            }`}
          />
        ))}

        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.End}
          className="absolute inset-x-0 bottom-0 h-40"
        >
          {points.map((point, index) => {
            const isAvailable = isAvailableBucket(point);
            const isSelected = activeIndex === index;
            const chartAmountUsd = chartAmountsUsd[index];
            const barHeight = getChartBarHeight(
              isAvailable,
              chartAmountUsd,
              chartMaximumUsd,
            );
            const animationStart =
              (index * BAR_ANIMATION_STAGGER) / animationTotalDuration;
            const animationEnd =
              (index * BAR_ANIMATION_STAGGER + BAR_ANIMATION_DURATION) /
              animationTotalDuration;
            const dateLabel = formatPointDateRange(point, locale);

            return (
              <Pressable
                key={point.start}
                onPressIn={() => onPointPressIn(index, point)}
                onPressOut={onPointPressOut}
                testID={MoneyEarningsViewTestIds.CHART_SLOT(index)}
                accessibilityRole="button"
                accessibilityLabel={
                  isAvailable
                    ? strings(
                        'money.earnings.chart_bucket_accessibility_label',
                        {
                          date: dateLabel,
                          amount: formatSignedUsd(point.amountUsd ?? 0),
                        },
                      )
                    : strings(
                        'money.earnings.chart_bucket_unavailable_accessibility_label',
                        { date: dateLabel },
                      )
                }
                accessibilityState={{
                  selected: isSelected,
                  disabled: !isAvailable,
                }}
                style={tw.style('h-full flex-1 items-center justify-end')}
              >
                {isAvailable ? (
                  <EarningsBar
                    barHeight={barHeight}
                    animationProgress={animationProgress}
                    animationStart={animationStart}
                    animationEnd={animationEnd}
                    shouldAnimate={shouldAnimate}
                    isSelected={activeIndex === null || isSelected}
                    testID={MoneyEarningsViewTestIds.CHART_FILL(index)}
                    tw={tw}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </Box>
      </Box>

      <Box className="absolute bottom-0 left-0 right-12 h-10 flex-row">
        {points.map((point, index) => (
          <Text
            key={`x-label-${point.start}-${point.periodEndExclusive}`}
            testID={MoneyEarningsViewTestIds.CHART_X_LABEL(index)}
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            className="min-w-0 flex-1 text-center"
            numberOfLines={2}
          >
            {xAxisLabels[index]}
          </Text>
        ))}
      </Box>

      <Box className="absolute right-0 top-0 h-40 w-12">
        {yAxisValuesUsd.map((valueUsd, index) => (
          <Text
            key={`y-label-${CHART_LEVEL_IDS[index]}`}
            testID={MoneyEarningsViewTestIds.CHART_Y_LABEL(index)}
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            className={`absolute right-0 text-right ${
              index === 0 ? '-top-3' : 'top-1/2 -mt-3'
            }`}
            numberOfLines={1}
          >
            {formatAxisUsd(valueUsd)}
          </Text>
        ))}
      </Box>
    </Box>
  );
};

export default EarningsChartPlot;
