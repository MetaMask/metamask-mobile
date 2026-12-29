import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { LayoutChangeEvent, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  Box,
  Skeleton,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../../../locales/i18n';
import { useTheme } from '../../../../../../../util/theme';
import {
  buildVaultCompositionBarModel,
  buildVaultCompositionChartModel,
  COMPOSITION_BAR_HEIGHT,
  COMPOSITION_BAR_GAP,
} from './MoneyVaultCompositionChart.utils';
import type { MoneyVaultCompositionChartProps } from './MoneyVaultCompositionChart.types';
import { MoneyVaultCompositionChartTestIds } from './MoneyVaultCompositionChart.testIds';
import useMoneyVaultCompositionChartInteraction from './useMoneyVaultCompositionChartInteraction';
import MoneyVaultCompositionHero from '../MoneyVaultCompositionHero';

const COMPOSITION_BAR_REVEAL_DURATION = 800;
const AnimatedBox = Animated.createAnimatedComponent(Box);

const MoneyVaultCompositionChart = ({
  components,
  isLoading = false,
  setScrollEnabled,
  isScreenTransitionComplete = true,
  animationsEnabled = true,
  onInteraction,
}: MoneyVaultCompositionChartProps): React.ReactElement => {
  const { colors } = useTheme();
  const tw = useTailwind();
  const barRef = useRef<View>(null);
  const [width, setWidth] = useState<number | null>(null);
  const [barX, setBarX] = useState<number | null>(null);
  const compositionModel = useMemo(
    () => buildVaultCompositionChartModel(components),
    [components],
  );
  const barModel = useMemo(
    () => buildVaultCompositionBarModel(compositionModel, width),
    [compositionModel, width],
  );
  const segments = barModel.status === 'ready' ? barModel.segments : [];
  const barRevealWidth = useSharedValue(0);
  const hasBarRevealStartedRef = useRef(false);
  const { activeKey, isInteracting, panHandlers } =
    useMoneyVaultCompositionChartInteraction({
      segments,
      width,
      barX,
      setScrollEnabled,
      onInteraction,
    });
  const handleLayout = useCallback((event: LayoutChangeEvent): void => {
    const measuredWidth = event.nativeEvent.layout.width;
    setWidth(
      Number.isFinite(measuredWidth) && measuredWidth > 0
        ? measuredWidth
        : null,
    );

    barRef.current?.measureInWindow((x) => {
      setBarX(Number.isFinite(x) ? x : null);
    });
  }, []);

  const barWidth = barModel.status === 'ready' ? barModel.width : null;
  const barRevealStyle = useAnimatedStyle(() => ({
    width: animationsEnabled ? barRevealWidth.value : (barWidth ?? 0),
  }));

  useEffect(() => {
    if (!animationsEnabled) {
      cancelAnimation(barRevealWidth);
      if (barWidth !== null && barWidth > 0) {
        barRevealWidth.value = barWidth;
      }
      return;
    }

    if (
      isLoading ||
      !isScreenTransitionComplete ||
      compositionModel.status !== 'ready' ||
      barWidth === null ||
      barWidth <= 0
    ) {
      return;
    }

    if (hasBarRevealStartedRef.current) {
      cancelAnimation(barRevealWidth);
      barRevealWidth.value = barWidth;
      return;
    }

    hasBarRevealStartedRef.current = true;
    barRevealWidth.value = withTiming(barWidth, {
      duration: COMPOSITION_BAR_REVEAL_DURATION,
      easing: Easing.out(Easing.cubic),
    });
  }, [
    animationsEnabled,
    barRevealWidth,
    barWidth,
    compositionModel.status,
    isLoading,
    isScreenTransitionComplete,
  ]);

  useEffect(() => () => cancelAnimation(barRevealWidth), [barRevealWidth]);

  if (isLoading) {
    return (
      <Box className="w-full gap-6">
        <MoneyVaultCompositionHero
          components={components}
          isLoading
          animationsEnabled={animationsEnabled}
          positionCount={0}
        />
        <Skeleton
          testID={MoneyVaultCompositionChartTestIds.LOADING}
          height={COMPOSITION_BAR_HEIGHT}
          width="100%"
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={strings('money.earnings.allocation_loading')}
          className="rounded-md"
          autoPlay={animationsEnabled}
        />
      </Box>
    );
  }

  if (compositionModel.status === 'empty') {
    return (
      <Box
        testID={MoneyVaultCompositionChartTestIds.EMPTY}
        className="items-center justify-center px-4 py-8"
      >
        <Text variant={TextVariant.BodyMd}>
          {strings('money.earnings.chart_empty')}
        </Text>
      </Box>
    );
  }

  if (compositionModel.status === 'invalid' || barModel.status === 'invalid') {
    return (
      <Box
        testID={MoneyVaultCompositionChartTestIds.INVALID}
        accessibilityRole="alert"
        className="items-center justify-center px-4 py-8"
      >
        <Text variant={TextVariant.BodyMd}>
          {strings('money.earnings.chart_invalid')}
        </Text>
      </Box>
    );
  }

  return (
    <Box
      testID={MoneyVaultCompositionChartTestIds.CHART}
      className="w-full gap-6"
    >
      <MoneyVaultCompositionHero
        components={components}
        animationsEnabled={animationsEnabled}
        activeComponentKey={activeKey}
        positionCount={
          compositionModel.status === 'ready'
            ? compositionModel.components.length
            : 0
        }
      />
      <Box
        {...panHandlers}
        ref={barRef}
        testID={MoneyVaultCompositionChartTestIds.BAR}
        accessible={false}
        className="w-full flex-row"
        style={{ height: COMPOSITION_BAR_HEIGHT }}
        onLayout={handleLayout}
      >
        <AnimatedBox
          testID={MoneyVaultCompositionChartTestIds.BAR_REVEAL}
          style={[barRevealStyle, tw.style('h-full flex-row overflow-hidden')]}
        >
          {segments.map((segment) => {
            const isActive = segment.componentKey === activeKey;
            const backgroundColor =
              isInteracting && !isActive
                ? colors.border.muted
                : colors.icon.default;

            return (
              <Box
                key={segment.componentKey}
                testID={MoneyVaultCompositionChartTestIds.SEGMENT(
                  segment.componentKey,
                )}
                accessible={false}
                style={tw.style('h-full', {
                  width: segment.width,
                  marginRight:
                    segment === segments[segments.length - 1]
                      ? 0
                      : COMPOSITION_BAR_GAP,
                  backgroundColor,
                })}
              />
            );
          })}
        </AnimatedBox>
      </Box>
    </Box>
  );
};

export default MoneyVaultCompositionChart;
