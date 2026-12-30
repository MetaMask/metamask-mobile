import React, { useCallback, useId, useMemo, useRef, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedProps,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, G, Line, Path } from 'react-native-svg';
import SkeletonPlaceholder from 'react-native-skeleton-placeholder';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import { useTheme } from '../../../../../util/theme';
import {
  ImpactMoment,
  playImpact,
  playSelection,
} from '../../../../../util/haptics';
import type { TokenPrice } from '../../../../hooks/useTokenHistoricalPrices';
import PriceAxis, {
  generatePriceTicks,
  getPriceAxisWidth,
  type PriceAxisLevel,
  type PriceTicks,
} from '../../../../UI/Charts/PriceAxis';
import {
  buildChartScale,
  buildLinePath,
  buildLinePoints,
  buildValueDomain,
  findNearestMarkerIndex,
  measurePolylineLength,
} from '../utils/chartGeometry';
import type { PositionSheetMarker } from '../hooks/usePositionSheetData';
import { PositionDetailsSheetSelectorsIDs } from '../PositionDetailsSheet.testIds';

export const POSITION_SHEET_CHART_HEIGHT = 280;
/** Hold before scrubbing starts, so a drag that begins on the chart still scrolls the sheet. */
export const SCRUB_LONG_PRESS_MS = 200;
const CHART_INSET_TOP = 24;
const CHART_INSET_BOTTOM = 24;
const LINE_WIDTH = 2;
const CHART_HORIZONTAL_INSET = 16;
const MARKER_SIZE = 16;
/** Sheet-colored ring drawn outside the disc so the icon stays 16px. */
const MARKER_OUTLINE_WIDTH = 2;
const MARKER_OUTLINE_SIZE = MARKER_SIZE + MARKER_OUTLINE_WIDTH * 2;
const MARKER_HIT_SLOP = 16;
/** Space between the marker edge and the active ring. */
const MARKER_RING_GAP = 2;
const MARKER_RING_WIDTH = 2;
const MARKER_RING_SIZE =
  MARKER_SIZE + (MARKER_RING_GAP + MARKER_RING_WIDTH) * 2;
/** Space between the active ring's outer edge and the tooltip. */
const TOOLTIP_GAP = 8;
const TOOLTIP_EDGE_INSET = 8;
/** Space between the line's end and the price labels. */
const AXIS_PLOT_GAP = 8;

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Full-height band between two x positions, for the scrub clip paths. */
const rectPath = (fromX: number, toX: number, height: number): string =>
  `M${fromX},0 H${Math.max(toX, fromX)} V${height} H${fromX} Z`;

export interface PositionSheetChartAxis {
  /**
   * Turns a price into the value the labels show: market cap per unit of
   * price in market-cap mode, else 1. Ticks are rounded in that unit.
   */
  multiplier: number;
  /** Formats a tick in the header's style. */
  formatLabel: (value: number, ticks: PriceTicks) => string;
}

export interface PositionSheetChartProps {
  prices: TokenPrice[];
  isLoading: boolean;
  isError?: boolean;
  onRetry?: () => void;
  isTrendPositive: boolean;
  markers: PositionSheetMarker[];
  timeAxisLabels: string[];
  lineProgress: SharedValue<number>;
  overlayStyle: React.ComponentProps<typeof Animated.View>['style'];
  /** Called with the scrubbed point, or `null` when the finger lifts. */
  onScrub: (point: TokenPrice | null) => void;
  /** Plot height. Defaults to `POSITION_SHEET_CHART_HEIGHT`. */
  height?: number;
  /** Price labels on the right. Omit to draw the line full width. */
  axis?: PositionSheetChartAxis;
}

/**
 * The sheet's price line. Draws itself on open, then shows a marker per fill.
 * Scrubbing greys out the line past the finger and labels the nearest fill.
 */
const PositionSheetChart = ({
  prices,
  isLoading,
  isError = false,
  onRetry,
  isTrendPositive,
  markers,
  timeAxisLabels,
  lineProgress,
  overlayStyle,
  onScrub,
  height = POSITION_SHEET_CHART_HEIGHT,
  axis,
}: PositionSheetChartProps) => {
  const tw = useTailwind();
  const { colors } = useTheme();
  const clipId = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [width, setWidth] = useState(0);
  const [scrubIndex, setScrubIndex] = useState(-1);
  const [tooltipFrame, setTooltipFrame] = useState<{
    id: string;
    width: number;
    height: number;
  } | null>(null);

  const values = useMemo(() => prices.map((point) => point[1]), [prices]);

  // Ticks are round in the unit the labels show (price or market cap), then
  // mapped back to price so they sit on the line's y scale.
  const axisLevels = useMemo((): PriceAxisLevel[] => {
    if (!axis || values.length < 2) return [];
    const domain = buildValueDomain(values);
    const multiplier =
      Number.isFinite(axis.multiplier) && axis.multiplier > 0
        ? axis.multiplier
        : 1;
    if (!domain) return [];
    const ticks = generatePriceTicks(
      domain.min * multiplier,
      domain.max * multiplier,
    );
    return ticks.values
      .filter((value) => value > 0)
      .map((value) => ({
        value: value / multiplier,
        label: axis.formatLabel(value, ticks),
      }));
  }, [axis, values]);
  const axisInset =
    axisLevels.length > 0 ? getPriceAxisWidth(axisLevels) + AXIS_PLOT_GAP : 0;

  const scale = useMemo(
    () =>
      buildChartScale({
        values,
        frame: {
          width,
          height,
          insetTop: CHART_INSET_TOP,
          insetBottom: CHART_INSET_BOTTOM,
          insetLeft: MARKER_RING_SIZE / 2,
          insetRight: axisInset,
        },
      }),
    [values, width, height, axisInset],
  );

  const points = useMemo(
    () => (scale ? buildLinePoints(values, scale) : []),
    [values, scale],
  );
  const linePath = useMemo(() => buildLinePath(points), [points]);
  const lineLength = useMemo(() => measurePolylineLength(points), [points]);

  const lineAnimatedProps = useAnimatedProps(() => ({
    strokeDashoffset: lineLength * (1 - lineProgress.value),
  }));

  const markerXs = useMemo(
    () => (scale ? markers.map((marker) => scale.toX(marker.index)) : []),
    [markers, scale],
  );

  // The gesture is built once; its handlers read the latest data from here.
  const scrubStateRef = useRef({ scale, prices, points, markerXs, onScrub });
  scrubStateRef.current = { scale, prices, points, markerXs, onScrub };
  const scrubMarkerRef = useRef(-1);

  // A brief hold starts scrubbing. Moving before then fails the pan, so the
  // sheet scrolls or drags as usual. Once active, vertical drift keeps scrubbing.
  const scrubGesture = useMemo(() => {
    const updateScrub = (x: number) => {
      const state = scrubStateRef.current;
      if (!state.scale) return;
      const index = state.scale.indexAtX(x);
      setScrubIndex(index);
      state.onScrub(state.prices[index] ?? null);
      const point = state.points[index];
      const markerIndex = point
        ? findNearestMarkerIndex(state.markerXs, point.x, MARKER_HIT_SLOP)
        : -1;
      if (markerIndex !== scrubMarkerRef.current) {
        scrubMarkerRef.current = markerIndex;
        if (markerIndex >= 0) void playSelection()?.catch(() => undefined);
      }
    };
    return Gesture.Pan()
      .withTestId(PositionDetailsSheetSelectorsIDs.CHART_SCRUB)
      .runOnJS(true)
      .activateAfterLongPress(SCRUB_LONG_PRESS_MS)
      .onStart((event) => {
        void playImpact(ImpactMoment.ChartCrosshair)?.catch(() => undefined);
        updateScrub(event.x);
      })
      .onUpdate((event) => updateScrub(event.x))
      .onFinalize(() => {
        scrubMarkerRef.current = -1;
        setScrubIndex(-1);
        scrubStateRef.current.onScrub(null);
      });
  }, []);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    setWidth(event.nativeEvent.layout.width);
  }, []);

  const lineColor = isTrendPositive
    ? colors.success.default
    : colors.error.default;
  const isScrubbing = scrubIndex >= 0 && points[scrubIndex] !== undefined;
  const scrubPoint = isScrubbing ? points[scrubIndex] : undefined;
  const scrubX = scrubPoint?.x ?? width;

  const activeMarkerIndex = scrubPoint
    ? findNearestMarkerIndex(markerXs, scrubPoint.x, MARKER_HIT_SLOP)
    : -1;
  const activeMarker = markers[activeMarkerIndex];
  const activeMarkerPoint = activeMarker
    ? points[activeMarker.index]
    : undefined;

  const renderTooltip = () => {
    if (!activeMarker || !activeMarkerPoint) return null;
    const measured = tooltipFrame?.id === activeMarker.id ? tooltipFrame : null;
    const tooltipWidth = measured?.width ?? 0;
    const tooltipHeight = measured?.height ?? 0;
    const unclampedLeft = activeMarkerPoint.x - tooltipWidth / 2;
    const left = Math.min(
      Math.max(unclampedLeft, TOOLTIP_EDGE_INSET),
      Math.max(width - tooltipWidth - TOOLTIP_EDGE_INSET, TOOLTIP_EDGE_INSET),
    );
    return (
      <View
        testID={PositionDetailsSheetSelectorsIDs.CHART_TOOLTIP}
        pointerEvents="none"
        onLayout={(event) => {
          const { width: nextWidth, height: nextHeight } =
            event.nativeEvent.layout;
          setTooltipFrame((current) =>
            current?.id === activeMarker.id &&
            current.width === nextWidth &&
            current.height === nextHeight
              ? current
              : { id: activeMarker.id, width: nextWidth, height: nextHeight },
          );
        }}
        style={[
          tw.style(
            'absolute rounded-lg border border-muted bg-background-subsection',
            measured ? 'opacity-100' : 'opacity-0',
            {
              paddingHorizontal: 10,
              paddingVertical: 8,
            },
          ),
          {
            top: Math.max(
              activeMarkerPoint.y -
                MARKER_RING_SIZE / 2 -
                TOOLTIP_GAP -
                tooltipHeight,
              0,
            ),
            left,
          },
        ]}
      >
        <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
          {activeMarker.actionLabel}
        </Text>
        <Text
          variant={TextVariant.BodySm}
          fontWeight={FontWeight.Medium}
          className={
            activeMarker.isValuePositive
              ? 'text-success-default'
              : 'text-error-default'
          }
        >
          {activeMarker.valueLabel}
        </Text>
      </View>
    );
  };

  const renderChartBody = () => {
    if (isError) {
      return (
        <Box
          alignItems={BoxAlignItems.Center}
          justifyContent={BoxJustifyContent.Center}
          style={{ height: POSITION_SHEET_CHART_HEIGHT }}
        >
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Sm}
            onPress={onRetry}
            testID={PositionDetailsSheetSelectorsIDs.CHART_RETRY}
          >
            {strings('offline_mode.try_again')}
          </Button>
        </Box>
      );
    }
    if (isLoading) {
      return (
        <View testID={PositionDetailsSheetSelectorsIDs.CHART_LOADING}>
          <SkeletonPlaceholder
            backgroundColor={colors.background.section}
            highlightColor={colors.background.subsection}
          >
            <SkeletonPlaceholder.Item
              width={Math.max(width - CHART_HORIZONTAL_INSET * 2, 0)}
              height={height}
              marginLeft={CHART_HORIZONTAL_INSET}
              borderRadius={6}
            />
          </SkeletonPlaceholder>
        </View>
      );
    }
    if (!scale) return null;

    return (
      <>
        <Svg
          width={width}
          height={height}
          testID={PositionDetailsSheetSelectorsIDs.CHART_LINE}
        >
          <Defs>
            <ClipPath id={`${clipId}-active`}>
              <Path d={rectPath(0, scrubX, height)} />
            </ClipPath>
            <ClipPath id={`${clipId}-inactive`}>
              <Path d={rectPath(scrubX, width, height)} />
            </ClipPath>
          </Defs>
          <PriceAxis levels={axisLevels} y={scale.toY} width={width} />
          <AnimatedPath
            d={linePath}
            stroke={lineColor}
            strokeWidth={LINE_WIDTH}
            strokeLinejoin="round"
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${lineLength} ${lineLength}`}
            animatedProps={lineAnimatedProps}
            clipPath={isScrubbing ? `url(#${clipId}-active)` : undefined}
          />
          {isScrubbing && scrubPoint ? (
            <G>
              <Path
                d={linePath}
                stroke={colors.icon.alternative}
                strokeWidth={LINE_WIDTH}
                strokeLinejoin="round"
                strokeLinecap="round"
                fill="none"
                clipPath={`url(#${clipId}-inactive)`}
              />
              <Line
                x1={scrubPoint.x}
                x2={scrubPoint.x}
                y1={0}
                y2={height}
                stroke={colors.icon.alternative}
                strokeWidth={1}
                strokeDasharray="4 4"
              />
              <Circle
                cx={scrubPoint.x}
                cy={scrubPoint.y}
                r={4}
                fill={lineColor}
                stroke={colors.background.default}
                strokeWidth={2}
              />
            </G>
          ) : null}
        </Svg>

        <Animated.View
          style={[tw.style('absolute inset-0'), overlayStyle]}
          pointerEvents="none"
        >
          {markers.map((marker, index) => {
            const point = points[marker.index];
            if (!point) return null;
            const isEnter = marker.intent === 'enter';
            const isActive = activeMarker?.id === marker.id;
            return (
              <View key={marker.id}>
                {isActive ? (
                  <View
                    pointerEvents="none"
                    testID={`${PositionDetailsSheetSelectorsIDs.CHART_MARKER}-ring-${marker.id}`}
                    style={[
                      tw.style('absolute rounded-full border-2'),
                      {
                        width: MARKER_RING_SIZE,
                        height: MARKER_RING_SIZE,
                        borderColor: isEnter
                          ? colors.success.default
                          : colors.error.default,
                        left: markerXs[index] - MARKER_RING_SIZE / 2,
                        top: point.y - MARKER_RING_SIZE / 2,
                      },
                    ]}
                  />
                ) : null}
                <View
                  pointerEvents="none"
                  testID={`${PositionDetailsSheetSelectorsIDs.CHART_MARKER}-outline-${marker.id}`}
                  style={[
                    tw.style('absolute rounded-full'),
                    {
                      width: MARKER_OUTLINE_SIZE,
                      height: MARKER_OUTLINE_SIZE,
                      backgroundColor: colors.background.elevated1,
                      left: markerXs[index] - MARKER_OUTLINE_SIZE / 2,
                      top: point.y - MARKER_OUTLINE_SIZE / 2,
                    },
                  ]}
                />
                <View
                  testID={`${PositionDetailsSheetSelectorsIDs.CHART_MARKER}-${marker.id}`}
                  style={[
                    tw.style(
                      'absolute items-center justify-center rounded-full',
                      isEnter ? 'bg-success-default' : 'bg-error-default',
                    ),
                    {
                      width: MARKER_SIZE,
                      height: MARKER_SIZE,
                      left: markerXs[index] - MARKER_SIZE / 2,
                      top: point.y - MARKER_SIZE / 2,
                    },
                  ]}
                >
                  <Icon
                    name={isEnter ? IconName.Add : IconName.Minus}
                    size={IconSize.Xs}
                    color={IconColor.PrimaryInverse}
                  />
                </View>
              </View>
            );
          })}
        </Animated.View>

        {renderTooltip()}
      </>
    );
  };

  return (
    <Box>
      <GestureDetector gesture={scrubGesture}>
        <View
          testID={PositionDetailsSheetSelectorsIDs.CHART}
          onLayout={handleLayout}
          style={{ height }}
        >
          {width > 0 ? renderChartBody() : null}
        </View>
      </GestureDetector>
      {timeAxisLabels.length > 0 ? (
        <Box
          flexDirection={BoxFlexDirection.Row}
          justifyContent={BoxJustifyContent.Between}
          className="px-4 pb-2"
          // The last time label ends where the line ends, not under the prices.
          style={axisInset > 0 ? { paddingRight: axisInset } : undefined}
        >
          {timeAxisLabels.map((label, index) => (
            <Text
              key={`${label}-${index}`}
              variant={TextVariant.BodyXs}
              fontWeight={FontWeight.Medium}
              color={TextColor.TextMuted}
            >
              {label}
            </Text>
          ))}
        </Box>
      ) : null}
    </Box>
  );
};

export default PositionSheetChart;
